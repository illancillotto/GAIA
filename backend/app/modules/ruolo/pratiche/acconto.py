"""Imputazione dell'acconto e interessi del secondo periodo."""

from decimal import Decimal

from app.modules.ruolo.pratiche.engine_types import ZERO, AccontoRisultato, ImputazioneAcconto
from app.modules.ruolo.pratiche.euribor_series import round2
from app.modules.ruolo.pratiche.righe import Contesto, Linea, Riga

_SOGLIA = Decimal("0.005")


class _Residuo:
    def __init__(self, importo: Decimal) -> None:
        self.importo = importo

    def imputa(self, linee: list[Linea], quota: str, pagato: str) -> Decimal:
        """Copre `quota` delle linee in proporzione, fino a esaurire l'acconto."""
        totale = sum((getattr(linea, quota) for linea in linee), ZERO)
        if totale <= 0 or self.importo <= 0:
            return ZERO
        paga = min(self.importo, totale)
        for linea in linee:
            setattr(linea, pagato, getattr(linea, pagato) + getattr(linea, quota) * paga / totale)
        self.importo -= paga
        return paga


def _ordine(righe: list[Riga]) -> list[Riga]:
    """Ruoli ordinari dal più vecchio; AdE-R e bollettini non ricevono acconto."""
    ordinari = [riga for riga in righe if not riga.fissa]
    return sorted(
        ordinari, key=lambda riga: int(riga.input.ruolo) if riga.input.ruolo.isdigit() else 0
    )


def imputa_acconto(ctx: Contesto, righe: list[Riga], avvisi: list[str]) -> AccontoRisultato:
    """Per ruolo: prima gli interessi maturati al pagamento, poi maggiorazione, poi tributi."""
    pratica = ctx.pratica
    residuo = _Residuo(pratica.acconto_importo if ctx.acconto_attivo else ZERO)
    per_ruolo: list[ImputazioneAcconto] = []
    totali = [ZERO, ZERO, ZERO]
    for riga in _ordine(righe) if ctx.acconto_attivo else []:
        linee = [linea for linea in riga.linee if linea.acconto]
        if not linee or residuo.importo <= 0:
            continue
        quote = [
            residuo.imputa(linee, "interessi_1", "pagato_interessi"),
            residuo.imputa(linee, "maggiorazione", "pagato_maggiorazione"),
            residuo.imputa(linee, "netto", "pagato_tributi"),
        ]
        totali = [a + b for a, b in zip(totali, quote, strict=True)]
        if sum(quote, ZERO) > _SOGLIA:
            per_ruolo.append(ImputazioneAcconto(riga.input.ruolo, *quote))
    eccedenza = residuo.importo if ctx.acconto_attivo else ZERO
    _avvisi_acconto(ctx, eccedenza, avvisi)
    return AccontoRisultato(
        importo=pratica.acconto_importo,
        attivo=ctx.acconto_attivo,
        a_interessi=totali[0],
        a_maggiorazione=totali[1],
        a_tributi=totali[2],
        eccedenza=eccedenza,
        per_ruolo=tuple(per_ruolo),
    )


def _avvisi_acconto(ctx: Contesto, eccedenza: Decimal, avvisi: list[str]) -> None:
    pratica = ctx.pratica
    if pratica.acconto_importo > 0 and pratica.acconto_data is None:
        avvisi.append("Acconto inserito senza data di pagamento: non viene imputato.")
    if ctx.acconto_attivo and pratica.acconto_data > pratica.data_calcolo:
        avvisi.append("La data di pagamento dell'acconto è successiva alla data di calcolo.")
    if eccedenza > _SOGLIA:
        avvisi.append(
            f"L'acconto supera le somme dovute sulle voci selezionate: eccedenza € {round2(eccedenza)}."
        )


def chiudi_linea(ctx: Contesto, linea: Linea) -> None:
    """Residui dopo l'acconto; sul residuo maturano gli interessi dal pagamento alla fine."""
    riga = linea.riga
    linea.residuo = linea.netto - linea.pagato_tributi
    linea.maggiorazione_residua = linea.maggiorazione - linea.pagato_maggiorazione
    giorni = 0
    if linea.acconto and riga.inizio is not None and riga.tasso.valore != 0:
        giorni = max(0, (riga.fine - max(riga.inizio, ctx.pratica.acconto_data)).days)
    secondo = linea.residuo * riga.tasso.valore * giorni / riga.tasso.base
    linea.interessi = linea.interessi_1 - linea.pagato_interessi + secondo
