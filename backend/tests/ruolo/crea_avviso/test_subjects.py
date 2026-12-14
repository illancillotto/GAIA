from collections.abc import Generator
from types import SimpleNamespace
from uuid import uuid4

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base
from app.models.application_user import ApplicationUser
from app.modules.ruolo.crea_avviso import errors, subjects
from app.modules.ruolo.crea_avviso.schemas import SubjectCreate, SubjectOption
from app.modules.utenze.models import (
    AnagraficaAuditLog,
    AnagraficaCompany,
    AnagraficaPerson,
    AnagraficaPersonSnapshot,
    AnagraficaSubject,
)

CF_ROSSI = "RSSMRA80A01H501U"
CF_VERDI = "VRDGPP85M10F205V"
CF_BIANCHI = "BNCLRA90D45L219Q"
PIVA_ACME = "12345678903"
PIVA_OTHER = "00743110157"
NAS_ROOT = "/mnt/archivio"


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
    session = sessionmaker(bind=engine)()
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


def _person(db: Session, cognome: str, nome: str, cf: str, **extra) -> AnagraficaSubject:
    subject = AnagraficaSubject(subject_type="person", source_name_raw=f"{cognome} {nome}")
    db.add(subject)
    db.flush()
    db.add(
        AnagraficaPerson(
            subject_id=subject.id, cognome=cognome, nome=nome, codice_fiscale=cf, **extra
        )
    )
    db.flush()
    return subject


def _company(db: Session, name: str, piva: str, cf: str | None = None) -> AnagraficaSubject:
    subject = AnagraficaSubject(subject_type="company", source_name_raw=name)
    db.add(subject)
    db.flush()
    db.add(
        AnagraficaCompany(
            subject_id=subject.id,
            ragione_sociale=name,
            partita_iva=piva,
            codice_fiscale=cf,
            sede_legale="Via Roma 1",
            comune_sede="ORISTANO",
            cap="09170",
        )
    )
    db.flush()
    return subject


def _bare(db: Session, name: str) -> AnagraficaSubject:
    subject = AnagraficaSubject(subject_type="unknown", source_name_raw=name)
    db.add(subject)
    db.flush()
    return subject


def _person_in(**overrides) -> SubjectCreate:
    data = {
        "subject_type": "person",
        "cognome": "Bianchi",
        "nome": "Laura",
        "codice_fiscale": CF_BIANCHI.lower(),
        "indirizzo": "Via Mare 3",
        "comune": "CABRAS",
        "cap": "09072",
        "pec": "laura@pec.it",
    }
    data.update(overrides)
    return SubjectCreate(**data)


def _company_in(**overrides) -> SubjectCreate:
    data = {
        "subject_type": "company",
        "ragione_sociale": "Acme Srl",
        "partita_iva": PIVA_ACME,
        "indirizzo": "Zona industriale",
        "comune": "ORISTANO",
        "cap": "09170",
        "email": "info@acme.it",
    }
    data.update(overrides)
    return SubjectCreate(**data)


# --- search / get ------------------------------------------------------------------------------


def test_search_requires_three_characters(db: Session) -> None:
    _person(db, "Rossi", "Mario", CF_ROSSI)
    assert subjects.search_subjects(db, "  ro ") == []
    assert subjects.search_subjects(db, None) == []  # type: ignore[arg-type]


def test_search_by_name_tokens_and_codes(db: Session) -> None:
    rossi = _person(
        db,
        "Rossi",
        "Mario",
        CF_ROSSI,
        indirizzo="Via Roma 2",
        comune_residenza="ARBOREA",
        cap="09092",
    )
    _person(db, "Rossi", "Anna", CF_VERDI)
    acme = _company(db, "Acme Srl", PIVA_ACME, cf=PIVA_ACME)
    bare = _bare(db, "EREDI ROSSINI")

    found = subjects.search_subjects(db, "rossi mario")
    assert [option.subject_id for option in found] == [rossi.id]
    option = found[0]
    assert option.display_name == "ROSSI MARIO"
    assert option.codice_fiscale == CF_ROSSI
    assert option.partita_iva is None
    assert (option.indirizzo, option.comune, option.cap) == ("Via Roma 2", "ARBOREA", "09092")

    assert [o.subject_id for o in subjects.search_subjects(db, CF_ROSSI.lower())] == [rossi.id]
    by_piva = subjects.search_subjects(db, "345678903")
    assert [o.subject_id for o in by_piva] == [acme.id]
    assert by_piva[0].display_name == "Acme Srl"
    assert (by_piva[0].partita_iva, by_piva[0].codice_fiscale) == (PIVA_ACME, PIVA_ACME)
    assert (by_piva[0].indirizzo, by_piva[0].comune, by_piva[0].cap) == (
        "Via Roma 1",
        "ORISTANO",
        "09170",
    )

    names = [o.display_name for o in subjects.search_subjects(db, "ross")]
    assert names == ["ROSSI ANNA", "ROSSI MARIO", "EREDI ROSSINI"]
    bare_option = subjects.search_subjects(db, "eredi")[0]
    assert bare_option.subject_id == bare.id
    assert bare_option.codice_fiscale is None and bare_option.comune is None
    assert len(subjects.search_subjects(db, "ross", limit=1)) == 1


def test_get_subject_option_and_not_found(db: Session) -> None:
    rossi = _person(db, "Rossi", "Mario", CF_ROSSI)
    assert subjects.get_subject_option(db, rossi.id).display_name == "ROSSI MARIO"
    missing = uuid4()
    with pytest.raises(errors.NotFound) as exc:
        subjects.get_subject_option(db, missing)
    assert exc.value.status == 404
    assert exc.value.detail == {"subject_id": str(missing)}


# --- create ------------------------------------------------------------------------------------


def test_create_person_with_audit_and_nas_folder(db: Session) -> None:
    option = subjects.create_subject(db, _person_in(), actor_id=5)

    assert option.display_name == "BIANCHI LAURA"
    assert option.codice_fiscale == CF_BIANCHI
    assert (option.indirizzo, option.comune, option.cap) == ("Via Mare 3", "CABRAS", "09072")
    subject = db.get(AnagraficaSubject, option.subject_id)
    assert subject.source_system == "gaia"
    assert subject.status == "active"
    assert subject.source_name_raw == "BIANCHI LAURA"
    assert subject.nas_folder_letter == "B"
    assert subject.nas_folder_path == f"{NAS_ROOT}/B/BIANCHI LAURA"
    assert db.get(AnagraficaPerson, subject.id).email == "laura@pec.it"
    audit = db.scalar(select(AnagraficaAuditLog))
    assert audit.action == "manual_created"
    assert audit.changed_by_user_id == 5
    assert audit.diff_json["origin"] == "ruolo_crea_avviso"


def test_create_homonym_drops_taken_nas_folder(db: Session) -> None:
    first = subjects.create_subject(db, _person_in(), actor_id=1)
    second = subjects.create_subject(db, _person_in(codice_fiscale=CF_VERDI), actor_id=1)
    assert db.get(AnagraficaSubject, first.subject_id).nas_folder_path is not None
    assert db.get(AnagraficaSubject, second.subject_id).nas_folder_path is None


def test_create_without_nas_root_keeps_path_empty(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(
        "app.modules.utenze.services.nas_path_service.get_settings",
        lambda: SimpleNamespace(utenze_nas_archive_root="", anagrafica_nas_archive_root=None),
    )
    option = subjects.create_subject(db, _company_in(ragione_sociale="2000 Srl"), actor_id=1)
    subject = db.get(AnagraficaSubject, option.subject_id)
    assert subject.nas_folder_path is None
    assert subject.nas_folder_letter == "S"


def test_create_company(db: Session) -> None:
    option = subjects.create_subject(db, _company_in(codice_fiscale=PIVA_ACME), actor_id=2)
    assert option.subject_type == "company"
    assert option.display_name == "Acme Srl"
    assert (option.partita_iva, option.codice_fiscale) == (PIVA_ACME, PIVA_ACME)
    company = db.get(AnagraficaCompany, option.subject_id)
    assert company.email_pec == "info@acme.it"
    assert company.sede_legale == "Zona industriale"
    assert db.get(AnagraficaSubject, option.subject_id).source_name_raw == "ACME SRL"


def test_create_person_with_numeric_tax_code(db: Session) -> None:
    option = subjects.create_subject(db, _person_in(codice_fiscale=PIVA_OTHER), actor_id=1)
    assert option.codice_fiscale == PIVA_OTHER


@pytest.mark.parametrize(
    ("payload", "message"),
    [
        ({"codice_fiscale": "RSSMRA80A01H501Z"}, "Codice fiscale RSSMRA80A01H501Z non valido"),
        ({"codice_fiscale": "12345678901"}, "Codice fiscale 12345678901 non valido"),
    ],
)
def test_create_person_rejects_bad_tax_code(db: Session, payload: dict, message: str) -> None:
    with pytest.raises(errors.Invalid) as exc:
        subjects.create_subject(db, _person_in(**payload), actor_id=1)
    assert exc.value.status == 422
    assert exc.value.message.startswith(message)


def test_create_company_rejects_bad_vat_number(db: Session) -> None:
    with pytest.raises(errors.Invalid) as exc:
        subjects.create_subject(db, _company_in(partita_iva="12345678901"), actor_id=1)
    assert "Partita IVA 12345678901 non valida" in exc.value.message


@pytest.mark.parametrize(
    "existing",
    ["person", "company_cf", "company_piva"],
)
def test_create_refuses_duplicates(db: Session, existing: str) -> None:
    if existing == "person":
        owner = _person(db, "Rossi", "Mario", PIVA_OTHER)
    elif existing == "company_cf":
        owner = _company(db, "Altra Spa", PIVA_ACME, cf=f" {PIVA_OTHER} ")
    else:
        owner = _company(db, "Altra Spa", PIVA_OTHER)
    with pytest.raises(errors.Conflict) as exc:
        subjects.create_subject(db, _person_in(codice_fiscale=PIVA_OTHER), actor_id=1)
    assert exc.value.status == 409
    assert exc.value.detail == {"subject_id": str(owner.id)}
    assert PIVA_OTHER in exc.value.message


def test_create_company_refuses_duplicate_vat_number(db: Session) -> None:
    owner = _company(db, "Acme Srl", PIVA_ACME)
    with pytest.raises(errors.Conflict) as exc:
        subjects.create_subject(db, _company_in(), actor_id=1)
    assert exc.value.message == f"Esiste gia un soggetto con partita IVA {PIVA_ACME}"
    assert exc.value.detail == {"subject_id": str(owner.id)}


# --- tax key -----------------------------------------------------------------------------------


def _option(cf: str | None, piva: str | None) -> SubjectOption:
    return SubjectOption(
        subject_id=uuid4(),
        subject_type="person",
        codice_fiscale=cf,
        partita_iva=piva,
        display_name="X",
        indirizzo=None,
        comune=None,
        cap=None,
    )


def test_tax_key_prefers_codice_fiscale() -> None:
    assert subjects.tax_key(_option(" rssmra80a01h501u", PIVA_ACME)) == CF_ROSSI
    assert subjects.tax_key(_option("  ", PIVA_ACME)) == PIVA_ACME
    assert subjects.tax_key(_option(None, None)) is None


# --- CF fittizio -------------------------------------------------------------------------------


def test_fictitious_codes_are_progressive_and_never_valid(db: Session) -> None:
    _person(db, "Neri", "Ugo", "CODFISCASS000041")
    _person(db, "Gialli", "Ada", "codfiscass00000X")  # same shape, not a progressive
    first = subjects.create_subject(
        db, _person_in(codice_fiscale=None, codice_provvisorio=True), actor_id=3
    )
    second = subjects.create_subject(
        db, _person_in(nome="Anna", codice_fiscale=None, codice_provvisorio=True), actor_id=3
    )
    assert (first.codice_fiscale, second.codice_fiscale) == ("CODFISCASS000042", "CODFISCASS000043")
    assert subjects.tax_key(first) == "CODFISCASS000042"
    assert not subjects._valid_tax_code(first.codice_fiscale)
    audit = db.scalar(
        select(AnagraficaAuditLog).where(AnagraficaAuditLog.subject_id == first.subject_id)
    )
    assert audit.diff_json["codice_provvisorio"] is True


def test_first_fictitious_code(db: Session) -> None:
    assert subjects.next_provisional_code(db) == "CODFISCASS000001"
    assert subjects.is_provisional("codfiscass000001")
    assert not subjects.is_provisional(None)
    assert not subjects.is_provisional("CODFISCASS00001")


@pytest.mark.parametrize(
    ("payload", "message"),
    [
        ({"codice_provvisorio": True}, "Con il codice fiscale"),
        (
            {"subject_type": "company", "ragione_sociale": "Acme", "codice_provvisorio": True},
            "persone",
        ),
        ({"codice_fiscale": None}, "codice fiscale"),
    ],
)
def test_fictitious_code_rules(payload: dict, message: str) -> None:
    data = {
        "subject_type": "person",
        "cognome": "Mura",
        "nome": "Luigi",
        "codice_fiscale": CF_ROSSI,
    }
    with pytest.raises(ValueError, match=message):
        SubjectCreate(**{**data, **payload})


def test_next_fictitious_code_locks_on_postgresql() -> None:
    calls: list = []
    session = SimpleNamespace(
        get_bind=lambda: SimpleNamespace(dialect=SimpleNamespace(name="postgresql")),
        execute=calls.append,
        scalars=lambda query: [],
    )
    assert subjects.next_provisional_code(session) == "CODFISCASS000001"
    assert "pg_advisory_xact_lock" in str(calls[0])
