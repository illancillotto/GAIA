"""Import delle pratiche dell'app: totali congelati, collegamenti a GAIA, differenze."""

from __future__ import annotations

from decimal import Decimal
from types import SimpleNamespace

import pytest

from .conftest import EDITOR, URL, avviso, headers, persona, ruolo, societa

CF = "RSSMRA80A01H501U"
NUMERO, DIVERSO, ALTRUI = "020220000000017", "020230000000015", "020240000000013"
IMPORT = f"{URL}/import-registro"


@pytest.fixture
def archivio(pronta) -> SimpleNamespace:
    with pronta.factory() as db:
        soggetto = persona(db, CF)
        altro = persona(db, "VRDLGI70B02H501K")
        avviso(db, soggetto, "2022", NUMERO)
        ruolo(db, NUMERO, 2022, t0648=120, t0985=30)
        avviso(db, soggetto, "2023", DIVERSO)
        ruolo(db, DIVERSO, 2023, t0648=150)
        avviso(db, altro, "2024", ALTRUI)
        ruolo(db, ALTRUI, 2024, t0648=150)
        db.commit()
    return SimpleNamespace(client=pronta.client, factory=pronta.factory, soggetto=str(soggetto))


def _riga(anno: str, numero: str = "", **campi) -> dict:
    vuota = {"rimborso": 0, "s648": 0, "s668": 0, "s985": 0, "c648": 0, "c668": 0, "c985": 0}
    return {"ruolo": anno, "avviso": numero, "interessi": True} | vuota | campi


def _legacy(*righe: dict, **campi) -> dict:
    return {
        "id": "pratica_prova1",
        "cf": CF,
        "ditta": "Persona Prova",
        "operatore": "Operatore",
        "dataCalcolo": "2026-10-28",
        "totale": 200.1,
        "nRate": 2,
        "rata": 101.5,
        "totaleRateizzato": 203,
        "bollettino": {"648": 150.1},
        "aggiornatoIl": "2026-10-28T10:00:00.000Z",
        "pratica": {
            "dataCalcolo": "2026-10-28",
            "ruoli": list(righe) or [_riga("2022", NUMERO, c648=120, c985=30), _riga("2021")],
            "acconto": {"importo": 0, "data": ""},
            "nRate": 2,
            "istanza": {"nome": "Persona Prova", "tel": "0783 000000"},
        },
    } | campi


def _importa(api, *pratiche: dict, prova: bool = False) -> list[dict]:
    response = api.client.post(IMPORT, json={"pratiche": list(pratiche), "prova": prova})
    assert response.status_code == 200, response.text
    assert response.json()["prova"] is prova
    return response.json()["pratiche"]


def test_import_freezes_the_registry_totals_and_links_gaia(archivio) -> None:
    esito = _importa(archivio, _legacy())[0]
    assert (esito["esito"], esito["differenze"]) == ("importata", [])
    assert Decimal(esito["totale_ricalcolato"]) > 150
    pratica = archivio.client.get(f"{URL}/{esito['pratica_id']}").json()
    assert (pratica["stato"], pratica["origine"]) == ("confermata", "registro_app")
    assert pratica["subject_id"] == archivio.soggetto
    assert (pratica["totale"], pratica["totale_rateizzato"]) == ("200.10", "203.00")
    assert pratica["parametri_id"] is None
    assert pratica["confermata_at"].startswith("2026-10-28T10:00")
    assert pratica["risultato_json"]["bollettino"] == {"648": 150.1}
    assert pratica["atto_json"]["richiedente"]["tel"] == "0783 000000"
    assert pratica["input_json"]["euribor_manuale"] is None
    assert len(pratica["righe"]) == 1
    riga = pratica["righe"][0]
    assert (riga["numero_avviso"], riga["motivo"]) == (NUMERO, None)
    eventi = archivio.client.get(f"{URL}/{esito['pratica_id']}/eventi").json()
    assert [(e["tipo"], e["dettaglio"]["operatore"]) for e in eventi] == [
        ("importata", "Operatore")
    ]


def test_import_twice_does_not_duplicate(archivio) -> None:
    prima = _importa(archivio, _legacy())[0]
    seconda = _importa(archivio, _legacy(totale=999))[0]
    assert (seconda["esito"], seconda["pratica_id"]) == ("gia_presente", prima["pratica_id"])
    assert [p["totale"] for p in archivio.client.get(URL).json()] == ["200.10"]


def test_the_same_pratica_saved_twice_in_the_app_is_imported_once(archivio) -> None:
    modificata = _legacy(id="pratica_prova3")
    modificata["pratica"]["speseNotifica"] = 5
    prima, copia, diversa = _importa(archivio, _legacy(), _legacy(id="pratica_prova2"), modificata)
    assert (copia["esito"], copia["pratica_id"]) == ("doppione", prima["pratica_id"])
    assert diversa["esito"] == "importata"
    assert len(archivio.client.get(URL).json()) == 2


def test_dry_run_saves_nothing(archivio) -> None:
    esito = _importa(archivio, _legacy(), prova=True)[0]
    assert (esito["esito"], esito["pratica_id"]) == ("importata", None)
    assert archivio.client.get(URL).json() == []
    reale = _importa(archivio, _legacy())[0]
    ripetuta = _importa(archivio, _legacy(), prova=True)[0]
    assert (ripetuta["esito"], ripetuta["pratica_id"]) == ("gia_presente", reale["pratica_id"])


def test_rows_that_differ_from_gaia_are_kept_and_reported(archivio) -> None:
    esito = _importa(
        archivio,
        _legacy(
            _riga("AdE-R", c648=10, oneri=2),
            _riga("2025", c648=50, dataInizio="2026-01-01"),
            _riga("2018", "020180000000011", c648=50),
            _riga("2024", ALTRUI, c648=150),
            _riga("2023", DIVERSO, c648=149.99),
            nRate=0,
            aggiornatoIl="",
        ),
    )[0]
    assert [(d["ruolo"], d["motivo"]) for d in esito["differenze"]] == [
        ("2025", "avviso_senza_numero"),
        ("2018", "avviso_non_trovato"),
        ("2024", "avviso_di_altro_soggetto"),
        ("2023", "importi_diversi"),
    ]
    diversa = esito["differenze"][3]
    assert diversa["registro"]["carichi"]["648"] == "149.99"
    assert diversa["gaia"]["carichi"]["648"] == "150.00"
    pratica = archivio.client.get(f"{URL}/{esito['pratica_id']}").json()
    assert pratica["confermata_at"] is None
    assert [r["numero_avviso"] for r in pratica["righe"]] == [
        None,
        None,
        "020180000000011",
        ALTRUI,
        DIVERSO,
    ]
    assert pratica["righe"][1]["opzioni"]["data_inizio"] == "2026-01-01"
    assert "registro dell'app" in pratica["righe"][4]["motivo"]


def test_unknown_taxpayer_is_not_imported(archivio) -> None:
    esito = _importa(archivio, _legacy(cf="BNCGNN60C03H501X"))[0]
    assert (esito["esito"], esito["pratica_id"]) == ("soggetto_mancante", None)
    assert archivio.client.get(URL).json() == []


def test_notices_choose_between_subjects_with_the_same_tax_code(archivio) -> None:
    with archivio.factory() as db:
        societa(db, "01234567890", codice_fiscale=CF)
        db.commit()
    esito = _importa(archivio, _legacy())[0]
    assert esito["esito"] == "importata"
    assert archivio.client.get(URL).json()[0]["subject_id"] == archivio.soggetto
    senza_avvisi = _legacy(_riga("AdE-R", c648=10), id="pratica_prova2")
    assert _importa(archivio, senza_avvisi)[0]["esito"] == "soggetto_ambiguo"


def test_import_works_before_the_parameters_are_loaded(api) -> None:
    with api.factory() as db:
        persona(db, CF)
        db.commit()
    senza_rate = _legacy(_riga("AdE-R", c648=10), aggiornatoIl="2026-10-28T10:00:00")
    senza_rate["pratica"]["nRate"] = 0
    esito = _importa(api, senza_rate)[0]
    assert (esito["esito"], esito["totale_ricalcolato"]) == ("importata", None)
    assert api.client.get(URL).json()[0]["totale_rateizzato"] is None


def test_import_is_reserved_to_administrators(archivio) -> None:
    payload = {"pratiche": [_legacy()]}
    assert archivio.client.post(IMPORT, json=payload, headers=headers(EDITOR)).status_code == 403
    assert archivio.client.post(IMPORT, json={"pratiche": []}).status_code == 422
