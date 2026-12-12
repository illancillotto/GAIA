from datetime import date
from decimal import Decimal

import pytest

from app.modules.ruolo.ader.tracciato import TracciatoNonRiconosciuto, cnc_della_partita, leggi

from .conftest import (
    CARTELLA,
    CF,
    CNC,
    ID_PARTITA,
    INTESTAZIONE_ARTICOLI,
    INTESTAZIONE_CARTELLE,
    articolo,
    cartella,
    csv,
)


def test_articoli_convertiti_senza_nome_e_indirizzo():
    lettura = leggi(
        csv(
            INTESTAZIONE_ARTICOLI,
            [
                articolo(
                    **{
                        "FLAG SOSPENSIONE": "S",
                        "PROVV. AGEV.": "DA 2023",
                        "STATO DEF. AGEV.": "A",
                        "FLAG TRIB. AGEV. ": "D",
                        "PROVV. AGEV DA COOBBL": "SI",
                        "IMPORTO MORA": "",
                        "IMPORTO SGRAVATO": "1.045,85",
                    }
                )
            ],
        )
    )
    assert lettura.tipo == "articoli"
    [riga] = list(lettura.righe)
    assert riga == {
        "anno_ruolo": 2015,
        "numero_ruolo": 1234,
        "codice_fiscale": CF,
        "id_partita_ente": ID_PARTITA,
        "progressivo_tributo": 1,
        "cartella": CARTELLA,
        "codice_tributo": "0648",
        "anno_tributo": 2013,
        "tipo_imposta": "I",
        "carico": Decimal("100.50"),
        "discarico": Decimal("0"),
        "sgravato": Decimal("1045.85"),
        "riscosso": Decimal("60.25"),
        "rimborso": Decimal("0"),
        "mora": Decimal("0"),
        "rendicontato": Decimal("0"),
        "residuo": Decimal("40.25"),
        "diminuzione_da_norma": Decimal("0"),
        "sospeso": True,
        "provvedimento_agevolazione": "DA 2023",
        "agevolazione_da_coobbligato": True,
        "stato_agevolazione": "A",
        "flag_tributo_agevolazione": "D",
    }


def test_cartelle_con_date_e_provvedimento_vuoto():
    lettura = leggi(csv(INTESTAZIONE_CARTELLE, [cartella(**{"DATA NOTIFICA": ""}), cartella()]))
    assert lettura.tipo == "cartelle"
    vuota, notificata = list(lettura.righe)
    assert vuota["data_notifica"] is None
    assert notificata["data_notifica"] == date(2015, 6, 15)
    assert notificata["data_minuta"] == date(2015, 3, 1)
    assert notificata["numero_minuta"] == 12
    assert notificata["ambito"] == "075"
    assert "provvedimento_agevolazione" not in notificata


@pytest.mark.parametrize(
    "riga",
    [
        {"COD.ENTE": "99999"},
        {"IMP. CARICO": "1.234,5x"},
        {"ANNO RUOLO": "ventiquindici"},
        {"ANNO TRIBUTO": "20x3"},
    ],
)
def test_righe_scartate(riga):
    [scartata] = list(leggi(csv(INTESTAZIONE_ARTICOLI, [articolo(**riga)])).righe)
    assert scartata is None


def test_riga_troncata_scartata():
    linee = [*csv(INTESTAZIONE_ARTICOLI, []), "2015;1234\r\n"]
    assert list(leggi(linee).righe) == [None]


@pytest.mark.parametrize("linee", [[], ["COLONNA;ALTRA;\r\n"]])
def test_tracciato_non_riconosciuto(linee):
    with pytest.raises(TracciatoNonRiconosciuto):
        leggi(linee)


@pytest.mark.parametrize(
    ("id_partita", "atteso"),
    [(ID_PARTITA, CNC), ("2013" + "1" * 15, None), ("2013" + "0" * 15 + "COD.COM.ABC", None)],
)
def test_cnc_della_partita(id_partita, atteso):
    assert cnc_della_partita(id_partita) == atteso


def test_cartella_con_data_non_valida_scartata():
    linee = csv(INTESTAZIONE_CARTELLE, [cartella(**{"DATA NOTIFICA": "2015-06-15"})])
    assert list(leggi(linee).righe) == [None]


def test_estrazione_senza_colonna_coobbligato():
    intestazione = [c for c in INTESTAZIONE_ARTICOLI if c != "PROVV. AGEV DA COOBBL"]
    [riga] = list(leggi(csv(intestazione, [articolo()])).righe)
    assert riga["agevolazione_da_coobbligato"] is False
