"""Characterization tests for the utenze person history snapshots (R525).

They run on a synthetic in-memory SQLite database only.
"""

from __future__ import annotations

from collections.abc import Iterator
from datetime import UTC, date, datetime

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.modules.utenze.models import AnagraficaPerson, AnagraficaPersonSnapshot, AnagraficaSubject
from app.modules.utenze.services.person_history_service import (
    persist_person_source_snapshot,
    person_to_snapshot_payload,
    snapshot_person_if_changed,
)

COLLECTED_AT = datetime(2026, 3, 4, 5, 6, 7, tzinfo=UTC)
VALID_FROM = datetime(2025, 1, 2, 3, 4, 5, tzinfo=UTC)


@pytest.fixture
def db() -> Iterator[Session]:
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    tables = [
        AnagraficaSubject.__table__,
        AnagraficaPerson.__table__,
        AnagraficaPersonSnapshot.__table__,
    ]
    AnagraficaSubject.metadata.create_all(engine, tables=tables)
    session = sessionmaker(bind=engine, autoflush=False)()
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


def _person(
    db: Session, *, cognome: str = "Rossi", codice_fiscale: str = "RSSMRA80A01H501U"
) -> AnagraficaPerson:
    subject = AnagraficaSubject(source_name_raw=f"{cognome} Mario")
    db.add(subject)
    db.flush()
    person = AnagraficaPerson(
        subject_id=subject.id,
        cognome=cognome,
        nome="Mario",
        codice_fiscale=codice_fiscale,
        data_nascita=date(1980, 1, 1),
        comune_nascita="Roma",
        indirizzo="Via Sintetica 1",
        comune_residenza="Oristano",
        cap="09170",
        email="mario@example.invalid",
        telefono="000",
        note="nota",
    )
    db.add(person)
    db.flush()
    return person


def _snapshots(db: Session) -> list[AnagraficaPersonSnapshot]:
    return list(
        db.scalars(select(AnagraficaPersonSnapshot).order_by(AnagraficaPersonSnapshot.collected_at))
    )


def test_person_to_snapshot_payload_lists_person_fields(db: Session) -> None:
    person = _person(db)

    assert person_to_snapshot_payload(person) == {
        "cognome": "Rossi",
        "nome": "Mario",
        "codice_fiscale": "RSSMRA80A01H501U",
        "data_nascita": date(1980, 1, 1),
        "comune_nascita": "Roma",
        "indirizzo": "Via Sintetica 1",
        "comune_residenza": "Oristano",
        "cap": "09170",
        "email": "mario@example.invalid",
        "telefono": "000",
        "note": "nota",
    }


def test_snapshot_person_if_changed_skips_missing_or_unchanged_person(db: Session) -> None:
    person = _person(db)

    assert snapshot_person_if_changed(db, None, {}, source_system="gaia") is False
    assert (
        snapshot_person_if_changed(
            db, person, person_to_snapshot_payload(person), source_system="gaia"
        )
        is False
    )
    assert list(db.new) == []


def test_snapshot_person_if_changed_records_current_person_state(db: Session) -> None:
    person = _person(db)
    new_data = {**person_to_snapshot_payload(person), "cognome": "Bianchi"}

    created = snapshot_person_if_changed(
        db,
        person,
        new_data,
        source_system="csv",
        source_ref="row-1",
        collected_at=COLLECTED_AT,
    )

    assert created is True
    (pending,) = list(db.new)
    assert pending.cognome == "Rossi"
    assert pending.source_system == "csv"
    assert pending.source_ref == "row-1"
    assert pending.collected_at == COLLECTED_AT
    assert pending.valid_from == (person.updated_at or person.created_at)
    assert pending.note == "nota"


def test_snapshot_person_if_changed_defaults_collected_at_to_now(db: Session) -> None:
    person = _person(db)
    before = datetime.now(UTC)

    assert snapshot_person_if_changed(db, person, {}, source_system="gaia") is True

    (pending,) = list(db.new)
    assert before <= pending.collected_at <= datetime.now(UTC)


def test_persist_snapshot_skips_missing_person(db: Session) -> None:
    assert (
        persist_person_source_snapshot(db, None, {"cognome": "X"}, source_system="capacitas")
        is False
    )
    assert list(db.new) == []


def test_persist_snapshot_coerces_required_text_and_copies_optional_fields(db: Session) -> None:
    person = _person(db)
    snapshot_data: dict[str, object | None] = {
        "cognome": None,
        "nome": 0,
        "codice_fiscale": 12345,
        "data_nascita": date(1970, 5, 6),
        "comune_nascita": "Cagliari",
        "indirizzo": None,
        "comune_residenza": "Arborea",
        "cap": "09092",
        "email": None,
        "telefono": "111",
        "note": "storico",
    }

    created = persist_person_source_snapshot(
        db,
        person,
        snapshot_data,
        source_system="capacitas",
        source_ref="ref-1",
        collected_at=COLLECTED_AT,
        valid_from=VALID_FROM,
    )

    assert created is True
    (pending,) = list(db.new)
    assert pending.subject_id == person.subject_id
    assert pending.is_capacitas_history is False
    assert pending.source_system == "capacitas"
    assert pending.source_ref == "ref-1"
    assert (pending.cognome, pending.nome, pending.codice_fiscale) == ("", "", "12345")
    assert pending.data_nascita == date(1970, 5, 6)
    assert pending.comune_nascita == "Cagliari"
    assert pending.indirizzo is None
    assert pending.comune_residenza == "Arborea"
    assert pending.cap == "09092"
    assert pending.email is None
    assert pending.telefono == "111"
    assert pending.note == "storico"
    assert pending.valid_from == VALID_FROM
    assert pending.collected_at == COLLECTED_AT


def test_persist_snapshot_reads_missing_keys_as_empty(db: Session) -> None:
    person = _person(db)
    before = datetime.now(UTC)

    assert persist_person_source_snapshot(db, person, {}, source_system="capacitas") is True

    (pending,) = list(db.new)
    assert (pending.cognome, pending.nome, pending.codice_fiscale) == ("", "", "")
    assert pending.data_nascita is None
    assert pending.note is None
    assert pending.source_ref is None
    assert pending.valid_from is None
    assert before <= pending.collected_at <= datetime.now(UTC)


def test_persist_capacitas_history_deduplicates_by_subject_source_and_ref(db: Session) -> None:
    person = _person(db)
    other = _person(db, cognome="Verdi", codice_fiscale="VRDMRA80A01H501U")
    data: dict[str, object | None] = {"cognome": "Rossi", "nome": "Mario", "codice_fiscale": "CF"}

    def persist(
        target: AnagraficaPerson, *, source_system: str = "capacitas", source_ref: str = "hist-1"
    ) -> bool:
        return persist_person_source_snapshot(
            db,
            target,
            data,
            source_system=source_system,
            source_ref=source_ref,
            collected_at=COLLECTED_AT,
            is_capacitas_history=True,
        )

    assert persist(person) is True
    db.flush()
    assert persist(person) is False
    assert list(db.new) == []
    assert persist(person, source_ref="hist-2") is True
    assert persist(person, source_system="other") is True
    assert persist(other) is True
    db.flush()

    rows = _snapshots(db)
    assert len(rows) == 4
    assert all(row.is_capacitas_history is True for row in rows)


def test_persist_capacitas_history_without_ref_or_flag_never_deduplicates(db: Session) -> None:
    person = _person(db)
    data: dict[str, object | None] = {"cognome": "Rossi"}

    for _ in range(2):
        assert (
            persist_person_source_snapshot(
                db, person, data, source_system="capacitas", is_capacitas_history=True
            )
            is True
        )
        assert (
            persist_person_source_snapshot(
                db, person, data, source_system="capacitas", source_ref="r"
            )
            is True
        )
        db.flush()

    # a non-history snapshot with the same ref does not block a history one
    assert (
        persist_person_source_snapshot(
            db, person, data, source_system="capacitas", source_ref="r", is_capacitas_history=True
        )
        is True
    )
    db.flush()
    assert len(_snapshots(db)) == 5


def test_persist_snapshot_does_not_flush_or_commit(db: Session) -> None:
    person = _person(db)
    db.commit()

    assert (
        persist_person_source_snapshot(db, person, {"cognome": "A"}, source_system="capacitas")
        is True
    )
    assert len(list(db.new)) == 1
    db.rollback()
    assert _snapshots(db) == []
