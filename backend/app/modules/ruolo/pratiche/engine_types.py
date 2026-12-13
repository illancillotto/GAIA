"""Input e output del motore di calcolo delle pratiche tributi.

Le regole riproducono il «Calcolo Tributi» dell'ufficio tributi; l'analisi è in
`domain-docs/ruolo/docs/PRATICHE_TRIBUTI_APP_ESTERNA_ANALISI.md`. I tassi sono
frazioni (0.035 = 3,5%), gli importi `Decimal` in euro.
"""

from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal
from enum import StrEnum

TRIBUTI: tuple[str, ...] = ("648", "668", "985")
ZERO = Decimal(0)


class TipoRiga(StrEnum):
    """RUOLO matura interessi e maggiorazione; AdE-R e bollettini sono a importo fisso."""

    RUOLO = "ruolo"
    ADER = "ader"
    BOLLETTINO = "bollettino"


class MetodoInteressi(StrEnum):
    """Formula degli interessi di mora scelta nella pratica.

    UFFICIO_TRIBUTI: media dell'Euribor 3M a inizio e fine periodo + spread, base 360.
    REGOLE_GAIA: tasso annuo fisso del ruolo (Euribor 6M + tasso di delibera), base 365.
    """

    UFFICIO_TRIBUTI = "ufficio_tributi"
    REGOLE_GAIA = "regole_gaia"


@dataclass(frozen=True)
class EuriborPoint:
    data: date
    valore: Decimal


@dataclass(frozen=True)
class ParametriRuolo:
    ruolo: str
    scadenza: date | None = None
    euribor_scadenza: Decimal | None = None
    maggiorazione: Decimal = ZERO
    interessi: bool = True
    tasso_regole_gaia: Decimal | None = None


@dataclass(frozen=True)
class FasciaRate:
    da: Decimal
    rate: int


@dataclass(frozen=True)
class Parametri:
    ruoli: tuple[ParametriRuolo, ...]
    fasce: tuple[FasciaRate, ...]
    spread_pre: Decimal = Decimal("0.035")
    spread_post: Decimal = Decimal("0.025")
    primo_ruolo_ridotto: int = 2024
    base: int = 360
    base_regole_gaia: int = 365
    spread_rate: Decimal = Decimal("0.025")
    spese_rata: Decimal = Decimal("2.5")
    max_giorni_euribor: int = 7

    def ruolo(self, codice: str) -> ParametriRuolo | None:
        return next((r for r in self.ruoli if r.ruolo == codice), None)


@dataclass(frozen=True)
class RigaInput:
    """Una riga della pratica: un ruolo, la riga AdE-R o un bollettino."""

    ruolo: str
    tipo: TipoRiga = TipoRiga.RUOLO
    carichi: dict[str, Decimal] = field(default_factory=dict)
    sgravi: dict[str, Decimal] = field(default_factory=dict)
    rimborso: Decimal = ZERO
    oneri: Decimal = ZERO
    applica_maggiorazione: bool = True
    interessi: bool = True
    acconto_su: frozenset[str] = frozenset(TRIBUTI)
    selezionata: bool = True
    data_inizio: date | None = None
    data_fine: date | None = None


@dataclass(frozen=True)
class PraticaInput:
    data_calcolo: date
    righe: tuple[RigaInput, ...]
    metodo_interessi: MetodoInteressi = MetodoInteressi.UFFICIO_TRIBUTI
    euribor_manuale: Decimal | None = None
    acconto_importo: Decimal = ZERO
    acconto_data: date | None = None
    spese_notifica: Decimal = ZERO
    spese_postali: Decimal = ZERO
    n_rate: int = 0
    data_prima_rata: date | None = None
    spese_rata: Decimal | None = None
    escludi_interessi_rate: bool = False


@dataclass(frozen=True)
class EuriborUsato:
    valore: Decimal
    data: date
    fonte: str
    distanza_giorni: int = 0


@dataclass(frozen=True)
class RigaRisultato:
    ruolo: str
    tipo: TipoRiga
    carico: Decimal
    tasso: Decimal
    spread: Decimal | None
    euribor_inizio: Decimal | None
    euribor_inizio_fonte: str | None
    euribor_fine: Decimal | None
    maggiorazione_pct: Decimal
    oneri: Decimal
    inizio: date | None
    fine: date
    netti: dict[str, Decimal]
    residui: dict[str, Decimal]
    maggiorazione: Decimal
    interessi: Decimal
    tributi: Decimal
    totale: Decimal


@dataclass(frozen=True)
class ImputazioneAcconto:
    ruolo: str
    interessi: Decimal
    maggiorazione: Decimal
    tributi: Decimal


@dataclass(frozen=True)
class AccontoRisultato:
    importo: Decimal
    attivo: bool
    a_interessi: Decimal
    a_maggiorazione: Decimal
    a_tributi: Decimal
    eccedenza: Decimal
    per_ruolo: tuple[ImputazioneAcconto, ...]


@dataclass(frozen=True)
class VoceBollettino:
    codice: str
    voce: str
    importo: Decimal


@dataclass(frozen=True)
class RataPiano:
    numero: int
    scadenza: date | None
    debito: Decimal
    capitale: Decimal
    interessi: Decimal
    spese: Decimal
    rata: Decimal
    residuo: Decimal


@dataclass(frozen=True)
class Rateizzazione:
    importo: Decimal
    max_rate: int
    n_rate: int
    tasso: Decimal | None
    rata: Decimal
    interessi: Decimal
    spese: Decimal
    spese_rata: Decimal
    interessi_esclusi: bool
    rata_con_spese: Decimal
    totale: Decimal
    piano: tuple[RataPiano, ...]


@dataclass(frozen=True)
class RisultatoPratica:
    euribor_calcolo: EuriborUsato | None
    righe: tuple[RigaRisultato, ...]
    acconto: AccontoRisultato
    bollettino: tuple[VoceBollettino, ...]
    totale: Decimal
    rateizzazione: Rateizzazione
    rapporto_incass: Decimal | None
    avvisi: tuple[str, ...]
