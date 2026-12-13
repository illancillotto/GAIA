"""R723: characterization of _build_person_payload fallbacks (synthetic data only)."""

from __future__ import annotations

import pytest

from app.modules.elaborazioni.capacitas.models import (
    CapacitasAnagraficaDetail,
    CapacitasStoricoAnagraficaRow,
)
from app.services import elaborazioni_capacitas_anagrafica_history as svc

CF = "RSSMRA80A01H501U"

BASE_PAYLOAD: dict[str, object | None] = {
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
}


@pytest.mark.parametrize(
    ("detail_fields", "row_fields", "expected"),
    [
        pytest.param({}, {}, {}, id="all-empty"),
        pytest.param(
            {"cognome": "Bianchi", "nome": "Anna"},
            {},
            {"cognome": "Bianchi", "nome": "Anna"},
            id="no-denominazione-detail-names",
        ),
        pytest.param(
            {"cognome": "", "nome": ""},
            {"Denominazione": "   "},
            {},
            id="blank-denominazione-empty-detail-names",
        ),
        pytest.param(
            {"denominazione": "Verdi"},
            {},
            {"cognome": "Verdi", "nome": "Verdi"},
            id="single-word-no-detail-nome",
        ),
        pytest.param(
            {"nome": "Luca"},
            {"Denominazione": "Verdi"},
            {"cognome": "Verdi", "nome": "Luca"},
            id="single-word-row-with-detail-nome",
        ),
        pytest.param(
            {"denominazione": "Neri Paolo Maria", "cognome": "Neri-Bis"},
            {"Denominazione": "Ignorata Riga"},
            {"cognome": "Neri-Bis", "nome": "Paolo Maria"},
            id="multi-word-detail-cognome-wins",
        ),
        pytest.param(
            {"denominazione": "Neri Paolo", "nome": "Giulio"},
            {},
            {"cognome": "Neri", "nome": "Giulio"},
            id="multi-word-detail-nome-wins",
        ),
        pytest.param(
            {"codice_fiscale": f" {CF.lower()} "},
            {"CodFisc": "IGNORATO"},
            {"codice_fiscale": CF},
            id="cf-from-detail-normalized",
        ),
        pytest.param({}, {"CodFisc": CF}, {"codice_fiscale": CF}, id="cf-from-row"),
        pytest.param({"codice_fiscale": "   "}, {}, {}, id="cf-blank"),
        pytest.param(
            {"luogo_nascita": "DETTAGLIO"},
            {"LuogoNascita": "RIGA"},
            {"comune_nascita": "RIGA"},
            id="luogo-row-wins",
        ),
        pytest.param(
            {"luogo_nascita": "DETTAGLIO"}, {}, {"comune_nascita": "DETTAGLIO"}, id="luogo-detail"
        ),
        pytest.param({"cellulare": "333"}, {}, {"telefono": "333"}, id="telefono-from-cellulare"),
        pytest.param(
            {"telefono": "070", "cellulare": "333"},
            {},
            {"telefono": "070"},
            id="telefono-wins",
        ),
        pytest.param({"note": []}, {}, {}, id="note-empty-list"),
        pytest.param({"note": ["", "   "]}, {}, {}, id="note-only-blank"),
        pytest.param(
            {"note": [" prima ", "", "  ", "seconda"]},
            {},
            {"note": "prima | seconda"},
            id="note-mixed",
        ),
        pytest.param(
            {"email": "x@example.test", "residenza_belfiore": "Z999", "residenza_cap": "00000"},
            {},
            {"email": "x@example.test", "comune_residenza": "Z999", "cap": "00000"},
            id="contact-fields",
        ),
        pytest.param(
            {
                "residenza_toponimo": " VIA ",
                "residenza_indirizzo": "Fittizia",
                "residenza_sub": " B ",
            },
            {},
            {"indirizzo": "VIA Fittizia/B"},
            id="address",
        ),
    ],
)
def test_build_person_payload_characterization(
    detail_fields: dict[str, object],
    row_fields: dict[str, object],
    expected: dict[str, object | None],
) -> None:
    detail = CapacitasAnagraficaDetail(history_id="H-SYN", **detail_fields)
    row = CapacitasStoricoAnagraficaRow(ID="H-SYN", **row_fields)

    payload = svc._build_person_payload(detail, row)

    assert payload == {**BASE_PAYLOAD, **expected}
