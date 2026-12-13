"""Characterization of ``import_subjects_from_csv`` with synthetic CSV only (R349)."""

import uuid
from collections.abc import Generator
from datetime import date

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.models.application_user import ApplicationUser, ApplicationUserRole
from app.modules.utenze.models import (
    AnagraficaAuditLog,
    AnagraficaPerson,
    AnagraficaPersonSnapshot,
    AnagraficaSubject,
)
from app.modules.utenze.services import csv_import_service
from app.modules.utenze.services.csv_import_service import import_subjects_from_csv

HEADER = (
    "Codice Fiscale;Cognome;Nome;Sesso;Data_Nascita;Com_Nascita;Com_Residenza;CAP;PR;"
    "Indirizzo_Residenza;Variaz_Anagr;STATO;Decesso\n"
)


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
        Base.metadata.drop_all(bind=engine)


@pytest.fixture
def user(db: Session) -> ApplicationUser:
    item = ApplicationUser(
        username="csv_r349",
        email="csv_r349@example.local",
        password_hash="x",
        role=ApplicationUserRole.ADMIN.value,
        is_active=True,
    )
    db.add(item)
    db.commit()
    return item


def _person(db: Session, codice_fiscale: str) -> AnagraficaPerson:
    return db.scalar(
        select(AnagraficaPerson).where(AnagraficaPerson.codice_fiscale == codice_fiscale)
    )


def test_header_errors_are_raised(db: Session, user: ApplicationUser) -> None:
    with pytest.raises(ValueError, match="CSV privo di intestazione"):
        import_subjects_from_csv(db, user, b"")
    with pytest.raises(ValueError, match="mancano CODICE_FISCALE, NOME"):
        import_subjects_from_csv(db, user, "﻿Cognome;Altro\nRossi;x\n".encode())


def test_create_then_update_preserves_fields_counters_and_audit(
    db: Session, user: ApplicationUser
) -> None:
    created = import_subjects_from_csv(
        db,
        user,
        (
            HEADER
            + ";;;;;;;;;;;;\n"
            + " rss mra80a01h501z ;Rossi;Mario;M;01/01/1980;Oristano;Oristano;09170;or;Via Roma 1;;ATTIVO;\n"
            + "VRDLGU70A01H501X; Verdi ;;;;;;;;;;;\n"
            + ";Bianchi;Anna;;;;;;;;;;\n"
        ).encode(),
    )

    assert (
        created.total_rows,
        created.created_subjects,
        created.updated_subjects,
        created.skipped_rows,
    ) == (
        3,
        1,
        0,
        2,
    )
    assert [(e.row_number, e.codice_fiscale, e.message) for e in created.errors] == [
        (4, "VRDLGU70A01H501X", "Riga priva di Codice Fiscale, Cognome o Nome"),
        (5, None, "Riga priva di Codice Fiscale, Cognome o Nome"),
    ]
    person = _person(db, "RSSMRA80A01H501Z")
    subject = db.get(AnagraficaSubject, person.subject_id)
    assert (subject.subject_type, subject.status, subject.source_name_raw) == (
        "person",
        "active",
        "Rossi Mario RSSMRA80A01H501Z",
    )
    assert (subject.nas_folder_path, subject.nas_folder_letter, subject.requires_review) == (
        None,
        "R",
        False,
    )
    assert subject.source_system == "gaia"
    assert subject.imported_at is not None
    assert (person.data_nascita, person.comune_nascita, person.indirizzo) == (
        date(1980, 1, 1),
        "Oristano",
        "Via Roma 1",
    )
    assert (person.comune_residenza, person.cap, person.email, person.telefono) == (
        "Oristano (OR)",
        "09170",
        None,
        None,
    )
    assert person.note == "[CSV IMPORT]\nSesso: M\nSTATO: ATTIVO"

    subject.nas_folder_path = "/archive/R/Rossi"
    person.note = "Nota manuale\n\n[CSV IMPORT]\nvecchio"
    db.commit()
    first_imported_at = subject.imported_at

    updated = import_subjects_from_csv(
        db,
        user,
        (HEADER + "RSSMRA80A01H501Z;1Rossi;Mario;;2020-02-03;;;;OR;;Cambio;CESSATO;si\n").encode(),
    )

    assert (
        updated.total_rows,
        updated.created_subjects,
        updated.updated_subjects,
        updated.skipped_rows,
    ) == (
        1,
        0,
        1,
        0,
    )
    assert updated.errors == []
    db.refresh(subject)
    db.refresh(person)
    assert subject.id == person.subject_id
    assert (subject.status, subject.requires_review, subject.nas_folder_letter) == (
        "inactive",
        True,
        "R",
    )
    assert subject.source_name_raw == "1Rossi Mario RSSMRA80A01H501Z"
    assert subject.nas_folder_path == "/archive/R/Rossi"
    assert subject.imported_at is not None and subject.imported_at != first_imported_at
    assert (
        person.cognome,
        person.data_nascita,
        person.comune_residenza,
        person.comune_nascita,
    ) == (
        "1Rossi",
        date(2020, 2, 3),
        "OR",
        None,
    )
    assert (
        person.note
        == "Nota manuale\n\n[CSV IMPORT]\nVariaz_Anagr: Cambio\nSTATO: CESSATO\nDecesso: si"
    )
    actions = db.scalars(select(AnagraficaAuditLog.action)).all()
    assert sorted(actions) == ["csv_import_created", "csv_import_updated"]
    logs = db.scalars(select(AnagraficaAuditLog)).all()
    assert {log.changed_by_user_id for log in logs} == {user.id}
    assert sorted(log.diff_json["row_number"] for log in logs) == [2, 3]
    assert db.scalar(select(AnagraficaPersonSnapshot.cognome)) == "Rossi"


def test_status_letter_dates_and_note_edge_cases(db: Session, user: ApplicationUser) -> None:
    result = import_subjects_from_csv(
        db,
        user,
        (
            HEADER
            + "AAAAAA00A00A000A;1;2;;31-12-1999;;;;;;;deceduta;\n"
            + "BBBBBB00B00B000B;Neri;Ugo;;99/99/9999;;Cagliari;;;;;;\n"
        ).encode(),
    )

    assert (result.created_subjects, result.updated_subjects) == (2, 0)
    first = _person(db, "AAAAAA00A00A000A")
    first_subject = db.get(AnagraficaSubject, first.subject_id)
    assert (
        first_subject.status,
        first_subject.nas_folder_letter,
        first_subject.requires_review,
    ) == (
        "inactive",
        None,
        False,
    )
    assert (first.data_nascita, first.note) == (date(1999, 12, 31), "[CSV IMPORT]\nSTATO: deceduta")
    second = _person(db, "BBBBBB00B00B000B")
    assert (second.data_nascita, second.comune_residenza, second.note) == (None, "Cagliari", None)


def test_orphan_person_gets_new_subject_and_keeps_its_subject_link(
    db: Session, user: ApplicationUser
) -> None:
    stale_subject_id = uuid.uuid4()
    db.add(
        AnagraficaPerson(
            subject_id=stale_subject_id,
            cognome="Old",
            nome="Name",
            codice_fiscale="CCCCCC00C00C000C",
            note="keep",
        )
    )
    db.commit()

    result = import_subjects_from_csv(
        db, user, (HEADER + "CCCCCC00C00C000C;Sanna;Lia;;;;;;;;;;\n").encode()
    )

    assert (result.created_subjects, result.updated_subjects) == (1, 0)
    person = _person(db, "CCCCCC00C00C000C")
    assert (person.subject_id, person.cognome, person.note) == (stale_subject_id, "Sanna", "keep")
    created_subject = db.scalars(select(AnagraficaSubject)).one()
    assert created_subject.id != stale_subject_id
    assert db.scalar(select(AnagraficaAuditLog.action)) == "csv_import_created"


def test_integrity_error_skips_row_and_keeps_other_rows(
    db: Session, user: ApplicationUser, monkeypatch: pytest.MonkeyPatch
) -> None:
    import_subjects_from_csv(db, user, (HEADER + "DDDDDD00D00D000D;Pinna;Eva;;;;;;;;;;\n").encode())
    monkeypatch.setattr(
        csv_import_service,
        "_find_person_by_codice_fiscale",
        lambda session, cf: None if cf == "DDDDDD00D00D000D" else _person(session, cf),
    )

    result = import_subjects_from_csv(
        db,
        user,
        (
            HEADER + "DDDDDD00D00D000D;Pinna;Eva;;;;;;;;;;\nEEEEEE00E00E000E;Melis;Ivo;;;;;;;;;;\n"
        ).encode(),
    )

    assert (
        result.total_rows,
        result.created_subjects,
        result.updated_subjects,
        result.skipped_rows,
    ) == (
        2,
        1,
        0,
        1,
    )
    assert [(e.row_number, e.codice_fiscale, e.message) for e in result.errors] == [
        (2, "DDDDDD00D00D000D", "Riga non importata per conflitto su codice fiscale gia esistente")
    ]
    assert db.query(AnagraficaSubject).count() == 2
    assert _person(db, "EEEEEE00E00E000E") is not None
