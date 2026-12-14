from collections.abc import Generator
from datetime import date
from types import SimpleNamespace
from uuid import uuid4

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base
from app.models.application_user import ApplicationUser
from app.modules.ruolo.crea_avviso import errors, subject_completion, subjects
from app.modules.ruolo.crea_avviso.schemas import SubjectUpdate
from app.modules.utenze.models import (
    AnagraficaAuditLog,
    AnagraficaCompany,
    AnagraficaPerson,
    AnagraficaPersonSnapshot,
    AnagraficaSubject,
)

CF_ROSSI = "RSSMRA80A01H501U"
CF_VERDI = "VRDGPP85M10F205V"
PIVA_ACME = "12345678903"
PIVA_OTHER = "00743110157"
NAS_ROOT = "/mnt/archivio"
ROW = {
    "denominazione": "ROSSI MARIO",
    "cognome": "ROSSI",
    "nome": "MARIO",
    "codice_fiscale": "M",
    "topon_res": "VIA",
    "indirizzo_res": "PARDU NOU POD. 72",
    "civico_res": None,
    "cap_res": "09077",
    "citta_res": "SOLARUSSA",
    "pec": " da assegnare ",
}


@pytest.fixture()
def db(monkeypatch: pytest.MonkeyPatch) -> Generator[Session, None, None]:
    monkeypatch.setattr(
        "app.modules.utenze.services.nas_path_service.get_settings",
        lambda: SimpleNamespace(utenze_nas_archive_root=NAS_ROOT, anagrafica_nas_archive_root=None),
    )
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    models = (
        ApplicationUser,
        AnagraficaSubject,
        AnagraficaPerson,
        AnagraficaPersonSnapshot,
        AnagraficaCompany,
        AnagraficaAuditLog,
    )
    Base.metadata.create_all(bind=engine, tables=[model.__table__ for model in models])
    session = sessionmaker(bind=engine, autoflush=False)()
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


def _unknown(db: Session, row: dict | None = None, **fields) -> AnagraficaSubject:
    values = {
        "subject_type": "unknown",
        "source_name_raw": "ROSSI MARIO",
        "source_system": "xlsx_import",
        "source_external_id": "ANOMALIA-999",
        "requires_review": True,
    }
    subject = AnagraficaSubject(**{**values, **fields})
    db.add(subject)
    db.flush()
    if row is not None:
        db.add(
            AnagraficaAuditLog(
                subject_id=subject.id, action="xlsx_import_anomaly", diff_json={"raw": row}
            )
        )
        db.flush()
    return subject


def _person(db: Session, cf: str = CF_ROSSI, **fields) -> AnagraficaSubject:
    subject = AnagraficaSubject(subject_type="person", source_name_raw="Rossi Mario")
    db.add(subject)
    db.flush()
    db.add(
        AnagraficaPerson(
            subject_id=subject.id, cognome="Rossi", nome="Mario", codice_fiscale=cf, **fields
        )
    )
    db.flush()
    return subject


def _company(db: Session, **fields) -> AnagraficaSubject:
    subject = AnagraficaSubject(subject_type="company", source_name_raw="Acme Srl")
    db.add(subject)
    db.flush()
    values = {"ragione_sociale": "Acme Srl", "partita_iva": PIVA_ACME, **fields}
    db.add(AnagraficaCompany(subject_id=subject.id, **values))
    db.flush()
    return subject


def _person_in(**overrides) -> SubjectUpdate:
    data = {
        "subject_type": "person",
        "cognome": "Rossi",
        "nome": "Mario",
        "codice_fiscale": CF_ROSSI,
    }
    return SubjectUpdate(**{**data, **overrides})


def _company_in(**overrides) -> SubjectUpdate:
    data = {"subject_type": "company", "ragione_sociale": "Acme Srl", "partita_iva": PIVA_ACME}
    return SubjectUpdate(**{**data, **overrides})


# --- detail ------------------------------------------------------------------------------------


def test_detail_of_unknown_subject_comes_from_the_import_row(db: Session) -> None:
    detail = subject_completion.get_detail(db, _unknown(db, ROW).id)
    assert (detail.subject_type, detail.type_locked) == ("person", False)
    assert (detail.cognome, detail.nome, detail.ragione_sociale) == ("ROSSI", "MARIO", None)
    assert (detail.indirizzo, detail.comune, detail.cap) == (
        "VIA PARDU NOU POD. 72",
        "SOLARUSSA",
        "09077",
    )
    assert detail.codice_fiscale is None
    assert detail.pec is None


def test_detail_without_names_proposes_a_company(db: Session) -> None:
    row = {"denominazione": "ENTE", "cognome": "ENTE", "topon_res": "VIA", "indirizzo_res": " "}
    detail = subject_completion.get_detail(db, _unknown(db, row, source_name_raw="ENTE").id)
    assert (detail.subject_type, detail.ragione_sociale) == ("company", "ENTE")
    assert detail.cognome is None
    assert detail.indirizzo is None


def test_detail_without_import_row(db: Session) -> None:
    detail = subject_completion.get_detail(db, _unknown(db, source_name_raw="EREDI").id)
    assert (detail.subject_type, detail.ragione_sociale) == ("company", "EREDI")


def test_detail_of_person_and_company(db: Session) -> None:
    person = _person(db, indirizzo="Via Roma 1", comune_residenza="ARBOREA", email="r@x.it")
    detail = subject_completion.get_detail(db, person.id)
    assert (detail.subject_type, detail.type_locked) == ("person", True)
    assert (detail.codice_fiscale, detail.indirizzo, detail.comune, detail.email) == (
        CF_ROSSI,
        "Via Roma 1",
        "ARBOREA",
        "r@x.it",
    )
    company = _company(db, sede_legale="Via Mare 2", comune_sede="CABRAS", email_pec="a@pec.it")
    detail = subject_completion.get_detail(db, company.id)
    assert (detail.subject_type, detail.type_locked) == ("company", True)
    assert (detail.partita_iva, detail.indirizzo, detail.comune, detail.pec) == (
        PIVA_ACME,
        "Via Mare 2",
        "CABRAS",
        "a@pec.it",
    )


def test_detail_and_completion_of_missing_subject(db: Session) -> None:
    missing = uuid4()
    with pytest.raises(errors.NotFound) as exc:
        subject_completion.get_detail(db, missing)
    assert exc.value.detail == {"subject_id": str(missing)}
    with pytest.raises(errors.NotFound):
        subject_completion.complete_subject(db, missing, _person_in(), actor_id=1)


# --- completion --------------------------------------------------------------------------------


def test_unknown_subject_becomes_a_person(db: Session) -> None:
    subject = _unknown(db, ROW)
    option = subject_completion.complete_subject(
        db, subject.id, _person_in(indirizzo="Via Pardu Nou 72"), actor_id=7
    )
    assert option.subject_id == subject.id
    assert (option.subject_type, option.codice_fiscale) == ("person", CF_ROSSI)
    assert option.indirizzo == "Via Pardu Nou 72"
    assert subjects.tax_key(option) == CF_ROSSI
    db.refresh(subject)
    assert subject.requires_review is False
    assert subject.source_external_id is None
    assert subject.nas_folder_path == f"{NAS_ROOT}/R/ROSSI MARIO"
    audit = db.scalar(
        select(AnagraficaAuditLog).where(AnagraficaAuditLog.action == "manual_updated")
    )
    assert audit.changed_by_user_id == 7
    assert audit.diff_json["identified"] is True
    assert audit.diff_json["before"]["codice_fiscale"] is None
    assert audit.diff_json["after"]["codice_fiscale"] == CF_ROSSI


def test_unknown_subject_can_become_a_company_and_keeps_its_folder(db: Session) -> None:
    subject = _unknown(
        db,
        ROW,
        nas_folder_path="/mnt/archivio/R/VECCHIA",
        nas_folder_letter="R",
        source_external_id="X-1",
    )
    option = subject_completion.complete_subject(db, subject.id, _company_in(), actor_id=1)
    assert (option.subject_type, option.partita_iva) == ("company", PIVA_ACME)
    db.refresh(subject)
    assert (subject.source_name_raw, subject.source_external_id) == ("ACME SRL", "X-1")
    assert (subject.nas_folder_path, subject.nas_folder_letter) == ("/mnt/archivio/R/VECCHIA", "R")


def test_completion_keeps_the_data_outside_the_form(db: Session) -> None:
    subject = _person(
        db, telefono="0783", note="nota", data_nascita=date(1980, 1, 1), email="old@x.it"
    )
    option = subject_completion.complete_subject(
        db,
        subject.id,
        _person_in(indirizzo="Via Roma 1", comune="ARBOREA", cap="09092"),
        actor_id=1,
    )
    assert (option.indirizzo, option.comune, option.cap) == ("Via Roma 1", "ARBOREA", "09092")
    person = db.get(AnagraficaPerson, subject.id)
    assert (person.telefono, person.note, person.email) == ("0783", "nota", "old@x.it")
    assert person.data_nascita == date(1980, 1, 1)
    assert db.scalar(select(AnagraficaPersonSnapshot)).indirizzo is None
    db.refresh(subject)
    assert subject.source_name_raw == "Rossi Mario"


def test_completion_of_a_company(db: Session) -> None:
    subject = _company(db, forma_giuridica="SRL")
    option = subject_completion.complete_subject(
        db, subject.id, _company_in(codice_fiscale=PIVA_ACME, comune="CABRAS"), actor_id=1
    )
    assert (option.codice_fiscale, option.comune) == (PIVA_ACME, "CABRAS")
    assert db.get(AnagraficaCompany, subject.id).forma_giuridica == "SRL"


@pytest.mark.parametrize("current", ["", "M"])
def test_missing_or_wrong_code_can_be_corrected(db: Session, current: str) -> None:
    subject = _person(db, cf=current)
    option = subject_completion.complete_subject(db, subject.id, _person_in(), actor_id=1)
    assert option.codice_fiscale == CF_ROSSI


def test_valid_code_is_not_replaced(db: Session) -> None:
    subject = _person(db)
    with pytest.raises(errors.Invalid) as exc:
        subject_completion.complete_subject(
            db, subject.id, _person_in(codice_fiscale=CF_VERDI), actor_id=1
        )
    assert CF_ROSSI in exc.value.message
    company = _company(db)
    with pytest.raises(errors.Invalid) as exc:
        subject_completion.complete_subject(
            db, company.id, _company_in(partita_iva=PIVA_OTHER), actor_id=1
        )
    assert PIVA_ACME in exc.value.message


def test_known_type_is_not_changed(db: Session) -> None:
    subject = _person(db)
    with pytest.raises(errors.Invalid) as exc:
        subject_completion.complete_subject(db, subject.id, _company_in(), actor_id=1)
    assert "tipo" in exc.value.message


def test_code_owned_by_another_subject_or_wrong(db: Session) -> None:
    owner = _person(db)
    subject = _unknown(db, ROW)
    with pytest.raises(errors.Conflict) as conflict:
        subject_completion.complete_subject(db, subject.id, _person_in(), actor_id=1)
    assert conflict.value.detail == {"subject_id": str(owner.id)}
    with pytest.raises(errors.Invalid):
        subject_completion.complete_subject(
            db, subject.id, _person_in(codice_fiscale="RSSMRA80A01H501Z"), actor_id=1
        )
    assert subject.subject_type == "unknown"


# --- CF fittizio -------------------------------------------------------------------------------


def test_unknown_subject_gets_a_fictitious_code(db: Session) -> None:
    subject = _unknown(db, ROW)
    data = _person_in(codice_fiscale=None, codice_provvisorio=True)
    option = subject_completion.complete_subject(db, subject.id, data, actor_id=1)
    assert option.codice_fiscale == "CODFISCASS000001"
    again = subject_completion.complete_subject(db, subject.id, data, actor_id=1)
    assert again.codice_fiscale == "CODFISCASS000001"  # the assigned code is kept


@pytest.mark.parametrize("current", ["", "M"])
def test_missing_or_wrong_code_becomes_fictitious(db: Session, current: str) -> None:
    subject = _person(db, cf=current)
    data = _person_in(codice_fiscale=None, codice_provvisorio=True)
    option = subject_completion.complete_subject(db, subject.id, data, actor_id=1)
    assert option.codice_fiscale == "CODFISCASS000001"


def test_fictitious_code_is_replaced_by_the_real_one(db: Session) -> None:
    subject = _person(db, cf="CODFISCASS000007")
    option = subject_completion.complete_subject(db, subject.id, _person_in(), actor_id=1)
    assert option.codice_fiscale == CF_ROSSI


def test_valid_code_is_not_replaced_by_a_fictitious_one(db: Session) -> None:
    subject = _person(db)
    data = _person_in(codice_fiscale=None, codice_provvisorio=True)
    with pytest.raises(errors.Invalid) as exc:
        subject_completion.complete_subject(db, subject.id, data, actor_id=1)
    assert CF_ROSSI in exc.value.message
