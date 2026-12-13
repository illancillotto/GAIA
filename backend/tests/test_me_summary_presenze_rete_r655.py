"""Characterization of GET /me/summary presenze/rete aggregates and query order (slice R655)."""

from __future__ import annotations

import re
from collections.abc import Generator
from datetime import date
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import get_db
from app.core.security import hash_password
from app.db.base import Base
from app.main import app
from app.models.application_user import ApplicationUser, ApplicationUserRole
from app.modules.network.models import NetworkDevice
from app.modules.presenze.models import PresenzeCollaborator, PresenzeDailyRecord

engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)
client = TestClient(app)

JUNE = "period_start=2026-06-01&period_end=2026-06-30"
ZERO_PRESENZE: dict[str, Any] = {
    "presenze": {
        "ordinary_hours": 0.0,
        "extra_hours": 0.0,
        "absence_hours": 0.0,
        "worked_days": 0,
        "anomaly_days": 0,
        "km": 0.0,
    },
    "ordinary_minutes": 0,
    "extra_minutes": 0,
    "absence_minutes": 0,
    "worked_days": 0,
    "anomaly_days": 0,
    "km_from_presenze": 0.0,
}
ZERO_OPERAZIONI: dict[str, Any] = {
    "activities_count": 0,
    "activity_minutes": 0,
    "reports_count": 0,
    "assigned_cases_count": 0,
    "open_cases_count": 0,
    "closed_cases_count": 0,
    "vehicle_sessions_count": 0,
    "vehicle_km": 0.0,
    "active_vehicle_assignments_count": 0,
}


def _override_get_db() -> Generator[Session, None, None]:
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


@pytest.fixture(autouse=True)
def _database() -> Generator[None, None, None]:
    app.dependency_overrides[get_db] = _override_get_db
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)


def _user(
    username: str,
    *,
    role: str = ApplicationUserRole.VIEWER.value,
    presenze: bool = True,
    rete: bool = True,
) -> int:
    db = TestingSessionLocal()
    try:
        user = ApplicationUser(
            username=username,
            email=f"{username}@example.local",
            password_hash=hash_password("secret123"),
            role=role,
            is_active=True,
            module_accessi=True,
            module_operazioni=False,
            module_rete=rete,
            module_presenze=presenze,
        )
        db.add(user)
        db.commit()
        return user.id
    finally:
        db.close()


def _headers(username: str) -> dict[str, str]:
    response = client.post("/auth/login", json={"username": username, "password": "secret123"})
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def _seed(user_id: int, other_id: int) -> None:
    db = TestingSessionLocal()
    try:
        own = PresenzeCollaborator(
            employee_code="0001", name="Synthetic Own", application_user_id=user_id
        )
        other = PresenzeCollaborator(
            employee_code="0002", name="Synthetic Other", application_user_id=other_id
        )
        db.add_all([own, other])
        db.flush()

        def record(
            collaborator: PresenzeCollaborator, app_user: int | None, day: date, **values: Any
        ) -> PresenzeDailyRecord:
            return PresenzeDailyRecord(
                collaborator_id=collaborator.id,
                application_user_id=app_user,
                work_date=day,
                **values,
            )

        db.add_all(
            [
                record(
                    own,
                    user_id,
                    date(2026, 6, 2),
                    ordinary_minutes=480,
                    straordinario_minutes=30,
                    km_value=12,
                ),
                record(
                    own,
                    user_id,
                    date(2026, 6, 3),
                    absence_minutes=120,
                    straordinario_minutes=90,
                    override_straordinario_minutes=15,
                    mpe_minutes=10,
                    stato="Anomalia",
                ),
                record(
                    own,
                    user_id,
                    date(2026, 6, 4),
                    ordinary_minutes=0,
                    absence_minutes=0,
                    km_value=5,
                ),
                record(own, user_id, date(2026, 6, 5), ordinary_minutes=-30, km_value=0),
                # Outside the period, other user, and a record of the mapped collaborator
                # without application_user_id: all excluded.
                record(own, user_id, date(2026, 5, 31), ordinary_minutes=999, km_value=99),
                record(own, user_id, date(2026, 7, 1), ordinary_minutes=999, km_value=99),
                record(other, other_id, date(2026, 6, 2), ordinary_minutes=777, km_value=77),
                record(own, None, date(2026, 6, 6), ordinary_minutes=555, km_value=55),
            ]
        )
        db.add_all(
            [
                NetworkDevice(
                    assigned_user_id=user_id, ip_address="10.0.0.1", lifecycle_state="active"
                ),
                NetworkDevice(
                    assigned_user_id=user_id, ip_address="10.0.0.2", lifecycle_state="maintenance"
                ),
                NetworkDevice(
                    assigned_user_id=user_id, ip_address="10.0.0.3", lifecycle_state="retired"
                ),
                NetworkDevice(
                    assigned_user_id=other_id, ip_address="10.0.0.4", lifecycle_state="active"
                ),
            ]
        )
        db.commit()
    finally:
        db.close()


EXPECTED_PRESENZE: dict[str, Any] = {
    "presenze": {
        "ordinary_hours": 7.5,
        "extra_hours": 0.92,
        "absence_hours": 2.0,
        "worked_days": 1,
        "anomaly_days": 1,
        "km": 17.0,
    },
    "ordinary_minutes": 450,
    "extra_minutes": 55,
    "absence_minutes": 120,
    "worked_days": 1,
    "anomaly_days": 1,
    "km_from_presenze": 17.0,
}


def _summary_tables(username: str) -> tuple[dict[str, Any], list[str]]:
    headers = _headers(username)
    tables: list[str] = []

    def _capture(_conn: Any, _cursor: Any, statement: str, *_args: Any) -> None:
        match = re.search(r"\bFROM (\w+)", statement)
        tables.append(match.group(1) if match else statement.split()[0])

    event.listen(engine, "before_cursor_execute", _capture)
    try:
        response = client.get(f"/me/summary?{JUNE}", headers=headers)
    finally:
        event.remove(engine, "before_cursor_execute", _capture)
    assert response.status_code == 200
    return response.json(), tables


def test_presenze_and_rete_aggregates_use_only_own_records_in_period() -> None:
    user_id = _user("r655-viewer")
    other_id = _user("r655-other")
    _seed(user_id, other_id)

    body, tables = _summary_tables("r655-viewer")

    assert body == {
        "period_start": "2026-06-01",
        "period_end": "2026-06-30",
        **EXPECTED_PRESENZE,
        **ZERO_OPERAZIONI,
        "assigned_devices_count": 2,
    }
    assert tables == ["application_users", "presenze_daily_records", "network_devices"]


def test_presenze_and_rete_disabled_keep_zero_defaults_and_skip_queries() -> None:
    user_id = _user("r655-gated", presenze=False, rete=False)
    other_id = _user("r655-other")
    _seed(user_id, other_id)

    body, tables = _summary_tables("r655-gated")

    assert body == {
        "period_start": "2026-06-01",
        "period_end": "2026-06-30",
        **ZERO_PRESENZE,
        **ZERO_OPERAZIONI,
        "assigned_devices_count": 0,
    }
    assert tables == ["application_users"]


def test_super_admin_query_order_is_stable() -> None:
    user_id = _user(
        "r655-admin", role=ApplicationUserRole.SUPER_ADMIN.value, presenze=False, rete=False
    )
    other_id = _user("r655-other")
    _seed(user_id, other_id)

    body, tables = _summary_tables("r655-admin")

    assert body == {
        "period_start": "2026-06-01",
        "period_end": "2026-06-30",
        **EXPECTED_PRESENZE,
        **ZERO_OPERAZIONI,
        "assigned_devices_count": 2,
    }
    assert tables == [
        "application_users",
        "presenze_daily_records",
        "operator_activity",
        "field_report",
        "internal_case",
        "internal_case",
        "vehicle_usage_session",
        "network_devices",
        "vehicle_assignment",
    ]
