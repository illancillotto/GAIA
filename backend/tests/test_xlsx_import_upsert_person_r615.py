from __future__ import annotations

from typing import Any

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base
from app.models.application_user import ApplicationUser, ApplicationUserRole
from app.modules.utenze.models import (
    AnagraficaAuditLog,
    AnagraficaCompany,
    AnagraficaPerson,
    AnagraficaPersonSnapshot,
    AnagraficaSubject,
)
from app.modules.utenze.services import xlsx_import_service as service

engine = create_engine(
    "sqlite://",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
SessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)
TABLES = [
    ApplicationUser.__table__,
    AnagraficaSubject.__table__,
    AnagraficaPerson.__table__,
    AnagraficaPersonSnapshot.__table__,
    AnagraficaCompany.__table__,
    AnagraficaAuditLog.__table__,
]
CF = "RSSMRA80A01H501Z"


@pytest.fixture
def db() -> Session:
    Base.metadata.drop_all(bind=engine, tables=TABLES)
    Base.metadata.create_all(bind=engine, tables=TABLES)
    with SessionLocal() as session:
        yield session


def _user(db: Session) -> ApplicationUser:
    user = ApplicationUser(
        username="r615",
        email="r615@example.local",
        password_hash="x",
        role=ApplicationUserRole.ADMIN.value,
        is_active=True,
        module_utenze=True,
    )
    db.add(user)
    db.commit()
    return user


def _audits(db: Session) -> list[AnagraficaAuditLog]:
    return list(db.scalars(select(AnagraficaAuditLog).order_by(AnagraficaAuditLog.action)))


PERSON_CASES: list[tuple[dict[str, Any], str, dict[str, Any]]] = [
    (
        {"cognome": " Rossi ", "nome": " Mario ", "luogo_nascita": "Oristano", "mobile": "333"},
        "Rossi Mario",
        {"cognome": "Rossi", "nome": "Mario", "comune_nascita": "Oristano", "telefono": "333"},
    ),
    (
        {
            "cognome": "Rossi",
            "luogo_nascita": " ",
            "luogo_nascita_est": "Parigi",
            "mobile": "",
            "telefono": "070",
        },
        "Rossi",
        {"cognome": "Rossi", "nome": "", "comune_nascita": "Parigi", "telefono": "070"},
    ),
    (
        {"cognome": "  ", "denominazione": "Bianchi Anna", "nome": "Anna"},
        "Bianchi Anna Anna",
        {"cognome": "Bianchi Anna", "nome": "Anna", "comune_nascita": None, "telefono": None},
    ),
    (
        {"denominazione": None, "nome": None, "luogo_nascita_est": 12, "telefono": 70},
        "SCONOSCIUTO",
        {"cognome": "SCONOSCIUTO", "nome": "", "comune_nascita": "12", "telefono": "70"},
    ),
    (
        {"cognome": "1 9", "nome": "x"},
        "1 9 x",
        {"cognome": "1 9", "nome": "x", "comune_nascita": None, "telefono": None},
    ),
]


@pytest.mark.parametrize(("row", "source_name_raw", "fields"), PERSON_CASES)
@pytest.mark.parametrize("cf", [CF, ""])
def test_upsert_person_insert_writes_fallback_fields(
    db: Session, row: dict[str, Any], source_name_raw: str, fields: dict[str, Any], cf: str
) -> None:
    user = _user(db)

    assert service._upsert_person(db, row, cf, user) == "inserted"
    db.commit()

    person = db.scalars(select(AnagraficaPerson)).one()
    subject = db.get(AnagraficaSubject, person.subject_id)
    assert subject.source_name_raw == source_name_raw
    assert subject.subject_type == "person"
    assert subject.source_system == "xlsx_import"
    assert subject.requires_review is False
    for key, value in fields.items():
        assert getattr(person, key) == value
    assert person.codice_fiscale == cf
    (audit,) = _audits(db)
    assert audit.action == "xlsx_import_created"
    assert audit.diff_json["before"] is None
    for key, value in fields.items():
        assert audit.diff_json["after"][key] == value


def test_upsert_person_update_and_unchanged_keep_source_name(db: Session) -> None:
    user = _user(db)
    assert service._upsert_person(db, {"cognome": "Rossi", "mobile": "1"}, CF, user) == "inserted"
    db.commit()
    assert (
        service._upsert_person(db, {"cognome": "Rossi", "telefono": "1"}, CF, user) == "unchanged"
    )

    row = {"cognome": "Verdi", "nome": "Lia", "luogo_nascita_est": "Nizza", "stato": "cessato"}
    assert service._upsert_person(db, row, CF, user) == "updated"
    db.commit()

    person = db.scalars(select(AnagraficaPerson)).one()
    subject = db.get(AnagraficaSubject, person.subject_id)
    assert subject.source_name_raw == "Verdi Lia"
    assert subject.status == "inactive"
    assert subject.nas_folder_letter == "R"
    assert (person.cognome, person.nome, person.comune_nascita, person.telefono) == (
        "Verdi",
        "Lia",
        "Nizza",
        None,
    )
    created, updated = _audits(db)
    assert created.action == "xlsx_import_created"
    assert updated.action == "xlsx_import_updated"
    assert updated.diff_json["before"]["telefono"] == "1"
    assert updated.diff_json["after"]["comune_nascita"] == "Nizza"
    assert len(db.scalars(select(AnagraficaPersonSnapshot)).all()) == 1


@pytest.mark.parametrize(
    ("row", "piva", "cf", "ragione_sociale", "email_pec", "telefono"),
    [
        (
            {"denominazione": " ACME ", "pec": "a@pec", "email": "a@x", "mobile": "3"},
            "01234567890",
            None,
            "ACME",
            "a@pec",
            "3",
        ),
        (
            {"denominazione": " ", "cognome": "Beta", "email": "b@x", "telefono": "070"},
            "01234567890",
            None,
            "Beta",
            "b@x",
            "070",
        ),
        ({}, "01234567890", "CFCOMPANY1", "01234567890", None, None),
        ({}, None, "CFCOMPANY1", "CFCOMPANY1", None, None),
    ],
)
def test_upsert_company_fallback_fields(
    db: Session,
    row: dict[str, Any],
    piva: str | None,
    cf: str | None,
    ragione_sociale: str,
    email_pec: str | None,
    telefono: str | None,
) -> None:
    user = _user(db)

    assert service._upsert_company(db, row, cf, piva, user) == "inserted"
    db.commit()

    company = db.scalars(select(AnagraficaCompany)).one()
    subject = db.get(AnagraficaSubject, company.subject_id)
    assert subject.source_name_raw == ragione_sociale
    assert (company.ragione_sociale, company.email_pec, company.telefono) == (
        ragione_sociale,
        email_pec,
        telefono,
    )


def test_upsert_company_unknown_name_falls_back_to_sconosciuto(db: Session) -> None:
    user = _user(db)

    assert service._upsert_company(db, {}, "", "", user) == "inserted"
    db.commit()

    company = db.scalars(select(AnagraficaCompany)).one()
    assert company.ragione_sociale == "SCONOSCIUTO"


@pytest.mark.parametrize(
    ("row", "expected"),
    [
        ({"denominazione": " Gamma ", "cognome": "Delta"}, "Gamma"),
        ({"denominazione": "", "cognome": " Delta "}, "Delta"),
        ({"denominazione": None, "cognome": "  "}, "ANOMALIA riga 7"),
    ],
)
def test_upsert_anomaly_name_fallback(db: Session, row: dict[str, Any], expected: str) -> None:
    user = _user(db)

    assert service._upsert_anomaly(db, row, 7, user) == "anomaly"
    db.commit()

    subject = db.scalars(select(AnagraficaSubject)).one()
    assert subject.source_name_raw == expected
    (audit,) = _audits(db)
    assert audit.diff_json["denominazione"] == expected
