"""Contratto API di parametri ed Euribor 3M delle pratiche tributi.

I tassi sono frazioni (0.035 = 3,5%), come nel motore.
"""

from datetime import date, datetime
from decimal import Decimal
from itertools import pairwise
from typing import Annotated, Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

Tasso = Annotated[Decimal, Field(ge=0, le=Decimal("0.2"), max_digits=9, decimal_places=6)]
ValoreEuribor = Annotated[
    Decimal, Field(ge=Decimal("-0.1"), le=Decimal("0.3"), max_digits=9, decimal_places=6)
]
Nota = Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)]
Fonte = Annotated[str, StringConstraints(strip_whitespace=True, max_length=160)]
Quota = Annotated[Decimal, Field(ge=0, le=1, max_digits=6, decimal_places=4)]
CodiceRuolo = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=10)]


class ParametroRuolo(BaseModel):
    ruolo: CodiceRuolo
    scadenza: date | None = None
    euribor_scadenza: ValoreEuribor | None = None
    maggiorazione: Quota = Decimal(0)
    interessi: bool = True


class Fascia(BaseModel):
    da: Annotated[Decimal, Field(ge=0, max_digits=12, decimal_places=2)]
    rate: Annotated[int, Field(ge=0, le=120)]


class ParametriConfig(BaseModel):
    """Il contenuto di una versione dei parametri."""

    spread_pre: Tasso
    spread_post: Tasso
    primo_ruolo_ridotto: Annotated[int, Field(ge=1990, le=2200)]
    base: Annotated[int, Field(ge=360, le=366)] = 360
    spread_rate: Tasso
    spese_rata: Annotated[Decimal, Field(ge=0, max_digits=8, decimal_places=2)]
    max_giorni_euribor: Annotated[int, Field(ge=0, le=60)] = 7
    ruoli: list[ParametroRuolo]
    fasce: Annotated[list[Fascia], Field(min_length=1)]

    @model_validator(mode="after")
    def _coerenza(self) -> "ParametriConfig":
        codici = [r.ruolo for r in self.ruoli]
        if len(codici) != len(set(codici)):
            raise ValueError("Ogni ruolo può comparire una sola volta")
        soglie = [f.da for f in self.fasce]
        if any(b <= a for a, b in pairwise(soglie)):
            raise ValueError("Le fasce delle rate devono avere soglie crescenti")
        return self


class ParametriIn(BaseModel):
    valido_dal: date
    note: Nota | None = None
    config: ParametriConfig


class ParametriLegacyIn(BaseModel):
    """`config` di `parametri.json` del registro dell'app «Calcolo Tributi»."""

    valido_dal: date
    note: Nota | None = None
    config: dict[str, Any]


class ParametriOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    valido_dal: date
    note: str | None
    config: ParametriConfig
    created_by: int | None
    created_at: datetime


class ParametriVigentiOut(BaseModel):
    """La versione in vigore a una data e il tasso «regole GAIA» di ogni ruolo (frazione)."""

    versione: ParametriOut
    tassi_regole_gaia: dict[str, Decimal | None]


class EuriborIn(BaseModel):
    valore: ValoreEuribor
    fonte: Fonte | None = None


class EuriborOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    data: date
    valore: Decimal
    fonte: str | None
    updated_at: datetime


class EuriborLegacyIn(BaseModel):
    """Contenuto di `euribor_3m.js` (oggetto `window.EURIBOR_3M`) o la sola lista dei punti."""

    serie: Annotated[list[dict[str, Any]], Field(min_length=1, max_length=20000)]


class EuriborImportOut(BaseModel):
    inseriti: int
    aggiornati: int
    invariati: int
    scartati: int
