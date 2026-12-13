"""Confronto con il motore JS del «Calcolo Tributi» dell'ufficio tributi.

`fixtures/oracolo_calcolo_tributi.json` contiene le pratiche del registro, rese
anonime, e varianti sintetiche, con i risultati del motore JS originale calcolati
con i parametri e la serie Euribor dell'app al 29/10/2026.
"""

import json
from decimal import Decimal
from pathlib import Path

import pytest

from app.modules.ruolo.pratiche.engine import calcola_pratica
from app.modules.ruolo.pratiche.registro_legacy import (
    parametri_da_legacy,
    pratica_da_legacy,
    serie_da_legacy,
)

_ORACOLO = json.loads(
    (Path(__file__).parent / "fixtures" / "oracolo_calcolo_tributi.json").read_text()
)
_PARAMETRI = parametri_da_legacy(_ORACOLO["parametri"])
_SERIE = serie_da_legacy(_ORACOLO["serie"])
_LISTE = frozenset(_ORACOLO["liste_bollettini"])
_TOLLERANZA = Decimal("0.000001")


def _vicino(atteso: float | None, ottenuto: Decimal | None) -> bool:
    if atteso is None or ottenuto is None:
        return atteso is None and ottenuto is None
    return abs(Decimal(str(atteso)) - ottenuto) <= _TOLLERANZA


def _confronta_righe(atteso: list[dict], righe) -> None:
    assert [r["ruolo"] for r in atteso] == [r.ruolo for r in righe]
    for exp, got in zip(atteso, righe, strict=True):
        assert _vicino(exp["tasso"], got.tasso), exp["ruolo"]
        assert _vicino(exp["magg"], got.maggiorazione), exp["ruolo"]
        assert _vicino(exp["int"], got.interessi), exp["ruolo"]
        assert _vicino(exp["tot"], got.totale), exp["ruolo"]
        assert all(_vicino(exp["resid"][t], got.residui[t]) for t in got.residui), exp["ruolo"]


def _confronta_rateizzazione(atteso: dict, rat) -> None:
    assert (atteso["max"], atteso["n"]) == (rat.max_rate, rat.n_rate)
    assert _vicino(atteso["tasso"], rat.tasso)
    for chiave, valore in (
        ("rata", rat.rata),
        ("interessi", rat.interessi),
        ("totale", rat.totale),
    ):
        assert _vicino(atteso[chiave], valore), chiave
    assert len(atteso["piano"]) == len(rat.piano)
    for (scadenza, capitale, interessi, rata), got in zip(atteso["piano"], rat.piano, strict=True):
        assert scadenza == (got.scadenza.isoformat() if got.scadenza else "")
        assert _vicino(capitale, got.capitale) and _vicino(interessi, got.interessi)
        assert _vicino(rata, got.rata)


@pytest.mark.parametrize("caso", _ORACOLO["casi"], ids=[c["name"] for c in _ORACOLO["casi"]])
def test_motore_coincide_con_il_calcolo_tributi(caso: dict) -> None:
    atteso = caso["expected"]
    risultato = calcola_pratica(pratica_da_legacy(caso["input"], _LISTE), _PARAMETRI, _SERIE)

    assert risultato.totale == Decimal(str(atteso["totale"]))
    assert [(v.codice, v.importo) for v in risultato.bollettino] == [
        (codice, Decimal(str(importo)).quantize(Decimal("0.01")))
        for codice, importo in atteso["bollettino"]
    ]
    assert list(risultato.avvisi) == atteso["avvisi"]
    _confronta_righe(atteso["righe"], risultato.righe)
    acconto = risultato.acconto
    ottenuto = [acconto.a_interessi, acconto.a_maggiorazione, acconto.a_tributi, acconto.eccedenza]
    assert all(_vicino(a, b) for a, b in zip(atteso["acconto"][:4], ottenuto, strict=True))
    assert atteso["acconto"][4] == len(acconto.per_ruolo)
    _confronta_rateizzazione(atteso["rat"], risultato.rateizzazione)
    assert _vicino(atteso["rapporto"], risultato.rapporto_incass)
