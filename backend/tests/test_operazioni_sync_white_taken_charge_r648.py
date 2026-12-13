"""Characterization of sync_white_taken_charge session/vehicle status pairing (slice R648).

Uses only an in-memory SQLite database and synthetic rows: no network, no credentials.
"""

from __future__ import annotations

from collections.abc import Generator
from datetime import datetime
from decimal import Decimal

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.models.application_user import ApplicationUser, ApplicationUserRole
from app.modules.elaborazioni.bonifica_oristanese.apps.taken_charge.client import (
    BonificaTakenChargeRow,
)
from app.modules.operazioni.models.vehicles import Vehicle, VehicleUsageSession
from app.modules.operazioni.services.sync_vehicles import sync_white_taken_charge

NOTES = "Sync automatico White Company da presa in carico automezzi"


@pytest.fixture
def db() -> Generator[Session, None, None]:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(bind=engine)
    session = sessionmaker(bind=engine, autocommit=False, autoflush=False)()
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


@pytest.fixture
def user(db: Session) -> ApplicationUser:
    current_user = ApplicationUser(
        username="sync-r648",
        email="sync-r648@example.local",
        password_hash="synthetic",
        role=ApplicationUserRole.SUPER_ADMIN.value,
        is_active=True,
    )
    db.add(current_user)
    db.commit()
    return current_user


def _vehicle(db: Session, code: str) -> Vehicle:
    vehicle = Vehicle(
        code=code,
        wc_vehicle_id=f"WC-{code}",
        name=f"Mezzo {code}",
        vehicle_type="auto",
        current_status="maintenance",
        is_active=True,
    )
    db.add(vehicle)
    db.flush()
    return vehicle


def _row(
    wc_id: int, code: str, started: str, ended: str | None, km_end: int | None
) -> BonificaTakenChargeRow:
    return BonificaTakenChargeRow(
        wc_id=wc_id,
        vehicle_code=code,
        operator_name="Rossi Mario",
        started_at_text=started,
        km_start=10,
        ended_at_text=ended,
        km_end=km_end,
    )


@pytest.mark.parametrize(
    ("ended", "km_end", "session_status", "vehicle_status", "end_km"),
    [
        (None, None, "open", "in_use", None),
        (None, 50, "open", "in_use", Decimal("50")),
        ("01/03/2026 12:00", None, "closed", "available", None),
        ("01/03/2026 12:00", 70, "closed", "available", Decimal("70")),
        ("not a date", 70, "open", "in_use", Decimal("70")),
    ],
)
def test_new_session_status_follows_ended_at(
    db: Session,
    user: ApplicationUser,
    ended: str | None,
    km_end: int | None,
    session_status: str,
    vehicle_status: str,
    end_km: Decimal | None,
) -> None:
    vehicle = _vehicle(db, "A")
    db.commit()

    result = sync_white_taken_charge(
        db=db, current_user=user, rows=[_row(1, "WC-A", "01/03/2026 07:00", ended, km_end)]
    )

    assert (result.usage_sessions_synced, result.usage_sessions_skipped, result.errors) == (
        1,
        0,
        [],
    )
    session = db.scalars(select(VehicleUsageSession)).one()
    assert session.status == session_status
    assert session.end_odometer_km == end_km
    assert session.started_at == datetime(2026, 3, 1, 7, 0)
    assert session.notes == NOTES
    assert session.started_by_user_id == user.id
    assert vehicle.current_status == vehicle_status
    assert vehicle.updated_by_user_id == user.id
    assert vehicle.wc_synced_at is not None


@pytest.mark.parametrize(
    ("rows", "vehicle_status"),
    [
        (
            [
                _row(1, "WC-A", "02/03/2026 07:00", None, None),
                _row(2, "WC-A", "01/03/2026 07:00", "01/03/2026 09:00", 20),
            ],
            "in_use",
        ),
        (
            [
                _row(1, "WC-A", "01/03/2026 07:00", None, None),
                _row(2, "WC-A", "02/03/2026 07:00", "02/03/2026 09:00", 20),
            ],
            "available",
        ),
    ],
)
def test_vehicle_status_follows_latest_started_row(
    db: Session, user: ApplicationUser, rows: list[BonificaTakenChargeRow], vehicle_status: str
) -> None:
    vehicle = _vehicle(db, "A")
    db.commit()

    result = sync_white_taken_charge(db=db, current_user=user, rows=rows)

    assert (result.usage_sessions_synced, result.usage_sessions_skipped) == (2, 0)
    statuses = {s.wc_id: s.status for s in db.scalars(select(VehicleUsageSession))}
    assert statuses == {1: "open", 2: "closed"}
    assert vehicle.current_status == vehicle_status
