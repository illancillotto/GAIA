"""Characterization tests for the catasto meter readings router (T580).

They mount only ``app.modules.catasto.routes.meter_readings`` on a synthetic in-memory
SQLite database and replace the import/manual/mapping services with fakes, so every
branch of the route module is pinned without real files, services or data.
"""

from __future__ import annotations

from collections.abc import Iterator
from datetime import UTC, datetime
from types import SimpleNamespace
from typing import Any
from uuid import UUID

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.deps import require_active_user
from app.core.database import get_db
from app.models.application_user import ApplicationUser
from app.models.catasto_phase1 import (
    CatDeliveryPoint,
    CatMeterReading,
    CatMeterReadingDeliveryPointMapping,
    CatMeterReadingImport,
    CatMeterReadingManualAudit,
)
from app.modules.catasto.routes import meter_readings as routes
from app.modules.catasto.services.meter_reading_parser import MeterReadingsParseError
from app.modules.catasto.services.meter_reading_validation import ValidationMessage
from app.modules.utenze.models import AnagraficaCompany, AnagraficaPerson, AnagraficaSubject

BASE = "/catasto/meter-readings"
D1 = UUID("00000000-0000-0000-0000-0000000000d1")
D2 = UUID("00000000-0000-0000-0000-0000000000d2")
SUBJECT_PERSON = UUID("00000000-0000-0000-0000-0000000000a1")
SUBJECT_COMPANY = UUID("00000000-0000-0000-0000-0000000000a2")
R1 = UUID("00000000-0000-0000-0000-000000000101")
R2 = UUID("00000000-0000-0000-0000-000000000102")
R3 = UUID("00000000-0000-0000-0000-000000000103")
R4 = UUID("00000000-0000-0000-0000-000000000104")
IMPORT_OLD = UUID("00000000-0000-0000-0000-000000000201")
IMPORT_NEW = UUID("00000000-0000-0000-0000-000000000202")
DP_ACTIVE = UUID("00000000-0000-0000-0000-000000000301")
DP_INACTIVE = UUID("00000000-0000-0000-0000-000000000302")
MISSING = UUID("00000000-0000-0000-0000-000000000999")
ALL_POINTS = ["PC-001", "PC-002", "PC-003", "PC-004"]


@pytest.fixture
def session_factory() -> Iterator[sessionmaker[Session]]:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    tables = [
        ApplicationUser.__table__,
        AnagraficaSubject.__table__,
        AnagraficaPerson.__table__,
        AnagraficaCompany.__table__,
        CatDeliveryPoint.__table__,
        CatMeterReadingImport.__table__,
        CatMeterReading.__table__,
        CatMeterReadingManualAudit.__table__,
        CatMeterReadingDeliveryPointMapping.__table__,
    ]
    ApplicationUser.metadata.create_all(engine, tables=tables)
    factory = sessionmaker(bind=engine, autoflush=False)
    with factory() as db:
        _seed(db)
        db.commit()
    try:
        yield factory
    finally:
        engine.dispose()


@pytest.fixture
def client(session_factory: sessionmaker[Session]) -> TestClient:
    app = FastAPI()
    app.include_router(routes.router)

    def override_get_db() -> Iterator[Session]:
        with session_factory() as db:
            yield db

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[require_active_user] = lambda: ApplicationUser(
        id=1, username="admin", is_active=True
    )
    return TestClient(app)


def _seed(db: Session) -> None:
    db.add(
        ApplicationUser(
            id=1,
            username="admin",
            email="admin@example.local",
            password_hash="x",
            full_name="Admin Uno",
        )
    )
    db.add(AnagraficaSubject(id=SUBJECT_PERSON, source_name_raw="person"))
    db.add(AnagraficaSubject(id=SUBJECT_COMPANY, source_name_raw="company"))
    db.add(
        AnagraficaPerson(
            subject_id=SUBJECT_PERSON,
            cognome="Rossi",
            nome="Mario",
            codice_fiscale="RSSMRA80A01H501U",
        )
    )
    db.add(AnagraficaCompany(subject_id=SUBJECT_COMPANY, ragione_sociale="Acme", partita_iva="P1"))
    db.add_all(
        [
            CatMeterReading(
                id=R1,
                anno=2025,
                distretto_id=D1,
                punto_consegna="PC-001",
                matricola="M-1",
                codice_fiscale="rssmra80a01h501u",
                codice_fiscale_normalizzato="RSSMRA80A01H501U",
                subject_id=SUBJECT_PERSON,
                record_kind="meter_reading",
                validation_status="warning",
                validation_messages=[
                    {"level": "warning", "code": "BATTERIA_BASSA", "message": "Batteria bassa"},
                    "junk",
                ],
                intervento_da_eseguire="Sostituire",
                source="excel",
                manual_corrections={"note": "manuale"},
            ),
            CatMeterReading(
                id=R2,
                anno=2025,
                distretto_id=D1,
                punto_consegna="PC-002",
                subject_id=SUBJECT_COMPANY,
                record_kind="operator_activity",
                validation_status="valid",
                validation_messages={"not": "a list"},
                source="mobile",
                manual_corrections=["not", "a", "dict"],
            ),
            CatMeterReading(
                id=R3,
                anno=2025,
                distretto_id=D2,
                punto_consegna="PC-003",
                record_kind="dismissed_point",
                validation_status="error",
                intervento_da_eseguire="",
            ),
            CatMeterReading(
                id=R4,
                anno=2024,
                distretto_id=D2,
                punto_consegna="PC-004",
                validation_status="valid",
            ),
            CatMeterReadingManualAudit(
                meter_reading_id=R1,
                changed_by=1,
                change_note="prima",
                changed_at=datetime(2025, 1, 1, tzinfo=UTC),
                previous_values={"note": None},
                new_values={"note": "a"},
            ),
            CatMeterReadingManualAudit(
                meter_reading_id=R1,
                changed_by=None,
                change_note="seconda",
                changed_at=datetime(2025, 2, 1, tzinfo=UTC),
            ),
            CatMeterReadingManualAudit(
                meter_reading_id=R2,
                changed_by=None,
                change_note="anonima",
                changed_at=datetime(2025, 3, 1, tzinfo=UTC),
            ),
            CatMeterReadingImport(
                id=IMPORT_OLD,
                anno=2024,
                filename_originale="old.xlsx",
                stato="completed",
                uploaded_at=datetime(2024, 5, 1, tzinfo=UTC),
            ),
            CatMeterReadingImport(
                id=IMPORT_NEW,
                anno=2025,
                filename_originale="new.xlsx",
                stato="completed",
                uploaded_at=datetime(2025, 5, 1, tzinfo=UTC),
            ),
            CatDeliveryPoint(
                id=DP_ACTIVE, distretto_code="10", punto_consegna_code="GIS-1", is_active=True
            ),
            CatDeliveryPoint(
                id=DP_INACTIVE, distretto_code="10", punto_consegna_code="GIS-2", is_active=False
            ),
        ]
    )


def _upload() -> dict[str, Any]:
    return {"file": ("letture.xlsx", b"synthetic-bytes", "application/octet-stream")}


def _raise(exc: Exception):
    def fake(*_args: Any, **_kwargs: Any) -> Any:
        raise exc

    return fake


# --- list filters ------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("query", "expected_points"),
    [
        ("", ALL_POINTS),
        ("?anno=2024", ["PC-004"]),
        (f"?distretto_id={D2}", ["PC-003", "PC-004"]),
        ("?codice_fiscale=%20rssmra%20", ["PC-001"]),
        ("?punto_consegna=%20002%20", ["PC-002"]),
        ("?matricola=%20m-1%20", ["PC-001"]),
        (f"?subject_id={SUBJECT_COMPANY}", ["PC-002"]),
        ("?has_warnings=true", ["PC-001"]),
        ("?has_warnings=false", ALL_POINTS),
        ("?intervento_da_eseguire=true", ["PC-001"]),
        ("?intervento_da_eseguire=false", ALL_POINTS),
        ("?source=mobile", ["PC-002"]),
        ("?record_tab=meter", ["PC-001"]),
        ("?record_tab=other", ["PC-002", "PC-003", "PC-004"]),
        ("?operational_filter=all", ALL_POINTS),
        ("?operational_filter=unlinked", ["PC-003", "PC-004"]),
        ("?operational_filter=activities", ["PC-002"]),
        ("?operational_filter=dismissed", ["PC-003"]),
        ("?operational_filter=lowBattery", ["PC-001"]),
        ("?validation_filter=all", ALL_POINTS),
        ("?validation_filter=valid", ["PC-002", "PC-004"]),
        ("?validation_filter=error", ["PC-003"]),
    ],
)
def test_list_meter_readings_filters(
    client: TestClient, query: str, expected_points: list[str]
) -> None:
    response = client.get(f"{BASE}{query}")

    assert response.status_code == 200
    body = response.json()
    assert [item["punto_consegna"] for item in body["items"]] == expected_points
    assert body["total"] == len(expected_points)


def test_list_meter_readings_counts_pagination_and_serialization(client: TestClient) -> None:
    response = client.get(f"{BASE}?page=1&page_size=3")

    assert response.status_code == 200
    body = response.json()
    assert body["record_tab_counts"] == {"meter": 1, "other": 3}
    assert body["operational_counts"] == {
        "all": 4,
        "unlinked": 2,
        "activities": 1,
        "dismissed": 1,
        "lowBattery": 1,
    }
    assert body["validation_counts"] == {"all": 4, "valid": 2, "warning": 1, "error": 1}
    assert (body["total"], body["page"], body["page_size"]) == (4, 1, 3)
    first, second, third = body["items"]
    assert first["subject_display_name"] == "Rossi Mario"
    assert first["validation_messages"] == [
        {"level": "warning", "code": "BATTERIA_BASSA", "message": "Batteria bassa", "field": None}
    ]
    assert first["manual_corrections"] == {"note": "manuale"}
    assert first["manual_audits"] == []
    assert second["subject_display_name"] == "Acme"
    assert second["validation_messages"] == []
    assert second["manual_corrections"] is None
    assert third["subject_display_name"] is None

    page_two = client.get(f"{BASE}?page=2&page_size=3").json()
    assert [item["punto_consegna"] for item in page_two["items"]] == ["PC-004"]
    assert page_two["total"] == 4


def test_list_meter_readings_with_unknown_subject_preview(
    client: TestClient, session_factory: sessionmaker[Session]
) -> None:
    with session_factory() as db:
        db.get(CatMeterReading, R2).subject_id = MISSING
        db.commit()

    body = client.get(f"{BASE}?source=mobile").json()

    assert body["items"][0]["subject_id"] == str(MISSING)
    assert body["items"][0]["subject_display_name"] is None


# --- detail / by-subject -----------------------------------------------------------------------


@pytest.mark.parametrize(
    ("reading_id", "display_name", "audits"),
    [
        (R1, "Rossi Mario", [("seconda", None, None), ("prima", 1, "Admin Uno")]),
        (R2, "Acme", [("anonima", None, None)]),
        (R3, None, []),
    ],
)
def test_get_meter_reading_detail_includes_sorted_audits(
    client: TestClient,
    reading_id: UUID,
    display_name: str | None,
    audits: list[tuple[str, int | None, str | None]],
) -> None:
    response = client.get(f"{BASE}/{reading_id}")

    assert response.status_code == 200
    body = response.json()
    assert body["subject_display_name"] == display_name
    assert [
        (audit["change_note"], audit["changed_by"], audit["changed_by_display_name"])
        for audit in body["manual_audits"]
    ] == audits


def test_get_meter_reading_missing_returns_404(client: TestClient) -> None:
    response = client.get(f"{BASE}/{MISSING}")

    assert response.status_code == 404
    assert response.json() == {"detail": "Lettura contatore non trovata"}


@pytest.mark.parametrize(
    ("subject_id", "expected"),
    [
        (SUBJECT_PERSON, [("PC-001", "Rossi Mario")]),
        (SUBJECT_COMPANY, [("PC-002", "Acme")]),
        (MISSING, []),
    ],
)
def test_get_meter_readings_by_subject(
    client: TestClient, subject_id: UUID, expected: list[tuple[str, str]]
) -> None:
    response = client.get(f"{BASE}/by-subject/{subject_id}")

    assert response.status_code == 200
    assert [
        (item["punto_consegna"], item["subject_display_name"]) for item in response.json()
    ] == expected


# --- imports -----------------------------------------------------------------------------------


def test_list_and_get_meter_reading_imports(client: TestClient) -> None:
    listing = client.get(f"{BASE}/imports")
    detail = client.get(f"{BASE}/imports/{IMPORT_OLD}")
    missing = client.get(f"{BASE}/imports/{MISSING}")

    assert listing.status_code == 200
    assert [item["filename_originale"] for item in listing.json()] == ["new.xlsx", "old.xlsx"]
    assert detail.status_code == 200
    assert (detail.json()["id"], detail.json()["anno"]) == (str(IMPORT_OLD), 2024)
    assert missing.status_code == 404
    assert missing.json() == {"detail": "Import letture non trovato"}


@pytest.mark.parametrize(
    ("distretto", "expected_distretto"),
    [
        (
            SimpleNamespace(id=D1, num_distretto="10", nome_distretto="Distretto 10"),
            (str(D1), "10", "Distretto 10"),
        ),
        (None, (None, None, None)),
    ],
)
def test_validate_import_maps_prepared_rows(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
    distretto: Any,
    expected_distretto: tuple[Any, Any, Any],
) -> None:
    calls: list[dict[str, Any]] = []
    items = [
        SimpleNamespace(
            row_number=row,
            payload={
                "punto_consegna": f"PC-{row}",
                "codice_fiscale": "cf",
                "codice_fiscale_normalizzato": "CF",
            },
            subject_display_name=None,
            validation_status=state,
            validation_messages=[
                ValidationMessage(level="warning", code="W", message="m", field="f")
            ]
            if state == "warning"
            else [],
        )
        for row, state in [(2, "valid"), (3, "warning"), (4, "error"), (5, "valid")]
    ]

    def fake_prepare(db: Session, **kwargs: Any) -> SimpleNamespace:
        calls.append(kwargs)
        return SimpleNamespace(
            anno=2025, distretto=distretto, filename=kwargs["filename"], items=items
        )

    monkeypatch.setattr(routes, "prepare_meter_readings_import", fake_prepare)

    response = client.post(f"{BASE}/import/validate?anno=2025&distretto_id={D1}", files=_upload())

    assert response.status_code == 200
    body = response.json()
    assert calls == [
        {
            "file_bytes": b"synthetic-bytes",
            "filename": "letture.xlsx",
            "anno": 2025,
            "distretto_id": D1,
        }
    ]
    assert (
        body["distretto_id"],
        body["distretto_numero"],
        body["distretto_nome"],
    ) == expected_distretto
    assert (
        body["totale_righe"],
        body["righe_valide"],
        body["righe_con_warning"],
        body["righe_con_errori"],
    ) == (4, 2, 1, 1)
    assert body["items"][1]["punto_consegna"] == "PC-3"
    assert body["items"][1]["validation_messages"] == [
        {"level": "warning", "code": "W", "message": "m", "field": "f"}
    ]
    assert body["items"][0]["subject_id"] is None


def test_validate_import_parse_error_returns_400(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(
        routes, "prepare_meter_readings_import", _raise(MeterReadingsParseError("file illeggibile"))
    )

    response = client.post(f"{BASE}/import/validate", files=_upload())

    assert response.status_code == 400
    assert response.json() == {"detail": "file illeggibile"}


@pytest.mark.parametrize(
    ("states", "expected_counts"),
    [
        ([], (0, 0, 0, 0)),
        (["valid", "valid", "valid"], (3, 3, 0, 0)),
        (["error", "warning", "error"], (3, 0, 1, 2)),
        (["skipped", "VALID", "", "valid"], (4, 1, 0, 0)),
        (["warning", "unknown", "error", "valid", "warning"], (5, 1, 2, 1)),
    ],
)
def test_validate_import_counts_rows_by_validation_status(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
    states: list[str],
    expected_counts: tuple[int, int, int, int],
) -> None:
    items = [
        SimpleNamespace(
            row_number=row,
            payload={},
            subject_display_name=None,
            validation_status=state,
            validation_messages=[],
        )
        for row, state in enumerate(states, start=2)
    ]
    prepared = SimpleNamespace(anno=2025, distretto=None, filename="letture.xlsx", items=items)
    monkeypatch.setattr(routes, "prepare_meter_readings_import", lambda db, **kwargs: prepared)

    response = client.post(f"{BASE}/import/validate", files=_upload())

    assert response.status_code == 200
    body = response.json()
    assert set(body) == {
        "anno",
        "distretto_id",
        "distretto_numero",
        "distretto_nome",
        "filename",
        "totale_righe",
        "righe_valide",
        "righe_con_warning",
        "righe_con_errori",
        "items",
    }
    counts = (
        body["totale_righe"],
        body["righe_valide"],
        body["righe_con_warning"],
        body["righe_con_errori"],
    )
    assert counts == expected_counts
    assert all(type(value) is int for value in counts)
    assert [item["validation_status"] for item in body["items"]] == states


@pytest.mark.parametrize(
    ("prepared_anno", "expected_anno"),
    [(None, 2024), (2026, 2026)],
)
def test_run_import_returns_import_summary(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
    prepared_anno: int | None,
    expected_anno: int,
) -> None:
    calls: list[dict[str, Any]] = []
    record = SimpleNamespace(
        id=IMPORT_NEW,
        anno=2024,
        distretto_id=D2,
        stato="completed",
        totale_righe=5,
        righe_importate=3,
        righe_con_warning=1,
        righe_scartate=1,
    )

    def fake_import(db: Session, **kwargs: Any) -> tuple[SimpleNamespace, SimpleNamespace]:
        calls.append(kwargs)
        return record, SimpleNamespace(anno=prepared_anno)

    monkeypatch.setattr(routes, "import_meter_readings", fake_import)

    response = client.post(f"{BASE}/import?mode=replace&distretto_id={D2}", files=_upload())

    assert response.status_code == 201
    assert calls == [
        {
            "file_bytes": b"synthetic-bytes",
            "filename": "letture.xlsx",
            "uploaded_by": 1,
            "mode": "replace",
            "anno": None,
            "distretto_id": D2,
        }
    ]
    assert response.json() == {
        "import_id": str(IMPORT_NEW),
        "anno": expected_anno,
        "distretto_id": str(D2),
        "stato": "completed",
        "totale_righe": 5,
        "righe_importate": 3,
        "righe_con_warning": 1,
        "righe_scartate": 1,
    }


@pytest.mark.parametrize(
    "error",
    [MeterReadingsParseError("intestazioni mancanti"), ValueError("anno obbligatorio")],
)
def test_run_import_errors_return_400(
    client: TestClient, monkeypatch: pytest.MonkeyPatch, error: Exception
) -> None:
    monkeypatch.setattr(routes, "import_meter_readings", _raise(error))

    response = client.post(f"{BASE}/import", files=_upload())

    assert response.status_code == 400
    assert response.json() == {"detail": str(error)}


# --- manual patch / validate ---------------------------------------------------------------------


@pytest.mark.parametrize(
    ("path", "service_name", "payload", "expected_kwargs"),
    [
        (
            "",
            "update_meter_reading_manual_corrections",
            {"note": "nuova"},
            {"payload": {"note": "nuova", "change_note": "ok"}},
        ),
        ("/validate", "validate_meter_reading_manually", {}, {"change_note": "ok"}),
    ],
)
def test_manual_routes_commit_and_return_audits(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
    session_factory: sessionmaker[Session],
    path: str,
    service_name: str,
    payload: dict[str, Any],
    expected_kwargs: dict[str, Any],
) -> None:
    calls: list[dict[str, Any]] = []

    def fake_service(db: Session, **kwargs: Any) -> str:
        calls.append(
            {**kwargs, "reading": kwargs["reading"].id, "current_user": kwargs["current_user"].id}
        )
        kwargs["reading"].note = "aggiornata"
        return "Nome manuale"

    monkeypatch.setattr(routes, service_name, fake_service)
    method = client.patch if path == "" else client.post

    response = method(f"{BASE}/{R3}{path}", json={**payload, "change_note": "ok"})

    assert response.status_code == 200
    body = response.json()
    assert (body["note"], body["subject_display_name"], body["manual_audits"]) == (
        "aggiornata",
        "Nome manuale",
        [],
    )
    assert (calls[0]["reading"], calls[0]["current_user"]) == (R3, 1)
    assert {key: calls[0][key] for key in expected_kwargs} == expected_kwargs
    with session_factory() as db:
        assert db.get(CatMeterReading, R3).note == "aggiornata"


@pytest.mark.parametrize(
    ("path", "service_name"),
    [
        ("", "update_meter_reading_manual_corrections"),
        ("/validate", "validate_meter_reading_manually"),
    ],
)
def test_manual_routes_value_error_rolls_back(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
    session_factory: sessionmaker[Session],
    path: str,
    service_name: str,
) -> None:
    def fake_service(db: Session, **kwargs: Any) -> str:
        kwargs["reading"].note = "da annullare"
        db.flush()
        raise ValueError("correzione non ammessa")

    monkeypatch.setattr(routes, service_name, fake_service)
    method = client.patch if path == "" else client.post

    response = method(f"{BASE}/{R3}{path}", json={})

    assert response.status_code == 400
    assert response.json() == {"detail": "correzione non ammessa"}
    with session_factory() as db:
        assert db.get(CatMeterReading, R3).note is None


@pytest.mark.parametrize(
    ("method", "path"),
    [("patch", ""), ("post", "/validate")],
)
def test_manual_routes_missing_reading_returns_404(
    client: TestClient, method: str, path: str
) -> None:
    response = getattr(client, method)(f"{BASE}/{MISSING}{path}", json={})

    assert response.status_code == 404
    assert response.json() == {"detail": "Lettura contatore non trovata"}


# --- delivery point mapping ----------------------------------------------------------------------


@pytest.mark.parametrize(
    ("reading_id", "delivery_point_id", "status_code", "detail"),
    [
        (MISSING, DP_ACTIVE, 404, "Lettura contatore non trovata"),
        (R1, MISSING, 404, "Punto GIS non trovato"),
        (R1, DP_INACTIVE, 400, "Il punto GIS selezionato non e attivo"),
    ],
)
def test_map_delivery_point_guard_errors(
    client: TestClient, reading_id: UUID, delivery_point_id: UUID, status_code: int, detail: str
) -> None:
    response = client.post(
        f"{BASE}/{reading_id}/delivery-point-mapping",
        json={"delivery_point_id": str(delivery_point_id)},
    )

    assert response.status_code == status_code
    assert response.json() == {"detail": detail}


def test_map_delivery_point_value_error_rolls_back(
    client: TestClient, monkeypatch: pytest.MonkeyPatch, session_factory: sessionmaker[Session]
) -> None:
    def fake_mapping(db: Session, **kwargs: Any) -> Any:
        db.add(
            CatMeterReadingDeliveryPointMapping(
                distretto_code="10", source_point_code="PC-001", delivery_point_id=DP_ACTIVE
            )
        )
        db.flush()
        raise ValueError("codice punto mancante")

    monkeypatch.setattr(routes, "create_mapping_from_reading", fake_mapping)

    response = client.post(
        f"{BASE}/{R1}/delivery-point-mapping", json={"delivery_point_id": str(DP_ACTIVE)}
    )

    assert response.status_code == 400
    assert response.json() == {"detail": "codice punto mancante"}
    with session_factory() as db:
        assert db.query(CatMeterReadingDeliveryPointMapping).count() == 0


def test_map_delivery_point_success_returns_mapping(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls: list[dict[str, Any]] = []

    def fake_mapping(
        db: Session, **kwargs: Any
    ) -> tuple[CatMeterReadingDeliveryPointMapping, dict[str, int]]:
        calls.append(
            {
                "reading": kwargs["reading"].id,
                "delivery_point": kwargs["delivery_point"].id,
                "user": kwargs["current_user"].id,
            }
        )
        mapping = CatMeterReadingDeliveryPointMapping(
            distretto_code="10",
            source_point_code="PC-001",
            delivery_point_id=DP_ACTIVE,
            change_note=kwargs["change_note"],
            created_by=1,
            updated_by=1,
        )
        db.add(mapping)
        db.flush()
        return mapping, {"linked": 2, "untouched": 1, "skipped": 7}

    monkeypatch.setattr(routes, "create_mapping_from_reading", fake_mapping)

    response = client.post(
        f"{BASE}/{R1}/delivery-point-mapping",
        json={"delivery_point_id": str(DP_ACTIVE), "change_note": "allineo"},
    )

    assert response.status_code == 200
    body = response.json()
    assert calls == [{"reading": R1, "delivery_point": DP_ACTIVE, "user": 1}]
    assert (body["distretto_code"], body["source_point_code"], body["delivery_point_id"]) == (
        "10",
        "PC-001",
        str(DP_ACTIVE),
    )
    assert (body["change_note"], body["created_by"], body["updated_by"]) == ("allineo", 1, 1)
    assert body["updated_readings_count"] == 3


# --- list counts across filter combinations (R910) ---------------------------------------------


@pytest.mark.parametrize(
    ("query", "record_tab_counts", "operational_counts", "validation_counts", "expected_points"),
    [
        (
            "?record_tab=other",
            {"meter": 1, "other": 3},
            {"all": 3, "unlinked": 2, "activities": 1, "dismissed": 1, "lowBattery": 0},
            {"all": 3, "valid": 2, "warning": 0, "error": 1},
            ["PC-002", "PC-003", "PC-004"],
        ),
        (
            "?record_tab=meter&operational_filter=lowBattery&validation_filter=warning",
            {"meter": 1, "other": 3},
            {"all": 1, "unlinked": 0, "activities": 0, "dismissed": 0, "lowBattery": 1},
            {"all": 1, "valid": 0, "warning": 1, "error": 0},
            ["PC-001"],
        ),
        (
            "?operational_filter=unlinked&validation_filter=valid",
            {"meter": 1, "other": 3},
            {"all": 4, "unlinked": 2, "activities": 1, "dismissed": 1, "lowBattery": 1},
            {"all": 2, "valid": 1, "warning": 0, "error": 1},
            ["PC-004"],
        ),
        (
            "?anno=2025&operational_filter=all&validation_filter=all",
            {"meter": 1, "other": 2},
            {"all": 3, "unlinked": 1, "activities": 1, "dismissed": 1, "lowBattery": 1},
            {"all": 3, "valid": 1, "warning": 1, "error": 1},
            ["PC-001", "PC-002", "PC-003"],
        ),
        (
            "?has_warnings=true&validation_filter=valid",
            {"meter": 1, "other": 0},
            {"all": 1, "unlinked": 0, "activities": 0, "dismissed": 0, "lowBattery": 1},
            {"all": 1, "valid": 0, "warning": 1, "error": 0},
            [],
        ),
    ],
)
def test_list_meter_readings_counts_follow_selected_filters(
    client: TestClient,
    query: str,
    record_tab_counts: dict[str, int],
    operational_counts: dict[str, int],
    validation_counts: dict[str, int],
    expected_points: list[str],
) -> None:
    body = client.get(f"{BASE}{query}").json()

    assert body["record_tab_counts"] == record_tab_counts
    assert body["operational_counts"] == operational_counts
    assert body["validation_counts"] == validation_counts
    assert [item["punto_consegna"] for item in body["items"]] == expected_points
    assert body["total"] == len(expected_points)


@pytest.mark.parametrize(
    "query",
    [
        "?record_tab=all",
        "?operational_filter=bogus",
        "?validation_filter=bogus",
        "?page=0",
        "?page_size=201",
    ],
)
def test_list_meter_readings_rejects_out_of_pattern_query(client: TestClient, query: str) -> None:
    assert client.get(f"{BASE}{query}").status_code == 422


@pytest.mark.parametrize(
    ("query", "filtered_statements"),
    [
        ("", 12),
        ("?record_tab=meter&operational_filter=dismissed&validation_filter=error", 12),
    ],
)
def test_list_meter_readings_statement_sequence(
    client: TestClient, session_factory: sessionmaker[Session], query: str, filtered_statements: int
) -> None:
    statements: list[str] = []
    engine = session_factory.kw["bind"]

    def record(_conn: Any, _cursor: Any, statement: str, *_args: Any) -> None:
        statements.append(statement)

    event.listen(engine, "before_cursor_execute", record)
    try:
        response = client.get(f"{BASE}{query}", params={"page": 2, "page_size": 1})
        assert response.status_code == 200
    finally:
        event.remove(engine, "before_cursor_execute", record)

    counts = [sql for sql in statements if sql.startswith("SELECT count(*)")]
    assert len(counts) == filtered_statements
    rows_sql = statements[len(counts)]
    assert rows_sql.endswith(
        "ORDER BY catasto_meter_readings.anno DESC, catasto_meter_readings.punto_consegna ASC\n"
        " LIMIT ? OFFSET ?"
    )
