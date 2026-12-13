from __future__ import annotations

from datetime import date, datetime
from io import BytesIO

from openpyxl import Workbook
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base
from app.core.security import hash_password
from app.models.application_user import ApplicationUser, ApplicationUserRole
from app.modules.operazioni.models.fuel_cards import FuelCard, FuelCardAssignmentHistory
from app.modules.operazioni.models.wc_operator import WCOperator
from app.modules.operazioni.services import import_fuel_cards as fuel_cards_service
from app.modules.operazioni.services.import_fuel_cards import (
    _build_operator_lookup,
    _match_operator,
    _normalize_key,
    _normalize_text,
    _parse_bool,
    _parse_date,
    _parse_rows,
    import_fuel_cards,
)

engine = create_engine(
    "sqlite://",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)
TEST_TABLES = [
    ApplicationUser.__table__,
    WCOperator.__table__,
    FuelCard.__table__,
    FuelCardAssignmentHistory.__table__,
]


def setup_function() -> None:
    Base.metadata.drop_all(bind=engine, tables=TEST_TABLES)
    Base.metadata.create_all(bind=engine, tables=TEST_TABLES)


def _make_workbook(rows: list[list[object]]) -> bytes:
    workbook = Workbook()
    worksheet = workbook.active
    for row in rows:
        worksheet.append(row)
    buffer = BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()


def _create_user(db: Session) -> ApplicationUser:
    user = ApplicationUser(
        username="fuelcards-admin",
        email="fuelcards-admin@example.local",
        password_hash=hash_password("secret123"),
        role=ApplicationUserRole.ADMIN.value,
        is_active=True,
        module_operazioni=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def _create_operator(db: Session, *, wc_id: int, first_name: str, last_name: str) -> WCOperator:
    operator = WCOperator(
        wc_id=wc_id,
        first_name=first_name,
        last_name=last_name,
        enabled=True,
    )
    db.add(operator)
    db.commit()
    db.refresh(operator)
    return operator


def test_helper_parsers_cover_supported_formats() -> None:
    assert _normalize_text("  Mario   Rossi  ") == "Mario Rossi"
    assert _normalize_text(123) == "123"
    assert _normalize_text("   ") is None
    assert _normalize_key("Rossi, Mario") == "ROSSIMARIO"
    assert _normalize_key(None) is None

    assert _parse_bool(True) is True
    assert _parse_bool("sì") is True
    assert _parse_bool("bloc") is True
    assert _parse_bool("no") is False
    assert _parse_bool(None) is False

    assert _parse_date(datetime(2026, 6, 22, 10, 30)) == date(2026, 6, 22)
    assert _parse_date(date(2026, 6, 23)) == date(2026, 6, 23)
    assert _parse_date(None) is None
    assert _parse_date("   ") is None
    assert _parse_date("24/06/2026") == date(2026, 6, 24)
    assert _parse_date("2026-06-25") == date(2026, 6, 25)
    assert _parse_date("26-06-2026") == date(2026, 6, 26)
    assert _parse_date("bad") is None


def test_parse_rows_returns_empty_for_missing_headers(monkeypatch) -> None:
    assert _parse_rows(_make_workbook([])) == []

    class _FakeWorksheet:
        def iter_rows(self, *, values_only: bool):
            assert values_only is True
            return [(None, None), ("", "  ")]

    class _FakeWorkbook:
        active = _FakeWorksheet()

    monkeypatch.setattr(fuel_cards_service, "load_workbook", lambda filename, data_only: _FakeWorkbook())

    assert _parse_rows(b"ignored") == []


def test_parse_rows_and_operator_matching_handle_blank_prefix_and_variants() -> None:
    file_bytes = _make_workbook(
        [
            [None, None],
            ["PAN", "Driver"],
            ["1111", "Rossi, Mario (turno A)"],
            [None, "   "],
            ["2222", "Verdi Luigi"],
        ]
    )

    rows = _parse_rows(file_bytes)

    assert rows == [
        {"PAN": "1111", "Driver": "Rossi, Mario (turno A)"},
        {"PAN": "2222", "Driver": "Verdi Luigi"},
    ]

    with TestingSessionLocal() as db:
        rossi = _create_operator(db, wc_id=1, first_name="Mario", last_name="Rossi")
        _create_operator(db, wc_id=2, first_name="Luigi", last_name="Verdi")

        lookup = _build_operator_lookup(db)

        assert lookup["ROSSIMARIO"].id == rossi.id
        assert _match_operator("Rossi Mario", lookup).id == rossi.id
        assert _match_operator("Rossi, Mario (note)", lookup).id == rossi.id
        assert _match_operator("   ", lookup) is None
        assert _match_operator(None, lookup) is None
        assert _match_operator("Operatore Sconosciuto", lookup) is None


def test_import_fuel_cards_creates_cards_tracks_unmatched_and_missing_pan() -> None:
    workbook = _make_workbook(
        [
            ["PAN", "Driver", "Bloccata", "Data Scadenza", "Codice", "Sigla", "COD", "N. Carta/Emissione", "Prodotti"],
            ["1111", "Rossi Mario", "sì", "24/06/2026", "C-1", "SIG-1", "COD-1", "EM-1", "Gasolio"],
            [None, "Manca Pan", "no", None, None, None, None, None, None],
            ["2222", "Driver Non Mappato", "no", "2026-06-25", "C-2", "SIG-2", "COD-2", "EM-2", "Benzina"],
        ]
    )

    with TestingSessionLocal() as db:
        user = _create_user(db)
        operator = _create_operator(db, wc_id=1, first_name="Mario", last_name="Rossi")

        result = import_fuel_cards(db=db, current_user=user, file_bytes=workbook)

        cards = db.scalars(select(FuelCard).order_by(FuelCard.pan.asc())).all()
        assignments = db.scalars(select(FuelCardAssignmentHistory)).all()

        assert result.imported == 2
        assert result.updated == 0
        assert result.skipped == 1
        assert result.assignments_created == 1
        assert result.assignments_closed == 0
        assert result.rows_read == 3
        assert result.unmatched_drivers == 1
        assert result.errors == ["riga:2: PAN mancante"]

        assert [card.pan for card in cards] == ["1111", "2222"]
        assert cards[0].current_wc_operator_id == operator.id
        assert cards[0].is_blocked is True
        assert cards[0].expires_at == date(2026, 6, 24)
        assert cards[1].current_wc_operator_id is None
        assert cards[1].expires_at == date(2026, 6, 25)

        assert len(assignments) == 1
        assert assignments[0].fuel_card_id == cards[0].id
        assert assignments[0].wc_operator_id == operator.id
        assert assignments[0].end_at is None


def test_import_fuel_cards_updates_existing_cards_and_handles_assignment_transfer() -> None:
    workbook = _make_workbook(
        [
            ["PAN", "Driver", "Bloccata", "Data Scadenza", "Codice", "Sigla", "COD", "N. Carta/Emissione", "Prodotti"],
            ["PAN-SAME", "Rossi Mario", "no", "24/06/2026", "SAME", "SIG-S", "COD-S", "EM-S", "Gasolio"],
            ["PAN-MOVE", "Bianchi Luca", "true", "25/06/2026", "MOVE", "SIG-M", "COD-M", "EM-M", "Benzina"],
        ]
    )

    with TestingSessionLocal() as db:
        user = _create_user(db)
        rossi = _create_operator(db, wc_id=1, first_name="Mario", last_name="Rossi")
        bianchi = _create_operator(db, wc_id=2, first_name="Luca", last_name="Bianchi")

        same_card = FuelCard(
            pan="PAN-SAME",
            codice="SAME",
            sigla="SIG-S",
            cod="COD-S",
            card_number_emissione="EM-S",
            expires_at=date(2026, 6, 24),
            prodotti="Gasolio",
            is_blocked=False,
            current_driver_raw="Rossi Mario",
            current_wc_operator_id=rossi.id,
        )
        moving_card = FuelCard(
            pan="PAN-MOVE",
            codice="OLD",
            sigla="OLD",
            cod="OLD",
            card_number_emissione="OLD",
            expires_at=date(2026, 6, 1),
            prodotti="Old",
            is_blocked=False,
            current_driver_raw="Rossi Mario",
            current_wc_operator_id=rossi.id,
        )
        db.add_all([same_card, moving_card])
        db.commit()
        db.refresh(same_card)
        db.refresh(moving_card)

        same_assignment = FuelCardAssignmentHistory(
            fuel_card_id=same_card.id,
            wc_operator_id=rossi.id,
            driver_raw="Rossi Mario",
            start_at=datetime(2026, 6, 1, 7, 0),
            end_at=None,
            changed_by_user_id=user.id,
            source="excel_import",
            note="Import iniziale carta carburante",
        )
        initial_assignment = FuelCardAssignmentHistory(
            fuel_card_id=moving_card.id,
            wc_operator_id=rossi.id,
            driver_raw="Rossi Mario",
            start_at=datetime(2026, 6, 1, 8, 0),
            end_at=None,
            changed_by_user_id=user.id,
            source="excel_import",
            note="Import iniziale carta carburante",
        )
        db.add_all([same_assignment, initial_assignment])
        db.commit()

        result = import_fuel_cards(db=db, current_user=user, file_bytes=workbook)

        db.refresh(same_card)
        db.refresh(moving_card)
        assignments = db.scalars(
            select(FuelCardAssignmentHistory)
            .where(FuelCardAssignmentHistory.fuel_card_id == moving_card.id)
            .order_by(FuelCardAssignmentHistory.start_at.asc())
        ).all()

        assert result.imported == 0
        assert result.updated == 1
        assert result.skipped == 1
        assert result.assignments_created == 1
        assert result.assignments_closed == 1
        assert result.unmatched_drivers == 0

        assert same_card.current_wc_operator_id == rossi.id
        assert moving_card.current_wc_operator_id == bianchi.id
        assert moving_card.is_blocked is True
        assert moving_card.codice == "MOVE"
        assert moving_card.expires_at == date(2026, 6, 25)

        assert len(assignments) == 2
        assert assignments[0].wc_operator_id == rossi.id
        assert assignments[0].end_at is not None
        assert "Chiusura per cambio driver" in (assignments[0].note or "")
        assert assignments[1].wc_operator_id == bianchi.id
        assert assignments[1].end_at is None
        assert assignments[1].note == "Cambio driver rilevato da import Excel"


def test_build_operator_lookup_keeps_first_operator_for_duplicate_names() -> None:
    with TestingSessionLocal() as db:
        first = _create_operator(db, wc_id=1, first_name="Anna", last_name="Neri")
        _create_operator(db, wc_id=2, first_name="Anna", last_name="Neri")

        lookup = _build_operator_lookup(db)

        assert lookup["NERIANNA"].id == first.id
        assert lookup["ANNANERI"].id == first.id


def _existing_card(pan: str, *, prodotti: str, driver: str | None, operator_id) -> FuelCard:
    return FuelCard(
        pan=pan,
        codice=f"C-{pan}",
        sigla=f"S-{pan}",
        cod=f"D-{pan}",
        card_number_emissione=f"E-{pan}",
        expires_at=date(2026, 7, 1),
        prodotti=prodotti,
        is_blocked=False,
        current_driver_raw=driver,
        current_wc_operator_id=operator_id,
    )


def test_import_fuel_cards_partial_update_skip_transfer_notes_and_call_order(monkeypatch) -> None:
    header = ["PAN", "Driver", "Bloccata", "Data Scadenza", "Codice", "Sigla", "COD", "N. Carta/Emissione", "Prodotti"]
    workbook = _make_workbook(
        [
            header,
            ["P-PART", "Ignoto Tizio", "no", "01/07/2026", "C-P-PART", "S-P-PART", "D-P-PART", "E-P-PART", "Nuovo"],
            ["P-SAME", None, "no", "01/07/2026", "C-P-SAME", "S-P-SAME", "D-P-SAME", "E-P-SAME", "Gasolio"],
            ["P-NEW", "Rossi Mario", "no", None, None, None, None, None, None],
            ["P-NONOTE", "Bianchi Luca", "no", "01/07/2026", "C-P-NONOTE", "S-P-NONOTE", "D-P-NONOTE", "E-P-NONOTE", "G"],
            ["P-NOTE", "Bianchi Luca", "no", "01/07/2026", "C-P-NOTE", "S-P-NOTE", "D-P-NOTE", "E-P-NOTE", "G"],
        ]
    )

    with TestingSessionLocal() as db:
        user = _create_user(db)
        rossi = _create_operator(db, wc_id=1, first_name="Mario", last_name="Rossi")
        bianchi = _create_operator(db, wc_id=2, first_name="Luca", last_name="Bianchi")
        partial = _existing_card("P-PART", prodotti="Vecchio", driver="Ignoto Tizio", operator_id=None)
        same = _existing_card("P-SAME", prodotti="Gasolio", driver=None, operator_id=None)
        no_note = _existing_card("P-NONOTE", prodotti="G", driver="Rossi Mario", operator_id=rossi.id)
        with_note = _existing_card("P-NOTE", prodotti="G", driver="Rossi Mario", operator_id=rossi.id)
        db.add_all([partial, same, no_note, with_note])
        db.commit()
        for card, note in ((no_note, None), (with_note, "  Nota storica  ")):
            db.add(
                FuelCardAssignmentHistory(
                    fuel_card_id=card.id,
                    wc_operator_id=rossi.id,
                    driver_raw="Rossi Mario",
                    start_at=datetime(2026, 6, 1, 8, 0),
                    end_at=None,
                    changed_by_user_id=user.id,
                    source="excel_import",
                    note=note,
                )
            )
        db.commit()

        calls: list[tuple[str, ...]] = []
        original_add, original_flush, original_commit = db.add, db.flush, db.commit

        def record_add(instance, *args, **kwargs):
            calls.append(("add", type(instance).__name__, getattr(instance, "note", None) or ""))
            return original_add(instance, *args, **kwargs)

        def record_flush(*args, **kwargs):
            calls.append(("flush",))
            return original_flush(*args, **kwargs)

        def record_commit(*args, **kwargs):
            calls.append(("commit",))
            return original_commit(*args, **kwargs)

        monkeypatch.setattr(db, "add", record_add)
        monkeypatch.setattr(db, "flush", record_flush)
        monkeypatch.setattr(db, "commit", record_commit)

        result = import_fuel_cards(db=db, current_user=user, file_bytes=workbook)

        monkeypatch.undo()
        assert calls == [
            ("add", "FuelCard", ""),
            ("flush",),
            ("add", "FuelCardAssignmentHistory", "Import iniziale carta carburante"),
            ("add", "FuelCardAssignmentHistory", "Cambio driver rilevato da import Excel"),
            ("add", "FuelCardAssignmentHistory", "Cambio driver rilevato da import Excel"),
            ("commit",),
            ("flush",),  # Session.commit flushes pending changes through session.flush().
        ]
        assert result.imported == 1
        assert result.updated == 3
        assert result.skipped == 1
        assert result.assignments_created == 3
        assert result.assignments_closed == 2
        assert result.rows_read == 5
        assert result.unmatched_drivers == 1
        assert result.errors == []

        db.refresh(partial)
        db.refresh(same)
        assert partial.prodotti == "Nuovo"
        assert partial.codice == "C-P-PART"
        assert partial.current_driver_raw == "Ignoto Tizio"
        assert partial.current_wc_operator_id is None
        assert same.prodotti == "Gasolio"
        assert same.current_driver_raw is None

        new_card = db.scalar(select(FuelCard).where(FuelCard.pan == "P-NEW"))
        assert new_card.current_wc_operator_id == rossi.id
        assert new_card.codice is None
        assert new_card.expires_at is None

        closed_notes = {
            card.pan: db.scalar(
                select(FuelCardAssignmentHistory.note).where(
                    FuelCardAssignmentHistory.fuel_card_id == card.id,
                    FuelCardAssignmentHistory.wc_operator_id == rossi.id,
                )
            )
            for card in (no_note, with_note)
        }
        assert closed_notes == {
            "P-NONOTE": "Chiusura per cambio driver da import Excel",
            "P-NOTE": "Nota storica | Chiusura per cambio driver da import Excel",
        }
        db.refresh(no_note)
        assert no_note.current_wc_operator_id == bianchi.id
        assert no_note.current_driver_raw == "Bianchi Luca"


ASSIGNMENT_CASES = [
    # (id, driver, open assignment operator, expected card operator, expected counters, expected history rows)
    (
        "no_driver",
        None,
        None,
        None,
        {"unmatched_drivers": 0, "assignments_created": 0, "assignments_closed": 0},
        [],
    ),
    (
        "unmatched_driver",
        "Ignoto Tizio",
        None,
        None,
        {"unmatched_drivers": 1, "assignments_created": 0, "assignments_closed": 0},
        [],
    ),
    (
        "unmatched_driver_keeps_open_assignment",
        "Ignoto Tizio",
        "Rossi",
        None,
        {"unmatched_drivers": 1, "assignments_created": 0, "assignments_closed": 0},
        [("Rossi", "Rossi Mario", False, "Storico")],
    ),
    (
        "matched_without_assignment",
        "Rossi Mario",
        None,
        "Rossi",
        {"unmatched_drivers": 0, "assignments_created": 1, "assignments_closed": 0},
        [("Rossi", "Rossi Mario", True, "Import iniziale carta carburante")],
    ),
    (
        "matched_same_operator",
        "Mario Rossi",
        "Rossi",
        "Rossi",
        {"unmatched_drivers": 0, "assignments_created": 0, "assignments_closed": 0},
        [("Rossi", "Rossi Mario", False, "Storico")],
    ),
    (
        "matched_other_operator",
        "Bianchi, Luca (sostituto)",
        "Rossi",
        "Bianchi",
        {"unmatched_drivers": 0, "assignments_created": 1, "assignments_closed": 1},
        [
            ("Rossi", "Rossi Mario", "closed", "Storico | Chiusura per cambio driver da import Excel"),
            ("Bianchi", "Bianchi, Luca (sostituto)", True, "Cambio driver rilevato da import Excel"),
        ],
    ),
]


def test_import_fuel_cards_driver_matching_and_assignment_table() -> None:
    for case_id, driver, existing, expected_operator, expected_counters, expected_rows in ASSIGNMENT_CASES:
        setup_function()
        with TestingSessionLocal() as db:
            user = _create_user(db)
            operators = {
                "Rossi": _create_operator(db, wc_id=1, first_name="Mario", last_name="Rossi"),
                "Bianchi": _create_operator(db, wc_id=2, first_name="Luca", last_name="Bianchi"),
            }
            names = {operator.id: name for name, operator in operators.items()}
            card = _existing_card("P-1", prodotti="G", driver=None, operator_id=None)
            db.add(card)
            db.commit()
            history_start = datetime(2026, 6, 1, 8, 0)
            if existing is not None:
                db.add(
                    FuelCardAssignmentHistory(
                        fuel_card_id=card.id,
                        wc_operator_id=operators[existing].id,
                        driver_raw="Rossi Mario",
                        start_at=history_start,
                        end_at=None,
                        changed_by_user_id=user.id,
                        source="manual",
                        note="Storico",
                    )
                )
                db.commit()
            workbook = _make_workbook([["PAN", "Driver"], ["P-1", driver]])

            result = import_fuel_cards(db=db, current_user=user, file_bytes=workbook)

            counters = {key: getattr(result, key) for key in expected_counters}
            assert counters == expected_counters, case_id
            assert result.rows_read == 1, case_id
            assert result.errors == [], case_id
            db.refresh(card)
            assert names.get(card.current_wc_operator_id) == expected_operator, case_id
            assert card.current_driver_raw == driver, case_id

            history = db.scalars(
                select(FuelCardAssignmentHistory).order_by(FuelCardAssignmentHistory.start_at)
            ).all()
            rows = []
            for item in history:
                if item.end_at is None:
                    state = item.start_at != history_start
                else:
                    state = "closed"
                    assert item.end_at == history[-1].start_at, case_id
                rows.append((names[item.wc_operator_id], item.driver_raw, state, item.note))
                if state is True:
                    assert item.source == "excel_import", case_id
                    assert item.changed_by_user_id == user.id, case_id
            assert rows == expected_rows, case_id


CLOSING_SUFFIX = "Chiusura per cambio driver da import Excel"
CLOSING_NOTE_CASES = [
    (None, CLOSING_SUFFIX),
    ("", CLOSING_SUFFIX),
    ("   ", " | " + CLOSING_SUFFIX),
    ("  Storico  ", "Storico | " + CLOSING_SUFFIX),
    ("x" * 990, ("x" * 990 + " | " + CLOSING_SUFFIX)[:1000]),
]


def test_import_fuel_cards_transfer_closing_note_table() -> None:
    for previous_note, expected_note in CLOSING_NOTE_CASES:
        setup_function()
        with TestingSessionLocal() as db:
            user = _create_user(db)
            rossi = _create_operator(db, wc_id=1, first_name="Mario", last_name="Rossi")
            _create_operator(db, wc_id=2, first_name="Luca", last_name="Bianchi")
            card = _existing_card("P-1", prodotti="G", driver="Rossi Mario", operator_id=rossi.id)
            db.add(card)
            db.commit()
            previous = FuelCardAssignmentHistory(
                fuel_card_id=card.id,
                wc_operator_id=rossi.id,
                driver_raw="Rossi Mario",
                start_at=datetime(2026, 6, 1, 8, 0),
                end_at=None,
                changed_by_user_id=user.id,
                source="manual",
                note=previous_note,
            )
            db.add(previous)
            db.commit()

            result = import_fuel_cards(
                db=db, current_user=user, file_bytes=_make_workbook([["PAN", "Driver"], ["P-1", "Bianchi Luca"]])
            )

            assert (result.assignments_closed, result.assignments_created) == (1, 1), previous_note
            db.refresh(previous)
            assert previous.note == expected_note, previous_note
            assert len(previous.note) <= 1000
            assert previous.end_at is not None
