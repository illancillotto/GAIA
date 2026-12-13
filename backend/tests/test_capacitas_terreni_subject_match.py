"""Characterization of Capacitas intestatario subject matching/creation (synthetic data only)."""

from __future__ import annotations

import re
from collections.abc import Generator
from datetime import UTC, date, datetime

import pytest
from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.modules.elaborazioni.capacitas.models import CapacitasIntestatario
from app.modules.utenze.models import (
    AnagraficaCompany,
    AnagraficaPerson,
    AnagraficaPersonSnapshot,
    AnagraficaSubject,
)
from app.services.elaborazioni_capacitas_terreni import _match_or_create_subject_from_intestatario

COLLECTED_AT = datetime(2026, 5, 4, 8, 30, tzinfo=UTC)
PERSON_CF = "RSSMRA80A01H501U"
COMPANY_CF = "00050540384"

_TABLES = [
    AnagraficaSubject.__table__,
    AnagraficaPerson.__table__,
    AnagraficaCompany.__table__,
    AnagraficaPersonSnapshot.__table__,
]
_STATEMENT_RE = re.compile(
    r"^\s*(SELECT|INSERT|UPDATE|DELETE)\b.*?\b(?:FROM|INTO|UPDATE)\s+(\w+)",
    re.IGNORECASE | re.DOTALL,
)


@pytest.fixture()
def db() -> Generator[Session, None, None]:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    for table in _TABLES:
        table.create(bind=engine)
    session = sessionmaker(bind=engine, autocommit=False, autoflush=False)()
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


def _record_statements(session: Session) -> list[str]:
    statements: list[str] = []

    def _listener(conn, cursor, statement, parameters, context, executemany) -> None:
        match = _STATEMENT_RE.match(statement)
        statements.append(f"{match.group(1).upper()} {match.group(2)}" if match else statement)

    event.listen(session.get_bind(), "before_cursor_execute", _listener)
    return statements


def _add_subject(
    db: Session,
    *,
    subject_type: str,
    source_system: str = "capacitas",
    source_external_id: str | None = None,
    source_name_raw: str = "Esistente",
) -> AnagraficaSubject:
    subject = AnagraficaSubject(
        subject_type=subject_type,
        source_system=source_system,
        source_external_id=source_external_id,
        source_name_raw=source_name_raw,
    )
    db.add(subject)
    db.flush()
    return subject


def _add_person(
    db: Session, subject: AnagraficaSubject, *, codice_fiscale: str | None = PERSON_CF
) -> AnagraficaPerson:
    person = AnagraficaPerson(
        subject_id=subject.id,
        cognome="Bianchi",
        nome="Luca",
        codice_fiscale=codice_fiscale,
        data_nascita=date(1980, 1, 1),
        comune_nascita="Oristano",
        indirizzo="Via Vecchia 1",
        comune_residenza="Oristano",
        cap="09170",
        email="luca@example.invalid",
    )
    db.add(person)
    db.flush()
    return person


def _add_company(
    db: Session, subject: AnagraficaSubject, *, partita_iva: str | None = COMPANY_CF
) -> AnagraficaCompany:
    company = AnagraficaCompany(
        subject_id=subject.id,
        ragione_sociale="Vecchia Ragione",
        partita_iva=partita_iva,
        codice_fiscale=None,
        sede_legale="Via Sede 1",
        comune_sede="Arborea",
        cap="09092",
    )
    db.add(company)
    db.flush()
    return company


def test_new_person_is_created_with_subject_flushed_before_person(db: Session) -> None:
    statements = _record_statements(db)

    subject = _match_or_create_subject_from_intestatario(
        db,
        CapacitasIntestatario(
            idxana="IDX-P1",
            codice_fiscale=" rssmra80a01h501u ",
            denominazione="ROSSI MARIO GIOVANNI",
            data_nascita=date(1980, 1, 1),
            luogo_nascita="Roma",
            residenza="Via Nuova 2",
            comune_residenza="Cagliari",
            cap="09100",
        ),
        COLLECTED_AT,
    )

    assert statements == ["SELECT ana_persons", "SELECT ana_subjects", "INSERT ana_subjects"]
    assert subject is not None
    assert (subject.subject_type, subject.status, subject.source_system) == (
        "person",
        "active",
        "capacitas",
    )
    assert (subject.source_external_id, subject.source_name_raw, subject.requires_review) == (
        "IDX-P1",
        "ROSSI MARIO GIOVANNI",
        False,
    )
    pending = [obj for obj in db.new if isinstance(obj, AnagraficaPerson)]
    assert len(pending) == 1
    person = pending[0]
    assert person.subject_id == subject.id
    assert (person.cognome, person.nome, person.codice_fiscale) == (
        "ROSSI",
        "MARIO GIOVANNI",
        PERSON_CF,
    )
    assert (person.data_nascita, person.comune_nascita) == (date(1980, 1, 1), "Roma")
    assert (person.indirizzo, person.comune_residenza, person.cap) == (
        "Via Nuova 2",
        "Cagliari",
        "09100",
    )
    db.flush()
    assert statements[-1] == "INSERT ana_persons"
    assert db.scalar(select(AnagraficaPersonSnapshot)) is None


def test_new_person_without_denominazione_uses_codice_fiscale_and_default_names(
    db: Session,
) -> None:
    statements = _record_statements(db)

    subject = _match_or_create_subject_from_intestatario(
        db, CapacitasIntestatario(codice_fiscale=PERSON_CF), COLLECTED_AT
    )

    assert statements == ["SELECT ana_persons", "INSERT ana_subjects"]
    assert subject is not None
    assert (subject.source_external_id, subject.source_name_raw) == (None, PERSON_CF)
    person = next(obj for obj in db.new if isinstance(obj, AnagraficaPerson))
    assert (person.cognome, person.nome) == ("Sconosciuto", "Capacitas")


def test_new_company_without_denominazione_uses_identifier_for_names(db: Session) -> None:
    statements = _record_statements(db)

    subject = _match_or_create_subject_from_intestatario(
        db,
        CapacitasIntestatario(
            idxana="IDX-C1",
            codice_fiscale=COMPANY_CF,
            residenza="Via Sede 9",
            comune_residenza="Terralba",
            cap="09098",
        ),
        COLLECTED_AT,
    )

    assert statements == [
        "SELECT ana_companies",
        "SELECT ana_companies",
        "SELECT ana_subjects",
        "INSERT ana_subjects",
    ]
    assert subject is not None
    assert (subject.subject_type, subject.source_external_id, subject.source_name_raw) == (
        "company",
        "IDX-C1",
        COMPANY_CF,
    )
    company = next(obj for obj in db.new if isinstance(obj, AnagraficaCompany))
    assert company.subject_id == subject.id
    assert (company.ragione_sociale, company.partita_iva, company.codice_fiscale) == (
        COMPANY_CF,
        COMPANY_CF,
        None,
    )
    assert (company.sede_legale, company.comune_sede, company.cap) == (
        "Via Sede 9",
        "Terralba",
        "09098",
    )
    assert not any(isinstance(obj, AnagraficaPerson) for obj in db.new)


@pytest.mark.parametrize(
    "denominazione",
    [None, "MARIO", "AGRICOLA SARDA SRL"],
)
def test_missing_identifier_without_match_returns_none_without_queries(
    db: Session, denominazione: str | None
) -> None:
    statements = _record_statements(db)

    subject = _match_or_create_subject_from_intestatario(
        db, CapacitasIntestatario(denominazione=denominazione), COLLECTED_AT
    )

    assert subject is None
    assert statements == []
    assert not db.new


def test_person_matched_by_idxana_is_merged_and_snapshotted(db: Session) -> None:
    existing_subject = _add_subject(
        db, subject_type="person", source_external_id="IDX-9", source_name_raw=""
    )
    person = _add_person(db, existing_subject, codice_fiscale=PERSON_CF)
    db.commit()
    statements = _record_statements(db)

    subject = _match_or_create_subject_from_intestatario(
        db,
        CapacitasIntestatario(
            idxana="IDX-9", denominazione="VERDI ANNA", comune_residenza="Arborea"
        ),
        COLLECTED_AT,
    )

    assert subject is not None
    assert subject.id == existing_subject.id
    assert statements[0] == "SELECT ana_subjects"
    assert "SELECT ana_persons" in statements
    assert not any(statement.startswith(("INSERT", "UPDATE")) for statement in statements)
    assert (person.cognome, person.nome, person.codice_fiscale) == ("VERDI", "ANNA", PERSON_CF)
    assert (person.comune_residenza, person.indirizzo, person.cap, person.email) == (
        "Arborea",
        "Via Vecchia 1",
        "09170",
        "luca@example.invalid",
    )
    assert (person.data_nascita, person.comune_nascita) == (date(1980, 1, 1), "Oristano")
    assert (subject.source_external_id, subject.source_name_raw) == ("IDX-9", "VERDI ANNA")
    snapshots = [obj for obj in db.new if isinstance(obj, AnagraficaPersonSnapshot)]
    assert len(snapshots) == 1
    assert (snapshots[0].cognome, snapshots[0].source_system, snapshots[0].source_ref) == (
        "Bianchi",
        "capacitas",
        "IDX-9",
    )
    assert snapshots[0].collected_at == COLLECTED_AT


def test_company_matched_by_idxana_is_merged(db: Session) -> None:
    existing_subject = _add_subject(db, subject_type="company", source_external_id="IDX-C9")
    company = _add_company(db, existing_subject, partita_iva=COMPANY_CF)
    db.commit()
    statements = _record_statements(db)

    subject = _match_or_create_subject_from_intestatario(
        db,
        CapacitasIntestatario(idxana="IDX-C9", denominazione="AGRICOLA SARDA SRL", cap="09099"),
        COLLECTED_AT,
    )

    assert subject is not None
    assert subject.id == existing_subject.id
    assert statements[0] == "SELECT ana_subjects"
    assert "SELECT ana_companies" in statements
    assert (company.ragione_sociale, company.partita_iva) == ("AGRICOLA SARDA SRL", COMPANY_CF)
    assert (company.sede_legale, company.comune_sede, company.cap) == (
        "Via Sede 1",
        "Arborea",
        "09099",
    )
    assert subject.source_name_raw == "Esistente"
    assert not db.new


def test_company_matched_by_partita_iva_keeps_existing_values_when_intestatario_is_sparse(
    db: Session,
) -> None:
    existing_subject = _add_subject(
        db, subject_type="company", source_system="gaia", source_external_id="GAIA-1"
    )
    company = _add_company(db, existing_subject, partita_iva=COMPANY_CF)
    db.commit()

    subject = _match_or_create_subject_from_intestatario(
        db, CapacitasIntestatario(codice_fiscale=COMPANY_CF), COLLECTED_AT
    )

    assert subject is not None
    assert subject.id == existing_subject.id
    assert (company.ragione_sociale, company.partita_iva, company.sede_legale) == (
        "Vecchia Ragione",
        COMPANY_CF,
        "Via Sede 1",
    )
    assert (company.comune_sede, company.cap) == ("Arborea", "09092")
    assert subject.source_external_id == "GAIA-1"


def test_person_kind_with_identifier_creates_person_when_idxana_points_to_company(
    db: Session,
) -> None:
    company_subject = _add_subject(db, subject_type="company", source_external_id="IDX-X")
    company = _add_company(db, company_subject)
    db.commit()
    statements = _record_statements(db)

    subject = _match_or_create_subject_from_intestatario(
        db,
        CapacitasIntestatario(idxana="IDX-X", codice_fiscale=PERSON_CF, denominazione="NERI PAOLO"),
        COLLECTED_AT,
    )

    assert statements == [
        "SELECT ana_persons",
        "SELECT ana_subjects",
        "SELECT ana_companies",
        "INSERT ana_subjects",
    ]
    assert subject is not None
    assert subject.id != company_subject.id
    assert (subject.subject_type, subject.source_external_id) == ("person", "IDX-X")
    assert company.ragione_sociale == "Vecchia Ragione"


def test_company_kind_with_identifier_creates_company_when_idxana_points_to_person(
    db: Session,
) -> None:
    person_subject = _add_subject(db, subject_type="person", source_external_id="IDX-Y")
    person = _add_person(db, person_subject, codice_fiscale="VRDNNA70A41H501X")
    db.commit()
    statements = _record_statements(db)

    subject = _match_or_create_subject_from_intestatario(
        db,
        CapacitasIntestatario(
            idxana="IDX-Y", codice_fiscale=COMPANY_CF, denominazione="CONSORZIO TEST"
        ),
        COLLECTED_AT,
    )

    assert statements == [
        "SELECT ana_companies",
        "SELECT ana_companies",
        "SELECT ana_subjects",
        "SELECT ana_persons",
        "INSERT ana_subjects",
    ]
    assert subject is not None
    assert subject.id != person_subject.id
    assert (subject.subject_type, subject.source_name_raw) == ("company", "CONSORZIO TEST")
    company = next(obj for obj in db.new if isinstance(obj, AnagraficaCompany))
    assert company.ragione_sociale == "CONSORZIO TEST"
    assert person.cognome == "Bianchi"


@pytest.mark.parametrize(
    ("existing_type", "denominazione"),
    [("company", "ROSSI MARIO"), ("person", "AGRICOLA SARDA SRL")],
)
def test_missing_identifier_returns_none_when_idxana_points_to_other_kind(
    db: Session,
    existing_type: str,
    denominazione: str,
) -> None:
    existing_subject = _add_subject(db, subject_type=existing_type, source_external_id="IDX-Z")
    if existing_type == "company":
        _add_company(db, existing_subject)
    else:
        _add_person(db, existing_subject)
    db.commit()

    subject = _match_or_create_subject_from_intestatario(
        db,
        CapacitasIntestatario(idxana="IDX-Z", denominazione=denominazione),
        COLLECTED_AT,
    )

    assert subject is None
    assert not db.new


def test_unknown_idxana_without_identifier_returns_none(db: Session) -> None:
    statements = _record_statements(db)

    subject = _match_or_create_subject_from_intestatario(
        db, CapacitasIntestatario(idxana="IDX-NONE", denominazione="ROSSI"), COLLECTED_AT
    )

    assert subject is None
    assert statements == ["SELECT ana_subjects"]


@pytest.mark.parametrize(
    ("source_system", "source_external_id", "idxana", "expected_external_id"),
    [
        ("capacitas", "OLD", "IDX-NEW", "IDX-NEW"),
        ("capacitas", "OLD", None, "OLD"),
        ("gaia", None, "IDX-NEW", "IDX-NEW"),
        ("gaia", "GAIA-1", "IDX-NEW", "GAIA-1"),
        ("gaia", None, None, None),
    ],
)
def test_person_matched_by_codice_fiscale_updates_external_id_by_source(
    db: Session,
    source_system: str,
    source_external_id: str | None,
    idxana: str | None,
    expected_external_id: str | None,
) -> None:
    existing_subject = _add_subject(
        db,
        subject_type="person",
        source_system=source_system,
        source_external_id=source_external_id,
    )
    _add_person(db, existing_subject)
    db.commit()

    subject = _match_or_create_subject_from_intestatario(
        db,
        CapacitasIntestatario(idxana=idxana, codice_fiscale=PERSON_CF),
        COLLECTED_AT,
    )

    assert subject is not None
    assert subject.id == existing_subject.id
    assert subject.source_external_id == expected_external_id
    assert subject.source_name_raw == "Esistente"


def test_matched_person_without_subject_row_returns_none(db: Session) -> None:
    orphan_subject = _add_subject(db, subject_type="person")
    _add_person(db, orphan_subject)
    db.commit()
    db.delete(orphan_subject)
    db.flush()

    subject = _match_or_create_subject_from_intestatario(
        db, CapacitasIntestatario(codice_fiscale=PERSON_CF), COLLECTED_AT
    )

    assert subject is None
