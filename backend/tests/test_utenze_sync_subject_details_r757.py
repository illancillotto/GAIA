"""Characterization of ``_sync_subject_details`` in the utenze NAS import (R757).

Synthetic SQLite only: every case drives ``_upsert_subject`` (which flushes the
subject and then syncs its person/company detail row) and asserts the persisted
detail rows, the fallback values derived from the subject, the deletion of the
detail row of the other type and the person history snapshot.
"""

from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.utenze.models import (
    AnagraficaCompany,
    AnagraficaPerson,
    AnagraficaPersonSnapshot,
    AnagraficaSubject,
)
from app.modules.utenze.services.import_service import (
    AnagraficaPreviewSubject,
    _sync_subject_details,
    _upsert_subject,
)
from tests.test_utenze_import_service_coverage_r148 import (
    db_session,  # noqa: F401 - pytest fixture reused from the R148 module
    session_factory,  # noqa: F401 - pytest fixture reused from the R148 module
)

IMPORTED_AT = datetime(2026, 3, 4, 5, 6, 7, tzinfo=UTC)
FOLDER = "/archive/S/Synthetic_Subject"


def _preview(subject_type: str, **fields: str | None) -> AnagraficaPreviewSubject:
    return AnagraficaPreviewSubject(
        folder_name="Synthetic_Subject",
        letter="S",
        nas_folder_path=FOLDER,
        source_name_raw="Sintetico Raw",
        subject_type=subject_type,
        requires_review=False,
        confidence=1.0,
        **fields,
    )


def _upsert(db: Session, preview: AnagraficaPreviewSubject) -> AnagraficaSubject:
    subject, _ = _upsert_subject(db, preview, IMPORTED_AT)
    db.commit()
    return subject


def _person_row(db: Session) -> tuple[str, str, str] | None:
    person = db.scalar(select(AnagraficaPerson))
    return None if person is None else (person.cognome, person.nome, person.codice_fiscale)


def _company_row(db: Session) -> tuple[str, str] | None:
    company = db.scalar(select(AnagraficaCompany))
    return None if company is None else (company.ragione_sociale, company.partita_iva)


def _snapshots(db: Session) -> list[tuple[str, str | None, str, str, str]]:
    rows = db.scalars(select(AnagraficaPersonSnapshot)).all()
    return [
        (row.source_system, row.source_ref, row.cognome, row.nome, row.codice_fiscale)
        for row in rows
    ]


def test_new_person_uses_preview_values_without_snapshot(db_session: Session) -> None:  # noqa: F811
    subject = _upsert(
        db_session, _preview("person", cognome="Rossi", nome="Ada", codice_fiscale="SYNCF00A01")
    )

    person = db_session.get(AnagraficaPerson, subject.id)
    assert person is not None
    assert (person.subject_id, person.cognome, person.nome, person.codice_fiscale) == (
        subject.id,
        "Rossi",
        "Ada",
        "SYNCF00A01",
    )
    assert person.data_nascita is None
    assert person.note is None
    assert _company_row(db_session) is None
    assert _snapshots(db_session) == []


def test_new_person_falls_back_to_raw_name_dash_and_missing_cf(db_session: Session) -> None:  # noqa: F811
    subject = _upsert(db_session, _preview("person"))

    expected_cf = f"MISSING-CF-{str(subject.id)[:8]}".upper()
    assert _person_row(db_session) == ("Sintetico Raw", "-", expected_cf)
    assert _snapshots(db_session) == []


def test_person_update_snapshots_old_values_and_drops_company(db_session: Session) -> None:  # noqa: F811
    subject = _upsert(
        db_session, _preview("company", ragione_sociale="Vecchia Srl", partita_iva="SYNPI0001")
    )
    db_session.add(
        AnagraficaPerson(
            subject_id=subject.id, cognome="Old", nome="Name", codice_fiscale="SYNCFOLD01"
        )
    )
    subject.source_external_id = "EXT-1"
    db_session.commit()

    _upsert(
        db_session, _preview("person", cognome="Nuovo", nome="Nome", codice_fiscale="SYNCFNEW01")
    )

    assert _company_row(db_session) is None
    assert _person_row(db_session) == ("Nuovo", "Nome", "SYNCFNEW01")
    assert _snapshots(db_session) == [("gaia", "EXT-1", "Old", "Name", "SYNCFOLD01")]
    snapshot = db_session.scalar(select(AnagraficaPersonSnapshot))
    assert snapshot is not None
    assert snapshot.collected_at.replace(tzinfo=None) == IMPORTED_AT.replace(tzinfo=None)


def test_person_reimport_with_same_values_adds_no_snapshot(db_session: Session) -> None:  # noqa: F811
    preview = _preview("person", cognome="Rossi", nome="Ada", codice_fiscale="SYNCF00A01")
    _upsert(db_session, preview)

    _upsert(db_session, preview)

    assert _person_row(db_session) == ("Rossi", "Ada", "SYNCF00A01")
    assert _snapshots(db_session) == []


def test_person_snapshot_uses_subject_source_and_defaults_collected_at(db_session: Session) -> None:  # noqa: F811
    subject = _upsert(
        db_session, _preview("person", cognome="Rossi", nome="Ada", codice_fiscale="SYNCF00A01")
    )
    subject.source_system = "synthetic"
    subject.imported_at = None
    before = datetime.now(UTC).replace(tzinfo=None)

    _sync_subject_details(
        db_session,
        subject,
        _preview("person", cognome="Verdi", nome="Ada", codice_fiscale="SYNCF00A01"),
    )

    snapshot = db_session.scalar(select(AnagraficaPersonSnapshot))
    assert snapshot is not None
    assert (snapshot.source_system, snapshot.source_ref, snapshot.cognome) == (
        "synthetic",
        None,
        "Rossi",
    )
    assert snapshot.collected_at.replace(tzinfo=None) >= before
    assert _person_row(db_session) == ("Verdi", "Ada", "SYNCF00A01")


def test_new_company_uses_preview_values(db_session: Session) -> None:  # noqa: F811
    subject = _upsert(
        db_session, _preview("company", ragione_sociale="Sintetica Srl", partita_iva="SYNPI0002")
    )

    company = db_session.get(AnagraficaCompany, subject.id)
    assert company is not None
    assert (company.subject_id, company.ragione_sociale, company.partita_iva) == (
        subject.id,
        "Sintetica Srl",
        "SYNPI0002",
    )
    assert company.codice_fiscale is None
    assert _person_row(db_session) is None


def test_new_company_falls_back_to_raw_name_and_missing_pi(db_session: Session) -> None:  # noqa: F811
    subject = _upsert(db_session, _preview("company"))

    assert _company_row(db_session) == (
        "Sintetico Raw",
        f"MISSING-PI-{str(subject.id)[:8]}".upper(),
    )


def test_company_update_drops_person_without_snapshot(db_session: Session) -> None:  # noqa: F811
    subject = _upsert(
        db_session, _preview("person", cognome="Rossi", nome="Ada", codice_fiscale="SYNCF00A01")
    )
    db_session.add(
        AnagraficaCompany(subject_id=subject.id, ragione_sociale="Old Srl", partita_iva="SYNPIOLD1")
    )
    db_session.commit()

    _upsert(db_session, _preview("company", ragione_sociale="Nuova Srl", partita_iva="SYNPI0003"))

    assert _person_row(db_session) is None
    assert _company_row(db_session) == ("Nuova Srl", "SYNPI0003")
    assert _snapshots(db_session) == []


def test_existing_company_falls_back_to_raw_name(db_session: Session) -> None:  # noqa: F811
    subject = _upsert(
        db_session, _preview("company", ragione_sociale="Old Srl", partita_iva="SYNPI0004")
    )

    _upsert(db_session, _preview("company"))

    assert _company_row(db_session) == (
        "Sintetico Raw",
        f"MISSING-PI-{str(subject.id)[:8]}".upper(),
    )


def test_unknown_type_deletes_both_detail_rows(db_session: Session) -> None:  # noqa: F811
    subject = _upsert(
        db_session, _preview("person", cognome="Rossi", nome="Ada", codice_fiscale="SYNCF00A01")
    )
    db_session.add(
        AnagraficaCompany(subject_id=subject.id, ragione_sociale="Old Srl", partita_iva="SYNPIOLD1")
    )
    db_session.commit()

    _upsert(db_session, _preview("unknown"))

    assert _person_row(db_session) is None
    assert _company_row(db_session) is None
    assert _snapshots(db_session) == []


def test_unknown_type_without_detail_rows_is_a_no_op(db_session: Session) -> None:  # noqa: F811
    subject = _upsert(db_session, _preview("unknown"))

    assert subject.subject_type == "unknown"
    assert _person_row(db_session) is None
    assert _company_row(db_session) is None
