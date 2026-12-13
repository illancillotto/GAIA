"""Characterization tests for the catasto meter reading manual service (R558).

They run on a synthetic in-memory SQLite database only.
"""

from __future__ import annotations

from collections.abc import Iterator
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.models.application_user import ApplicationUser
from app.models.catasto_phase1 import CatMeterReading, CatMeterReadingManualAudit
from app.modules.catasto.services import meter_reading_manual_service as svc
from app.modules.catasto.services.meter_reading_validation import ValidationMessage
from app.modules.utenze.models import AnagraficaCompany, AnagraficaPerson, AnagraficaSubject

DISTRETTO = UUID("00000000-0000-0000-0000-0000000000d1")
SUBJECT = UUID("00000000-0000-0000-0000-0000000000a1")
USER = ApplicationUser(id=7)


@pytest.fixture
def db() -> Iterator[Session]:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    tables = [
        AnagraficaSubject.__table__,
        AnagraficaPerson.__table__,
        AnagraficaCompany.__table__,
        CatMeterReading.__table__,
        CatMeterReadingManualAudit.__table__,
    ]
    AnagraficaSubject.metadata.create_all(engine, tables=tables)
    session = sessionmaker(bind=engine, autoflush=False)()
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


class FakeValidator:
    def __init__(
        self,
        *,
        status: str = "valid",
        messages: list[ValidationMessage] | None = None,
        display_name: str | None = "Rossi Mario",
        subject_id: UUID | None = None,
    ) -> None:
        self.status = status
        self.messages = messages or []
        self.display_name = display_name
        self.subject_id = subject_id
        self.calls: list[dict[str, Any]] = []

    def __call__(
        self, db: Session, **kwargs: Any
    ) -> tuple[str, list[ValidationMessage], dict[str, Any]]:
        self.calls.append(kwargs)
        return (
            self.status,
            self.messages,
            {
                "record_kind": "meter_reading",
                "operational_state": "active",
                "codice_fiscale_normalizzato": "CFNORM",
                "subject_id": self.subject_id,
                "subject_display_name": self.display_name,
            },
        )


@pytest.fixture
def validator(monkeypatch: pytest.MonkeyPatch):
    def _install(fake: FakeValidator) -> FakeValidator:
        monkeypatch.setattr(svc, "validate_meter_reading_row", fake)
        return fake

    return _install


def _reading(db: Session, **overrides: Any) -> CatMeterReading:
    values: dict[str, Any] = {
        "anno": 2025,
        "distretto_id": DISTRETTO,
        "punto_consegna": "PC-1",
        "matricola": "M1",
        "record_type": "CONT_TESSER",
        "note": "nota",
    }
    values.update(overrides)
    reading = CatMeterReading(**values)
    db.add(reading)
    db.flush()
    return reading


def _subject(db: Session) -> AnagraficaSubject:
    subject = AnagraficaSubject(id=SUBJECT, source_name_raw="raw")
    db.add(subject)
    db.flush()
    return subject


# --- small helpers -------------------------------------------------------------------------


def test_clean_optional_text_and_serial_normalization() -> None:
    assert svc._clean_optional_text(None) is None
    assert svc._clean_optional_text("   ") is None
    assert svc._clean_optional_text(" x ") == "x"
    assert svc._clean_optional_text(12) == "12"
    assert svc._normalize_meter_serial(None) == ""
    assert svc._normalize_meter_serial(12.0) == "12"
    assert svc._normalize_meter_serial(12.5) == "12.5"
    assert svc._normalize_meter_serial(" ab1 ") == "AB1"


def test_build_import_payload_snapshot_is_json_safe() -> None:
    stamp = datetime(2025, 1, 2, 3, 4, 5, tzinfo=UTC)
    snapshot = svc.build_import_payload_snapshot(
        {
            "excel_id": UUID(int=1),
            "lettura_iniziale": Decimal("1.5"),
            "data_lettura": stamp,
            "note": [Decimal("2"), "a"],
            "dui": {1: UUID(int=2)},
            "telefono": "123",
            "ignored": "x",
        }
    )
    assert list(snapshot) == list(svc.IMPORT_SNAPSHOT_FIELDS)
    assert snapshot["excel_id"] == str(UUID(int=1))
    assert snapshot["lettura_iniziale"] == 1.5
    assert snapshot["data_lettura"] == stamp.isoformat()
    assert snapshot["note"] == [2.0, "a"]
    assert snapshot["dui"] == {"1": str(UUID(int=2))}
    assert snapshot["telefono"] == "123"
    assert snapshot["matricola"] is None


def test_build_row_data_and_apply_manual_corrections(db: Session) -> None:
    reading = _reading(db)
    svc.apply_manual_corrections(reading, {"note": "  ", "matricola": " M2 ", "ignored": "x"})
    assert reading.note is None
    assert reading.matricola == "M2"
    assert reading.punto_consegna == "PC-1"
    row = svc.build_row_data_from_reading(reading)
    assert list(row) == list(svc.IMPORT_SNAPSHOT_FIELDS)
    assert row["matricola"] == "M2"
    assert row["punto_consegna"] == "PC-1"


def test_subject_display_name_variants(db: Session) -> None:
    assert svc._subject_display_name(db, None) is None
    _subject(db)
    assert svc._subject_display_name(db, SUBJECT) is None
    company = AnagraficaCompany(
        subject_id=SUBJECT, ragione_sociale="", partita_iva="P1", codice_fiscale="C1"
    )
    db.add(company)
    db.flush()
    assert svc._subject_display_name(db, SUBJECT) == "P1"
    company.ragione_sociale = "Acme"
    db.flush()
    assert svc._subject_display_name(db, SUBJECT) == "Acme"
    person = AnagraficaPerson(
        subject_id=SUBJECT, cognome="", nome="", codice_fiscale="RSSMRA80A01H501U"
    )
    db.add(person)
    db.flush()
    assert svc._subject_display_name(db, SUBJECT) == "RSSMRA80A01H501U"
    person.cognome = "Rossi"
    person.nome = "Mario"
    db.flush()
    assert svc._subject_display_name(db, SUBJECT) == "Rossi Mario"


# --- revalidate_meter_reading --------------------------------------------------------------


def test_revalidate_applies_resolution_and_reports_duplicates(db: Session, validator) -> None:
    fake = validator(
        FakeValidator(messages=[ValidationMessage("warning", "W", "attenzione", "note")])
    )
    _reading(db, matricola="M1")
    reading = _reading(db, matricola="m1", punto_consegna="PC-1", note="altra")
    reading.matricola = " m1 "
    assert svc.revalidate_meter_reading(db, reading) == "Rossi Mario"
    call = fake.calls[0]
    assert call["duplicate_key_seen"] is True
    assert call["distretto_id"] == str(DISTRETTO)
    assert call["allow_missing_distretto"] is False
    assert call["anno"] == 2025
    assert call["row_data"]["matricola"] == " m1 "
    assert reading.record_kind == "meter_reading"
    assert reading.operational_state == "active"
    assert reading.codice_fiscale_normalizzato == "CFNORM"
    assert reading.subject_id is None
    assert reading.validation_status == "valid"
    assert reading.validation_messages == [
        {"level": "warning", "code": "W", "message": "attenzione", "field": "note"}
    ]


def test_revalidate_without_distretto_falls_back_to_subject_lookup(db: Session, validator) -> None:
    _subject(db)
    db.add(AnagraficaCompany(subject_id=SUBJECT, ragione_sociale="Acme", partita_iva="P1"))
    fake = validator(FakeValidator(display_name=None, subject_id=SUBJECT))
    reading = _reading(db, distretto_id=None)
    assert svc.revalidate_meter_reading(db, reading) == "Acme"
    assert fake.calls[0]["duplicate_key_seen"] is False
    assert fake.calls[0]["distretto_id"] is None
    assert fake.calls[0]["allow_missing_distretto"] is True
    assert reading.subject_id == SUBJECT


@pytest.mark.parametrize(
    ("messages", "expected"),
    [
        (
            [
                ValidationMessage("warning", "W", "solo warning"),
                ValidationMessage("error", "E", "bloccante"),
            ],
            "bloccante",
        ),
        ([ValidationMessage("warning", "W", "solo warning")], "Correzione non valida."),
    ],
)
def test_revalidate_error_raises_first_error(db: Session, validator, messages, expected) -> None:
    validator(FakeValidator(status="error", messages=messages))
    reading = _reading(db)
    with pytest.raises(ValueError) as excinfo:
        svc.revalidate_meter_reading(db, reading)
    assert str(excinfo.value) == expected
    assert reading.validation_status == "error"
    assert len(reading.validation_messages) == len(messages)


# --- update_meter_reading_manual_corrections ------------------------------------------------


def _audits(db: Session) -> list[CatMeterReadingManualAudit]:
    return [item for item in db.new if isinstance(item, CatMeterReadingManualAudit)]


def test_update_tracks_corrections_against_import_snapshot_and_audits(
    db: Session, validator
) -> None:
    fake = validator(FakeValidator(display_name="Bianchi"))
    reading = _reading(
        db,
        note="nota",
        codice_fiscale="CF0",
        import_payload_json={"note": " nota ", "matricola": "M0", "codice_fiscale": "CF0"},
        manual_corrections={"note": "stale", "tipologia_idrante": "T"},
    )
    db.commit()
    before = datetime.now(UTC)
    result = svc.update_meter_reading_manual_corrections(
        db,
        reading=reading,
        payload={
            "note": "nota",
            "matricola": " M9 ",
            "codice_fiscale": " CF1 ",
            "intervento_da_eseguire": "  ",
            "change_note": "  motivo  ",
            "excel_id": "ignored",
        },
        current_user=USER,
    )
    assert result == "Bianchi"
    assert len(fake.calls) == 1
    assert reading.manual_corrections == {
        "tipologia_idrante": "T",
        "matricola": "M9",
        "codice_fiscale": "CF1",
    }
    assert reading.note == "nota"
    assert reading.matricola == "M9"
    assert reading.codice_fiscale == "CF1"
    assert reading.intervento_da_eseguire is None
    assert reading.manual_override_updated_by == 7
    assert reading.manual_override_updated_at >= before
    audits = _audits(db)
    assert len(audits) == 1
    audit = audits[0]
    assert audit.meter_reading_id == reading.id
    assert audit.changed_by == 7
    assert audit.change_note == "motivo"
    assert audit.previous_values == {
        "punto_consegna": "PC-1",
        "matricola": "M1",
        "record_type": "CONT_TESSER",
        "tipologia_idrante": None,
        "codice_fiscale": "CF0",
        "note": "nota",
        "intervento_da_eseguire": None,
    }
    assert audit.new_values == {
        "punto_consegna": "PC-1",
        "matricola": "M9",
        "record_type": "CONT_TESSER",
        "tipologia_idrante": None,
        "codice_fiscale": "CF1",
        "note": "nota",
        "intervento_da_eseguire": None,
    }
    # No flush or commit inside the service: the audit is still pending.
    assert db.execute(select(CatMeterReadingManualAudit)).first() is None


def test_update_with_non_dict_snapshot_and_corrections(db: Session, validator) -> None:
    validator(FakeValidator(display_name="X"))
    reading = _reading(
        db, note="nota", import_payload_json=["not", "a", "dict"], manual_corrections=["x"]
    )
    result = svc.update_meter_reading_manual_corrections(
        db,
        reading=reading,
        payload={"note": " nota ", "record_type": None},
        current_user=USER,
    )
    assert result == "X"
    # A non-dict snapshot counts as empty: "note" becomes a correction, a None record_type does not.
    assert reading.record_type is None
    assert reading.manual_corrections == {"note": "nota"}
    assert reading.manual_override_updated_by == 7
    assert len(_audits(db)) == 1
    assert _audits(db)[0].change_note is None


def test_update_with_identical_values_adds_no_audit(db: Session, validator) -> None:
    validator(FakeValidator(display_name=None))
    reading = _reading(
        db, note="nota", import_payload_json={"note": "nota"}, manual_corrections={"note": "x"}
    )
    result = svc.update_meter_reading_manual_corrections(
        db,
        reading=reading,
        payload={"note": " nota "},
        current_user=USER,
    )
    assert result is None
    assert reading.note == "nota"
    assert reading.manual_corrections is None
    assert reading.manual_override_updated_by == 7
    assert _audits(db) == []


def test_update_with_empty_payload_adds_no_audit(db: Session, validator) -> None:
    validator(FakeValidator(display_name="Y"))
    reading = _reading(db, import_payload_json=None, manual_corrections={"note": "x"})
    result = svc.update_meter_reading_manual_corrections(
        db, reading=reading, payload={}, current_user=USER
    )
    assert result == "Y"
    assert reading.manual_corrections == {"note": "x"}
    assert _audits(db) == []


def test_update_propagates_validation_error_without_audit(db: Session, validator) -> None:
    validator(
        FakeValidator(status="error", messages=[ValidationMessage("error", "E", "non valida")])
    )
    reading = _reading(db, manual_corrections=None)
    with pytest.raises(ValueError, match="non valida"):
        svc.update_meter_reading_manual_corrections(
            db, reading=reading, payload={"note": "nuova"}, current_user=USER
        )
    assert reading.note == "nuova"
    assert reading.manual_corrections is None
    assert reading.manual_override_updated_by is None
    assert _audits(db) == []


# --- validate_meter_reading_manually ---------------------------------------------------------


def test_validate_manually_rejects_blocking_errors(db: Session) -> None:
    reading = _reading(db, validation_status="error")
    with pytest.raises(ValueError, match="Impossibile validare manualmente"):
        svc.validate_meter_reading_manually(db, reading=reading, current_user=USER)


def test_validate_manually_noop_when_already_valid(db: Session) -> None:
    reading = _reading(db, validation_status="valid", validation_messages=None)
    assert svc.validate_meter_reading_manually(db, reading=reading, current_user=USER) is None
    assert reading.manual_override_updated_by is None
    assert _audits(db) == []


@pytest.mark.parametrize(
    ("change_note", "expected_note"),
    [(None, "Validazione manuale lettura confermata."), (" ok ", "ok")],
)
def test_validate_manually_drops_warnings_and_audits(
    db: Session, change_note, expected_note
) -> None:
    _subject(db)
    db.add(AnagraficaCompany(subject_id=SUBJECT, ragione_sociale="Acme", partita_iva="P1"))
    messages = [{"level": "warning", "message": "w"}, {"level": "info", "message": "i"}, "raw"]
    reading = _reading(
        db, validation_status="warning", validation_messages=messages, subject_id=SUBJECT
    )
    result = svc.validate_meter_reading_manually(
        db, reading=reading, current_user=USER, change_note=change_note
    )
    assert result == "Acme"
    assert reading.validation_status == "valid"
    assert reading.validation_messages == [{"level": "info", "message": "i"}, "raw"]
    assert reading.manual_override_updated_by == 7
    audit = _audits(db)[0]
    assert audit.change_note == expected_note
    assert audit.previous_values == {
        "validation_status": "warning",
        "validation_messages": messages,
    }
    assert audit.new_values == {
        "validation_status": "valid",
        "validation_messages": [{"level": "info", "message": "i"}, "raw"],
    }
