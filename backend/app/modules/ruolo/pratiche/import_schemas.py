"""Formato delle pratiche del registro dell'app ed esito del loro import."""

from decimal import Decimal
from typing import Annotated, Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

EsitoPratica = Literal[
    "importata", "gia_presente", "doppione", "soggetto_mancante", "soggetto_ambiguo"
]


class PraticaLegacy(BaseModel):
    """Una `pratica_*.json`; i campi non elencati restano disponibili in `model_extra`."""

    model_config = ConfigDict(extra="allow")

    id: Annotated[str, Field(min_length=1, max_length=80)]
    cf: str
    ditta: str = ""
    operatore: str = ""
    totale: Annotated[Decimal, Field(ge=0)]
    nRate: int = 0
    totaleRateizzato: Decimal | None = None
    pratica: dict[str, Any]


class DifferenzaRiga(BaseModel):
    """Una riga del registro che non coincide con GAIA, o senza avviso in GAIA."""

    ruolo: str
    avviso: str | None
    motivo: Literal[
        "avviso_senza_numero", "avviso_non_trovato", "avviso_di_altro_soggetto", "importi_diversi"
    ]
    registro: dict[str, Any] | None = None
    gaia: dict[str, Any] | None = None


class PraticaImportata(BaseModel):
    legacy_id: str
    esito: EsitoPratica
    pratica_id: UUID | None = None
    totale: Decimal
    totale_ricalcolato: Decimal | None = None
    differenze: list[DifferenzaRiga] = Field(default_factory=list)


class ImportRegistroOut(BaseModel):
    prova: bool
    pratiche: list[PraticaImportata]
