"""Piano di rateizzazione: rata costante, tasso Euribor 3M + spread, spese per rata.

Differenza voluta rispetto al foglio dell'ufficio: se manca il tasso il piano non
si calcola e tutti gli importi restano a zero, invece di un totale negativo.
"""

from dataclasses import replace
from decimal import Decimal

from app.modules.ruolo.pratiche.engine_types import (
    ZERO,
    Parametri,
    PraticaInput,
    RataPiano,
    Rateizzazione,
)
from app.modules.ruolo.pratiche.euribor_series import add_months


def max_rate(parametri: Parametri, totale: Decimal) -> int:
    """Rate ammesse dalla fascia di importo: vale l'ultima fascia raggiunta."""
    massimo = 0
    if totale > 0:
        for fascia in parametri.fasce:
            if totale >= fascia.da:
                massimo = fascia.rate
    return massimo


def _tasso(pratica: PraticaInput, parametri: Parametri, euribor: Decimal | None) -> Decimal | None:
    if pratica.escludi_interessi_rate:
        return ZERO
    return None if euribor is None else euribor + parametri.spread_rate


def _piano(
    pratica: PraticaInput, totale: Decimal, tasso: Decimal, spese: Decimal
) -> tuple[Decimal, list[RataPiano]]:
    n, mensile = pratica.n_rate, tasso / 12
    rata = totale / n if mensile == 0 else totale * mensile / (1 - (1 + mensile) ** -n)
    piano, debito = [], totale
    for numero in range(1, n + 1):
        quota_interessi = debito * mensile
        capitale = rata - quota_interessi
        scadenza = (
            add_months(pratica.data_prima_rata, numero - 1) if pratica.data_prima_rata else None
        )
        piano.append(
            RataPiano(
                numero=numero,
                scadenza=scadenza,
                debito=debito,
                capitale=capitale,
                interessi=quota_interessi,
                spese=spese,
                rata=rata + spese,
                residuo=debito - capitale,
            )
        )
        debito -= capitale
    return rata, piano


def _avvisi_rate(n: int, massimo: int, tasso: Decimal | None, avvisi: list[str]) -> None:
    if n > massimo:
        avvisi.append(
            f"Numero di rate ({n}) superiore al massimo previsto dalla fascia ({massimo})."
        )
    if n > 0 and tasso is None:
        avvisi.append(
            "Manca l'Euribor alla data di calcolo: impossibile calcolare la rateizzazione."
        )


def rateizza(
    pratica: PraticaInput,
    parametri: Parametri,
    totale: Decimal,
    euribor: Decimal | None,
    avvisi: list[str],
) -> Rateizzazione:
    massimo, n = max_rate(parametri, totale), max(0, pratica.n_rate)
    tasso = _tasso(pratica, parametri, euribor)
    spese = parametri.spese_rata if pratica.spese_rata is None else pratica.spese_rata
    _avvisi_rate(n, massimo, tasso, avvisi)
    vuota = Rateizzazione(
        importo=totale,
        max_rate=massimo,
        n_rate=n,
        tasso=tasso,
        rata=ZERO,
        interessi=ZERO,
        spese=ZERO,
        spese_rata=spese,
        interessi_esclusi=pratica.escludi_interessi_rate,
        rata_con_spese=ZERO,
        totale=ZERO,
        piano=(),
    )
    if n == 0 or tasso is None:
        return vuota
    rata, piano = _piano(pratica, totale, tasso, spese)
    interessi = ZERO if pratica.escludi_interessi_rate else rata * n - totale
    return replace(
        vuota,
        rata=rata,
        interessi=interessi,
        spese=spese * n,
        rata_con_spese=rata + spese,
        totale=totale + interessi + spese * n,
        piano=tuple(piano),
    )
