"""API delle pratiche tributi: calcolo, bozza, modifica, conferma, annullamento, storico."""

from __future__ import annotations

from decimal import Decimal
from uuid import uuid4

import pytest
from pydantic import TypeAdapter

from app.modules.ruolo.pratiche.engine_types import PraticaInput
from app.modules.ruolo.pratiche.registro_legacy import pratica_da_legacy
from app.modules.utenze.models import AnagraficaSubject

from .conftest import ADMIN, EDITOR, ORACOLO, URL, VIEWER, headers

PRATICA_INPUT = TypeAdapter(PraticaInput)
CF = "RSSMRA80A01H501U"
CALCOLO = {
    "data_calcolo": "2026-10-28",
    "righe": [{"ruolo": "2022", "carichi": {"648": "120.00", "985": "30.00"}}],
    "n_rate": 2,
    "data_prima_rata": "2026-11-30",
}


@pytest.fixture
def pronta(api):
    """Parametri e serie Euribor dell'app caricati."""
    parametri = {"valido_dal": "2000-01-01", "config": ORACOLO["parametri"]}
    assert api.client.post(f"{URL}/parametri/import-legacy", json=parametri).status_code == 201
    api.client.post(f"{URL}/euribor-3m/import-legacy", json={"serie": ORACOLO["serie"]})
    return api


def _pratica(**overrides) -> dict:
    return {
        "codice_fiscale": CF.lower(),
        "intestatario": "Contribuente di prova",
        "calcolo": CALCOLO,
    } | overrides


def _crea(api, **overrides) -> dict:
    response = api.client.post(URL, json=_pratica(**overrides), headers=headers(EDITOR))
    assert response.status_code == 201, response.text
    return response.json()


def test_calcolo_endpoint_matches_the_oracle(pronta) -> None:
    liste = frozenset(ORACOLO["liste_bollettini"])
    for caso in ORACOLO["casi"]:
        calcolo = PRATICA_INPUT.dump_python(pratica_da_legacy(caso["input"], liste), mode="json")
        response = pronta.client.post(f"{URL}/calcolo", json=calcolo, headers=headers(VIEWER))
        assert response.status_code == 200, (caso["name"], response.text)
        risultato = response.json()["risultato"]
        assert Decimal(risultato["totale"]) == Decimal(str(caso["expected"]["totale"])), caso[
            "name"
        ]
    assert response.json()["valido_dal"] == "2000-01-01"


def test_pratica_lifecycle_with_history(pronta) -> None:
    creata = _crea(pronta, note="prima stesura")
    assert (creata["stato"], creata["versione"], creata["origine"]) == ("bozza", 1, "gaia")
    assert creata["codice_fiscale"] == CF
    assert creata["n_rate"] == 2
    assert Decimal(creata["totale_rateizzato"]) > Decimal(creata["totale"])
    assert creata["input_json"]["istanza"] is None
    assert creata["risultato_json"]["totale"] == creata["totale"]
    pid = creata["id"]

    modifica = _pratica(calcolo=CALCOLO | {"n_rate": 0}, versione=1)
    aggiornata = pronta.client.put(f"{URL}/{pid}", json=modifica, headers=headers(EDITOR)).json()
    assert aggiornata["versione"] == 2
    assert aggiornata["totale_rateizzato"] is None
    assert (
        pronta.client.put(f"{URL}/{pid}", json=modifica, headers=headers(EDITOR)).status_code == 409
    )

    stale = pronta.client.post(f"{URL}/{pid}/conferma", json={"versione": 1})
    assert stale.status_code == 409
    confermata = pronta.client.post(
        f"{URL}/{pid}/conferma", json={"versione": 2}, headers=headers(EDITOR)
    )
    assert confermata.json()["stato"] == "confermata"
    assert confermata.json()["confermata_by"] == EDITOR
    bloccata = pronta.client.put(f"{URL}/{pid}", json=modifica | {"versione": 3})
    assert bloccata.status_code == 409
    assert "confermata" in bloccata.json()["detail"]

    annulla = {"versione": 3, "motivo": "pratica rifatta"}
    vietato = pronta.client.post(f"{URL}/{pid}/annulla", json=annulla, headers=headers(EDITOR))
    assert vietato.status_code == 403
    annullata = pronta.client.post(f"{URL}/{pid}/annulla", json=annulla).json()
    assert (annullata["stato"], annullata["annullata_by"]) == ("annullata", ADMIN)
    assert annullata["motivo_annullamento"] == "pratica rifatta"
    di_nuovo = pronta.client.post(f"{URL}/{pid}/annulla", json=annulla | {"versione": 4})
    assert di_nuovo.status_code == 409

    eventi = pronta.client.get(f"{URL}/{pid}/eventi", headers=headers(VIEWER)).json()
    assert [e["tipo"] for e in eventi] == ["creata", "modificata", "confermata", "annullata"]
    assert eventi[1]["dettaglio"]["totale_prima"] == creata["totale"]
    assert eventi[3]["dettaglio"] == {"stato_prima": "confermata", "motivo": "pratica rifatta"}
    assert pronta.client.get(f"{URL}/{pid}", headers=headers(VIEWER)).json()["versione"] == 4


def test_editor_cancels_a_draft(pronta) -> None:
    pid = _crea(pronta)["id"]
    annulla = {"versione": 1, "motivo": "doppione"}
    response = pronta.client.post(f"{URL}/{pid}/annulla", json=annulla, headers=headers(EDITOR))
    assert response.json()["stato"] == "annullata"


def test_confirmation_requires_recalculation_when_euribor_changed(pronta) -> None:
    pid = _crea(pronta)["id"]
    pronta.client.put(f"{URL}/euribor-3m/2026-10-28", json={"valore": "0.04"})
    rifiutata = pronta.client.post(f"{URL}/{pid}/conferma", json={"versione": 1})
    assert rifiutata.status_code == 409
    assert "ricalcola la pratica" in rifiutata.json()["detail"]
    ricalcolata = pronta.client.put(f"{URL}/{pid}", json=_pratica(versione=1)).json()
    confermata = pronta.client.post(
        f"{URL}/{pid}/conferma", json={"versione": ricalcolata["versione"]}
    )
    assert confermata.status_code == 200


def test_list_filters_by_tax_code_and_state(pronta) -> None:
    prima = _crea(pronta)
    _crea(pronta, codice_fiscale="01234567890")
    pronta.client.post(f"{URL}/{prima['id']}/conferma", json={"versione": 1})
    tutte = pronta.client.get(URL, headers=headers(VIEWER)).json()
    assert len(tutte) == 2
    per_cf = pronta.client.get(URL, params={"codice_fiscale": CF.lower()}).json()
    assert [p["id"] for p in per_cf] == [prima["id"]]
    bozze = pronta.client.get(URL, params={"stato": "bozza"}).json()
    assert [p["codice_fiscale"] for p in bozze] == ["01234567890"]
    assert pronta.client.get(URL, params={"stato": "altro"}).status_code == 422


def test_subject_link_is_checked(pronta) -> None:
    sconosciuto = pronta.client.post(URL, json=_pratica(subject_id=str(uuid4())))
    assert sconosciuto.status_code == 422
    assert sconosciuto.json()["detail"] == "Soggetto anagrafico non trovato"
    with pronta.factory() as db:
        soggetto = AnagraficaSubject(
            subject_type="person", source_system="gaia", source_name_raw="Prova"
        )
        db.add(soggetto)
        db.commit()
        subject_id = str(soggetto.id)
    istanza = {"nome": "Prova", "codice_fiscale": CF, "data_nascita": "1980-01-01"}
    creata = _crea(pronta, subject_id=subject_id, istanza=istanza)
    assert creata["subject_id"] == subject_id
    assert creata["input_json"]["istanza"]["codice_fiscale"] == CF


def test_errors_without_parameters_or_pratica(api) -> None:
    assert api.client.post(f"{URL}/calcolo", json=CALCOLO).status_code == 404
    assert api.client.post(URL, json=_pratica()).status_code == 404
    missing = uuid4()
    assert api.client.get(f"{URL}/{missing}").status_code == 404
    assert api.client.get(f"{URL}/{missing}/eventi").status_code == 404
    assert api.client.post(f"{URL}/{missing}/conferma", json={"versione": 1}).status_code == 404


def test_viewer_cannot_write_pratiche(pronta) -> None:
    viewer = headers(VIEWER)
    assert pronta.client.post(URL, json=_pratica(), headers=viewer).status_code == 403
    pid = _crea(pronta)["id"]
    for path, payload in (
        (f"{URL}/{pid}/conferma", {"versione": 1}),
        (f"{URL}/{pid}/annulla", {"versione": 1, "motivo": "prova"}),
    ):
        assert pronta.client.post(path, json=payload, headers=viewer).status_code == 403
    update = _pratica(versione=1)
    assert pronta.client.put(f"{URL}/{pid}", json=update, headers=viewer).status_code == 403


def test_input_validation(pronta) -> None:
    for errato in (
        _pratica(codice_fiscale="ABC"),
        _pratica(calcolo=CALCOLO | {"righe": [{"ruolo": "2022", "carichi": {"999": "1"}}]}),
        _pratica(calcolo=CALCOLO | {"acconto_importo": "-5"}),
    ):
        assert pronta.client.post(URL, json=errato).status_code == 422
