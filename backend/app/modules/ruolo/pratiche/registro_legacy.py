"""Conversione dal formato JSON del registro dell'app «Calcolo Tributi».

Serve per ricalcolare e importare le pratiche salvate nella cartella `registro/`
(`pratica_*.json`, `parametri.json`) e la serie Euribor dell'app.
"""

from collections.abc import Iterable, Mapping
from datetime import date
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from typing import Any

from app.modules.ruolo.pratiche.engine_types import (
    TRIBUTI,
    ZERO,
    EuriborPoint,
    FasciaRate,
    Parametri,
    ParametriRuolo,
    PraticaInput,
    RigaInput,
    TipoRiga,
)

LISTE_BOLLETTINI_DEFAULT = frozenset({"2525", "2626"})
RUOLO_ADER = "AdE-R"


def numero(value: Any) -> Decimal:
    """Come `num()` dell'app: numeri o testo con la virgola; il resto vale zero."""
    if isinstance(value, bool) or value is None:
        return ZERO
    try:
        result = Decimal(str(value).strip().replace(",", ".", 1))
    except InvalidOperation:
        return ZERO
    return result if result.is_finite() else ZERO


def numero_o_none(value: Any) -> Decimal | None:
    if isinstance(value, bool) or not isinstance(value, int | float):
        return None
    result = Decimal(str(value))
    return result if result.is_finite() else None


def data(value: Any) -> date | None:
    if not value:
        return None
    try:
        return date.fromisoformat(str(value)[:10])
    except ValueError:
        return None


def parametri_da_legacy(config: Mapping[str, Any]) -> Parametri:
    ruoli = tuple(
        ParametriRuolo(
            ruolo=str(r["ruolo"]),
            scadenza=data(r.get("scadenza")),
            euribor_scadenza=numero_o_none(r.get("euriborScad")),
            maggiorazione=numero(r.get("magg")),
            interessi=bool(r.get("interessi")),
        )
        for r in config.get("ruoli", [])
    )
    fasce = tuple(
        FasciaRate(da=numero(f.get("da")), rate=int(numero(f.get("rate"))))
        for f in config.get("fasce", [])
    )
    return Parametri(
        ruoli=ruoli,
        fasce=fasce,
        spread_pre=numero(config.get("spreadPre")),
        spread_post=numero(config.get("spreadPost")),
        primo_ruolo_ridotto=int(numero(config.get("primoRuoloRidotto"))),
        base=int(numero(config.get("base"))),
        spread_rate=numero(config.get("spreadRate")),
        spese_rata=numero(config.get("speseRata")),
        max_giorni_euribor=int(numero(config.get("maxGiorniEuribor", 7))),
    )


def serie_da_legacy(*fonti: Iterable[Mapping[str, Any]]) -> tuple[EuriborPoint, ...]:
    """Unisce le fonti per data; a parità di data vale l'ultima fonte."""
    per_data: dict[date, Decimal] = {}
    for fonte in fonti:
        for punto in fonte:
            giorno, valore = data(punto.get("date")), numero_o_none(punto.get("value"))
            if giorno is not None and valore is not None:
                per_data[giorno] = valore
    return tuple(EuriborPoint(giorno, per_data[giorno]) for giorno in sorted(per_data))


def _maggiorazione_abilitata(riga: Mapping[str, Any]) -> bool:
    flag = riga.get("applicaMaggiorazione")
    if isinstance(flag, bool):
        return flag
    if riga.get("maggP") is not None or riga.get("maggQ") is not None:
        return numero(riga.get("maggP")) != 0 or numero(riga.get("maggQ")) != 0
    return True


def _tipo(ruolo: str, liste: frozenset[str]) -> TipoRiga:
    if ruolo == RUOLO_ADER:
        return TipoRiga.ADER
    return TipoRiga.BOLLETTINO if ruolo in liste else TipoRiga.RUOLO


def riga_da_legacy(riga: Mapping[str, Any], liste: frozenset[str]) -> RigaInput:
    ruolo = str(riga.get("ruolo", ""))
    return RigaInput(
        ruolo=ruolo,
        tipo=_tipo(ruolo, liste),
        carichi={t: numero(riga.get(f"c{t}")) for t in TRIBUTI},
        sgravi={t: numero(riga.get(f"s{t}")) for t in TRIBUTI},
        rimborso=numero(riga.get("rimborso")),
        oneri=numero(riga.get("oneri")),
        applica_maggiorazione=_maggiorazione_abilitata(riga),
        interessi=bool(riga.get("interessi")),
        acconto_su=frozenset(t for t in TRIBUTI if riga.get(f"incl{t}") is not False),
        selezionata=riga.get("sel") is not False,
        data_inizio=data(riga.get("dataInizio")),
        data_fine=data(riga.get("dataFine")),
    )


def _spese_rata(value: Any) -> Decimal | None:
    """Valore della pratica se numerico (anche zero), altrimenti quello dei parametri."""
    if isinstance(value, str) and value.strip():
        try:
            parsed = Decimal(value.strip())
        except InvalidOperation:
            return None
        return parsed if parsed.is_finite() else None
    return numero_o_none(value)


def pratica_da_legacy(
    pratica: Mapping[str, Any], liste: frozenset[str] = LISTE_BOLLETTINI_DEFAULT
) -> PraticaInput:
    acconto = pratica.get("acconto") or {}
    return PraticaInput(
        data_calcolo=data(pratica.get("dataCalcolo")) or date.today(),
        righe=tuple(riga_da_legacy(r, liste) for r in pratica.get("ruoli", [])),
        euribor_manuale=numero_o_none(pratica.get("euriborManuale")),
        acconto_importo=numero(acconto.get("importo")),
        acconto_data=data(acconto.get("data")),
        spese_notifica=numero(pratica.get("speseNotifica")),
        spese_postali=numero(pratica.get("spesePostali")),
        n_rate=max(
            0, int(numero(pratica.get("nRate")).quantize(Decimal(1), rounding=ROUND_HALF_UP))
        ),
        data_prima_rata=data(pratica.get("dataPrimaRata")),
        spese_rata=_spese_rata(pratica.get("speseRata")),
        escludi_interessi_rate=bool(pratica.get("escludiInteressiRate")),
    )
