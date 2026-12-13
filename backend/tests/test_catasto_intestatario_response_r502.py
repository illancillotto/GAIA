"""Characterization of the Capacitas fallback in _intestatario_response_from_utenza_row."""

from __future__ import annotations

from datetime import UTC, date, datetime
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest

from app.modules.catasto.routes.anagrafica import intestatari

ROW_ID = UUID("00000000-0000-0000-0000-000000000001")
SUBJECT_ID = UUID("00000000-0000-0000-0000-000000000002")
DATA_AGG = datetime(2026, 1, 2, tzinfo=UTC)
COLLECTED_AT = datetime(2026, 3, 4, tzinfo=UTC)


class _Session:
    def __init__(self, gets: dict[tuple[object, object], object] | None = None) -> None:
        self.gets = gets or {}
        self.calls: list[tuple[object, object]] = []

    def get(self, model: object, key: object) -> object:
        self.calls.append((model, key))
        return self.gets.get((model, key))


def _row(**updates: object) -> SimpleNamespace:
    values: dict[str, object] = {
        "id": ROW_ID,
        "subject_id": None,
        "codice_fiscale": None,
        "denominazione": None,
        "data_nascita": date(1980, 1, 1),
        "luogo_nascita": "Oristano",
        "residenza": "Via Roma 1",
        "comune_residenza": "Arborea",
        "cap": "09092",
        "data_agg": DATA_AGG,
        "collected_at": COLLECTED_AT,
        "deceduto": False,
    }
    values.update(updates)
    return SimpleNamespace(**values)


def _expected(**updates: object) -> dict[str, object]:
    values: dict[str, object] = {
        "id": ROW_ID,
        "codice_fiscale": "",
        "denominazione": None,
        "tipo": None,
        "cognome": None,
        "nome": None,
        "data_nascita": date(1980, 1, 1),
        "luogo_nascita": "Oristano",
        "indirizzo": "Via Roma 1",
        "comune_residenza": "Arborea",
        "cap": "09092",
        "email": None,
        "telefono": None,
        "ragione_sociale": None,
        "source": "capacitas",
        "last_verified_at": DATA_AGG,
        "deceduto": False,
    }
    values.update(updates)
    return values


@pytest.mark.parametrize(
    ("row_updates", "expected_updates"),
    [
        ({}, {}),
        (
            {"codice_fiscale": "   ", "denominazione": "Rossi Mario"},
            {"denominazione": "Rossi Mario"},
        ),
        (
            {"codice_fiscale": " rssmra80a01h501u ", "denominazione": "  Rossi  Mario Luigi "},
            {
                "codice_fiscale": "RSSMRA80A01H501U",
                "denominazione": "  Rossi  Mario Luigi ",
                "tipo": "PF",
                "cognome": "Rossi",
                "nome": "Mario Luigi",
            },
        ),
        (
            {"codice_fiscale": "RSSMRA80A01H501U", "denominazione": None},
            {"codice_fiscale": "RSSMRA80A01H501U", "tipo": "PF", "cognome": "N/D", "nome": "N/D"},
        ),
        (
            {"codice_fiscale": "01234567890", "denominazione": " Societa "},
            {
                "codice_fiscale": "01234567890",
                "denominazione": " Societa ",
                "tipo": "PG",
                "cognome": "Societa",
                "nome": "N/D",
                "ragione_sociale": " Societa ",
            },
        ),
        (
            {"codice_fiscale": "1" * 15, "denominazione": "Beta"},
            {
                "codice_fiscale": "1" * 15,
                "denominazione": "Beta",
                "tipo": "PG",
                "cognome": "Beta",
                "nome": "N/D",
                "ragione_sociale": "Beta",
            },
        ),
        (
            {"codice_fiscale": "x" * 17, "denominazione": "Alfa Beta Srl", "data_agg": None},
            {
                "codice_fiscale": "X" * 17,
                "denominazione": "Alfa Beta Srl",
                "tipo": "PG",
                "cognome": "Alfa",
                "nome": "Beta Srl",
                "ragione_sociale": "Alfa Beta Srl",
                "last_verified_at": COLLECTED_AT,
            },
        ),
        (
            {"codice_fiscale": "", "denominazione": "", "deceduto": None, "data_agg": None},
            {"denominazione": "", "deceduto": None, "last_verified_at": COLLECTED_AT},
        ),
    ],
)
def test_capacitas_fallback_response(
    row_updates: dict[str, object], expected_updates: dict[str, object]
) -> None:
    session = _Session()
    response = intestatari._intestatario_response_from_utenza_row(session, _row(**row_updates))
    assert response.model_dump() == _expected(**expected_updates)
    assert session.calls == []


def test_subject_without_person_falls_back_with_subject_id() -> None:
    session = _Session({(intestatari.AnagraficaSubject, SUBJECT_ID): object()})
    response = intestatari._intestatario_response_from_utenza_row(
        session, _row(subject_id=SUBJECT_ID, codice_fiscale="123", denominazione="Ditta")
    )
    assert response.model_dump() == _expected(
        id=SUBJECT_ID,
        codice_fiscale="123",
        denominazione="Ditta",
        tipo="PG",
        cognome="Ditta",
        nome="N/D",
        ragione_sociale="Ditta",
    )
    assert session.calls == [
        (intestatari.AnagraficaSubject, SUBJECT_ID),
        (intestatari.AnagraficaPerson, SUBJECT_ID),
    ]


def test_linked_person_uses_anagrafica_response(monkeypatch: pytest.MonkeyPatch) -> None:
    subject, person = object(), object()
    calls: list[tuple[object, object, object]] = []

    def _person_response(person_arg: object, subject_arg: object, *, deceduto: object) -> str:
        calls.append((person_arg, subject_arg, deceduto))
        return "linked"

    monkeypatch.setattr(intestatari, "_person_response_from_db", _person_response)
    session = _Session(
        {
            (intestatari.AnagraficaSubject, SUBJECT_ID): subject,
            (intestatari.AnagraficaPerson, SUBJECT_ID): person,
        }
    )
    row = _row(subject_id=SUBJECT_ID, deceduto=True, id=uuid4())
    assert intestatari._intestatario_response_from_utenza_row(session, row) == "linked"
    assert calls == [(person, subject, True)]
