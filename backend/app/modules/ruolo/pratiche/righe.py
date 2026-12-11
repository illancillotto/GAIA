"""Netti, maggiorazione, tasso e interessi del primo periodo per ogni riga della pratica."""

from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal

from app.modules.ruolo.pratiche.engine_types import (
    TRIBUTI,
    ZERO,
    EuriborPoint,
    MetodoInteressi,
    Parametri,
    ParametriRuolo,
    PraticaInput,
    RigaInput,
    TipoRiga,
)
from app.modules.ruolo.pratiche.euribor_series import it_date, nearest_value

_DEFAULT_PARAMS = ParametriRuolo(ruolo="", maggiorazione=ZERO, interessi=False)


@dataclass
class Tasso:
    valore: Decimal = ZERO
    base: int = 360
    spread: Decimal | None = None
    euribor_inizio: Decimal | None = None
    euribor_inizio_fonte: str | None = None
    euribor_fine: Decimal | None = None
    mancante: str | None = None


@dataclass
class Riga:
    """Stato di lavoro di una riga; diventa `RigaRisultato` alla fine del calcolo."""

    input: RigaInput
    carico: Decimal
    maggiorazione_pct: Decimal
    oneri: Decimal
    inizio: date | None
    fine: date
    tasso: Tasso
    linee: list["Linea"] = field(default_factory=list)

    @property
    def fissa(self) -> bool:
        return self.input.tipo is not TipoRiga.RUOLO


@dataclass
class Linea:
    """Un tributo di una riga: importi prima e dopo l'imputazione dell'acconto."""

    riga: Riga
    tributo: str
    netto: Decimal
    maggiorazione: Decimal
    acconto: bool
    giorni_1: int
    interessi_1: Decimal
    pagato_interessi: Decimal = ZERO
    pagato_maggiorazione: Decimal = ZERO
    pagato_tributi: Decimal = ZERO
    residuo: Decimal = ZERO
    maggiorazione_residua: Decimal = ZERO
    interessi: Decimal = ZERO


@dataclass(frozen=True)
class Contesto:
    pratica: PraticaInput
    parametri: Parametri
    serie: Sequence[EuriborPoint]
    euribor_calcolo: Decimal | None
    acconto_attivo: bool


def _non_negativo(value: Decimal | None) -> Decimal | None:
    return None if value is None else max(ZERO, value)


def _euribor_inizio(
    ctx: Contesto, riga: RigaInput, params: ParametriRuolo
) -> tuple[Decimal | None, str | None]:
    """Euribor a inizio periodo: data forzata sulla riga, altrimenti scadenza del ruolo."""
    giorno = riga.data_inizio or params.scadenza
    if giorno is None:
        return None, None
    punto = nearest_value(ctx.serie, giorno)
    if punto is not None:
        return punto.valore, f"più vicino {punto.data.isoformat()}"
    if riga.data_inizio is None and params.euribor_scadenza is not None:
        return params.euribor_scadenza, "parametri"
    return None, None


def _euribor_fine(ctx: Contesto, riga: RigaInput) -> Decimal | None:
    if riga.data_fine is None:
        return ctx.euribor_calcolo
    punto = nearest_value(ctx.serie, riga.data_fine)
    return punto.valore if punto else None


def _mancante_ufficio(riga: RigaInput, inizio: Decimal | None, fine: Decimal | None) -> str:
    if riga.data_inizio and inizio is None:
        return f"manca l'Euribor 3M al {it_date(riga.data_inizio)} (data di inizio indicata): inserirlo nella scheda Euribor"
    if riga.data_fine and fine is None:
        return f"manca l'Euribor 3M al {it_date(riga.data_fine)} (data finale indicata): inserirlo nella scheda Euribor"
    return "manca la data di scadenza o l'Euribor"


def _spread(ctx: Contesto, riga: RigaInput) -> Decimal:
    ridotto = riga.ruolo.isdigit() and int(riga.ruolo) >= ctx.parametri.primo_ruolo_ridotto
    return ctx.parametri.spread_post if ridotto else ctx.parametri.spread_pre


def _tasso_ufficio(ctx: Contesto, riga: RigaInput, params: ParametriRuolo, periodo: bool) -> Tasso:
    e_inizio, fonte = _euribor_inizio(ctx, riga, params)
    e_inizio, e_fine = _non_negativo(e_inizio), _non_negativo(_euribor_fine(ctx, riga))
    tasso = Tasso(
        base=ctx.parametri.base,
        spread=_spread(ctx, riga),
        euribor_inizio=e_inizio,
        euribor_inizio_fonte=fonte,
        euribor_fine=e_fine,
    )
    if periodo and e_inizio is not None and e_fine is not None:
        tasso.valore = (e_inizio + e_fine) / 2 + tasso.spread
    else:
        tasso.mancante = _mancante_ufficio(riga, e_inizio, e_fine)
    return tasso


def _tasso_regole_gaia(ctx: Contesto, params: ParametriRuolo, periodo: bool) -> Tasso:
    tasso = Tasso(base=ctx.parametri.base_regole_gaia)
    if periodo and params.tasso_regole_gaia is not None:
        tasso.valore = params.tasso_regole_gaia
    else:
        tasso.mancante = "manca la data di inizio o il tasso delle regole ruolo GAIA"
    return tasso


def _tasso(ctx: Contesto, riga: RigaInput, params: ParametriRuolo, inizio: date | None) -> Tasso:
    interessi = riga.interessi and riga.tipo is not TipoRiga.BOLLETTINO
    periodo = interessi and inizio is not None
    if ctx.pratica.metodo_interessi is MetodoInteressi.REGOLE_GAIA:
        tasso = _tasso_regole_gaia(ctx, params, periodo)
    else:
        tasso = _tasso_ufficio(ctx, riga, params, periodo)
    if not interessi:
        tasso.mancante = None
    return tasso


def _matura_interessi(riga: Riga) -> bool:
    return riga.carico > 0 and riga.input.interessi and riga.input.tipo is not TipoRiga.BOLLETTINO


def _acconto_dopo_fine(ctx: Contesto, riga: Riga) -> bool:
    pagamento = ctx.pratica.acconto_data
    forzata = riga.input.data_fine is not None and ctx.acconto_attivo
    return forzata and pagamento is not None and pagamento > riga.fine


def _avvisi_riga(ctx: Contesto, riga: Riga, avvisi: list[str]) -> None:
    if not _matura_interessi(riga):
        return
    nome = f"Ruolo {riga.input.ruolo}"
    if riga.tasso.valore == 0 and riga.tasso.mancante:
        avvisi.append(f"{nome}: {riga.tasso.mancante} (interessi non calcolati).")
    if riga.inizio is not None and riga.fine < riga.inizio:
        avvisi.append(
            f"{nome}: la data finale degli interessi è precedente a quella iniziale (interessi zero)."
        )
    if _acconto_dopo_fine(ctx, riga):
        avvisi.append(
            f"{nome}: il pagamento dell'acconto è successivo alla data finale degli interessi."
        )


def _linea(ctx: Contesto, riga: Riga, tributo: str, avvisi: list[str]) -> Linea:
    src = riga.input
    carico = src.carichi.get(tributo, ZERO)
    rimborso = ZERO if riga.fissa or riga.carico == 0 else src.rimborso * carico / riga.carico
    netto = carico - rimborso - (ZERO if riga.fissa else src.sgravi.get(tributo, ZERO))
    if netto < Decimal("-0.005"):
        avvisi.append(f"Ruolo {src.ruolo} tributo {tributo}: rimborso/sgravi superiori al carico.")
    acconto = ctx.acconto_attivo and not riga.fissa and tributo in src.acconto_su
    giorni = 0
    if riga.inizio is not None and riga.tasso.valore != 0:
        fine = min(ctx.pratica.acconto_data, riga.fine) if acconto else riga.fine
        giorni = max(0, (fine - riga.inizio).days)
    return Linea(
        riga=riga,
        tributo=tributo,
        netto=netto,
        maggiorazione=netto * riga.maggiorazione_pct,
        acconto=acconto,
        giorni_1=giorni,
        interessi_1=netto * riga.tasso.valore * giorni / riga.tasso.base,
    )


def costruisci_riga(ctx: Contesto, src: RigaInput, avvisi: list[str]) -> Riga:
    params = ctx.parametri.ruolo(src.ruolo) or _DEFAULT_PARAMS
    fissa = src.tipo is not TipoRiga.RUOLO
    inizio = src.data_inizio or params.scadenza
    fine = src.data_fine or ctx.pratica.data_calcolo
    maggiorazione = ZERO if fissa or not src.applica_maggiorazione else params.maggiorazione
    riga = Riga(
        input=src,
        carico=sum((src.carichi.get(t, ZERO) for t in TRIBUTI), ZERO),
        maggiorazione_pct=maggiorazione,
        oneri=src.oneri if fissa else ZERO,
        inizio=inizio,
        fine=fine,
        tasso=_tasso(ctx, src, params, inizio),
    )
    _avvisi_riga(ctx, riga, avvisi)
    riga.linee = [_linea(ctx, riga, tributo, avvisi) for tributo in TRIBUTI]
    return riga
