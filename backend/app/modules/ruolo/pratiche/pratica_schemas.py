"""Contratto API delle pratiche tributi: input del calcolo, pratica salvata, storico."""

from collections.abc import Iterable
from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from app.modules.ruolo.pratiche.engine_types import (
    TRIBUTI,
    MetodoInteressi,
    PraticaInput,
    RigaInput,
    RisultatoPratica,
    TipoRiga,
)
from app.modules.ruolo.pratiche.import_schemas import PraticaLegacy
from app.modules.ruolo.pratiche.righe_gaia import ImportiRiga, Importo, Tributo
from app.modules.ruolo.pratiche.schemas import ValoreEuribor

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
    """Una riga: l'avviso inCASS da calcolare oppure, senza avviso, la riga AdE-R.

    Gli importi si leggono da GAIA. `importi` serve per la riga AdE-R, per ripartire
    fra i tributi ciò che GAIA ha solo come totale, e per correggere (con `motivo`).
    `notifica` è la data e modalità di notifica stampata sulla ricevuta.
    """

    avviso_id: UUID | None = None
    importi: ImportiRiga | None = None
    motivo: Motivo | None = None
    applica_maggiorazione: bool = True
    interessi: bool = True
    acconto_su: list[Tributo] = Field(default_factory=lambda: list(TRIBUTI))
    selezionata: bool = True
    data_inizio: date | None = None
    data_fine: date | None = None
    notifica: Testo | None = None

    @model_validator(mode="after")
    def _ader_con_importi(self) -> "RigaIn":
        if self.avviso_id is None and self.importi is None:
            raise ValueError("Indica l'avviso oppure, per la riga AdE-R, gli importi")
        return self

    def opzioni(self) -> dict[str, Any]:
        """Le scelte sul calcolo, senza avviso né importi."""
        return self.model_dump(mode="json", exclude={"avviso_id", "importi", "motivo"})


class CalcoloIn(BaseModel):
    """Gli avvisi da calcolare e le opzioni, senza dati del contribuente."""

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

    def motore(self, righe: Iterable[RigaInput]) -> PraticaInput:
        return PraticaInput(
            data_calcolo=self.data_calcolo,
            righe=tuple(righe),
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
    """Ciò che il richiedente dichiara nell'istanza; non aggiorna l'anagrafica.

    `bollettino` è il numero del bollettino consegnato, scritto dall'ufficio.
    """

    nome: Testo | None = None
    luogo_nascita: Testo | None = None
    data_nascita: date | None = None
    residenza: Testo | None = None
    indirizzo: Testo | None = None
    codice_fiscale: CodiceFiscale | None = None
    telefono: Testo | None = None
    email: Testo | None = None
    qualita: Testo | None = None
    bollettino: Testo | None = None


class PraticaIn(BaseModel):
    subject_id: UUID
    calcolo: CalcoloIn
    istanza: Istanza | None = None
    note: Nota | None = None


class PraticaUpdate(PraticaIn):
    versione: int


class VersioneIn(BaseModel):
    versione: int


class AnnullaIn(VersioneIn):
    motivo: Motivo


class RigaOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    avviso_id: UUID | None
    numero_avviso: str | None
    ruolo: str
    tipo: TipoRiga
    opzioni: dict[str, Any]
    importi: dict[str, Any]
    importi_manuali: bool
    importi_gaia: dict[str, Any] | None
    motivo: str | None


class PraticaSintesi(BaseModel):
    """`codice_fiscale` e `intestatario` si leggono dall'anagrafica."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    subject_id: UUID
    codice_fiscale: str | None = None
    intestatario: str | None = None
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
    righe: list[RigaOut]
    input_json: dict[str, Any]
    istanza_json: dict[str, Any] | None
    atto_json: dict[str, Any] | None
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


class RegistroLegacyIn(BaseModel):
    """Le `pratica_*.json` del registro dell'app; con `prova` non si salva nulla."""

    pratiche: Annotated[list[PraticaLegacy], Field(min_length=1, max_length=500)]
    prova: bool = True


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
