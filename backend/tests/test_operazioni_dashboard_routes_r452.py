"""Characterization of the Operazioni dashboard and storage routes (R452)."""

import datetime as datetime_module
import uuid
from collections.abc import Generator
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base, get_db
from app.core.security import hash_password
from app.main import app
from app.models.application_user import ApplicationUser, ApplicationUserRole
from app.modules.operazioni.models.activities import ActivityCatalog, OperatorActivity
from app.modules.operazioni.models.attachments import (
    Attachment,
    StorageQuotaAlert,
    StorageQuotaMetric,
)
from app.modules.operazioni.models.reports import (
    FieldReport,
    FieldReportCategory,
    FieldReportSeverity,
    InternalCase,
)
from app.modules.operazioni.models.vehicles import Vehicle

engine = create_engine(
    "sqlite://",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)
client = TestClient(app)

FIXED_TODAY = date(2026, 10, 21)
SUMMARY_TABLES = (
    "FROM vehicle",
    "FROM operator_activity",
    "FROM internal_case",
    "FROM storage_quota_metric",
)
EXPECTED_SUMMARY_SQL = [
    ("SELECT count(vehicle.id) AS count_1 \nFROM vehicle \nWHERE vehicle.is_active = 1", ()),
    (
        "SELECT count(vehicle.id) AS count_1 \nFROM vehicle \n"
        "WHERE vehicle.current_status = ? AND vehicle.is_active = 1",
        ("available",),
    ),
    (
        "SELECT count(vehicle.id) AS count_1 \nFROM vehicle \n"
        "WHERE vehicle.current_status = ? AND vehicle.is_active = 1",
        ("in_use",),
    ),
    (
        "SELECT count(vehicle.id) AS count_1 \nFROM vehicle \n"
        "WHERE vehicle.current_status = ? AND vehicle.is_active = 1",
        ("maintenance",),
    ),
    (
        "SELECT count(operator_activity.id) AS count_1 \nFROM operator_activity \n"
        "WHERE operator_activity.started_at >= ?",
        ("2026-10-21 00:00:00.000000",),
    ),
    (
        "SELECT count(operator_activity.id) AS count_1 \nFROM operator_activity \n"
        "WHERE operator_activity.status = ?",
        ("in_progress",),
    ),
    (
        "SELECT count(operator_activity.id) AS count_1 \nFROM operator_activity \n"
        "WHERE operator_activity.status = ?",
        ("submitted",),
    ),
    (
        "SELECT count(internal_case.id) AS count_1 \nFROM internal_case \n"
        "WHERE internal_case.status IN (?, ?, ?)",
        ("open", "assigned", "in_progress"),
    ),
]


class _FixedDate(date):
    @classmethod
    def today(cls) -> date:
        return FIXED_TODAY


def _override_get_db() -> Generator[Session, None, None]:
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


@pytest.fixture(autouse=True)
def setup_database() -> Generator[None, None, None]:
    app.dependency_overrides[get_db] = _override_get_db
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)


@pytest.fixture
def fixed_today(monkeypatch: pytest.MonkeyPatch) -> None:
    # dashboard_summary imports `date` from the datetime module at call time.
    monkeypatch.setattr(datetime_module, "date", _FixedDate)


def _auth_headers() -> dict[str, str]:
    with TestingSessionLocal() as db:
        db.add(
            ApplicationUser(
                username="r452-admin",
                email="r452-admin@example.local",
                password_hash=hash_password("secret123"),
                role=ApplicationUserRole.ADMIN.value,
                is_active=True,
                module_operazioni=True,
            )
        )
        db.commit()
    response = client.post("/auth/login", json={"username": "r452-admin", "password": "secret123"})
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def _seed_summary_rows(db: Session) -> None:
    vehicle_rows = [
        ("available", True),
        ("available", True),
        ("in_use", True),
        ("maintenance", True),
        ("maintenance", True),
        ("maintenance", True),
        ("retired", True),
        ("available", False),
        ("in_use", False),
    ]
    for index, (vehicle_status, is_active) in enumerate(vehicle_rows):
        db.add(
            Vehicle(
                code=f"VH-R452-{index}",
                name=f"Mezzo {index}",
                vehicle_type="auto",
                current_status=vehicle_status,
                is_active=is_active,
            )
        )
    catalog = ActivityCatalog(code="R452-ACT", name="Attivita R452", category="test")
    db.add(catalog)
    db.flush()
    activity_rows = [
        (datetime(2026, 10, 21, 0, 0, 0), "in_progress"),
        (datetime(2026, 10, 21, 15, 30), "submitted"),
        (datetime(2026, 10, 22, 8, 0), "draft"),
        (datetime(2026, 10, 20, 23, 59, 59), "in_progress"),
        (datetime(2026, 10, 1, 8, 0), "submitted"),
        (datetime(2026, 9, 1, 8, 0), "submitted"),
        (datetime(2026, 9, 2, 8, 0), "approved"),
    ]
    for started_at, activity_status in activity_rows:
        db.add(
            OperatorActivity(
                activity_catalog_id=catalog.id,
                operator_user_id=1,
                started_at=started_at,
                status=activity_status,
            )
        )
    for index, case_status in enumerate(
        ["open", "assigned", "in_progress", "in_progress", "closed", "resolved"]
    ):
        db.add(
            InternalCase(
                case_number=f"CAS-R452-{index}",
                source_report_id=_seed_report(db).id,
                title=f"Pratica {index}",
                status=case_status,
            )
        )
    db.commit()


def _seed_report(db: Session, severity: FieldReportSeverity | None = None) -> FieldReport:
    category = FieldReportCategory(code=f"R452-CAT-{uuid.uuid4().hex[:6]}", name="Categoria")
    if severity is None:
        severity = FieldReportSeverity(
            code=f"R452-SEV-{uuid.uuid4().hex[:6]}", name="Media", rank_order=1
        )
        db.add(severity)
    db.add(category)
    db.flush()
    report = FieldReport(
        report_number=f"REP-R452-{uuid.uuid4().hex[:6]}",
        reporter_user_id=1,
        category_id=category.id,
        severity_id=severity.id,
        title="Segnalazione",
        description="Descrizione",
        status="submitted",
    )
    db.add(report)
    db.flush()
    return report


def _add_metric(db: Session, percentage: str, measured_at: datetime) -> StorageQuotaMetric:
    metric = StorageQuotaMetric(
        measured_at=measured_at,
        total_bytes_used=1000,
        quota_bytes=2000,
        percentage_used=Decimal(percentage),
    )
    db.add(metric)
    db.flush()
    return metric


def _add_attachment(db: Session, storage_path: str, *, is_deleted: bool = False) -> Attachment:
    attachment = Attachment(
        storage_path=storage_path,
        original_filename="nota.txt",
        mime_type="text/plain",
        extension="txt",
        attachment_type="note",
        file_size_bytes=12,
        source_context="operator_activity",
        is_deleted=is_deleted,
        created_at=datetime(2026, 10, 21, 9, 0),
    )
    db.add(attachment)
    db.commit()
    db.refresh(attachment)
    return attachment


@pytest.mark.usefixtures("fixed_today")
def test_dashboard_summary_counts_seeded_rows() -> None:
    with TestingSessionLocal() as db:
        _seed_summary_rows(db)
        _add_metric(db, "42.50", datetime(2026, 10, 21, 7, 0))
        db.commit()

    response = client.get("/operazioni/dashboard/summary", headers=_auth_headers())

    assert response.status_code == 200
    payload = response.json()
    assert payload == {
        "vehicles": {"total": 7, "available": 2, "in_use": 1, "maintenance": 3},
        "activities": {"today_total": 3, "in_progress": 2, "submitted": 3},
        "cases": {"open": 4},
        "storage": {"percentage_used": 42.5, "alert_level": "none"},
    }
    assert list(payload) == ["vehicles", "activities", "cases", "storage"]
    assert list(payload["vehicles"]) == ["total", "available", "in_use", "maintenance"]
    assert list(payload["activities"]) == ["today_total", "in_progress", "submitted"]
    assert list(payload["storage"]) == ["percentage_used", "alert_level"]
    assert type(payload["storage"]["percentage_used"]) is float


@pytest.mark.usefixtures("fixed_today")
def test_dashboard_summary_empty_tables_returns_integer_zeros() -> None:
    response = client.get("/operazioni/dashboard/summary", headers=_auth_headers())

    assert response.status_code == 200
    payload = response.json()
    assert payload == {
        "vehicles": {"total": 0, "available": 0, "in_use": 0, "maintenance": 0},
        "activities": {"today_total": 0, "in_progress": 0, "submitted": 0},
        "cases": {"open": 0},
        "storage": {"percentage_used": 0, "alert_level": "none"},
    }
    counts = [
        *payload["vehicles"].values(),
        *payload["activities"].values(),
        payload["cases"]["open"],
    ]
    assert all(type(value) is int for value in counts)
    assert type(payload["storage"]["percentage_used"]) is int


def test_dashboard_summary_direct_call_returns_python_ints() -> None:
    from app.modules.operazioni.routes.dashboard import dashboard_summary

    with TestingSessionLocal() as db:
        payload = dashboard_summary(current_user=ApplicationUser(), db=db)

    counts = [
        *payload["vehicles"].values(),
        *payload["activities"].values(),
        payload["cases"]["open"],
    ]
    assert counts == [0] * 8
    assert all(type(value) is int for value in counts)
    assert payload["storage"] == {"percentage_used": 0, "alert_level": "none"}


@pytest.mark.parametrize(
    ("percentage", "expected_pct", "expected_level"),
    [
        ("69.99", 69.99, "none"),
        ("70.00", 70.0, "warning_70"),
        ("84.99", 84.99, "warning_70"),
        ("85.00", 85.0, "warning_85"),
        ("94.99", 94.99, "warning_85"),
        ("95.00", 95.0, "critical_95"),
        ("100.00", 100.0, "critical_95"),
    ],
)
@pytest.mark.usefixtures("fixed_today")
def test_dashboard_summary_storage_alert_levels(
    percentage: str, expected_pct: float, expected_level: str
) -> None:
    with TestingSessionLocal() as db:
        _add_metric(db, "10.00", datetime(2026, 10, 20, 7, 0))
        _add_metric(db, percentage, datetime(2026, 10, 21, 7, 0))
        db.commit()

    response = client.get("/operazioni/dashboard/summary", headers=_auth_headers())

    assert response.status_code == 200
    assert response.json()["storage"] == {
        "percentage_used": expected_pct,
        "alert_level": expected_level,
    }


@pytest.mark.usefixtures("fixed_today")
def test_dashboard_summary_issues_queries_in_order() -> None:
    headers = _auth_headers()
    captured: list[tuple[str, tuple]] = []

    def _capture(conn, cursor, statement, parameters, context, executemany) -> None:
        if any(table in statement for table in SUMMARY_TABLES):
            captured.append((statement, tuple(parameters)))

    event.listen(engine, "before_cursor_execute", _capture)
    try:
        response = client.get("/operazioni/dashboard/summary", headers=headers)
    finally:
        event.remove(engine, "before_cursor_execute", _capture)

    assert response.status_code == 200
    assert captured[:-1] == EXPECTED_SUMMARY_SQL
    metric_statement, metric_params = captured[-1]
    assert (
        "FROM storage_quota_metric ORDER BY storage_quota_metric.measured_at DESC"
        in metric_statement
    )
    assert metric_params == (1, 0)
    assert len(captured) == 9


def test_dashboard_summary_requires_authentication() -> None:
    response = client.get("/operazioni/dashboard/summary")

    assert response.status_code == 401


def test_pending_approvals_lists_submitted_and_under_review_newest_first() -> None:
    with TestingSessionLocal() as db:
        catalog = ActivityCatalog(code="R452-PEND", name="Pending", category="test")
        db.add(catalog)
        db.flush()
        rows = [
            ("submitted", datetime(2026, 10, 20, 9, 0), 11),
            ("under_review", datetime(2026, 10, 21, 9, 0), 12),
            ("approved", datetime(2026, 10, 22, 9, 0), 13),
            ("in_progress", None, 14),
        ]
        ids = {}
        for activity_status, submitted_at, operator_id in rows:
            activity = OperatorActivity(
                activity_catalog_id=catalog.id,
                operator_user_id=operator_id,
                started_at=datetime(2026, 10, 1, 8, 0),
                status=activity_status,
                submitted_at=submitted_at,
            )
            db.add(activity)
            db.flush()
            ids[operator_id] = str(activity.id)
        db.commit()

    response = client.get("/operazioni/dashboard/pending-approvals", headers=_auth_headers())

    assert response.status_code == 200
    assert response.json() == [
        {
            "id": ids[12],
            "status": "under_review",
            "submitted_at": "2026-10-21T09:00:00",
            "operator_user_id": 12,
        },
        {
            "id": ids[11],
            "status": "submitted",
            "submitted_at": "2026-10-20T09:00:00",
            "operator_user_id": 11,
        },
    ]


def test_open_critical_cases_orders_by_severity_rank() -> None:
    with TestingSessionLocal() as db:
        low = FieldReportSeverity(code="R452-LOW", name="Bassa", rank_order=1)
        high = FieldReportSeverity(code="R452-HIGH", name="Alta", rank_order=9)
        db.add_all([low, high])
        db.flush()
        cases = [
            ("CAS-LOW", "open", low.id),
            ("CAS-HIGH", "assigned", high.id),
            ("CAS-CLOSED", "closed", high.id),
            ("CAS-NOSEV", "open", None),
        ]
        ids = {}
        for case_number, case_status, severity_id in cases:
            case = InternalCase(
                case_number=case_number,
                source_report_id=_seed_report(db, severity=low).id,
                title=f"Titolo {case_number}",
                status=case_status,
                severity_id=severity_id,
            )
            db.add(case)
            db.flush()
            ids[case_number] = str(case.id)
        db.commit()

    response = client.get("/operazioni/dashboard/open-critical-cases", headers=_auth_headers())

    assert response.status_code == 200
    assert response.json() == [
        {
            "id": ids["CAS-HIGH"],
            "case_number": "CAS-HIGH",
            "status": "assigned",
            "title": "Titolo CAS-HIGH",
        },
        {
            "id": ids["CAS-LOW"],
            "case_number": "CAS-LOW",
            "status": "open",
            "title": "Titolo CAS-LOW",
        },
    ]


def test_latest_storage_metric_creates_metric_when_missing() -> None:
    response = client.get("/operazioni/storage/metrics/latest", headers=_auth_headers())

    assert response.status_code == 200
    payload = response.json()
    assert payload["total_bytes_used"] == 0
    assert payload["quota_bytes"] == 50 * 1024 * 1024 * 1024
    assert payload["percentage_used"] == 0.0
    assert payload["active_alerts"] == []
    assert payload["measured_at"]
    with TestingSessionLocal() as db:
        assert db.query(StorageQuotaMetric).count() == 1


def test_latest_storage_metric_returns_existing_metric_and_alerts() -> None:
    with TestingSessionLocal() as db:
        metric = _add_metric(db, "88.00", datetime(2026, 10, 21, 7, 0))
        db.add_all(
            [
                StorageQuotaAlert(
                    alert_level="warning_70",
                    threshold_percentage=Decimal("70.00"),
                    triggered_at=datetime(2026, 10, 20, 7, 0),
                    metric_id=metric.id,
                ),
                StorageQuotaAlert(
                    alert_level="warning_85",
                    threshold_percentage=Decimal("85.00"),
                    triggered_at=datetime(2026, 10, 21, 7, 0),
                    metric_id=metric.id,
                ),
                StorageQuotaAlert(
                    alert_level="critical_95",
                    threshold_percentage=Decimal("95.00"),
                    triggered_at=datetime(2026, 10, 19, 7, 0),
                    resolved_at=datetime(2026, 10, 19, 8, 0),
                    metric_id=metric.id,
                ),
            ]
        )
        db.commit()
    headers = _auth_headers()

    latest = client.get("/operazioni/storage/metrics/latest", headers=headers)
    alerts = client.get("/operazioni/storage/alerts", headers=headers)

    assert latest.status_code == 200
    assert latest.json() == {
        "measured_at": "2026-10-21T07:00:00",
        "total_bytes_used": 1000,
        "quota_bytes": 2000,
        "percentage_used": 88.0,
        "active_alerts": [
            {"level": "warning_85", "threshold": 85.0},
            {"level": "warning_70", "threshold": 70.0},
        ],
    }
    assert alerts.status_code == 200
    alert_payload = alerts.json()
    assert [(item["level"], item["threshold"], item["triggered_at"]) for item in alert_payload] == [
        ("warning_85", 85.0, "2026-10-21T07:00:00"),
        ("warning_70", 70.0, "2026-10-20T07:00:00"),
    ]
    assert all(uuid.UUID(item["id"]) for item in alert_payload)


def test_recalculate_storage_persists_new_metric(tmp_path: Path) -> None:
    with TestingSessionLocal() as db:
        _add_attachment(db, str(tmp_path / "a.txt"))

    response = client.post("/operazioni/storage/recalculate", headers=_auth_headers())

    assert response.status_code == 200
    payload = response.json()
    assert list(payload) == ["measured_at", "total_bytes_used", "percentage_used"]
    assert payload["total_bytes_used"] == 12
    assert payload["percentage_used"] == 0.0
    with TestingSessionLocal() as db:
        assert db.query(StorageQuotaMetric).count() == 1


def test_get_attachment_returns_metadata_and_404s(tmp_path: Path) -> None:
    with TestingSessionLocal() as db:
        live = _add_attachment(db, str(tmp_path / "live.txt"))
        deleted = _add_attachment(db, str(tmp_path / "deleted.txt"), is_deleted=True)
        live_id, deleted_id = live.id, deleted.id
    headers = _auth_headers()

    ok = client.get(f"/operazioni/attachments/{live_id}", headers=headers)
    gone = client.get(f"/operazioni/attachments/{deleted_id}", headers=headers)
    missing = client.get(f"/operazioni/attachments/{uuid.uuid4()}", headers=headers)

    assert ok.status_code == 200
    assert ok.json() == {
        "id": str(live_id),
        "original_filename": "nota.txt",
        "mime_type": "text/plain",
        "attachment_type": "note",
        "file_size_bytes": 12,
        "created_at": "2026-10-21T09:00:00",
    }
    for response in (gone, missing):
        assert response.status_code == 404
        assert response.json() == {"detail": "Attachment not found"}


def test_download_attachment_serves_file_or_404s(tmp_path: Path) -> None:
    folder = tmp_path / "folder"
    folder.mkdir()
    (tmp_path / "live.txt").write_text("contenuto r452", encoding="utf-8")
    with TestingSessionLocal() as db:
        live_id = _add_attachment(db, str(tmp_path / "live.txt")).id
        deleted = _add_attachment(db, str(tmp_path / "deleted.txt"), is_deleted=True)
        no_file = _add_attachment(db, str(tmp_path / "absent.txt"))
        directory = _add_attachment(db, str(folder))
        ids = (deleted.id, no_file.id, directory.id)
    headers = _auth_headers()

    served = client.get(f"/operazioni/attachments/{live_id}/download", headers=headers)
    responses = [
        client.get(f"/operazioni/attachments/{item}/download", headers=headers) for item in ids
    ]

    assert served.status_code == 200
    assert served.text == "contenuto r452"
    assert served.headers["content-type"].startswith("text/plain")
    assert 'filename="nota.txt"' in served.headers["content-disposition"]

    assert [(r.status_code, r.json()["detail"]) for r in responses] == [
        (404, "Attachment not found"),
        (404, "Attachment file not found"),
        (404, "Attachment file not found"),
    ]


def test_delete_attachment_soft_deletes_and_404s_when_missing(tmp_path: Path) -> None:
    with TestingSessionLocal() as db:
        attachment_id = _add_attachment(db, str(tmp_path / "x.txt")).id
    headers = _auth_headers()

    deleted = client.delete(f"/operazioni/attachments/{attachment_id}", headers=headers)
    missing = client.delete(f"/operazioni/attachments/{uuid.uuid4()}", headers=headers)

    assert deleted.status_code == 200
    assert deleted.json() == {"id": str(attachment_id), "is_deleted": True}
    with TestingSessionLocal() as db:
        stored = db.get(Attachment, attachment_id)
        assert stored.is_deleted is True
        assert stored.deleted_at is not None
    assert missing.status_code == 404
    assert missing.json() == {"detail": "Attachment not found"}
