"""Lettura degli avvisi da GAIA: importi per tributo, segni, sgravi e tipi di avviso."""

from __future__ import annotations

from decimal import Decimal

import pytest

from app.modules.ruolo.pratiche.righe_gaia import ImportiRiga, avvisi_contribuente

from .conftest import URL, VIEWER, avviso, headers, persona, ruolo

CF = "RSSMRA80A01H501U"


def _uno(api, anno="2022", numero="020220000000017", tributi=None, **campi):
    with api.factory() as db:
        soggetto = persona(db, CF)
        avviso(db, soggetto, anno, numero, **campi)
        if tributi is not None:
            ruolo(db, numero, int(anno), **tributi)
        db.commit()
        return avvisi_contribuente(db, soggetto)[0]


def test_taxpayer_notices_are_listed_for_prefilling(api) -> None:
    with api.factory() as db:
        soggetto = persona(db, CF)
        avviso(db, soggetto, "2626", "026260000000011")
        avviso(
            db,
            soggetto,
            "2022",
            "020220000000017",
            importo_riscosso="-50.0",
            importo_residuo="100.0",
            raw_row_json={"Rimborsi": "1"},
        )
        avviso(db, soggetto, "7700", "077000000000019")
        avviso(db, soggetto, "2021", "020210000000019", source_system="altro")
        ruolo(db, "020220000000017", 2022, t0648=120, t0985=30)
        db.commit()
    response = api.client.get(
        f"{URL}/avvisi", params={"subject_id": str(soggetto)}, headers=headers(VIEWER)
    )
    ordinario, accorpato = response.json()
    assert (ordinario["ruolo"], ordinario["tipo"]) == ("2022", "ruolo")
    assert ordinario["carichi"] == {"648": "120.00", "668": "0.00", "985": "30.00"}
    assert (ordinario["riscosso"], ordinario["residuo"]) == ("50.00", "100.00")
    assert ordinario["rimborso_presente"] is True
    assert (accorpato["ruolo"], accorpato["tipo"]) == ("2626", "bollettino")
    assert (accorpato["carichi"], accorpato["rimborso_presente"]) == (None, False)


@pytest.mark.parametrize(
    ("sgravio", "tributi", "atteso"),
    [
        (None, {"t0648": 30, "t0668": 70}, {}),
        ("-70.0", {"t0648": 30, "t0668": 70, "t0985": 20}, {"668": Decimal(70)}),
        ("-100.0", {"t0648": 30, "t0668": 70}, {"648": Decimal(30), "668": Decimal(70)}),
        ("-10.0", {"t0648": 150}, {"648": Decimal(10)}),
        ("-10.0", {"t0648": 100, "t0985": 50}, None),
        ("-50.0", {"t0648": 50, "t0985": 50}, None),
        ("-10.0", None, None),
    ],
)
def test_relief_is_assigned_only_when_unambiguous(api, sgravio, tributi, atteso) -> None:
    assert _uno(api, tributi=tributi, importo_sgravio=sgravio).sgravi == atteso


def test_role_of_another_year_or_without_split_is_ignored(api) -> None:
    with api.factory() as db:
        soggetto = persona(db, CF)
        for numero in ("020220000000017", "020220000000025"):
            avviso(db, soggetto, "2022", numero)
        ruolo(db, "020220000000017", 2021, t0648=150)
        ruolo(db, "020220000000025", 2022)
        db.commit()
        assert [a.carichi for a in avvisi_contribuente(db, soggetto)] == [None, None]


def test_split_of_a_total_is_not_a_difference(api) -> None:
    letto = _uno(api, anno="2525", numero="025250000000012")
    assert letto.da_ripartire() == ["il carico"]
    assert letto.coincide(ImportiRiga(carichi={"648": "100", "985": "40"}, oneri="10"))
    assert not letto.coincide(ImportiRiga(carichi={"648": "100"}))


def test_refund_amount_is_a_difference_unless_incass_flags_it(api) -> None:
    letto = _uno(api, tributi={"t0648": 150})
    importi = ImportiRiga(carichi={"648": "150"}, rimborso="20")
    assert not letto.coincide(importi)
    assert letto.model_copy(update={"rimborso_presente": True}).coincide(importi)
    assert not letto.coincide(ImportiRiga(carichi={"648": "150"}, oneri="1"))
    assert not letto.coincide(ImportiRiga(carichi={"648": "150"}, sgravi={"648": "1"}))


def test_selected_row_needs_the_split(pronta) -> None:
    letto = _uno(pronta, anno="2525", numero="025250000000012")
    riga = {"avviso_id": str(letto.avviso_id)}
    calcolo = {"data_calcolo": "2026-10-28", "righe": [riga]}
    rifiutato = pronta.client.post(f"{URL}/calcolo", json=calcolo)
    assert rifiutato.status_code == 422
    assert "ripartisci fra i tributi il carico" in rifiutato.json()["detail"]
    riga["selezionata"] = False
    assert pronta.client.post(f"{URL}/calcolo", json=calcolo).status_code == 200
    riga |= {"selezionata": True, "importi": {"carichi": {"648": "140"}, "oneri": "10"}}
    risultato = pronta.client.post(f"{URL}/calcolo", json=calcolo).json()["risultato"]
    assert Decimal(risultato["totale"]) == 150
