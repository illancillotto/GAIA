"""Characterization of ``_build_subject_detail`` person/company payloads (R807).

Synthetic data only, no database: a fake session returns transient ORM rows.
The tests pin every person/company field of the detail response (populated and
empty optionals), the absent-detail branch, the query order and the failure on
an invalid required field.
"""

import uuid
from datetime import UTC, date, datetime
from types import SimpleNamespace
from typing import Any

import pytest
from pydantic import ValidationError

from app.modules.utenze.models import (
    AnagraficaAuditLog,
    AnagraficaCompany,
    AnagraficaDocument,
    AnagraficaPerson,
    AnagraficaPersonSnapshot,
)
from app.modules.utenze.routes import subject_detail

SUBJECT_ID = uuid.UUID("00000000-0000-4000-8000-000000000807")
CREATED = datetime(2026, 1, 2, 3, 4, 5, tzinfo=UTC)
UPDATED = datetime(2026, 2, 3, 4, 5, 6, tzinfo=UTC)


class _FakeSession:
    def __init__(self, details: dict[type, object]) -> None:
        self.details = details
        self.queried: list[type] = []

    def get(self, model: type, key: uuid.UUID) -> object | None:
        assert key == SUBJECT_ID
        return self.details.get(model)

    def scalars(self, statement: Any) -> SimpleNamespace:
        self.queried.append(statement.column_descriptions[0]["entity"])
        return SimpleNamespace(all=list)


def _subject() -> SimpleNamespace:
    return SimpleNamespace(
        id=SUBJECT_ID,
        subject_type="person",
        status="active",
        source_system="synthetic",
        source_external_id=None,
        source_name_raw="Sintetico Raw",
        nas_folder_path=None,
        nas_folder_letter=None,
        requires_review=False,
        imported_at=None,
        created_at=CREATED,
        updated_at=UPDATED,
    )


def _build(
    monkeypatch: pytest.MonkeyPatch, details: dict[type, object]
) -> tuple[Any, _FakeSession]:
    db = _FakeSession(details)
    catasto_calls: list[object] = []
    monkeypatch.setattr(subject_detail, "_require_subject_exists", lambda _db, _sid: _subject())
    monkeypatch.setattr(
        subject_detail,
        "_build_catasto_correlations",
        lambda _db, person: catasto_calls.append(person) or [],
    )
    response = subject_detail._build_subject_detail(db, SUBJECT_ID)
    assert catasto_calls == [details.get(AnagraficaPerson)]
    assert db.queried == [AnagraficaDocument, AnagraficaAuditLog, AnagraficaPersonSnapshot]
    return response, db


def _full_person() -> AnagraficaPerson:
    return AnagraficaPerson(
        subject_id=SUBJECT_ID,
        cognome="Sintetico",
        nome="Utente",
        codice_fiscale="SNTTNT00A01H501X",
        data_nascita=date(1970, 1, 1),
        comune_nascita="Comune Nascita",
        indirizzo="Via Finta 1",
        comune_residenza="Comune Residenza",
        cap="00000",
        email="utente@example.invalid",
        telefono="000000",
        note="nota sintetica",
        anpr_id="ANPR-SYN",
        stato_anpr="attivo",
        data_decesso=date(2025, 5, 6),
        luogo_decesso_comune="Comune Decesso",
        created_at=CREATED,
        updated_at=UPDATED,
    )


def _full_company() -> AnagraficaCompany:
    return AnagraficaCompany(
        subject_id=SUBJECT_ID,
        ragione_sociale="Azienda Sintetica",
        partita_iva="00000000000",
        codice_fiscale="00000000000",
        forma_giuridica="srl",
        sede_legale="Via Finta 2",
        comune_sede="Comune Sede",
        cap="11111",
        email_pec="pec@example.invalid",
        telefono="111111",
        note="nota azienda",
        created_at=CREATED,
        updated_at=UPDATED,
    )


def test_full_person_and_company_payloads(monkeypatch: pytest.MonkeyPatch) -> None:
    response, _ = _build(
        monkeypatch, {AnagraficaPerson: _full_person(), AnagraficaCompany: _full_company()}
    )

    person = response.person.model_dump()
    assert list(person) == [
        "cognome", "nome", "codice_fiscale", "data_nascita", "comune_nascita", "indirizzo",
        "comune_residenza", "cap", "email", "telefono", "note", "anpr_id", "stato_anpr",
        "data_decesso", "luogo_decesso_comune", "subject_id", "created_at", "updated_at",
    ]  # fmt: skip
    assert person == {
        "cognome": "Sintetico",
        "nome": "Utente",
        "codice_fiscale": "SNTTNT00A01H501X",
        "data_nascita": date(1970, 1, 1),
        "comune_nascita": "Comune Nascita",
        "indirizzo": "Via Finta 1",
        "comune_residenza": "Comune Residenza",
        "cap": "00000",
        "email": "utente@example.invalid",
        "telefono": "000000",
        "note": "nota sintetica",
        "anpr_id": "ANPR-SYN",
        "stato_anpr": "attivo",
        "data_decesso": date(2025, 5, 6),
        "luogo_decesso_comune": "Comune Decesso",
        "subject_id": str(SUBJECT_ID),
        "created_at": CREATED,
        "updated_at": UPDATED,
    }
    company = response.company.model_dump()
    assert list(company) == [
        "ragione_sociale", "partita_iva", "codice_fiscale", "forma_giuridica", "sede_legale",
        "comune_sede", "cap", "email_pec", "telefono", "note", "subject_id", "created_at",
        "updated_at",
    ]  # fmt: skip
    assert company == {
        "ragione_sociale": "Azienda Sintetica",
        "partita_iva": "00000000000",
        "codice_fiscale": "00000000000",
        "forma_giuridica": "srl",
        "sede_legale": "Via Finta 2",
        "comune_sede": "Comune Sede",
        "cap": "11111",
        "email_pec": "pec@example.invalid",
        "telefono": "111111",
        "note": "nota azienda",
        "subject_id": str(SUBJECT_ID),
        "created_at": CREATED,
        "updated_at": UPDATED,
    }
    assert response.person_snapshots == []
    assert response.documents == []
    assert response.audit_log == []
    assert response.catasto_documents == []


def test_empty_optionals_keep_null(monkeypatch: pytest.MonkeyPatch) -> None:
    person = AnagraficaPerson(
        subject_id=SUBJECT_ID, cognome="A", nome="B", codice_fiscale="C",
        created_at=CREATED, updated_at=UPDATED,
    )  # fmt: skip
    company = AnagraficaCompany(
        subject_id=SUBJECT_ID, ragione_sociale="D", partita_iva="E",
        created_at=CREATED, updated_at=UPDATED,
    )  # fmt: skip
    response, _ = _build(monkeypatch, {AnagraficaPerson: person, AnagraficaCompany: company})

    person_dump = response.person.model_dump()
    assert [key for key, value in person_dump.items() if value is None] == [
        "data_nascita", "comune_nascita", "indirizzo", "comune_residenza", "cap", "email",
        "telefono", "note", "anpr_id", "stato_anpr", "data_decesso", "luogo_decesso_comune",
    ]  # fmt: skip
    company_dump = response.company.model_dump()
    assert [key for key, value in company_dump.items() if value is None] == [
        "codice_fiscale", "forma_giuridica", "sede_legale", "comune_sede", "cap", "email_pec",
        "telefono", "note",
    ]  # fmt: skip
    assert response.model_dump(mode="json")["person"]["data_decesso"] is None


def test_without_person_or_company(monkeypatch: pytest.MonkeyPatch) -> None:
    response, _ = _build(monkeypatch, {})

    assert response.person is None
    assert response.company is None
    assert response.id == str(SUBJECT_ID)


@pytest.mark.parametrize(
    ("model", "row"),
    [
        (
            AnagraficaPerson,
            AnagraficaPerson(subject_id=SUBJECT_ID, cognome=None, nome="B", codice_fiscale="C"),
        ),
        (
            AnagraficaCompany,
            AnagraficaCompany(subject_id=SUBJECT_ID, ragione_sociale=None, partita_iva="E"),
        ),
    ],
)
def test_invalid_required_field_raises(
    monkeypatch: pytest.MonkeyPatch, model: type, row: object
) -> None:
    with pytest.raises(ValidationError) as error:
        _build(monkeypatch, {model: row})

    assert error.value.errors()[0]["type"] == "string_type"
    assert error.value.errors()[0]["loc"][0] in {"cognome", "ragione_sociale"}
