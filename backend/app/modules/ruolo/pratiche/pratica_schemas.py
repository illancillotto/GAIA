"""Contratto API delle pratiche tributi: input del calcolo, pratica salvata, storico."""

from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app.modules.ruolo.pratiche.engine_types import (
    TRIBUTI,
    MetodoInteressi,
    PraticaInput,
    RigaInput,
    RisultatoPratica,
    TipoRiga,
)
from app.modules.ruolo.pratiche.schemas import ValoreEuribor

Tributo = Literal["648", "668", "985"]
Importo = Annotated[Decimal, Field(ge=0, max_digits=12, decimal_places=2)]
Testo = Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)]
Nota = Annotated[str, StringConstraints(strip_whitespace=True, max_length=2000)]
Motivo = Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=500)]
CodiceFiscale = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, to_upper=True, pattern=r"^(\d{11}|[A-Za-z]{6}[A-Za-z0-9]{10})$"
    ),
]
Stato = Literal["bozza", "confermata", "annullata"]


class RigaIn(BaseModel):
    ruolo: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=10)]
    tipo: TipoRiga = TipoRiga.RUOLO
    carichi: dict[Tributo, Importo] = Field(default_factory=dict)
    sgravi: dict[Tributo, Importo] = Field(default_factory=dict)
    rimborso: Importo = Decimal(0)
    oneri: Importo = Decimal(0)
    applica_maggiorazione: bool = True
    interessi: bool = True
    acconto_su: list[Tributo] = Field(default_factory=lambda: list(TRIBUTI))
    selezionata: bool = True
    data_inizio: date | None = None
    data_fine: date | None = None

    def motore(self) -> RigaInput:
        return RigaInput(
            ruolo=self.ruolo,
            tipo=self.tipo,
            carichi=dict(self.carichi),
            sgravi=dict(self.sgravi),
            rimborso=self.rimborso,
            oneri=self.oneri,
            applica_maggiorazione=self.applica_maggiorazione,
            interessi=self.interessi,
            acconto_su=frozenset(self.acconto_su),
            selezionata=self.selezionata,
            data_inizio=self.data_inizio,
            data_fine=self.data_fine,
        )


class CalcoloIn(BaseModel):
    """Gli importi e le opzioni del calcolo, senza dati del contribuente."""

    data_calcolo: date
    righe: Annotated[list[RigaIn], Field(max_length=60)]
    metodo_interessi: MetodoInteressi = MetodoInteressi.UFFICIO_TRIBUTI
    euribor_manuale: ValoreEuribor | None = None
    acconto_importo: Importo = Decimal(0)
    acconto_data: date | None = None
    spese_notifica: Importo = Decimal(0)
    spese_postali: Importo = Decimal(0)
    n_rate: Annotated[int, Field(ge=0, le=120)] = 0
    data_prima_rata: date | None = None
    spese_rata: Importo | None = None
    escludi_interessi_rate: bool = False

    def motore(self) -> PraticaInput:
        return PraticaInput(
            data_calcolo=self.data_calcolo,
            righe=tuple(r.motore() for r in self.righe),
            metodo_interessi=self.metodo_interessi,
            euribor_manuale=self.euribor_manuale,
            acconto_importo=self.acconto_importo,
            acconto_data=self.acconto_data,
            spese_notifica=self.spese_notifica,
            spese_postali=self.spese_postali,
            n_rate=self.n_rate,
            data_prima_rata=self.data_prima_rata,
            spese_rata=self.spese_rata,
            escludi_interessi_rate=self.escludi_interessi_rate,
        )


class Istanza(BaseModel):
    """Dati del richiedente per l'istanza di rateizzazione (stampa)."""

    nome: Testo | None = None
    luogo_nascita: Testo | None = None
    data_nascita: date | None = None
    residenza: Testo | None = None
    indirizzo: Testo | None = None
    codice_fiscale: CodiceFiscale | None = None
    telefono: Testo | None = None
    email: Testo | None = None
    qualita: Testo | None = None


class PraticaIn(BaseModel):
    codice_fiscale: CodiceFiscale
    intestatario: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)
    ]
    subject_id: UUID | None = None
    calcolo: CalcoloIn
    istanza: Istanza | None = None
    note: Nota | None = None


class PraticaUpdate(PraticaIn):
    versione: int


class VersioneIn(BaseModel):
    versione: int


class AnnullaIn(VersioneIn):
    motivo: Motivo


class PraticaSintesi(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    codice_fiscale: str
    intestatario: str
    stato: Stato
    origine: Literal["gaia", "registro_app"]
    data_calcolo: date
    metodo_interessi: MetodoInteressi
    totale: Decimal
    n_rate: int
    totale_rateizzato: Decimal | None
    versione: int
    updated_at: datetime


class PraticaOut(PraticaSintesi):
    subject_id: UUID | None
    input_json: dict[str, Any]
    risultato_json: dict[str, Any]
    parametri_id: UUID | None
    note: str | None
    motivo_annullamento: str | None
    created_by: int | None
    confermata_by: int | None
    confermata_at: datetime | None
    annullata_by: int | None
    annullata_at: datetime | None
    created_at: datetime


class EventoOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    tipo: str
    versione: int
    utente_id: int | None
    dettaglio: dict[str, Any] | None
    created_at: datetime


class CalcoloOut(BaseModel):
    parametri_id: UUID
    valido_dal: date
    risultato: RisultatoPratica
