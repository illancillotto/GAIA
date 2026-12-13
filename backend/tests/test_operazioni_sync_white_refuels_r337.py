"""Characterization of the WhiteCompany vehicle/refuel sync (slice R337).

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
from app.modules.elaborazioni.bonifica_oristanese.apps.refuels.client import BonificaRefuelRow
from app.modules.elaborazioni.bonifica_oristanese.apps.taken_charge.client import (
    BonificaTakenChargeRow,
)
from app.modules.elaborazioni.bonifica_oristanese.apps.vehicles.client import BonificaVehicleRow
from app.modules.operazioni.models.vehicles import (
    Vehicle,
    VehicleFuelLog,
    VehicleUsageSession,
    WCRefuelEvent,
)
from app.modules.operazioni.models.wc_operator import WCOperator
from app.modules.operazioni.services.sync_vehicles import (
    sync_white_refuels,
    sync_white_taken_charge,
    sync_white_vehicles,
)

MISSING_LITERS_ISSUE = "Dettaglio White senza litri/costo/distributore: evento salvato per riconciliazione con carte carburante."
HUGE_KM_ISSUE = "ANOMALIA_KM: lettura KM non valida inserita dall'utente (valore=1000000000)."
NEGATIVE_KM_ISSUE = "ANOMALIA_KM: lettura KM negativa inserita dall'utente (valore=-5)."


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
        username="sync-r337",
        email="sync-r337@example.local",
        password_hash="synthetic",
        role=ApplicationUserRole.SUPER_ADMIN.value,
        is_active=True,
    )
    db.add(current_user)
    db.commit()
    return current_user


def _record_session_calls(db: Session, monkeypatch: pytest.MonkeyPatch) -> list[str]:
    calls: list[str] = []
    original_add, original_flush, original_commit = db.add, db.flush, db.commit

    def add(instance: object, *args: object, **kwargs: object) -> None:
        calls.append(f"add:{type(instance).__name__}")
        original_add(instance, *args, **kwargs)

    def flush(*args: object, **kwargs: object) -> None:
        calls.append("flush")
        original_flush(*args, **kwargs)

    def commit() -> None:
        calls.append("commit")
        original_commit()

    monkeypatch.setattr(db, "add", add)
    monkeypatch.setattr(db, "flush", flush)
    monkeypatch.setattr(db, "commit", commit)
    return calls


def _vehicle(
    db: Session, code: str, *, wc_vehicle_id: str | None = None, plate: str | None = None
) -> Vehicle:
    vehicle = Vehicle(
        code=code,
        wc_vehicle_id=wc_vehicle_id,
        plate_number=plate,
        name=f"Mezzo {code}",
        vehicle_type="auto",
        current_status="available",
        is_active=True,
    )
    db.add(vehicle)
    db.flush()
    return vehicle


def _refuel(
    wc_id: int,
    *,
    vehicle_code: str | None = "AA111AA",
    operator_name: str | None = None,
    fueled_at_text: str | None = "01/02/2026 08:30",
    odometer_km: int | None = 1200,
    liters: Decimal | None = Decimal("40.5"),
    source_issue: str | None = None,
) -> BonificaRefuelRow:
    return BonificaRefuelRow(
        wc_id=wc_id,
        vehicle_code=vehicle_code,
        operator_name=operator_name,
        fueled_at_text=fueled_at_text,
        odometer_km=odometer_km,
        liters=liters,
        total_cost=Decimal("70.00") if liters else None,
        station_name="Stazione" if liters else None,
        source_issue=source_issue,
    )


def _event(db: Session, wc_id: int) -> WCRefuelEvent:
    event = db.scalar(select(WCRefuelEvent).where(WCRefuelEvent.wc_id == wc_id))
    assert event is not None
    return event


def test_sync_white_refuels_characterizes_events_logs_counters_errors_and_write_order(
    db: Session, user: ApplicationUser, monkeypatch: pytest.MonkeyPatch
) -> None:
    by_wc_code = _vehicle(db, "V1", wc_vehicle_id="AA111AA")
    by_plate = _vehicle(db, "V2", plate="BB222BB")
    rossi = WCOperator(
        wc_id=1, first_name="Mario", last_name="Rossi", username="mrossi", email="m@x.local"
    )
    db.add_all([rossi, WCOperator(wc_id=2, username="mrossi"), WCOperator(wc_id=3)])
    existing_log = VehicleFuelLog(
        vehicle_id=by_wc_code.id,
        recorded_by_user_id=user.id,
        fueled_at=datetime(2026, 1, 1, 8, 0),
        liters=Decimal("10"),
        wc_id=900,
    )
    already_matched_log = VehicleFuelLog(
        vehicle_id=by_wc_code.id,
        recorded_by_user_id=user.id,
        fueled_at=datetime(2026, 1, 1, 9, 0),
        liters=Decimal("11"),
        wc_id=901,
    )
    unlinked_log = VehicleFuelLog(
        vehicle_id=by_plate.id,
        recorded_by_user_id=user.id,
        fueled_at=datetime(2026, 1, 1, 10, 0),
        liters=Decimal("12"),
        wc_id=902,
    )
    db.add_all([existing_log, already_matched_log, unlinked_log])
    db.flush()
    previous_sync = datetime(2025, 12, 31, 10, 0)
    db.add_all(
        [
            WCRefuelEvent(
                wc_id=900, fueled_at=datetime(2026, 1, 1, 8, 0), wc_synced_at=previous_sync
            ),
            WCRefuelEvent(
                wc_id=901,
                fueled_at=datetime(2026, 1, 1, 9, 0),
                matched_fuel_log_id=already_matched_log.id,
            ),
            WCRefuelEvent(wc_id=909, fueled_at=datetime(2025, 1, 1, 0, 0), source_issue="old"),
        ]
    )
    db.commit()
    calls = _record_session_calls(db, monkeypatch)

    rows = [
        _refuel(900),
        _refuel(901),
        _refuel(902),
        _refuel(903, fueled_at_text="non valida"),
        _refuel(904, source_issue="Dettaglio non leggibile", operator_name="rossi, mario"),
        _refuel(905, vehicle_code="ZZ999ZZ", liters=None, operator_name="Sconosciuto"),
        _refuel(906, liters=Decimal("0"), operator_name="  "),
        _refuel(907, liters=None, source_issue=""),
        _refuel(908, odometer_km=1_000_000_000, operator_name="MROSSI"),
        _refuel(909, vehicle_code="BB222BB", odometer_km=-5, source_issue="S", liters=None),
        _refuel(910, vehicle_code="BB222BB", operator_name="m@x.local", odometer_km=None),
        _refuel(911, operator_name="Mario Rossi"),
        _refuel(912, vehicle_code="ZZ999ZZ"),
        _refuel(913, vehicle_code=None),
    ]

    result = sync_white_refuels(db=db, current_user=user, rows=rows)

    assert result.vehicles_synced == 0
    assert result.vehicles_skipped == 0
    assert result.usage_sessions_synced == 0
    assert result.usage_sessions_skipped == 0
    assert result.fuel_logs_synced == 9
    assert result.fuel_logs_skipped == 3
    assert result.errors == [
        "refuel:903: data rifornimento non valida",
        "refuel:912: vehicle `ZZ999ZZ` non trovato",
    ]
    assert calls == [
        "flush",
        "add:WCRefuelEvent",
        "flush",
        "add:WCRefuelEvent",
        "flush",
        "add:WCRefuelEvent",
        "flush",
        "add:WCRefuelEvent",
        "flush",
        "add:WCRefuelEvent",
        "flush",
        "flush",
        "add:VehicleFuelLog",
        "flush",
        "add:WCRefuelEvent",
        "flush",
        "add:VehicleFuelLog",
        "flush",
        "add:WCRefuelEvent",
        "flush",
        "add:VehicleFuelLog",
        "flush",
        "add:WCRefuelEvent",
        "flush",
        "commit",
        "flush",  # Session.commit() flushes the pending matched_* updates of the last event.
    ]

    relinked = _event(db, 900)
    assert relinked.matched_fuel_log_id == existing_log.id
    assert relinked.matched_at is not None
    assert relinked.wc_synced_at is not None
    assert relinked.wc_synced_at.replace(tzinfo=None) == previous_sync
    assert _event(db, 901).matched_at is None
    assert db.scalar(select(WCRefuelEvent).where(WCRefuelEvent.wc_id == 902)) is None
    assert db.scalar(select(WCRefuelEvent).where(WCRefuelEvent.wc_id == 903)) is None

    issue_event = _event(db, 904)
    assert issue_event.source_issue == "Dettaglio non leggibile"
    assert issue_event.vehicle_id == by_wc_code.id
    assert issue_event.wc_operator_id == rossi.id
    assert issue_event.odometer_km == Decimal("1200")
    assert issue_event.matched_fuel_log_id is None

    missing_liters = _event(db, 905)
    assert missing_liters.source_issue == MISSING_LITERS_ISSUE
    assert missing_liters.vehicle_id is None
    assert missing_liters.wc_operator_id is None
    assert missing_liters.vehicle_code == "ZZ999ZZ"
    assert _event(db, 906).source_issue == MISSING_LITERS_ISSUE
    assert _event(db, 906).wc_operator_id is None
    assert _event(db, 907).source_issue == ""

    huge_km = _event(db, 908)
    assert huge_km.source_issue == f"{HUGE_KM_ISSUE} | {HUGE_KM_ISSUE}"
    assert huge_km.odometer_km == Decimal("0")
    assert huge_km.wc_operator_id == rossi.id
    assert huge_km.matched_fuel_log_id is None

    updated = _event(db, 909)
    assert updated.source_issue == f"S | {NEGATIVE_KM_ISSUE} | {NEGATIVE_KM_ISSUE}"
    assert updated.vehicle_id == by_plate.id
    assert updated.fueled_at == datetime(2026, 2, 1, 8, 30)
    assert updated.odometer_km == Decimal("0")

    logs = {
        log.wc_id: log
        for log in db.scalars(select(VehicleFuelLog).where(VehicleFuelLog.wc_id >= 902))
    }
    assert sorted(logs) == [902, 910, 911, 913]
    assert logs[902].id == unlinked_log.id
    plate_log = logs[910]
    assert plate_log.vehicle_id == by_plate.id
    assert plate_log.odometer_km is None
    assert plate_log.liters == Decimal("40.5")
    assert plate_log.total_cost == Decimal("70.00")
    assert plate_log.station_name == "Stazione"
    assert plate_log.recorded_by_user_id == user.id
    assert plate_log.usage_session_id is None
    assert plate_log.notes == "Sync automatico White Company da registro rifornimenti"
    plate_event = _event(db, 910)
    assert plate_event.matched_fuel_log_id == plate_log.id
    assert plate_event.matched_at is not None
    assert plate_event.source_issue is None
    assert plate_event.wc_operator_id == rossi.id
    assert logs[911].vehicle_id == by_wc_code.id
    assert logs[911].odometer_km == Decimal("1200")
    assert _event(db, 911).wc_operator_id == rossi.id
    assert db.scalar(select(WCRefuelEvent).where(WCRefuelEvent.wc_id == 912)) is None
    # A missing vehicle code compiles to `IS NULL` and matches a vehicle without wc_vehicle_id.
    assert logs[913].vehicle_id == by_plate.id
    assert _event(db, 913).matched_fuel_log_id == logs[913].id


def test_sync_white_refuels_without_rows_only_commits(
    db: Session, user: ApplicationUser, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls = _record_session_calls(db, monkeypatch)

    result = sync_white_refuels(db=db, current_user=user, rows=[])

    assert calls == ["commit"]
    assert (result.fuel_logs_synced, result.fuel_logs_skipped, result.errors) == (0, 0, [])


def _vehicle_row(wc_id: int, code: str | None, name: str | None = "Panda") -> BonificaVehicleRow:
    return BonificaVehicleRow(
        wc_id=wc_id,
        vehicle_code=code,
        vehicle_name=name,
        vehicle_type_label="Autovettura di servizio",
        km_start=None,
        km_limit=None,
        override_km_global=False,
        override_ask_km_overflow=False,
    )


def test_sync_white_vehicles_matches_by_wc_id_code_or_plate_and_creates_missing(
    db: Session, user: ApplicationUser
) -> None:
    by_wc_id = _vehicle(db, "E1")
    by_wc_id.wc_id = 1
    by_code = _vehicle(db, "E2", wc_vehicle_id="CODE-2")
    by_plate = _vehicle(db, "E3", plate="CC333CC")
    without_code = _vehicle(db, "E4", wc_vehicle_id="OLD-4")
    without_code.wc_id = 6
    db.commit()
    long_code = "X" * 25

    result = sync_white_vehicles(
        db=db,
        current_user=user,
        rows=[
            _vehicle_row(1, "DD444DD", name=None),
            _vehicle_row(2, " CODE-2 "),
            _vehicle_row(3, "CC333CC"),
            _vehicle_row(4, "   "),
            _vehicle_row(5, long_code, name=None),
            _vehicle_row(6, None),
        ],
    )

    assert (result.vehicles_synced, result.vehicles_skipped, result.errors) == (2, 4, [])
    assert by_wc_id.plate_number == "DD444DD"
    assert by_wc_id.name == "Mezzo E1"
    assert by_code.wc_id == 2
    assert by_code.name == "Panda"
    assert by_plate.wc_vehicle_id == "CC333CC"
    assert without_code.wc_vehicle_id is None
    assert without_code.plate_number is None
    assert by_plate.vehicle_type_wc == "Autovettura di servi"
    created = {v.wc_id: v for v in db.scalars(select(Vehicle).where(Vehicle.wc_id.in_([4, 5])))}
    assert created[4].code == "WC-4"
    assert created[4].plate_number is None
    assert created[4].wc_vehicle_id is None
    assert created[5].wc_vehicle_id == long_code
    assert created[5].plate_number is None
    assert created[5].name == "Mezzo White 5"
    assert created[5].created_by_user_id == user.id


def _taken(
    wc_id: int,
    code: str | None,
    started: str | None,
    ended: str | None = None,
    km_start: int | None = 100,
    km_end: int | None = None,
) -> BonificaTakenChargeRow:
    return BonificaTakenChargeRow(
        wc_id=wc_id,
        vehicle_code=code,
        operator_name="Rossi Mario",
        started_at_text=started,
        km_start=km_start,
        ended_at_text=ended,
        km_end=km_end,
    )


def test_sync_white_taken_charge_characterizes_sessions_and_errors(
    db: Session, user: ApplicationUser
) -> None:
    by_code = _vehicle(db, "T1", wc_vehicle_id="TC-1")
    by_plate = _vehicle(db, "T2", plate="EE555EE")
    for wc_id, status in ((50, "open"), (51, "open"), (52, "closed")):
        db.add(
            VehicleUsageSession(
                vehicle_id=by_code.id,
                started_by_user_id=user.id,
                started_at=datetime(2026, 1, 1, 7, 0),
                start_odometer_km=Decimal("1"),
                status=status,
                wc_id=wc_id,
            )
        )
    db.commit()

    result = sync_white_taken_charge(
        db=db,
        current_user=user,
        rows=[
            _taken(50, "TC-1", "01/01/2026 07:00", "01/01/2026 12:00", km_end=180),
            _taken(51, "TC-1", "01/01/2026 07:00", "01/01/2026 12:00"),
            _taken(52, "TC-1", "01/01/2026 07:00", "01/01/2026 12:00", km_end=10),
            _taken(53, "NOPE", "02/01/2026 07:00"),
            _taken(54, "TC-1", None),
            _taken(55, "EE555EE", "03/01/2026 07:00", km_start=None),
            _taken(56, "TC-1", "02/01/2026 08:00", "02/01/2026 10:00", km_end=150),
        ],
    )

    assert (result.usage_sessions_synced, result.usage_sessions_skipped) == (3, 2)
    assert result.errors == [
        "taken_charge:54: data presa in carico non valida",
        "taken_charge:53: vehicle `NOPE` non trovato",
    ]
    sessions = {s.wc_id: s for s in db.scalars(select(VehicleUsageSession))}
    assert sessions[50].status == "closed"
    assert sessions[50].end_odometer_km == Decimal("180")
    assert sessions[51].status == "open"
    assert sessions[55].status == "open"
    assert sessions[55].start_odometer_km == Decimal("0")
    assert sessions[55].vehicle_id == by_plate.id
    assert sessions[56].status == "closed"
    assert sessions[56].end_odometer_km == Decimal("150")
    assert by_plate.current_status == "in_use"
    assert by_code.current_status == "available"
