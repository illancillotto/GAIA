"""API contract of «Crea avviso»: subject, parcels, calculation, draft and confirmation."""

from datetime import datetime
from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    model_validator,
)

from app.modules.ruolo.crea_avviso import tariffs

MAX_RATE = Decimal("0.01")


def _plausible_rate(value: Decimal) -> Decimal:
    """The ruoli never exceeded 0.0061 euro per square metre: more is a slipped decimal point."""
    if value >= MAX_RATE:
        raise ValueError("Aliquota fuori scala: va indicata in euro al mq, ad esempio 0,003042")
    return value


def _district(value: str) -> str:
    if tariffs.known_district(value) is None:
        raise ValueError("Distretto irriguo sconosciuto")
    return value


def _canonical_district(value: str) -> str:
    return tariffs.known_district(_district(value))


def _crop(value: str) -> str:
    if value not in tariffs.CROPS:
        raise ValueError("Coltura non presente nella tabella delle tariffe")
    return value


Year = Annotated[int, Field(ge=1990, le=2200)]
Money = Annotated[Decimal, Field(ge=0, max_digits=12, decimal_places=2)]
Rate = Annotated[
    Decimal, Field(gt=0, max_digits=10, decimal_places=8), AfterValidator(_plausible_rate)
]
Cost = Annotated[Decimal, Field(gt=0, lt=1000, max_digits=6, decimal_places=3)]
Surface = Annotated[Decimal, Field(gt=0, max_digits=12, decimal_places=2)]
Reason = Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=500)]
District = Annotated[
    str, StringConstraints(strip_whitespace=True, max_length=10), AfterValidator(_district)
]
CanonicalDistrict = Annotated[
    str, StringConstraints(strip_whitespace=True, max_length=10), AfterValidator(_canonical_district)
]
CropName = Annotated[
    str, StringConstraints(strip_whitespace=True, to_upper=True), AfterValidator(_crop)
]
Short = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
Optional = Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)]
TaxCode = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, to_upper=True, pattern=r"^(\d{11}|[A-Za-z]{6}[A-Za-z0-9]{10})$"
    ),
]
VatNumber = Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^\d{11}$")]
SubjectType = Literal["person", "company"]
DraftStatus = Literal["preview", "draft", "confirmed", "discarded"]
ConflictReason = Literal["same", "whole_blocks_sub", "sub_blocks_whole"]
IndexSource = Literal["utenza", "distretto"]
DistrictSource = Literal["utenza", "catasto", "ruolo", "operatore"]
SurfaceSource = Literal["utenza", "catasto", "operatore"]
ChangeStatus = Literal["da_confermare", "confermata", "scartata"]
ChangeOrigin = Literal["ruolo", "catasto"]


class _Out(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# --- Aliquote per anno -------------------------------------------------------------------------


class RateIn(BaseModel):
    aliquota_0648: Rate
    aliquota_0985: Rate
    costo_0668: Cost | None = None
    notes: Optional | None = None


class RateOut(_Out):
    anno_tributario: int
    aliquota_0648: Decimal
    aliquota_0985: Decimal | None
    costo_0668: Decimal | None
    notes: str | None
    updated_at: datetime | None


class DistrictOption(_Out):
    codice: str
    nome: str | None
    gruppo: str


class CropOption(_Out):
    nome: str
    indice: Decimal


class TariffOptions(_Out):
    distretti: list[DistrictOption]
    colture: list[CropOption]


# --- Contribuente ------------------------------------------------------------------------------


class SubjectOption(_Out):
    subject_id: UUID
    subject_type: str
    codice_fiscale: str | None
    partita_iva: str | None
    display_name: str
    indirizzo: str | None
    comune: str | None
    cap: str | None


class SubjectCreate(BaseModel):
    """A person needs cognome, nome and a valid codice fiscale; a company ragione sociale and P.IVA.

    A person without codice fiscale can ask for a provisional one (codice_provvisorio, CODFISCASS +
    6 digits); a company keeps its mandatory P.IVA."""

    subject_type: SubjectType
    codice_provvisorio: bool = False
    codice_fiscale: TaxCode | None = None
    partita_iva: VatNumber | None = None
    cognome: Short | None = None
    nome: Short | None = None
    ragione_sociale: Short | None = None
    indirizzo: Optional | None = None
    comune: Optional | None = None
    cap: Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^\d{5}$")] | None = None
    email: Optional | None = None
    pec: Optional | None = None

    @model_validator(mode="after")
    def _required_by_type(self):
        fields, message = _REQUIRED_BY_TYPE[self.subject_type]
        if self.codice_provvisorio:
            if self.subject_type != "person":
                raise ValueError("Il codice provvisorio è solo per le persone fisiche")
            if self.codice_fiscale:
                raise ValueError("Con il codice fiscale non serve il codice provvisorio")
            fields = tuple(field for field in fields if field != "codice_fiscale")
        if not all(getattr(self, field) for field in fields):
            raise ValueError(message)
        return self


_REQUIRED_BY_TYPE = {
    "person": (
        ("cognome", "nome", "codice_fiscale"),
        "Per una persona servono cognome, nome e codice fiscale",
    ),
    "company": (
        ("ragione_sociale", "partita_iva"),
        "Per una societa servono ragione sociale e partita IVA",
    ),
}


class SubjectUpdate(SubjectCreate):
    """Full set of the form fields: an empty one keeps the value already in anagrafica."""


class SubjectDetail(_Out):
    """Current values of the completion form; an unknown subject gets them from its import row."""

    subject_id: UUID
    subject_type: SubjectType
    type_locked: bool
    codice_fiscale: str | None = None
    partita_iva: str | None = None
    cognome: str | None = None
    nome: str | None = None
    ragione_sociale: str | None = None
    indirizzo: str | None = None
    comune: str | None = None
    cap: str | None = None
    email: str | None = None
    pec: str | None = None


class SubjectYearIssue(_Out):
    code: Literal["avviso_esistente", "bozza_esistente", "avviso_incass_esistente"]
    message: str
    avviso_id: UUID | None = None
    codice_cnc: str | None = None
    draft_id: UUID | None = None


class SubjectYearCheck(_Out):
    codice_fiscale: str
    anno_tributario: int
    allowed: bool
    issues: list[SubjectYearIssue]


# --- Particelle --------------------------------------------------------------------------------


class ParcelConflict(_Out):
    avviso_id: UUID
    codice_cnc: str
    nominativo: str | None
    codice_fiscale: str | None
    foglio: str
    particella: str
    subalterno: str | None
    reason: ConflictReason


class UtenzaValues(_Out):
    sup_irrigabile_mq: Decimal | None
    ind_spese_fisse: Decimal | None
    esente_0648: bool
    num_distretto: int | None


class DistrictChangeRef(_Out):
    """The parcel's latest district change and the office's decision on it."""

    distretto_da: str
    distretto_a: str
    anno_da: int
    anno_a: int | None
    origine: ChangeOrigin
    stato: ChangeStatus


class ParcelOption(_Out):
    cat_particella_id: UUID
    comune_nome: str | None
    codice_catastale: str | None
    cod_comune_capacitas: int | None
    sezione_catastale: str | None
    foglio: str
    particella: str
    subalterno: str | None
    superficie_mq: Decimal | None
    num_distretto: str | None
    utenza: UtenzaValues | None
    distretto: str | None = None
    distretto_source: DistrictSource | None = None
    indice_distretto: Decimal | None = None
    # Ruolo year the district comes from, current district when it changed, districts to choose from.
    distretto_anno: int | None = None
    distretto_attuale: str | None = None
    distretti_ruolo: list[str] = []
    cambio_distretto: DistrictChangeRef | None = None
    available: bool
    conflicts: list[ParcelConflict]


# --- Calcolo e bozza ---------------------------------------------------------------------------


class DraftLineIn(BaseModel):
    """One parcel of the avviso. Any amount typed by hand needs a reason."""

    cat_particella_id: UUID
    distretto: District | None = None
    sup_irrigabile_mq: Surface | None = None
    coltura: CropName | None = None
    seconda_coltura: bool = False
    sup_irrigata_mq: Surface | None = None
    override_0648: Money | None = None
    override_0985: Money | None = None
    importo_0668: Money | None = None
    motivazione: Reason | None = None

    @model_validator(mode="after")
    def _reason_for_manual_amounts(self):
        manual = (self.override_0648, self.override_0985, self.importo_0668)
        if any(value is not None for value in manual) and not self.motivazione:
            raise ValueError("Una correzione o un importo 0668 richiede la motivazione")
        return self

    @model_validator(mode="after")
    def _crop_for_irrigation(self):
        if self.coltura is None and (self.seconda_coltura or self.sup_irrigata_mq is not None):
            raise ValueError("Indicare la coltura della superficie irrigata")
        return self


class DraftIn(BaseModel):
    anno_tributario: Year
    subject_id: UUID
    lines: Annotated[list[DraftLineIn], Field(min_length=1, max_length=500)]

    @model_validator(mode="after")
    def _distinct_parcels(self):
        ids = [line.cat_particella_id for line in self.lines]
        if len(ids) != len(set(ids)):
            raise ValueError("La stessa particella compare piu volte")
        return self


class DraftLineOut(_Out):
    cat_particella_id: UUID
    comune_nome: str
    codice_catastale: str | None
    sezione_catastale: str | None
    foglio: str
    particella: str
    subalterno: str | None
    num_distretto: str | None
    distretto_source: DistrictSource | None = None
    distretto_anno: int | None = None
    distretto_attuale: str | None = None
    distretti_ruolo: list[str] = []
    cambio_distretto: DistrictChangeRef | None = None
    superficie_mq: Decimal | None
    sup_irrigabile_mq: Decimal
    superficie_source: SurfaceSource
    indice_spese_fisse: Decimal
    indice_source: IndexSource
    imponibile: Decimal
    esente_0648: bool
    calc_0648: Decimal
    calc_0985: Decimal
    coltura: str | None = None
    seconda_coltura: bool = False
    sup_irrigata_mq: Decimal | None = None
    tariffa_0668_ha: Decimal | None = None
    calc_0668: Decimal = Decimal("0.00")
    importo_0648: Decimal
    importo_0985: Decimal
    importo_0668: Decimal
    motivazione: str | None


class PartitaOut(_Out):
    codice_partita: str
    comune_nome: str
    comune_codice: str | None
    importo_0648: Decimal
    importo_0985: Decimal
    importo_0668: Decimal
    lines: list[DraftLineOut]


class DraftOut(_Out):
    id: UUID | None
    status: DraftStatus
    anno_tributario: int
    subject: SubjectOption
    aliquota_0648: Decimal
    aliquota_0985: Decimal
    partite: list[PartitaOut]
    totale_0648: Decimal
    totale_0985: Decimal
    totale_0668: Decimal
    totale: Decimal
    avviso_id: UUID | None = None
    codice_cnc: str | None = None
    notice_number: str | None = None
    batch_item_id: UUID | None = None
    document_available: bool = False
    created_by: int | None = None
    created_at: datetime | None = None
    confirmed_at: datetime | None = None


class DraftSummary(_Out):
    id: UUID
    status: DraftStatus
    anno_tributario: int
    codice_fiscale: str
    display_name: str
    totale: Decimal
    notice_number: str | None
    avviso_id: UUID | None
    created_at: datetime
    confirmed_at: datetime | None


# --- Registro dei cambi di distretto -----------------------------------------------------------


class DistrictChangeOut(_Out):
    id: UUID
    cat_particella_id: UUID
    comune: str | None
    foglio: str
    particella: str
    subalterno: str | None
    distretto_gaia: str | None
    distretto_da: str
    distretto_a: str
    anno_da: int
    anno_a: int | None
    origine: ChangeOrigin
    stato: ChangeStatus
    motivo: str | None
    deciso_da: int | None
    deciso_il: datetime | None


class DistrictChangePage(BaseModel):
    total: int
    items: list[DistrictChangeOut]


class DistrictChangeGroup(BaseModel):
    """Changes of one comune between the same two districts."""

    comune: str | None
    distretto_da: str
    distretto_a: str
    stato: ChangeStatus
    particelle: int
    dal_anno: int | None


class DistrictChangeRefresh(BaseModel):
    nuove: int
    aggiornate: int
    rimosse: int
    da_confermare: int


class DistrictChangeGroupKey(BaseModel):
    comune: Short
    distretto_da: CanonicalDistrict
    distretto_a: CanonicalDistrict


class DistrictChangeDecision(BaseModel):
    """Either some changes by id, or every pending change of a block."""

    stato: Literal["confermata", "scartata"]
    motivo: Reason
    ids: list[UUID] = Field(default=[], max_length=1000)
    gruppo: DistrictChangeGroupKey | None = None

    @model_validator(mode="after")
    def _one_target(self):
        if bool(self.ids) == (self.gruppo is None):
            return self
        raise ValueError("Indicare i cambi oppure il gruppo, non entrambi.")
