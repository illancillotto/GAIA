"""Characterization tests for the Operazioni import-reports router (R484).

The endpoints are called directly with fake sessions; all data is synthetic.
"""

from __future__ import annotations

import asyncio
import io
import uuid
from datetime import date, datetime
from decimal import Decimal
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi import HTTPException, UploadFile

from app.api.deps import require_active_user
from app.modules.operazioni.routes import import_reports
from app.modules.operazioni.routes.import_reports import router

USER = SimpleNamespace(id=1, username="synthetic-user")


class _Result:
    def __init__(self, rows: list[tuple[Any, ...]]) -> None:
        self._rows = rows

    def all(self) -> list[tuple[Any, ...]]:
        return self._rows


class _AnomaliesDb:
    def __init__(self, results: list[list[tuple[Any, ...]]]) -> None:
        self._results = list(results)
        self.calls: list[tuple[str, Any]] = []

    def execute(self, statement: Any, params: Any = None) -> _Result:
        self.calls.append((str(statement), params))
        return _Result(self._results.pop(0))


def _upload(filename: str | None, content: bytes) -> UploadFile:
    return UploadFile(file=io.BytesIO(content), filename=filename)


@pytest.mark.parametrize(
    "path",
    [
        "/reports/import-white",
        "/vehicles/fuel-logs/import-fleet-transactions",
        "/vehicles/fuel-logs/resolve-fleet-transactions",
        "/vehicles/fuel-logs/unresolved-transactions/anomalies",
        "/vehicles/fuel-logs/unresolved-transactions/{unresolved_id}/skip",
        "/vehicles/fuel-logs/unresolved-transactions",
    ],
)
def test_every_route_requires_active_user(path: str) -> None:
    route = next(r for r in router.routes if r.path == path)
    calls = [dep.call for dep in route.dependant.dependencies]
    assert require_active_user in calls


@pytest.mark.parametrize(
    "endpoint",
    [
        import_reports.import_white_reports_endpoint,
        import_reports.import_fleet_transactions_endpoint,
    ],
)
@pytest.mark.parametrize(
    ("filename", "content", "detail"),
    [
        (None, b"x", "È richiesto un file Excel .xlsx"),
        ("report.csv", b"x", "È richiesto un file Excel .xlsx"),
        ("REPORT.XLSX", b"", "Il file caricato è vuoto"),
    ],
)
def test_import_endpoints_reject_invalid_uploads(endpoint, filename, content, detail) -> None:
    with pytest.raises(HTTPException) as exc_info:
        asyncio.run(endpoint(current_user=USER, db=object(), file=_upload(filename, content)))
    assert exc_info.value.status_code == 400
    assert exc_info.value.detail == detail


def test_import_white_reports_endpoint_maps_result(monkeypatch) -> None:
    captured: dict[str, Any] = {}

    def fake_import(*, db, current_user, file_bytes):
        captured.update(db=db, current_user=current_user, file_bytes=file_bytes)
        return SimpleNamespace(
            imported=2, skipped=1, errors=["e"], categories_created=3, total_events_created=4
        )

    monkeypatch.setattr(import_reports, "import_white_reports", fake_import)
    db = object()

    response = asyncio.run(
        import_reports.import_white_reports_endpoint(
            current_user=USER, db=db, file=_upload("report.xlsx", b"data")
        )
    )

    assert response == {
        "imported": 2,
        "skipped": 1,
        "errors": ["e"],
        "categories_created": 3,
        "total_events_created": 4,
    }
    assert captured == {"db": db, "current_user": USER, "file_bytes": b"data"}


def test_import_fleet_transactions_endpoint_maps_result(monkeypatch) -> None:
    captured: dict[str, Any] = {}
    unresolved_fields = {
        "db_id": "u-1",
        "row_index": 7,
        "reason_type": "no_vehicle",
        "reason_detail": "dettaglio",
        "targa": "AA000AA",
        "identificativo": "ID-1",
        "fueled_at_iso": "2026-01-02T08:00:00",
        "liters": "40.5",
        "total_cost": "70.1",
        "odometer_km": "1200",
        "operator_name": "Op Uno",
        "wc_operator_id": "wc-1",
        "card_code": "CARD-A",
        "station_name": "St A",
        "notes_extra": "nota",
    }

    def fake_import(*, db, current_user, file_bytes):
        captured.update(db=db, current_user=current_user, file_bytes=file_bytes)
        return SimpleNamespace(
            imported=5,
            skipped=1,
            errors=[],
            rows_read=6,
            import_ref="ref-1",
            matched_white_refuels=2,
            unresolved=[SimpleNamespace(**unresolved_fields)],
        )

    monkeypatch.setattr(import_reports, "import_fleet_transactions", fake_import)
    db = object()

    response = asyncio.run(
        import_reports.import_fleet_transactions_endpoint(
            current_user=USER, db=db, file=_upload("fleet.xlsx", b"rows")
        )
    )

    assert response == {
        "imported": 5,
        "skipped": 1,
        "errors": [],
        "rows_read": 6,
        "import_ref": "ref-1",
        "matched_white_refuels": 2,
        "unresolved": [unresolved_fields],
    }
    assert captured == {"db": db, "current_user": USER, "file_bytes": b"rows"}


def test_resolve_fleet_transactions_maps_body_and_result(monkeypatch) -> None:
    captured: dict[str, Any] = {}
    vehicle_id = uuid.uuid4()

    def fake_resolve(*, db, current_user, resolutions):
        captured.update(db=db, current_user=current_user, resolutions=resolutions)
        return SimpleNamespace(imported=1, skipped=2, errors=["e"])

    monkeypatch.setattr(import_reports, "resolve_fleet_transactions", fake_resolve)
    db = object()
    body = [
        import_reports.ResolvedTransactionIn(
            vehicle_id=str(vehicle_id),
            fueled_at_iso="2026-01-02T08:00:00",
            liters="40.5",
            total_cost="70.10",
            odometer_km="1200",
            card_code="CARD-SYN-1",
            station_name="Stazione Sintetica",
            notes_extra="nota",
            unresolved_id="u-1",
        )
    ]

    response = import_reports.resolve_fleet_transactions_endpoint(
        body=body, current_user=USER, db=db
    )

    assert response == {"imported": 1, "skipped": 2, "errors": ["e"]}
    assert captured["db"] is db
    assert captured["current_user"] is USER
    assert captured["resolutions"] == [
        import_reports.ResolvedTransaction(
            vehicle_id=vehicle_id,
            fueled_at_iso="2026-01-02T08:00:00",
            liters="40.5",
            total_cost="70.10",
            odometer_km="1200",
            card_code="CARD-SYN-1",
            station_name="Stazione Sintetica",
            notes_extra="nota",
            unresolved_id="u-1",
        )
    ]


def test_unresolved_anomalies_queries_and_payload() -> None:
    db = _AnomaliesDb(
        [
            [
                (
                    "id-1",
                    "CARD-A",
                    "AA000AA",
                    "Op Uno",
                    "2026-01-02T08:00:00",
                    Decimal("210.5"),
                    Decimal("350.25"),
                    "St A",
                ),
                ("id-2", "CARD-B", None, None, "2026-01-03T09:00:00", None, None, None),
            ],
            [
                ("CARD-A", date(2026, 1, 2), 4, Decimal("120.75"), "Op Uno"),
                ("CARD-C", date(2026, 1, 5), 3, None, None),
            ],
            [
                ("Op Uno", 5, Decimal("300.5"), Decimal("500.25")),
                (None, 2, None, None),
            ],
            [
                ("CARD-D", 6, Decimal("80.5")),
                ("CARD-E", 1, None),
            ],
        ]
    )

    response = import_reports.unresolved_anomalies(
        current_user=USER, db=db, liters_threshold=200.0, same_day_min=4
    )

    assert response == {
        "high_volume": [
            {
                "id": "id-1",
                "card_code": "CARD-A",
                "targa": "AA000AA",
                "operator_name": "Op Uno",
                "fueled_at_iso": "2026-01-02T08:00:00",
                "liters": 210.5,
                "total_cost": 350.25,
                "station_name": "St A",
            },
            {
                "id": "id-2",
                "card_code": "CARD-B",
                "targa": None,
                "operator_name": None,
                "fueled_at_iso": "2026-01-03T09:00:00",
                "liters": 0.0,
                "total_cost": 0.0,
                "station_name": None,
            },
        ],
        "same_day_multiple": [
            {
                "card_code": "CARD-A",
                "day": "2026-01-02",
                "count": 4,
                "tot_liters": 120.75,
                "operator_name": "Op Uno",
            },
            {
                "card_code": "CARD-C",
                "day": "2026-01-05",
                "count": 3,
                "tot_liters": 0.0,
                "operator_name": None,
            },
        ],
        "top_operators": [
            {"operator_name": "Op Uno", "count": 5, "tot_liters": 300.5, "tot_cost": 500.25},
            {"operator_name": "Non identificato", "count": 2, "tot_liters": 0.0, "tot_cost": 0.0},
        ],
        "no_operator_cards": [
            {"card_code": "CARD-D", "count": 6, "tot_liters": 80.5},
            {"card_code": "CARD-E", "count": 1, "tot_liters": 0.0},
        ],
        "thresholds": {"liters_threshold": 200.0, "same_day_min": 4},
    }
    for value in (
        response["high_volume"][1]["liters"],
        response["same_day_multiple"][1]["tot_liters"],
        response["no_operator_cards"][1]["tot_liters"],
    ):
        assert type(value) is float

    sql = [" ".join(statement.split()) for statement, _ in db.calls]
    params = [p for _, p in db.calls]
    assert params == [{"threshold": 200.0}, {"min_count": 4}, None, None]
    assert (
        "WHERE status = 'pending' AND liters::numeric > :threshold ORDER BY liters::numeric DESC LIMIT 50"
        in sql[0]
    )
    assert (
        "GROUP BY card_code, fueled_at_iso::date HAVING COUNT(*) >= :min_count ORDER BY n DESC LIMIT 30"
        in sql[1]
    )
    assert "GROUP BY operator_name ORDER BY SUM(liters::numeric) DESC LIMIT 15" in sql[2]
    assert (
        "operator_name IS NULL AND liters::numeric > 0 GROUP BY card_code ORDER BY n DESC LIMIT 15"
        in sql[3]
    )


def test_unresolved_anomalies_defaults_and_empty_results() -> None:
    db = _AnomaliesDb([[], [], [], []])

    response = import_reports.unresolved_anomalies(current_user=USER, db=db)

    assert response == {
        "high_volume": [],
        "same_day_multiple": [],
        "top_operators": [],
        "no_operator_cards": [],
        "thresholds": {"liters_threshold": 150.0, "same_day_min": 3},
    }
    assert [p for _, p in db.calls] == [{"threshold": 150.0}, {"min_count": 3}, None, None]


@pytest.mark.parametrize(("ok", "expected_status"), [(True, None), (False, 404)])
def test_skip_unresolved_transaction(monkeypatch, ok: bool, expected_status: int | None) -> None:
    captured: dict[str, Any] = {}

    def fake_skip(*, db, current_user, unresolved_id):
        captured.update(db=db, current_user=current_user, unresolved_id=unresolved_id)
        return ok

    monkeypatch.setattr(import_reports, "skip_unresolved_transaction", fake_skip)
    db = object()
    if expected_status is None:
        assert import_reports.skip_unresolved_transaction_endpoint(
            "u-9", current_user=USER, db=db
        ) == {"ok": True}
    else:
        with pytest.raises(HTTPException) as exc_info:
            import_reports.skip_unresolved_transaction_endpoint("u-9", current_user=USER, db=db)
        assert exc_info.value.status_code == expected_status
        assert exc_info.value.detail == "Riga non trovata"
    assert captured == {"db": db, "current_user": USER, "unresolved_id": "u-9"}


class _ListDb:
    def __init__(self, scalar_values: list[Any], items: list[Any]) -> None:
        self._scalar_values = list(scalar_values)
        self._items = items
        self.scalar_statements: list[str] = []
        self.list_statement: str | None = None

    def scalar(self, statement: Any) -> Any:
        self.scalar_statements.append(str(statement))
        return self._scalar_values.pop(0)

    def scalars(self, statement: Any) -> SimpleNamespace:
        self.list_statement = str(statement.compile(compile_kwargs={"literal_binds": True}))
        return SimpleNamespace(all=lambda: self._items)


def _item(**overrides: Any) -> SimpleNamespace:
    base = {
        "id": uuid.UUID("00000000-0000-0000-0000-000000000001"),
        "import_ref": "ref-1",
        "status": "pending",
        "row_index": 3,
        "reason_type": "no_vehicle",
        "reason_detail": "dettaglio",
        "targa": "AA000AA",
        "identificativo": "ID-1",
        "fueled_at_iso": "2026-01-02T08:00:00",
        "liters": "40.5",
        "total_cost": "70.1",
        "odometer_km": "1200",
        "operator_name": "Op Uno",
        "wc_operator_id": None,
        "card_code": "CARD-A",
        "station_name": "St A",
        "notes_extra": None,
        "resolved_vehicle_id": None,
        "resolved_at": None,
        "created_at": datetime(2026, 1, 3, 10, 0, 0),
    }
    base.update(overrides)
    return SimpleNamespace(**base)


def test_list_unresolved_transactions_filters_and_paginates() -> None:
    resolved_vehicle = uuid.UUID("00000000-0000-0000-0000-0000000000aa")
    items = [
        _item(),
        _item(resolved_vehicle_id=resolved_vehicle, resolved_at=datetime(2026, 1, 4, 11, 0, 0)),
    ]
    db = _ListDb(["first", 101], items)

    response = import_reports.list_unresolved_transactions(
        current_user=USER, db=db, status_filter="resolved", page=3, page_size=20
    )

    assert response["total"] == 101
    assert response["page"] == 3
    assert response["page_size"] == 20
    assert response["total_pages"] == 6
    assert response["items"][0] == {
        "id": "00000000-0000-0000-0000-000000000001",
        "import_ref": "ref-1",
        "status": "pending",
        "row_index": 3,
        "reason_type": "no_vehicle",
        "reason_detail": "dettaglio",
        "targa": "AA000AA",
        "identificativo": "ID-1",
        "fueled_at_iso": "2026-01-02T08:00:00",
        "liters": "40.5",
        "total_cost": "70.1",
        "odometer_km": "1200",
        "operator_name": "Op Uno",
        "wc_operator_id": None,
        "card_code": "CARD-A",
        "station_name": "St A",
        "notes_extra": None,
        "resolved_vehicle_id": None,
        "resolved_at": None,
        "created_at": "2026-01-03T10:00:00",
    }
    assert response["items"][1]["resolved_vehicle_id"] == str(resolved_vehicle)
    assert response["items"][1]["resolved_at"] == "2026-01-04T11:00:00"
    assert all("WHERE" in s for s in db.scalar_statements)
    assert "status = 'resolved'" in db.list_statement
    assert "ORDER BY fleet_unresolved_transaction.created_at DESC" in db.list_statement
    assert "LIMIT 20 OFFSET 40" in db.list_statement


def test_list_unresolved_transactions_all_statuses_and_empty_total() -> None:
    db = _ListDb([None, None], [])

    response = import_reports.list_unresolved_transactions(
        current_user=USER, db=db, status_filter="all"
    )

    assert response == {"total": 0, "page": 1, "page_size": 50, "total_pages": 1, "items": []}
    assert "IS NOT NULL" in db.scalar_statements[0]
    assert "WHERE" not in db.scalar_statements[1]
    assert "WHERE" not in db.list_statement
    assert "LIMIT 50 OFFSET 0" in db.list_statement
