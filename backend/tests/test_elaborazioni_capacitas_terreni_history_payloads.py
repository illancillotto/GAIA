"""Characterization of the Capacitas history payload builders (pure functions, no DB or network)."""

from __future__ import annotations

from datetime import date

import pytest

from app.modules.elaborazioni.capacitas.models import (
    CapacitasAnagraficaDetail,
    CapacitasIntestatario,
    CapacitasStoricoAnagraficaRow,
)
from app.services import elaborazioni_capacitas_terreni as terreni

FULL_DETAIL = {
    "cognome": "Rossi",
    "nome": "Mario",
    "denominazione": "Verdi Luigi",
    "data_nascita": date(1970, 1, 2),
    "luogo_nascita": "Cabras",
    "residenza_toponimo": " Via ",
    "residenza_indirizzo": "Roma",
    "residenza_civico": "3",
    "residenza_sub": " A ",
    "residenza_belfiore": "G113",
    "residenza_cap": "09170",
    "email": "mario@example.test",
    "pec": "pec@example.test",
    "telefono": "0783",
    "cellulare": "333",
    "note": ["uno", "", "due"],
}
FULL_INTESTATARIO = {
    "denominazione": "Bianchi Anna",
    "data_nascita": date(1980, 3, 4),
    "luogo_nascita": "Oristano",
    "residenza": "Via Intestatario 2",
    "comune_residenza": "Oristano",
    "cap": "09100",
}

PERSON_CASES = [
    pytest.param(
        FULL_DETAIL,
        {"denominazione": "Neri Ugo", "data_nascita": "05/06/1990", "luogo_nascita": "Milis"},
        FULL_INTESTATARIO,
        "RSSMRA70A02B354X",
        {
            "cognome": "Rossi",
            "nome": "Mario",
            "codice_fiscale": "RSSMRA70A02B354X",
            "data_nascita": date(1970, 1, 2),
            "comune_nascita": "Milis",
            "indirizzo": "Via Roma 3/A",
            "comune_residenza": "G113",
            "cap": "09170",
            "email": "mario@example.test",
            "telefono": "0783",
            "note": "uno | due",
        },
        id="detail-complete",
    ),
    pytest.param(
        {
            "denominazione": "Verdi Luigi Carlo",
            "residenza_sub": "B",
            "cellulare": "333",
            "note": ["", ""],
        },
        {"denominazione": "Neri Ugo", "data_nascita": "05/06/1990"},
        {"luogo_nascita": "Oristano"},
        None,
        {
            "cognome": "Verdi",
            "nome": "Luigi Carlo",
            "codice_fiscale": "",
            "data_nascita": date(1990, 6, 5),
            "comune_nascita": "Oristano",
            "indirizzo": "B",
            "comune_residenza": None,
            "cap": None,
            "email": None,
            "telefono": "333",
            "note": None,
        },
        id="denominazione-from-detail",
    ),
    pytest.param(
        {"cognome": "", "nome": "Solo", "residenza_belfiore": "G113"},
        {"denominazione": "Neri", "data_nascita": "31/02/1990"},
        FULL_INTESTATARIO,
        "",
        {
            "cognome": "Neri",
            "nome": "Solo",
            "codice_fiscale": "",
            "data_nascita": date(1980, 3, 4),
            "comune_nascita": "Oristano",
            "indirizzo": "09100 G113",
            "comune_residenza": "G113",
            "cap": "09100",
            "email": None,
            "telefono": None,
            "note": None,
        },
        id="history-denominazione-and-comune-only",
    ),
    pytest.param(
        {"residenza_toponimo": "  ", "residenza_sub": " "},
        {"denominazione": "   "},
        {
            "denominazione": "Bianchi Anna",
            "residenza": "Via Intestatario 2",
            "comune_residenza": "Oristano",
        },
        "CF",
        {
            "cognome": "Sconosciuto",
            "nome": "Capacitas",
            "codice_fiscale": "CF",
            "data_nascita": None,
            "comune_nascita": None,
            "indirizzo": "Oristano",
            "comune_residenza": "Oristano",
            "cap": None,
            "email": None,
            "telefono": None,
            "note": None,
        },
        id="blank-history-denominazione-does-not-fall-through",
    ),
    pytest.param(
        {},
        {},
        {"denominazione": "Bianchi Anna", "residenza": "Via Intestatario 2"},
        None,
        {
            "cognome": "Bianchi",
            "nome": "Anna",
            "codice_fiscale": "",
            "data_nascita": None,
            "comune_nascita": None,
            "indirizzo": "Via Intestatario 2",
            "comune_residenza": None,
            "cap": None,
            "email": None,
            "telefono": None,
            "note": None,
        },
        id="intestatario-fallbacks",
    ),
    pytest.param(
        {},
        {},
        {},
        None,
        {
            "cognome": "Sconosciuto",
            "nome": "Capacitas",
            "codice_fiscale": "",
            "data_nascita": None,
            "comune_nascita": None,
            "indirizzo": None,
            "comune_residenza": None,
            "cap": None,
            "email": None,
            "telefono": None,
            "note": None,
        },
        id="all-empty",
    ),
]

COMPANY_CASES = [
    pytest.param(
        FULL_DETAIL,
        {"denominazione": "Neri Srl"},
        FULL_INTESTATARIO,
        "CFAZIENDA",
        "01234567890",
        {
            "ragione_sociale": "Verdi Luigi",
            "partita_iva": "01234567890",
            "codice_fiscale": "CFAZIENDA",
            "forma_giuridica": None,
            "sede_legale": "Via Roma 3/A",
            "comune_sede": "G113",
            "cap": "09170",
            "email_pec": "pec@example.test",
            "telefono": "0783",
            "note": "uno | due",
        },
        id="detail-complete",
    ),
    pytest.param(
        {
            "email": "info@example.test",
            "cellulare": "333",
            "residenza_belfiore": "G113",
            "residenza_cap": "09170",
        },
        {"denominazione": "Neri Srl"},
        FULL_INTESTATARIO,
        "01234567890",
        None,
        {
            "ragione_sociale": "Neri Srl",
            "partita_iva": "01234567890",
            "codice_fiscale": None,
            "forma_giuridica": None,
            "sede_legale": "09170 G113",
            "comune_sede": "G113",
            "cap": "09170",
            "email_pec": "info@example.test",
            "telefono": "333",
            "note": None,
        },
        id="cf-as-identifier",
    ),
    pytest.param(
        {"denominazione": ""},
        {"denominazione": ""},
        {"denominazione": "Bianchi Spa", "residenza": "Via Intestatario 2"},
        "SAME",
        "SAME",
        {
            "ragione_sociale": "Bianchi Spa",
            "partita_iva": "SAME",
            "codice_fiscale": None,
            "forma_giuridica": None,
            "sede_legale": "Via Intestatario 2",
            "comune_sede": None,
            "cap": None,
            "email_pec": None,
            "telefono": None,
            "note": None,
        },
        id="intestatario-denominazione-same-identifiers",
    ),
    pytest.param(
        {},
        {},
        {},
        None,
        "01234567890",
        {
            "ragione_sociale": "01234567890",
            "partita_iva": "01234567890",
            "codice_fiscale": None,
            "forma_giuridica": None,
            "sede_legale": None,
            "comune_sede": None,
            "cap": None,
            "email_pec": None,
            "telefono": None,
            "note": None,
        },
        id="identifier-as-ragione-sociale",
    ),
    pytest.param(
        {},
        {},
        {},
        None,
        "",
        {
            "ragione_sociale": "Capacitas azienda",
            "partita_iva": "",
            "codice_fiscale": None,
            "forma_giuridica": None,
            "sede_legale": None,
            "comune_sede": None,
            "cap": None,
            "email_pec": None,
            "telefono": None,
            "note": None,
        },
        id="default-ragione-sociale",
    ),
]


def _inputs(
    detail: dict[str, object], history: dict[str, str | None], intestatario: dict[str, object]
) -> tuple[CapacitasAnagraficaDetail, CapacitasStoricoAnagraficaRow, CapacitasIntestatario]:
    return (
        CapacitasAnagraficaDetail(**detail),
        CapacitasStoricoAnagraficaRow(history_id="H1", **history),
        CapacitasIntestatario(**intestatario),
    )


@pytest.mark.parametrize(
    ("detail", "history", "intestatario", "normalized_cf", "expected"), PERSON_CASES
)
def test_build_person_payload_from_history(
    detail: dict[str, object],
    history: dict[str, str | None],
    intestatario: dict[str, object],
    normalized_cf: str | None,
    expected: dict[str, object | None],
) -> None:
    payload = terreni._build_person_payload_from_history(
        *_inputs(detail, history, intestatario), normalized_cf
    )
    assert payload == expected
    assert list(payload) == list(expected)


@pytest.mark.parametrize(
    ("detail", "history", "intestatario", "normalized_cf", "normalized_piva", "expected"),
    COMPANY_CASES,
)
def test_build_company_payload_from_history(
    detail: dict[str, object],
    history: dict[str, str | None],
    intestatario: dict[str, object],
    normalized_cf: str | None,
    normalized_piva: str | None,
    expected: dict[str, object | None],
) -> None:
    payload = terreni._build_company_payload_from_history(
        *_inputs(detail, history, intestatario),
        normalized_cf=normalized_cf,
        normalized_piva=normalized_piva,
    )
    assert payload == expected
    assert list(payload) == list(expected)
