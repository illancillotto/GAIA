"""API delle pratiche tributi: calcolo, bozza, modifica, conferma, annullamento, storico."""

from __future__ import annotations

from datetime import date
from decimal import Decimal
from types import SimpleNamespace
from uuid import uuid4

import pytest

from app.modules.ruolo.models import RuoloAvviso
from app.modules.ruolo.pratiche import euribor_store, parametri_store
from app.modules.ruolo.pratiche.engine import calcola_pratica
from app.modules.ruolo.pratiche.registro_legacy import pratica_da_legacy
from app.modules.utenze.models import AnagraficaPerson, AnagraficaSubject

from .conftest import ADMIN, EDITOR, ORACOLO, URL, VIEWER, avviso, headers, persona, ruolo, societa

CF = "RSSMRA80A01H501U"
ALTRO_CF = "VRDLGI70B02H501K"
NUMERO = "020220000000017"


@pytest.fixture
def caso(pronta) -> SimpleNamespace:
    """Un contribuente con un avviso 2022 da 120 + 30 euro."""
    with pronta.factory() as db:
        soggetto = persona(
            db,
            CF,
            data_nascita=date(1980, 1, 1),
            comune_nascita="Oristano",
            comune_residenza="Arborea",
        )
        avviso_id = avviso(db, soggetto, "2022", NUMERO)
        ruolo(db, NUMERO, 2022, t0648=120, t0985=30)
        db.commit()
    return SimpleNamespace(
        client=pronta.client, factory=pronta.factory, soggetto=str(soggetto), avviso=str(avviso_id)
    )


def _calcolo(caso, *righe: dict, **overrides) -> dict:
    return {
        "data_calcolo": "2026-10-28",
        "righe": list(righe) or [{"avviso_id": caso.avviso}],
        "n_rate": 2,
        "data_prima_rata": "2026-11-30",
    } | overrides


def _pratica(caso, **overrides) -> dict:
    return {"subject_id": caso.soggetto, "calcolo": _calcolo(caso)} | overrides


def _crea(caso, **overrides) -> dict:
    response = caso.client.post(URL, json=_pratica(caso, **overrides), headers=headers(EDITOR))
    assert response.status_code == 201, response.text
    return response.json()


def test_parameters_read_from_the_database_match_the_oracle(pronta) -> None:
    liste = frozenset(ORACOLO["liste_bollettini"])
    with pronta.factory() as db:
        serie = euribor_store.serie_motore(db)
        for prova in ORACOLO["casi"]:
            pratica = pratica_da_legacy(prova["input"], liste)
            _, parametri = parametri_store.parametri_motore(db, pratica.data_calcolo)
            totale = calcola_pratica(pratica, parametri, serie).totale
            assert totale == Decimal(str(prova["expected"]["totale"])), prova["name"]


def test_preview_reads_the_amounts_from_gaia(caso) -> None:
    response = caso.client.post(f"{URL}/calcolo", json=_calcolo(caso), headers=headers(VIEWER))
    assert response.status_code == 200, response.text
    risultato = response.json()["risultato"]
    assert response.json()["valido_dal"] == "2000-01-01"
    assert Decimal(risultato["righe"][0]["carico"]) == 150
    assert Decimal(risultato["righe"][0]["netti"]["648"]) == 120
    assert Decimal(risultato["totale"]) > 150
    assert caso.client.get(URL).json() == []


def test_pratica_lifecycle_with_history(caso) -> None:
    creata = _crea(caso, note="prima stesura")
    assert (creata["stato"], creata["versione"], creata["origine"]) == ("bozza", 1, "gaia")
    assert (creata["codice_fiscale"], creata["intestatario"]) == (CF, "Prova Persona")
    assert creata["n_rate"] == 2
    assert Decimal(creata["totale_rateizzato"]) > Decimal(creata["totale"])
    assert (creata["istanza_json"], creata["atto_json"]) == (None, None)
    assert "righe" not in creata["input_json"]
    assert creata["risultato_json"]["totale"] == creata["totale"]
    riga = creata["righe"][0]
    assert (riga["numero_avviso"], riga["ruolo"], riga["tipo"]) == (NUMERO, "2022", "ruolo")
    assert (riga["importi_manuali"], riga["importi_gaia"]) == (False, None)
    pid = creata["id"]

    modifica = _pratica(caso, calcolo=_calcolo(caso, n_rate=0), versione=1)
    aggiornata = caso.client.put(f"{URL}/{pid}", json=modifica, headers=headers(EDITOR)).json()
    assert aggiornata["versione"] == 2
    assert aggiornata["totale_rateizzato"] is None
    assert len(aggiornata["righe"]) == 1
    superata = caso.client.put(f"{URL}/{pid}", json=modifica, headers=headers(EDITOR))
    assert superata.status_code == 409

    assert caso.client.post(f"{URL}/{pid}/conferma", json={"versione": 1}).status_code == 409
    confermata = caso.client.post(
        f"{URL}/{pid}/conferma", json={"versione": 2}, headers=headers(EDITOR)
    ).json()
    assert (confermata["stato"], confermata["confermata_by"]) == ("confermata", EDITOR)
    assert confermata["atto_json"] == {
        "intestatario": {"nome": "Prova Persona", "codice_fiscale": CF},
        "richiedente": None,
    }
    bloccata = caso.client.put(f"{URL}/{pid}", json=modifica | {"versione": 3})
    assert bloccata.status_code == 409
    assert "confermata" in bloccata.json()["detail"]

    annulla = {"versione": 3, "motivo": "pratica rifatta"}
    vietato = caso.client.post(f"{URL}/{pid}/annulla", json=annulla, headers=headers(EDITOR))
    assert vietato.status_code == 403
    annullata = caso.client.post(f"{URL}/{pid}/annulla", json=annulla).json()
    assert (annullata["stato"], annullata["annullata_by"]) == ("annullata", ADMIN)
    assert annullata["motivo_annullamento"] == "pratica rifatta"
    di_nuovo = caso.client.post(f"{URL}/{pid}/annulla", json=annulla | {"versione": 4})
    assert di_nuovo.status_code == 409

    eventi = caso.client.get(f"{URL}/{pid}/eventi", headers=headers(VIEWER)).json()
    assert [e["tipo"] for e in eventi] == ["creata", "modificata", "confermata", "annullata"]
    assert eventi[1]["dettaglio"]["totale_prima"] == creata["totale"]
    assert eventi[3]["dettaglio"] == {"stato_prima": "confermata", "motivo": "pratica rifatta"}
    assert caso.client.get(f"{URL}/{pid}", headers=headers(VIEWER)).json()["versione"] == 4


def test_editor_cancels_a_draft(caso) -> None:
    pid = _crea(caso)["id"]
    annulla = {"versione": 1, "motivo": "doppione"}
    response = caso.client.post(f"{URL}/{pid}/annulla", json=annulla, headers=headers(EDITOR))
    assert response.json()["stato"] == "annullata"


def test_confirmation_requires_recalculation_when_euribor_changed(caso) -> None:
    pid = _crea(caso)["id"]
    caso.client.put(f"{URL}/euribor-3m/2026-10-28", json={"valore": "0.04"})
    rifiutata = caso.client.post(f"{URL}/{pid}/conferma", json={"versione": 1})
    assert rifiutata.status_code == 409
    assert "ricalcola la pratica" in rifiutata.json()["detail"]
    assert caso.client.put(f"{URL}/{pid}", json=_pratica(caso, versione=1)).status_code == 200
    assert caso.client.post(f"{URL}/{pid}/conferma", json={"versione": 2}).status_code == 200


def test_confirmation_detects_notice_amounts_changed_with_the_same_total(caso) -> None:
    pid = _crea(caso)["id"]
    with caso.factory() as db:
        riga = db.query(RuoloAvviso).one()
        riga.importo_totale_0648, riga.importo_totale_0985 = 100, 50
        db.commit()
    rifiutata = caso.client.post(f"{URL}/{pid}/conferma", json={"versione": 1})
    assert rifiutata.status_code == 409
    assert "Gli importi degli avvisi in GAIA sono cambiati" in rifiutata.json()["detail"]


def test_manual_amounts_need_a_reason_and_keep_the_gaia_values(caso) -> None:
    riga = {"avviso_id": caso.avviso, "importi": {"carichi": {"648": "100", "985": "30"}}}
    senza = caso.client.post(URL, json=_pratica(caso, calcolo=_calcolo(caso, riga)))
    assert senza.status_code == 422
    assert "indica il motivo" in senza.json()["detail"]
    creata = _crea(caso, calcolo=_calcolo(caso, riga | {"motivo": "errore nel ruolo"}))
    salvata = creata["righe"][0]
    assert salvata["motivo"] == "errore nel ruolo"
    assert salvata["importi"]["carichi"]["648"] == "100"
    assert salvata["importi_gaia"]["carichi"]["648"] == "120.00"
    conferma = caso.client.post(f"{URL}/{creata['id']}/conferma", json={"versione": 1})
    assert conferma.status_code == 200


def test_ader_row_has_free_amounts(caso) -> None:
    ader = {"importi": {"carichi": {"648": "40"}, "oneri": "5"}}
    creata = _crea(caso, calcolo=_calcolo(caso, {"avviso_id": caso.avviso}, ader))
    riga = creata["righe"][1]
    assert (riga["ruolo"], riga["tipo"], riga["avviso_id"]) == ("AdE-R", "ader", None)
    assert riga["importi_gaia"] is None
    vuota = caso.client.post(URL, json=_pratica(caso, calcolo=_calcolo(caso, {})))
    assert vuota.status_code == 422


def test_rows_must_belong_to_the_taxpayer_and_not_repeat(caso) -> None:
    with caso.factory() as db:
        altro = persona(db, ALTRO_CF)
        altrui = str(avviso(db, altro, "2022", "020220000000025"))
        ruolo(db, "020220000000025", 2022, t0648=150)
        db.commit()
    for righe, messaggio in (
        ([{"avviso_id": altrui}], "non è del contribuente"),
        ([{"avviso_id": str(uuid4())}], "Avviso non trovato"),
        ([{"avviso_id": caso.avviso}] * 2, "più righe"),
    ):
        response = caso.client.post(URL, json=_pratica(caso, calcolo=_calcolo(caso, *righe)))
        assert response.status_code == 422
        assert messaggio in response.json()["detail"]


def test_list_filters_by_tax_code_and_state(caso) -> None:
    prima = _crea(caso)
    with caso.factory() as db:
        societa_id = str(societa(db, "01234567890"))
        db.commit()
    ader = {"importi": {"carichi": {"648": "40"}}}
    _crea(caso, subject_id=societa_id, calcolo=_calcolo(caso, ader))
    caso.client.post(f"{URL}/{prima['id']}/conferma", json={"versione": 1})
    assert len(caso.client.get(URL, headers=headers(VIEWER)).json()) == 2
    per_cf = caso.client.get(URL, params={"codice_fiscale": CF.lower()}).json()
    assert [p["id"] for p in per_cf] == [prima["id"]]
    bozze = caso.client.get(URL, params={"stato": "bozza"}).json()
    assert [(p["codice_fiscale"], p["intestatario"]) for p in bozze] == [
        ("01234567890", "Prova Srl")
    ]
    assert caso.client.get(URL, params={"stato": "altro"}).status_code == 422


def test_subject_is_checked(caso) -> None:
    sconosciuto = caso.client.post(URL, json=_pratica(caso, subject_id=str(uuid4())))
    assert sconosciuto.status_code == 422
    assert sconosciuto.json()["detail"] == "Soggetto anagrafico non trovato"
    with caso.factory() as db:
        doppione = persona(db, ALTRO_CF)
        db.get(AnagraficaSubject, doppione).status = "duplicate"
        db.commit()
    rifiutato = caso.client.post(URL, json=_pratica(caso, subject_id=str(doppione)))
    assert rifiutato.status_code == 422
    assert "doppione" in rifiutato.json()["detail"]


def _atto(caso, istanza: dict) -> dict:
    pid = _crea(caso, istanza=istanza)["id"]
    atto = caso.client.post(f"{URL}/{pid}/conferma", json={"versione": 1}).json()["atto_json"]
    return atto["richiedente"]


def test_act_merges_declared_contacts_without_touching_the_registry(caso) -> None:
    richiedente = _atto(caso, {"telefono": "0783 000000", "qualita": "proprietario"})
    assert richiedente == {
        "nome": "Prova Persona",
        "codice_fiscale": CF,
        "luogo_nascita": "Oristano",
        "data_nascita": "1980-01-01",
        "residenza": "Arborea",
        "telefono": "0783 000000",
        "qualita": "proprietario",
    }
    assert _atto(caso, {"codice_fiscale": CF.lower()})["residenza"] == "Arborea"
    with caso.factory() as db:
        assert db.query(AnagraficaPerson).one().telefono is None


def test_a_different_applicant_does_not_inherit_the_taxpayer_data(caso) -> None:
    erede = {"nome": "Erede di prova", "codice_fiscale": ALTRO_CF}
    assert _atto(caso, erede) == erede
    assert _atto(caso, {"nome": "Erede di prova"}) == {"nome": "Erede di prova"}


def test_act_uses_company_or_source_name(caso) -> None:
    with caso.factory() as db:
        ignoto = AnagraficaSubject(subject_type="unknown", source_name_raw="Nome d'origine")
        db.add(ignoto)
        ids = [str(societa(db, "01234567890", comune_sede="Oristano")), str(ignoto.id)]
        db.commit()
    attesi = [
        {"nome": "Prova Srl", "codice_fiscale": "01234567890", "residenza": "Oristano"},
        {"nome": "Nome d'origine", "codice_fiscale": None},
    ]
    for subject_id, atteso in zip(ids, attesi, strict=True):
        ader = _calcolo(caso, {"importi": {"carichi": {"648": "40"}}})
        pid = _crea(caso, subject_id=subject_id, calcolo=ader, istanza={})["id"]
        conferma = caso.client.post(f"{URL}/{pid}/conferma", json={"versione": 1}).json()
        assert conferma["atto_json"]["richiedente"] == atteso


def test_errors_without_parameters_or_pratica(api) -> None:
    calcolo = {"data_calcolo": "2026-10-28", "righe": []}
    assert api.client.post(f"{URL}/calcolo", json=calcolo).status_code == 404
    missing = uuid4()
    assert api.client.get(f"{URL}/{missing}").status_code == 404
    assert api.client.get(f"{URL}/{missing}/eventi").status_code == 404
    assert api.client.post(f"{URL}/{missing}/conferma", json={"versione": 1}).status_code == 404


def test_viewer_cannot_write_pratiche(caso) -> None:
    viewer = headers(VIEWER)
    assert caso.client.post(URL, json=_pratica(caso), headers=viewer).status_code == 403
    pid = _crea(caso)["id"]
    for path, payload in (
        (f"{URL}/{pid}/conferma", {"versione": 1}),
        (f"{URL}/{pid}/annulla", {"versione": 1, "motivo": "prova"}),
    ):
        assert caso.client.post(path, json=payload, headers=viewer).status_code == 403
    update = _pratica(caso, versione=1)
    assert caso.client.put(f"{URL}/{pid}", json=update, headers=viewer).status_code == 403


def test_input_validation(caso) -> None:
    errata = {"avviso_id": caso.avviso, "importi": {"carichi": {"999": "1"}}}
    for payload in (
        _pratica(caso, istanza={"codice_fiscale": "ABC"}),
        _pratica(caso, calcolo=_calcolo(caso, errata)),
        _pratica(caso, calcolo=_calcolo(caso, acconto_importo="-5")),
    ):
        assert caso.client.post(URL, json=payload).status_code == 422
