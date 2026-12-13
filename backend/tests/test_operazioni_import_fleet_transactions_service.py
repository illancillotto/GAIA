"""Characterization tests for the fleet fuel transactions import service.

All data below is synthetic: plates, card codes, operators and stations are invented.
"""

from __future__ import annotations

import uuid
from collections.abc import Generator
from datetime import date, datetime, time
from decimal import Decimal
from io import BytesIO
from typing import Any

import pytest
from openpyxl import Workbook
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

import app.db.base  # noqa: F401  (registers every model on Base.metadata for create_all)
from app.core.database import Base
from app.models.application_user import ApplicationUser, ApplicationUserRole
from app.modules.operazioni.models.fuel_cards import FuelCard, FuelCardAssignmentHistory
from app.modules.operazioni.models.vehicles import (
    FleetUnresolvedTransaction,
    Vehicle,
    VehicleAssignment,
    VehicleFuelLog,
    WCRefuelEvent,
)
from app.modules.operazioni.models.wc_operator import WCOperator
from app.modules.operazioni.services import import_fleet_transactions as svc

HEADERS = [
    "N. Fatt.",
    "Data",
    "Ora",
    "Volume",
    "Imp. Scontato",
    "Imp. intero",
    "Km",
    "Targa",
    "Identificativo",
    "Veicolo",
    "Impianto",
    "Città",
    "N. ticket",
    "PAN Carta",
    "Prod.",
    "Indirizzo",
]

FUELED_AT = datetime(2026, 3, 31, 16, 46)


@pytest.fixture
def db() -> Generator[Session, None, None]:
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    session = sessionmaker(bind=engine, autocommit=False, autoflush=False)()
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


def _user(db: Session) -> ApplicationUser:
    user = ApplicationUser(
        username="fleet-synthetic",
        email="fleet-synthetic@example.local",
        password_hash="synthetic",
        role=ApplicationUserRole.ADMIN.value,
        is_active=True,
        module_operazioni=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def _vehicle(db: Session, user: ApplicationUser, code: str, **fields: Any) -> Vehicle:
    vehicle = Vehicle(
        code=code,
        name=f"Mezzo {code}",
        vehicle_type="Automezzo",
        created_by_user_id=user.id,
        updated_by_user_id=user.id,
        **fields,
    )
    db.add(vehicle)
    db.commit()
    db.refresh(vehicle)
    return vehicle


def _operator(db: Session, wc_id: int, **fields: Any) -> WCOperator:
    operator = WCOperator(wc_id=wc_id, enabled=True, **fields)
    db.add(operator)
    db.commit()
    db.refresh(operator)
    return operator


def _card(db: Session, pan: str, **fields: Any) -> FuelCard:
    card = FuelCard(pan=pan, is_blocked=False, **fields)
    db.add(card)
    db.commit()
    db.refresh(card)
    return card


def _card_assignment(
    db: Session,
    card: FuelCard,
    operator_id: uuid.UUID | None,
    start_at: datetime,
    end_at: datetime | None = None,
) -> None:
    db.add(
        FuelCardAssignmentHistory(
            fuel_card_id=card.id,
            wc_operator_id=operator_id,
            start_at=start_at,
            end_at=end_at,
            source="manual",
        )
    )
    db.commit()


def _event(db: Session, wc_id: int, fueled_at: datetime, **fields: Any) -> WCRefuelEvent:
    event = WCRefuelEvent(wc_id=wc_id, fueled_at=fueled_at, **fields)
    db.add(event)
    db.commit()
    db.refresh(event)
    return event


def _row(**overrides: Any) -> dict[str, Any]:
    row: dict[str, Any] = {
        "N. Fatt.": "F-001",
        "Data": "31/03/2026",
        "Ora": "16:46",
        "Volume": "26,15",
        "Imp. Scontato": "45,72",
        "Imp. intero": "48,00",
        "Km": 52707.9,
        "Targa": "AA111AA",
        "Identificativo": None,
        "Veicolo": None,
        "Impianto": "Stazione 1",
        "Città": "Paese Sintetico",
        "N. ticket": "T-1",
        "PAN Carta": "PAN-1",
        "Prod.": "GASOLIO",
        "Indirizzo": "Via Inventata 1",
    }
    row.update(overrides)
    return row


def _workbook(rows: list[dict[str, Any]]) -> bytes:
    workbook = Workbook()
    worksheet = workbook.active
    worksheet.append([None] * len(HEADERS))
    worksheet.append(HEADERS)
    for row in rows:
        worksheet.append([row.get(header) for header in HEADERS])
    buffer = BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()


def _record_writes(db: Session, monkeypatch: pytest.MonkeyPatch) -> list[str]:
    calls: list[str] = []
    original_add, original_flush, original_commit = db.add, db.flush, db.commit

    def add(instance: Any, *args: Any, **kwargs: Any) -> None:
        calls.append(f"add:{type(instance).__name__}")
        original_add(instance, *args, **kwargs)

    def flush(*args: Any, **kwargs: Any) -> None:
        calls.append("flush")
        original_flush(*args, **kwargs)

    def commit() -> None:
        calls.append("commit")
        original_commit()

    monkeypatch.setattr(db, "add", add)
    monkeypatch.setattr(db, "flush", flush)
    monkeypatch.setattr(db, "commit", commit)
    return calls


# --------------------------------------------------------------------------- parsing helpers


def test_normalize_helpers() -> None:
    assert svc._normalize_header(None) == ""
    assert svc._normalize_header("  Data ") == "Data"
    assert svc._normalize_text(None) is None
    assert svc._normalize_text("  a   b  ") == "a b"
    assert svc._normalize_text("   ") is None
    assert svc._normalize_text(12) == "12"
    assert svc._normalize_text(_Blank()) is None
    assert svc._normalize_lookup_key(None) is None
    assert svc._normalize_lookup_key("cbo.087") == "CBO087"
    assert svc._normalize_lookup_key("..") is None
    assert svc._normalize_operator_name(None) is None
    assert svc._normalize_operator_name("Rossi Mario") == "ROSSIMARIO"
    assert svc._normalize_operator_name("--") is None


class _Blank:
    def __str__(self) -> str:
        return "  "


def test_to_decimal() -> None:
    assert svc._to_decimal(None) is None
    assert svc._to_decimal(Decimal("1.5")) == Decimal("1.5")
    assert svc._to_decimal(3) == Decimal("3")
    assert svc._to_decimal(2.5) == Decimal("2.5")
    assert svc._to_decimal("   ") is None
    assert svc._to_decimal("12,30") == Decimal("12.30")
    assert svc._to_decimal("abc") is None


def test_parse_datetime_variants() -> None:
    moment = datetime(2026, 3, 31, 16, 46, 5)
    assert svc._parse_datetime(moment, None) == moment
    day = date(2026, 3, 31)
    assert svc._parse_datetime(day, moment) == datetime(2026, 3, 31, 16, 46, 5)
    assert svc._parse_datetime(day, time(7, 15)) == datetime(2026, 3, 31, 7, 15)
    assert svc._parse_datetime(day, "ignored") == datetime(2026, 3, 31)
    assert svc._parse_datetime(None, "16:46") is None
    assert svc._parse_datetime("31/03/2026", moment) == moment
    assert svc._parse_datetime("31/03/2026", time(8, 0, 1)) == datetime(2026, 3, 31, 8, 0, 1)
    assert svc._parse_datetime("31/03/2026", "16:46") == datetime(2026, 3, 31, 16, 46)
    assert svc._parse_datetime("2026-03-31 16:46:07", None) == datetime(2026, 3, 31, 16, 46, 7)
    assert svc._parse_datetime("2026-03-31", "09:30") == datetime(2026, 3, 31, 9, 30)
    assert svc._parse_datetime("31/03/2026", None) is None
    assert svc._parse_datetime("not a date", "xx") is None


def test_parse_rows_handles_blank_and_short_rows(monkeypatch: pytest.MonkeyPatch) -> None:
    workbook = Workbook()
    worksheet = workbook.active
    worksheet.append([None, None])
    worksheet.append(["Targa", "Volume", "Extra"])
    worksheet.append([None, "  "])
    worksheet.append(["AA111AA", 10])
    buffer = BytesIO()
    workbook.save(buffer)
    assert svc._parse_rows(buffer.getvalue()) == [{"Targa": "AA111AA", "Volume": 10, "Extra": None}]

    empty = BytesIO()
    Workbook().save(empty)
    assert svc._parse_rows(empty.getvalue()) == []

    class _Sheet:
        def __init__(self, rows: list[tuple[Any, ...]]) -> None:
            self.rows = rows

        def iter_rows(self, values_only: bool) -> list[tuple[Any, ...]]:
            return self.rows

    class _Book:
        def __init__(self, rows: list[tuple[Any, ...]]) -> None:
            self.active = _Sheet(rows)

    monkeypatch.setattr(svc, "load_workbook", lambda **_: _Book([]))
    assert svc._parse_rows(b"synthetic") == []
    monkeypatch.setattr(svc, "load_workbook", lambda **_: _Book([(None, "  "), (None,)]))
    assert svc._parse_rows(b"synthetic") == []


def test_parse_rows_truncates_to_shorter_row(monkeypatch: pytest.MonkeyPatch) -> None:
    class _Sheet:
        def iter_rows(self, values_only: bool) -> list[tuple[Any, ...]]:
            return [("Targa", "Volume"), ("AA111AA",), ("BB222BB", 5, "spare")]

    class _Book:
        active = _Sheet()

    monkeypatch.setattr(svc, "load_workbook", lambda **_: _Book())
    assert svc._parse_rows(b"synthetic") == [
        {"Targa": "AA111AA"},
        {"Targa": "BB222BB", "Volume": 5},
    ]


def test_build_station_name_and_notes() -> None:
    assert svc._build_station_name({}) is None
    assert svc._build_station_name({"Impianto": "S1"}) == "S1"
    assert svc._build_station_name({"Impianto": "S1", "Città": "C"}) == "S1 - C"
    assert svc._build_notes_extra({}) == (
        "Import automatico transazioni flotte | ticket=- | pan=- | prodotto=- "
        "| identificativo=- | indirizzo=-"
    )


# --------------------------------------------------------------------------- lookups


def test_lookups_keep_first_match_and_skip_empty_keys(db: Session) -> None:
    user = _user(db)
    first = _vehicle(db, user, "VEH-1", plate_number="AA111AA", asset_tag="TAG.1")
    second = _vehicle(db, user, "VEH-2", plate_number="aa-111-aa", wc_vehicle_id="WC2")
    lookup = svc._build_vehicle_lookup(db)
    assert lookup["AA111AA"].id == first.id
    assert lookup["TAG1"].id == first.id
    assert lookup["WC2"].id == second.id
    assert lookup["VEH2"].id == second.id

    card_a = _card(db, "PAN-A", codice="CARD.1", sigla="S1")
    _card(db, "PAN-B", codice="card-1", cod="C2")
    cards = svc._build_fuel_card_lookup(db)
    assert cards["CARD1"].id == card_a.id
    assert cards["S1"].id == card_a.id
    assert "C2" in cards

    assert svc._resolve_fuel_card({"Identificativo": None}, cards) is None
    assert svc._resolve_fuel_card({"Identificativo": "card.1"}, cards).id == card_a.id
    assert svc._resolve_fuel_card({"Identificativo": "missing"}, cards) is None

    assert (
        svc._match_vehicle({"Targa": None, "Identificativo": "x", "Veicolo": "tag.1"}, lookup).id
        == first.id
    )
    assert svc._match_vehicle({"Targa": "AA 111 AA"}, lookup).id == first.id
    assert svc._match_vehicle({"Targa": "ZZ"}, lookup) is None


def test_resolve_card_operator_id(db: Session) -> None:
    operator = _operator(db, 1, last_name="Rossi")
    other = _operator(db, 2, last_name="Bianchi")
    card = _card(db, "PAN-A", codice="CARD.1", current_wc_operator_id=other.id)
    assert svc._resolve_card_operator_id(db, fuel_card=None, fueled_at=FUELED_AT) is None
    assert svc._resolve_card_operator_id(db, fuel_card=card, fueled_at=FUELED_AT) == other.id
    _card_assignment(db, card, operator.id, datetime(2026, 1, 1), datetime(2026, 12, 31))
    assert svc._resolve_card_operator_id(db, fuel_card=card, fueled_at=FUELED_AT) == operator.id
    assert svc._build_operator_lookup(db) == {operator.id: operator, other.id: other}


def test_find_existing_fuel_log_requires_exact_match(db: Session) -> None:
    user = _user(db)
    vehicle = _vehicle(db, user, "VEH-1")
    db.add(
        VehicleFuelLog(
            vehicle_id=vehicle.id,
            recorded_by_user_id=user.id,
            fueled_at=FUELED_AT,
            liters=Decimal("10.000"),
            total_cost=Decimal("20.00"),
            odometer_km=Decimal("100.000"),
        )
    )
    db.commit()

    def find(liters: str, cost: str | None, km: str | None) -> VehicleFuelLog | None:
        return svc._find_existing_fuel_log(
            db,
            vehicle_id=vehicle.id,
            fueled_at=FUELED_AT,
            liters=Decimal(liters),
            total_cost=Decimal(cost) if cost else None,
            odometer_km=Decimal(km) if km else None,
        )

    assert find("10", "20", "100") is not None
    assert find("11", "20", "100") is None
    assert find("10", "21", "100") is None
    assert find("10", "20", None) is None


# --------------------------------------------------------------------------- white refuel matching


def test_resolve_matching_event_scoring(db: Session) -> None:
    user = _user(db)
    vehicle = _vehicle(db, user, "VEH-1")
    other_vehicle = _vehicle(db, user, "VEH-2")
    operator = _operator(
        db, 1, first_name="Mario", last_name="Rossi", username="m.rossi", email="m@x.local"
    )
    stranger = _operator(db, 2, last_name="Verdi")
    lookup = svc._build_operator_lookup(db)

    def resolve(card_operator_id: uuid.UUID | None) -> WCRefuelEvent | None:
        return svc._resolve_matching_wc_refuel_event(
            db,
            vehicle=vehicle,
            fueled_at=FUELED_AT,
            card_operator_id=card_operator_id,
            operator_lookup=lookup,
        )

    assert resolve(operator.id) is None
    _event(
        db, 1, datetime(2026, 3, 31, 1, 0), vehicle_id=other_vehicle.id, wc_operator_id=operator.id
    )
    _event(db, 2, datetime(2026, 4, 1, 5, 0), vehicle_id=vehicle.id, wc_operator_id=operator.id)
    assert resolve(operator.id) is None  # outside the 12h window or on another vehicle

    by_name = _event(
        db, 3, datetime(2026, 3, 31, 10, 0), vehicle_id=vehicle.id, operator_name="Mario Rossi"
    )
    _event(db, 4, datetime(2026, 3, 31, 16, 40), vehicle_id=vehicle.id, wc_operator_id=stranger.id)
    _event(
        db, 5, datetime(2026, 3, 31, 16, 45), vehicle_id=vehicle.id, operator_name="Someone Else"
    )
    _event(db, 6, datetime(2026, 3, 31, 16, 44), vehicle_id=vehicle.id)
    assert resolve(operator.id).wc_id == by_name.wc_id

    by_id = _event(
        db,
        7,
        datetime(2026, 3, 31, 6, 0),
        vehicle_id=vehicle.id,
        wc_operator_id=operator.id,
    )
    assert resolve(operator.id).wc_id == by_id.wc_id

    # Without a card operator: odometer and source issue drive the score, then proximity.
    rich = _event(
        db,
        8,
        datetime(2026, 3, 31, 9, 0),
        vehicle_id=vehicle.id,
        odometer_km=Decimal("1.000"),
        source_issue="issue",
    )
    assert resolve(None).wc_id == rich.wc_id
    # Unknown operator id: no name keys, the id never matches.
    assert resolve(uuid.uuid4()).wc_id == rich.wc_id


def test_resolve_matching_event_ties_prefer_closest_then_highest_wc_id(db: Session) -> None:
    user = _user(db)
    vehicle = _vehicle(db, user, "VEH-1")
    _event(db, 20, datetime(2026, 3, 31, 16, 0), vehicle_id=vehicle.id)
    _event(db, 21, datetime(2026, 3, 31, 17, 32), vehicle_id=vehicle.id)
    closest = _event(db, 19, datetime(2026, 3, 31, 16, 30), vehicle_id=vehicle.id)
    kwargs = {
        "vehicle": vehicle,
        "fueled_at": FUELED_AT,
        "card_operator_id": None,
        "operator_lookup": {},
    }
    assert svc._resolve_matching_wc_refuel_event(db, **kwargs).wc_id == closest.wc_id
    twin = _event(db, 22, datetime(2026, 3, 31, 17, 2), vehicle_id=vehicle.id)
    assert svc._resolve_matching_wc_refuel_event(db, **kwargs).wc_id == twin.wc_id


@pytest.mark.parametrize(
    ("card_operator", "name_event_fields", "expected"),
    [
        # No card operator: a name matching a known operator earns no bonus,
        # so the closer anonymous event wins on proximity.
        (None, {"operator_name": "Rossi Mario"}, "near"),
        # Card operator known: the name key (any order) earns the +70 bonus.
        ("rossi", {"operator_name": "rossi  mario"}, "named"),
        ("rossi", {"operator_name": "m.rossi"}, "named"),
        # Missing or symbol-only names never match a key.
        ("rossi", {"operator_name": None}, "near"),
        ("rossi", {"operator_name": " -- "}, "near"),
        # Operator without any name, username or email: no keys at all.
        ("blank", {"operator_name": "--"}, "near"),
        ("blank", {"operator_name": None}, "near"),
        # Card operator not in the lookup: no keys, the id never matches.
        ("unknown", {"operator_name": "Rossi Mario"}, "near"),
        # Event bound to another operator id: the name is ignored.
        ("rossi", {"operator_name": "Rossi Mario", "wc_operator_id": "other"}, "near"),
    ],
)
def test_resolve_matching_event_name_bonus_requires_card_operator(
    db: Session,
    card_operator: str | None,
    name_event_fields: dict[str, Any],
    expected: str,
) -> None:
    user = _user(db)
    vehicle = _vehicle(db, user, "VEH-1")
    operators = {
        "rossi": _operator(db, 1, first_name="Mario", last_name="Rossi", username="m.rossi"),
        "blank": _operator(db, 2),
        "other": _operator(db, 3, last_name="Verdi"),
    }
    lookup = svc._build_operator_lookup(db)
    fields = dict(name_event_fields)
    if "wc_operator_id" in fields:
        fields["wc_operator_id"] = operators[fields["wc_operator_id"]].id
    events = {
        "named": _event(db, 30, datetime(2026, 3, 31, 10, 0), vehicle_id=vehicle.id, **fields),
        "near": _event(db, 31, datetime(2026, 3, 31, 16, 40), vehicle_id=vehicle.id),
    }
    card_operator_id = {None: None, "unknown": uuid.uuid4()}.get(card_operator)
    if card_operator in operators:
        card_operator_id = operators[card_operator].id

    matched = svc._resolve_matching_wc_refuel_event(
        db,
        vehicle=vehicle,
        fueled_at=FUELED_AT,
        card_operator_id=card_operator_id,
        operator_lookup=lookup,
    )

    assert matched is not None
    assert matched.wc_id == events[expected].wc_id


@pytest.mark.parametrize(
    ("card_operator", "event_operator", "operator_name", "expected"),
    [
        # Bonus only beats the closer odometer event (+10) when it is +70 or +100.
        ("rossi", "rossi", None, "bonus"),
        ("rossi", "rossi", "Someone Else", "bonus"),
        ("rossi", "other", "Rossi Mario", "reference"),
        (None, "rossi", None, "reference"),
        (None, None, "Rossi Mario", "reference"),
        (None, None, None, "reference"),
        ("rossi", None, "Rossi Mario", "bonus"),
        ("rossi", None, "Mario Rossi", "bonus"),
        ("rossi", None, "Rossi", "reference"),
        ("first_only", None, "anna", "bonus"),
        ("last_only", None, "BIANCHI", "bonus"),
        ("last_only", None, None, "reference"),
        ("unknown", None, "Rossi Mario", "reference"),
        ("unknown", "rossi", None, "reference"),
    ],
)
def test_resolve_matching_event_operator_bonus_table(
    db: Session,
    card_operator: str | None,
    event_operator: str | None,
    operator_name: str | None,
    expected: str,
) -> None:
    user = _user(db)
    vehicle = _vehicle(db, user, "VEH-1")
    operators = {
        "rossi": _operator(db, 1, first_name="Mario", last_name="Rossi"),
        "other": _operator(db, 2, last_name="Verdi"),
        "first_only": _operator(db, 3, first_name="Anna"),
        "last_only": _operator(db, 4, last_name="Bianchi"),
    }
    ids = {name: item.id for name, item in operators.items()}
    ids["unknown"] = uuid.uuid4()
    reference = _event(
        db, 40, datetime(2026, 3, 31, 16, 40), vehicle_id=vehicle.id, odometer_km=Decimal("5")
    )
    bonus = _event(
        db,
        41,
        datetime(2026, 3, 31, 8, 0),
        vehicle_id=vehicle.id,
        wc_operator_id=ids.get(event_operator),
        operator_name=operator_name,
    )

    matched = svc._resolve_matching_wc_refuel_event(
        db,
        vehicle=vehicle,
        fueled_at=FUELED_AT,
        card_operator_id=ids.get(card_operator),
        operator_lookup=svc._build_operator_lookup(db),
    )

    assert matched is not None
    assert matched.wc_id == {"bonus": bonus, "reference": reference}[expected].wc_id


# --------------------------------------------------------------------------- fuel card fallback


def _fallback(db: Session, identificativo: str | None) -> svc._FallbackResult:
    return svc._match_vehicle_via_fuel_card(
        db,
        row={"Identificativo": identificativo},
        fuel_card_lookup=svc._build_fuel_card_lookup(db),
        fueled_at=FUELED_AT,
        vehicle_lookup=svc._build_vehicle_lookup(db),
    )


def _as_tuple(result: svc._FallbackResult) -> tuple[Any, ...]:
    return (
        result.vehicle.code if result.vehicle else None,
        result.reason_type,
        result.reason_detail,
        result.operator_name,
        result.wc_operator_id,
    )


def test_fallback_card_and_operator_failures(db: Session) -> None:
    assert _as_tuple(_fallback(db, None)) == (
        None,
        "no_card_operator",
        "tessera non trovata per Identificativo=-",
        None,
        None,
    )
    assert _fallback(db, " x  y ").reason_detail == "tessera non trovata per Identificativo=x y"

    card = _card(db, "PAN-A", codice="CARD.1")
    _card_assignment(db, card, None, datetime(2026, 1, 1))
    assert _as_tuple(_fallback(db, "CARD.1")) == (
        None,
        "no_card_operator",
        "tessera CARD.1 senza operatore assegnato",
        None,
        None,
    )

    ghost_id = uuid.uuid4()
    ghost_card = _card(db, "PAN-B", codice="CARD.2")
    # Only a future assignment: the last-resort lookup still picks its operator.
    _card_assignment(db, ghost_card, ghost_id, datetime(2026, 6, 1))
    assert _as_tuple(_fallback(db, "CARD.2")) == (
        None,
        "no_card_operator",
        f"operatore WC {ghost_id} non trovato",
        None,
        str(ghost_id),
    )


def test_fallback_last_resort_picks_latest_assignment_with_operator(db: Session) -> None:
    older = _operator(db, 1, last_name="Older")
    newer = _operator(db, 2, last_name="Newer")
    card = _card(db, "PAN-A", codice="CARD.1")
    # No assignment covers FUELED_AT and the card has no current operator.
    _card_assignment(db, card, older.id, datetime(2025, 1, 1), datetime(2025, 6, 1))
    _card_assignment(db, card, newer.id, datetime(2026, 5, 1))
    # The most recent row has no operator: the last-resort query skips it.
    _card_assignment(db, card, None, datetime(2026, 7, 1))
    assert _as_tuple(_fallback(db, "CARD.1")) == (
        None,
        "no_vehicle",
        "operatore WC 'Newer' non collegato a utente GAIA",
        "Newer",
        str(newer.id),
    )

    # A covering assignment without operator wins over the current card operator,
    # so the last resort takes the latest assignment with one, even a future one.
    current = _card(db, "PAN-B", codice="CARD.2", current_wc_operator_id=older.id)
    _card_assignment(db, current, None, datetime(2026, 1, 1))
    _card_assignment(db, current, newer.id, datetime(2026, 8, 1))
    assert _fallback(db, "CARD.2").wc_operator_id == str(newer.id)


def test_fallback_operator_name_variants_without_gaia_user(db: Session) -> None:
    full = _operator(db, 1, first_name="Mario", last_name="Rossi", username="m.rossi")
    only_username = _operator(db, 2, username="solo.user")
    anonymous = _operator(db, 3)
    _card(db, "PAN-A", codice="CARD.1", current_wc_operator_id=full.id)
    _card(db, "PAN-B", codice="CARD.2", current_wc_operator_id=only_username.id)
    _card(db, "PAN-C", codice="CARD.3", current_wc_operator_id=anonymous.id)

    assert _as_tuple(_fallback(db, "CARD.1")) == (
        None,
        "no_vehicle",
        "operatore WC 'Rossi Mario' non collegato a utente GAIA",
        "Rossi Mario",
        str(full.id),
    )
    assert _fallback(db, "CARD.2").operator_name == "solo.user"
    assert _fallback(db, "CARD.3").operator_name == str(anonymous.id)


def test_fallback_vehicle_assignment(db: Session) -> None:
    user = _user(db)
    vehicle = _vehicle(db, user, "VEH-1", plate_number="AA111AA")
    operator = _operator(db, 1, last_name="Rossi", gaia_user_id=user.id)
    card = _card(db, "PAN-A", codice="CARD.1")
    _card_assignment(db, card, operator.id, datetime(2026, 1, 1), datetime(2027, 1, 1))
    db.add(
        VehicleAssignment(
            vehicle_id=vehicle.id,
            assignment_target_type="operator",
            operator_user_id=user.id,
            assigned_by_user_id=user.id,
            start_at=datetime(2026, 1, 1),
        )
    )
    db.commit()

    assert _as_tuple(_fallback(db, "CARD.1")) == ("VEH-1", None, None, "Rossi", str(operator.id))

    missing = svc._match_vehicle_via_fuel_card(
        db,
        row={"Identificativo": "CARD.1"},
        fuel_card_lookup=svc._build_fuel_card_lookup(db),
        fueled_at=FUELED_AT,
        vehicle_lookup={},
    )
    assert _as_tuple(missing) == (
        None,
        "no_vehicle",
        f"mezzo {vehicle.id} non trovato nel catalogo",
        "Rossi",
        str(operator.id),
    )


def test_fallback_via_white_refuel_events(db: Session) -> None:
    user = _user(db)
    near = _vehicle(db, user, "VEH-NEAR", plate_number="NN111NN")
    coded = _vehicle(db, user, "VEH-CODE", plate_number="CC111CC")
    old = _vehicle(db, user, "VEH-OLD")
    named = _vehicle(db, user, "VEH-NAME")

    op_window = _operator(db, 1, last_name="Alfa", gaia_user_id=user.id)
    op_code = _operator(db, 2, last_name="Beta", gaia_user_id=user.id)
    op_old = _operator(db, 3, last_name="Gamma", gaia_user_id=user.id)
    op_name = _operator(db, 4, last_name="Delta", gaia_user_id=user.id)
    op_none = _operator(db, 5, last_name="Epsilon", gaia_user_id=user.id)
    for index, operator in enumerate((op_window, op_code, op_old, op_name, op_none), start=1):
        _card(db, f"PAN-{index}", codice=f"CARD.{index}", current_wc_operator_id=operator.id)

    # Window query: the closest event has no vehicle, the next closest wins.
    _event(db, 10, datetime(2026, 3, 31, 16, 0), wc_operator_id=op_window.id)
    _event(db, 11, datetime(2026, 3, 20), wc_operator_id=op_window.id, vehicle_id=near.id)
    _event(db, 12, datetime(2026, 2, 15), wc_operator_id=op_window.id, vehicle_id=old.id)
    assert _as_tuple(_fallback(db, "CARD.1")) == ("VEH-NEAR", None, None, "Alfa", str(op_window.id))

    # Vehicle resolved through the event vehicle code.
    _event(db, 20, datetime(2026, 3, 30), wc_operator_id=op_code.id, vehicle_code="cc-111-cc")
    assert _fallback(db, "CARD.2").vehicle.code == "VEH-CODE"

    # Latest events regardless of window.
    _event(db, 30, datetime(2025, 1, 1), wc_operator_id=op_old.id, vehicle_id=old.id)
    assert _fallback(db, "CARD.3").vehicle.code == "VEH-OLD"

    # Events without operator matched by last name.
    _event(db, 40, datetime(2025, 6, 1), operator_name="delta luca", vehicle_id=named.id)
    assert _fallback(db, "CARD.4").vehicle.code == "VEH-NAME"

    # Nothing usable anywhere.
    _event(db, 50, datetime(2026, 3, 30), wc_operator_id=op_none.id, vehicle_code="UNKNOWN")
    assert _as_tuple(_fallback(db, "CARD.5")) == (
        None,
        "no_vehicle",
        "nessun mezzo assegnato all'operatore 'Epsilon' alla data del rifornimento",
        "Epsilon",
        str(op_none.id),
    )
    assert coded.code == "VEH-CODE"


# --------------------------------------------------------------------------- import orchestration


def test_import_counters_errors_dedup_and_write_order(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    user = _user(db)
    vehicle = _vehicle(db, user, "VEH-1", plate_number="AA111AA")
    operator = _operator(db, 1, first_name="Mario", last_name="Rossi")
    card = _card(db, "PAN-A", codice="CARD.1", current_wc_operator_id=operator.id)
    event = _event(
        db,
        900,
        datetime(2026, 3, 31, 16, 0),
        vehicle_id=vehicle.id,
        wc_operator_id=operator.id,
        operator_name="Mario Rossi",
        wc_synced_at=datetime(2026, 4, 1, 8, 0),
    )
    existing_pending = FleetUnresolvedTransaction(
        import_ref="previous",
        status="pending",
        row_index=1,
        reason_type="no_card_operator",
        reason_detail="old",
        card_code="OLD",
        fueled_at_iso="2026-03-31T16:46:00",
        liters="5.0",
    )
    resolved_same_key = FleetUnresolvedTransaction(
        import_ref="previous",
        status="resolved",
        row_index=2,
        reason_type="no_card_operator",
        reason_detail="old",
        card_code="NOPE",
        fueled_at_iso="2026-03-31T16:46:00",
        liters="7",
    )
    db.add_all([existing_pending, resolved_same_key])
    db.commit()
    existing_pending_id = str(existing_pending.id)

    rows = [
        _row(**{"N. Fatt.": " PAIROFF "}),
        _row(Data="non valida"),
        _row(Volume=None),
        _row(Identificativo="CARD.1"),
        _row(Identificativo="CARD.1"),
        _row(Targa="ZZ999ZZ", Identificativo="NOPE", Volume="7", **{"Imp. Scontato": "0"}, Km=None),
        _row(Targa="ZZ999ZZ", Identificativo="NOPE", Volume="7", Impianto=None),
        _row(Data="01/04/2026", Ora="06:00", **{"Imp. Scontato": None, "Imp. intero": None}),
        _row(Targa=None, Identificativo="OLD", Volume="5.0"),
    ]
    calls = _record_writes(db, monkeypatch)

    result = svc.import_fleet_transactions(db=db, current_user=user, file_bytes=_workbook(rows))

    assert result.imported == 2
    assert result.skipped == 7
    assert result.errors == ["riga:2: data/ora transazione non valida"]
    assert result.rows_read == 9
    assert result.matched_white_refuels == 1
    assert str(uuid.UUID(result.import_ref)) == result.import_ref
    assert calls == [
        "add:VehicleFuelLog",
        "flush",
        "add:VehicleFuelLog",
        "flush",
        "add:FleetUnresolvedTransaction",
        "flush",
        "commit",
    ]

    first, second, third = result.unresolved
    assert first == svc.UnresolvedRow(
        row_index=6,
        reason_type="no_card_operator",
        reason_detail="tessera non trovata per Identificativo=NOPE",
        targa="ZZ999ZZ",
        identificativo="NOPE",
        fueled_at_iso="2026-03-31T16:46:00",
        liters="7",
        total_cost="48.00",
        odometer_km=None,
        operator_name=None,
        wc_operator_id=None,
        card_code="NOPE",
        station_name="Stazione 1 - Paese Sintetico",
        notes_extra=(
            "Import automatico transazioni flotte | ticket=T-1 | pan=PAN-1 | prodotto=GASOLIO "
            "| identificativo=NOPE | indirizzo=Via Inventata 1"
        ),
        db_id=first.db_id,
    )
    assert first.db_id is not None
    assert second.row_index == 7
    assert second.station_name == "Paese Sintetico"
    assert second.db_id is None
    assert third.row_index == 9
    assert third.targa == "-"
    assert third.db_id == existing_pending_id

    persisted = db.scalars(
        select(FleetUnresolvedTransaction).where(
            FleetUnresolvedTransaction.import_ref == result.import_ref
        )
    ).all()
    assert [
        (str(item.id), item.row_index, item.created_by_user_id, item.status) for item in persisted
    ] == [(first.db_id, 6, user.id, "pending")]

    logs = db.scalars(select(VehicleFuelLog).order_by(VehicleFuelLog.fueled_at)).all()
    assert len(logs) == 2
    matched, plain = logs
    assert matched.wc_id == 900
    assert matched.wc_operator_id == operator.id
    assert matched.operator_name == "Mario Rossi"
    assert matched.wc_synced_at == datetime(2026, 4, 1, 8, 0)
    assert matched.liters == Decimal("26.150")
    assert matched.total_cost == Decimal("45.72")
    assert matched.odometer_km == Decimal("52707.000")
    assert matched.station_name == "Stazione 1 - Paese Sintetico"
    assert matched.recorded_by_user_id == user.id
    assert matched.notes.endswith("identificativo=CARD.1 | indirizzo=Via Inventata 1")
    assert plain.wc_id is None
    assert plain.wc_operator_id is None
    assert plain.operator_name is None
    assert plain.wc_synced_at is None
    assert plain.total_cost is None

    db.refresh(event)
    assert event.matched_fuel_log_id == matched.id
    assert event.matched_fuel_card_id == card.id
    assert event.matched_at is not None


def test_import_uses_fallback_vehicle_and_card_operator(db: Session) -> None:
    user = _user(db)
    vehicle = _vehicle(db, user, "VEH-1", plate_number="AA111AA")
    operator = _operator(db, 1, first_name="Mario", last_name="Rossi", gaia_user_id=user.id)
    _card(db, "PAN-A", codice="CARD.1", current_wc_operator_id=operator.id)
    db.add(
        VehicleAssignment(
            vehicle_id=vehicle.id,
            assignment_target_type="operator",
            operator_user_id=user.id,
            assigned_by_user_id=user.id,
            start_at=datetime(2026, 1, 1),
        )
    )
    db.commit()
    long_station = "S" * 200
    rows = [_row(Targa="ZZ999ZZ", Identificativo="CARD.1", Impianto=long_station, Città=None)]

    result = svc.import_fleet_transactions(db=db, current_user=user, file_bytes=_workbook(rows))

    assert (result.imported, result.skipped, result.errors, result.unresolved) == (1, 0, [], [])
    log = db.scalar(select(VehicleFuelLog))
    assert log.vehicle_id == vehicle.id
    assert log.operator_name == "Rossi Mario"
    assert log.wc_operator_id == operator.id
    assert log.wc_id is None
    assert log.station_name == "S" * 150


def test_import_matched_event_without_operator_keeps_card_operator(db: Session) -> None:
    user = _user(db)
    vehicle = _vehicle(db, user, "VEH-1", plate_number="AA111AA")
    operator = _operator(db, 1, first_name="Mario", last_name="Rossi")
    _card(db, "PAN-A", codice="CARD.1", current_wc_operator_id=operator.id)
    _event(db, 77, datetime(2026, 3, 31, 15, 0), vehicle_id=vehicle.id, operator_name="Rossi Mario")
    _event(db, 78, datetime(2026, 3, 31, 16, 40), vehicle_id=vehicle.id, operator_name="Altro")

    result = svc.import_fleet_transactions(
        db=db,
        current_user=user,
        file_bytes=_workbook([_row(Identificativo="CARD.1")]),
    )

    assert result.matched_white_refuels == 1
    log = db.scalar(select(VehicleFuelLog))
    assert log.wc_id == 77
    assert log.wc_operator_id == operator.id
    assert log.operator_name == "Rossi Mario"


def test_import_matched_event_without_card(db: Session) -> None:
    user = _user(db)
    vehicle = _vehicle(db, user, "VEH-1", plate_number="AA111AA")
    event = _event(
        db, 55, datetime(2026, 3, 31, 16, 0), vehicle_id=vehicle.id, operator_name="Ignoto"
    )

    result = svc.import_fleet_transactions(db=db, current_user=user, file_bytes=_workbook([_row()]))

    assert (result.imported, result.matched_white_refuels) == (1, 1)
    db.refresh(event)
    assert event.matched_fuel_card_id is None
    log = db.scalar(select(VehicleFuelLog))
    assert log.operator_name == "Ignoto"
    assert log.wc_operator_id is None


def test_import_unresolved_rows_report_fallback_operator(db: Session) -> None:
    user = _user(db)
    operator = _operator(db, 1, first_name="Mario", last_name="Rossi")
    _card(db, "PAN-A", codice="CARD.1", current_wc_operator_id=operator.id)

    result = svc.import_fleet_transactions(
        db=db,
        current_user=user,
        file_bytes=_workbook([_row(Targa="ZZ999ZZ", Identificativo="CARD.1", Km="12,9")]),
    )

    (row,) = result.unresolved
    assert (row.reason_type, row.reason_detail, row.operator_name, row.wc_operator_id) == (
        "no_vehicle",
        "operatore WC 'Rossi Mario' non collegato a utente GAIA",
        "Rossi Mario",
        str(operator.id),
    )
    assert row.odometer_km == "12"
    persisted = db.scalar(select(FleetUnresolvedTransaction))
    assert persisted.operator_name == "Rossi Mario"
    assert persisted.wc_operator_id == str(operator.id)
    assert persisted.reason_type == "no_vehicle"


def test_import_truncates_errors_to_one_hundred(db: Session) -> None:
    user = _user(db)
    rows = [_row(Data=f"bad-{index}") for index in range(105)]

    result = svc.import_fleet_transactions(db=db, current_user=user, file_bytes=_workbook(rows))

    assert (result.imported, result.skipped, result.rows_read) == (0, 105, 105)
    assert len(result.errors) == 100
    assert result.errors[-1] == "riga:100: data/ora transazione non valida"


def test_import_result_defaults() -> None:
    result = svc.FleetTransactionsImportResult(imported=0, skipped=0, errors=[], rows_read=0)
    assert result.unresolved == []
    assert result.matched_white_refuels == 0
    assert result.import_ref == ""


# --------------------------------------------------------------------------- manual resolution


def test_resolve_fleet_transactions(db: Session) -> None:
    user = _user(db)
    vehicle = _vehicle(db, user, "VEH-1")
    pending = FleetUnresolvedTransaction(
        import_ref="ref",
        status="pending",
        row_index=1,
        reason_type="no_vehicle",
        reason_detail="x",
    )
    db.add(pending)
    db.add(
        VehicleFuelLog(
            vehicle_id=vehicle.id,
            recorded_by_user_id=user.id,
            fueled_at=datetime(2026, 1, 1, 8, 0),
            liters=Decimal("3"),
        )
    )
    db.commit()
    missing_vehicle = uuid.uuid4()

    def resolution(**fields: Any) -> svc.ResolvedTransaction:
        base: dict[str, Any] = {
            "vehicle_id": vehicle.id,
            "fueled_at_iso": "2026-03-31T16:46:00",
            "liters": "10,5",
            "total_cost": "20.00",
            "odometer_km": "100",
            "card_code": "CARD.1",
            "station_name": "S" * 200,
            "notes_extra": None,
        }
        base.update(fields)
        return svc.ResolvedTransaction(**base)

    result = svc.resolve_fleet_transactions(
        db=db,
        current_user=user,
        resolutions=[
            resolution(vehicle_id=missing_vehicle),
            resolution(fueled_at_iso="bad"),
            resolution(liters="0"),
            resolution(liters="abc"),
            resolution(
                fueled_at_iso="2026-01-01T08:00:00", liters="3", total_cost=None, odometer_km=None
            ),
            resolution(unresolved_id=str(pending.id)),
            resolution(
                fueled_at_iso="2026-04-01T08:00:00", unresolved_id="not-a-uuid", station_name=None
            ),
            resolution(
                fueled_at_iso="2026-04-02T08:00:00",
                unresolved_id=str(uuid.uuid4()),
                notes_extra="custom",
            ),
            resolution(fueled_at_iso="2026-04-03T08:00:00", notes_extra="plain"),
        ],
    )

    assert result.imported == 4
    assert result.skipped == 5
    assert result.errors == [
        f"mezzo {missing_vehicle} non trovato",
        "data non valida: bad",
        f"volume non valido per riga con mezzo {vehicle.id}",
        f"volume non valido per riga con mezzo {vehicle.id}",
    ]
    db.refresh(pending)
    assert pending.status == "resolved"
    assert pending.resolved_vehicle_id == vehicle.id
    assert pending.resolved_by_user_id == user.id
    assert pending.resolved_at is not None
    logs = db.scalars(select(VehicleFuelLog).order_by(VehicleFuelLog.fueled_at)).all()
    assert [(log.station_name, log.notes) for log in logs[1:]] == [
        ("S" * 150, "Import manuale transazioni flotte (risolto da wizard)"),
        (None, "Import manuale transazioni flotte (risolto da wizard)"),
        ("S" * 150, "custom"),
        ("S" * 150, "plain"),
    ]
    assert logs[1].liters == Decimal("10.500")


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        (None, None),
        ("", None),
        ("   ", None),
        ("abc", None),
        ("0", Decimal("0")),
        ("12,5", Decimal("12.5")),
        (" 7.25 ", Decimal("7.25")),
    ],
)
def test_resolve_fleet_transactions_optional_amounts(
    db: Session, raw: str | None, expected: Decimal | None
) -> None:
    user = _user(db)
    vehicle = _vehicle(db, user, "VEH-1")

    def resolution() -> svc.ResolvedTransaction:
        return svc.ResolvedTransaction(
            vehicle_id=vehicle.id,
            fueled_at_iso="2026-05-01T09:00:00",
            liters="5",
            total_cost=raw,
            odometer_km=raw,
            card_code=None,
            station_name=None,
            notes_extra=None,
        )

    first = svc.resolve_fleet_transactions(db=db, current_user=user, resolutions=[resolution()])
    assert (first.imported, first.skipped, first.errors) == (1, 0, [])
    log = db.scalars(select(VehicleFuelLog)).one()
    assert (log.total_cost, log.odometer_km) == (expected, expected)

    # Same optional amounts again: the duplicate lookup matches the stored values.
    again = svc.resolve_fleet_transactions(db=db, current_user=user, resolutions=[resolution()])
    assert (again.imported, again.skipped, again.errors) == (0, 1, [])
    assert db.scalars(select(VehicleFuelLog)).one().id == log.id


def test_skip_unresolved_transaction(db: Session) -> None:
    user = _user(db)
    pending = FleetUnresolvedTransaction(
        import_ref="ref",
        status="pending",
        row_index=1,
        reason_type="no_vehicle",
        reason_detail="x",
    )
    db.add(pending)
    db.commit()

    assert svc.skip_unresolved_transaction(db=db, current_user=user, unresolved_id="nope") is False
    assert (
        svc.skip_unresolved_transaction(db=db, current_user=user, unresolved_id=str(uuid.uuid4()))
        is False
    )
    assert (
        svc.skip_unresolved_transaction(db=db, current_user=user, unresolved_id=str(pending.id))
        is True
    )
    db.refresh(pending)
    assert (pending.status, pending.resolved_by_user_id) == ("skipped", user.id)
    assert pending.resolved_at is not None


@pytest.mark.parametrize(
    ("vehicle_code", "expected_code"),
    [
        (None, None),
        ("", None),
        ("   ", None),
        ("--", None),
        ("UNKNOWN", None),
        ("cc-111-cc", "VEH-CODE"),
        (" CC 111 CC ", "VEH-CODE"),
        ("veh code", "VEH-CODE"),
    ],
)
def test_fallback_event_vehicle_code_table(
    db: Session, vehicle_code: str | None, expected_code: str | None
) -> None:
    user = _user(db)
    _vehicle(db, user, "VEH-CODE", plate_number="CC111CC")
    operator = _operator(db, 1, last_name="Beta", gaia_user_id=user.id)
    _card(db, "PAN-A", codice="CARD.1", current_wc_operator_id=operator.id)
    # The only event has no vehicle id: the vehicle comes from its code, if any.
    _event(
        db, 10, datetime(2026, 3, 31, 16, 0), wc_operator_id=operator.id, vehicle_code=vehicle_code
    )

    result = _fallback(db, "CARD.1")

    assert (result.vehicle.code if result.vehicle else None) == expected_code
    if expected_code is None:
        assert result.reason_type == "no_vehicle"
    else:
        assert result.reason_type is None


def test_fallback_event_without_code_falls_through_to_farther_event(db: Session) -> None:
    user = _user(db)
    _vehicle(db, user, "VEH-FAR", plate_number="FF111FF")
    operator = _operator(db, 1, last_name="Beta", gaia_user_id=user.id)
    _card(db, "PAN-A", codice="CARD.1", current_wc_operator_id=operator.id)
    _event(db, 10, datetime(2026, 3, 31, 16, 0), wc_operator_id=operator.id, vehicle_code="")
    _event(db, 11, datetime(2026, 3, 31, 12, 0), wc_operator_id=operator.id, vehicle_code=None)
    _event(db, 12, datetime(2026, 3, 1), wc_operator_id=operator.id, vehicle_code="ff 111 ff")

    assert _as_tuple(_fallback(db, "CARD.1")) == ("VEH-FAR", None, None, "Beta", str(operator.id))


# ------------------------------------------------- manual resolution: per-row outcome table


_RESOLVE_DEFAULT_NOTES = "Import manuale transazioni flotte (risolto da wizard)"


@pytest.mark.parametrize(
    ("fields", "expected_counts", "expected_error", "expected_log", "pending_status"),
    [
        # Each skip path keeps its own message; a duplicate is skipped without one.
        ({"vehicle_id": "missing"}, (0, 1), "mezzo {missing} non trovato", None, "pending"),
        ({"fueled_at_iso": ""}, (0, 1), "data non valida: ", None, "pending"),
        (
            {"liters": None},
            (0, 1),
            "volume non valido per riga con mezzo {vehicle}",
            None,
            "pending",
        ),
        (
            {"liters": "0,00"},
            (0, 1),
            "volume non valido per riga con mezzo {vehicle}",
            None,
            "pending",
        ),
        ({"fueled_at_iso": "2026-01-01T08:00:00", "liters": "3"}, (0, 1), None, None, "pending"),
        # Negative volumes are not rejected; empty station and notes fall back to None / default.
        ({"liters": "-2"}, (1, 0), None, (Decimal("-2"), None, _RESOLVE_DEFAULT_NOTES), "pending"),
        (
            {"station_name": "", "notes_extra": ""},
            (1, 0),
            None,
            (Decimal("5"), None, _RESOLVE_DEFAULT_NOTES),
            "pending",
        ),
        (
            {"station_name": "Imp", "notes_extra": "N" * 1200},
            (1, 0),
            None,
            (Decimal("5"), "Imp", "N" * 1000),
            "pending",
        ),
        # The unresolved row is marked only for a valid id of an existing row.
        (
            {"unresolved_id": ""},
            (1, 0),
            None,
            (Decimal("5"), None, _RESOLVE_DEFAULT_NOTES),
            "pending",
        ),
        (
            {"unresolved_id": "pending"},
            (1, 0),
            None,
            (Decimal("5"), None, _RESOLVE_DEFAULT_NOTES),
            "resolved",
        ),
        (
            {"vehicle_id": "missing", "unresolved_id": "pending"},
            (0, 1),
            "mezzo {missing} non trovato",
            None,
            "pending",
        ),
    ],
)
def test_resolve_fleet_transactions_row_outcome_table(
    db: Session,
    fields: dict[str, Any],
    expected_counts: tuple[int, int],
    expected_error: str | None,
    expected_log: tuple[Any, ...] | None,
    pending_status: str,
) -> None:
    user = _user(db)
    vehicle = _vehicle(db, user, "VEH-1")
    pending = FleetUnresolvedTransaction(
        import_ref="ref", status="pending", row_index=1, reason_type="no_vehicle", reason_detail="x"
    )
    db.add(pending)
    db.add(
        VehicleFuelLog(
            vehicle_id=vehicle.id,
            recorded_by_user_id=user.id,
            fueled_at=datetime(2026, 1, 1, 8, 0),
            liters=Decimal("3"),
        )
    )
    db.commit()
    missing = uuid.uuid4()
    aliases = {"missing": missing, "pending": str(pending.id)}
    base: dict[str, Any] = {
        "vehicle_id": vehicle.id,
        "fueled_at_iso": "2026-05-01T09:00:00",
        "liters": "5",
        "total_cost": None,
        "odometer_km": None,
        "card_code": None,
        "station_name": None,
        "notes_extra": None,
    }
    base.update(
        {
            key: aliases.get(value, value) if isinstance(value, str) else value
            for key, value in fields.items()
        }
    )

    result = svc.resolve_fleet_transactions(
        db=db, current_user=user, resolutions=[svc.ResolvedTransaction(**base)]
    )

    assert (result.imported, result.skipped) == expected_counts
    expected_errors = (
        []
        if expected_error is None
        else [expected_error.format(missing=missing, vehicle=vehicle.id)]
    )
    assert result.errors == expected_errors
    new_logs = db.scalars(
        select(VehicleFuelLog).where(VehicleFuelLog.fueled_at != datetime(2026, 1, 1, 8, 0))
    ).all()
    assert [(log.liters, log.station_name, log.notes) for log in new_logs] == (
        [] if expected_log is None else [expected_log]
    )
    assert all(log.recorded_by_user_id == user.id for log in new_logs)
    db.refresh(pending)
    assert pending.status == pending_status
    if pending_status == "resolved":
        assert (pending.resolved_vehicle_id, pending.resolved_by_user_id) == (vehicle.id, user.id)
    else:
        assert (pending.resolved_vehicle_id, pending.resolved_at) == (None, None)


@pytest.mark.parametrize(
    ("unresolved_id", "lookup_error", "expected_gets"),
    [
        (None, None, ["Vehicle"]),
        ("", None, ["Vehicle"]),
        ("not-a-uuid", None, ["Vehicle"]),
        ("valid", None, ["Vehicle", "FleetUnresolvedTransaction"]),
        ("valid", RuntimeError("lookup failed"), ["Vehicle", "FleetUnresolvedTransaction"]),
    ],
)
def test_resolve_fleet_transactions_lookups_writes_and_single_commit(
    db: Session,
    monkeypatch: pytest.MonkeyPatch,
    unresolved_id: str | None,
    lookup_error: Exception | None,
    expected_gets: list[str],
) -> None:
    user = _user(db)
    vehicle = _vehicle(db, user, "VEH-1")
    gets: list[str] = []
    original_get = db.get

    def get(entity: Any, ident: Any, *args: Any, **kwargs: Any) -> Any:
        gets.append(entity.__name__)
        if lookup_error is not None and entity is FleetUnresolvedTransaction:
            raise lookup_error
        return original_get(entity, ident, *args, **kwargs)

    monkeypatch.setattr(db, "get", get)
    writes = _record_writes(db, monkeypatch)
    resolution = svc.ResolvedTransaction(
        vehicle_id=vehicle.id,
        fueled_at_iso="2026-05-01T09:00:00",
        liters="5",
        total_cost=None,
        odometer_km=None,
        card_code=None,
        station_name=None,
        notes_extra=None,
        unresolved_id=str(uuid.uuid4()) if unresolved_id == "valid" else unresolved_id,
    )

    result = svc.resolve_fleet_transactions(db=db, current_user=user, resolutions=[resolution])

    # Any failure while marking the unresolved row is swallowed: the fuel log still counts.
    assert (result.imported, result.skipped, result.errors) == (1, 0, [])
    assert gets == expected_gets
    # No explicit flush: the only one is issued by Session.commit itself.
    assert writes == ["add:VehicleFuelLog", "commit", "flush"]


def test_resolve_fleet_transactions_empty_input_still_commits(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    user = _user(db)
    writes = _record_writes(db, monkeypatch)

    result = svc.resolve_fleet_transactions(db=db, current_user=user, resolutions=[])

    assert (result.imported, result.skipped, result.errors) == (0, 0, [])
    assert writes == ["commit"]
