"""Schemas of the Indagine: registry of the people summoned, letter and declaration."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Annotated, Any, Literal

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field

from app.modules.riordino.schemas.base import RiordinoSchema

ContactKind = Literal["PF", "PG"]
ContactSource = Literal["catasto", "puntofisco", "manuale"]
ContactFilter = Literal[
    "all", "letter_area", "selected", "incomplete", "deceased", "no_declaration"
]
DeclarationStatus = Literal["none", "draft", "signed"]


def _blank_to_none(value: Any) -> Any:
    return None if isinstance(value, str) and not value.strip() else value


# HTML date inputs send an empty string when cleared.
OptionalDate = Annotated[date | None, BeforeValidator(_blank_to_none)]


class SurveyInput(BaseModel):
    """Base of the request bodies: unknown keys are refused, spaces around text removed."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class DistrictOption(BaseModel):
    code: str
    name: str | None = None
    parcel_count: int


class LetterAreaItem(SurveyInput):
    """Sheets of one municipality named in the summons letter."""

    comune: str = Field(min_length=1, max_length=100)
    fogli: list[Annotated[str, Field(min_length=1, max_length=10)]] = Field(min_length=1)


class LetterTable(SurveyInput):
    """Opening hours table, free in shape: each row has one cell per header."""

    headers: list[str] = Field(default_factory=list)
    rows: list[list[str]] = Field(default_factory=list)


class LetterConfig(SurveyInput):
    """Texts of the summons letter. The protocol may be missing in the preview only."""

    protocol_number: str = ""
    protocol_date: OptionalDate = None
    subject: str = ""
    intro: str = ""
    request: str = ""
    reception: str = ""
    table: LetterTable = Field(default_factory=LetterTable)
    contacts: str = ""
    closing: str = ""
    signatory_title: str = ""
    signatory: str = ""
    internal_note: str = ""


class DeclarationConfig(SurveyInput):
    plan_reference: str = ""
    default_place: str = ""
    privacy_text: str = ""
    notes: str = ""


class SurveyCreate(SurveyInput):
    title: str = Field(min_length=1, max_length=200)
    district_code: str = Field(min_length=1, max_length=20)
    letter_area: list[LetterAreaItem] = Field(default_factory=list)


class SurveyUpdate(SurveyInput):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    letter_config: LetterConfig | None = None
    declaration_config: DeclarationConfig | None = None
    letter_area: list[LetterAreaItem] | None = None
    # With a new letter_area: also choose again who receives the letter.
    reselect: bool = False


class SurveySummary(BaseModel):
    id: uuid.UUID
    title: str
    district_code: str
    district_name: str | None = None
    contacts_total: int = 0
    selected_total: int = 0
    incomplete_total: int = 0
    letters_sent: int = 0
    declarations_total: int = 0
    declarations_signed: int = 0
    created_at: datetime


class SurveyDetail(SurveySummary):
    letter_area: list[LetterAreaItem]
    letter_config: LetterConfig
    declaration_config: DeclarationConfig
    parcels_total: int = 0
    parcels_without_holder: int = 0


class SurveyRefreshResult(BaseModel):
    added: int
    parcels_added: int


class ParcelRow(RiordinoSchema):
    id: uuid.UUID
    comune: str
    sezione: str | None = None
    foglio: str
    particella: str
    sub: str | None = None
    maglia: str | None = None
    lotto: str | None = None
    riordino_code: str | None = None
    area_sqm: float | None = None
    in_letter_area: bool


class ContactInput(SurveyInput):
    """Registry data typed or pasted at the office. In a PATCH only the keys sent change."""

    tax_code: str | None = Field(default=None, max_length=32)
    kind: ContactKind | None = None
    last_name: str | None = Field(default=None, max_length=255)
    first_name: str | None = Field(default=None, max_length=255)
    company_name: str | None = Field(default=None, max_length=255)
    birth_date: OptionalDate = None
    birth_place: str | None = Field(default=None, max_length=255)
    address: str | None = Field(default=None, max_length=255)
    city: str | None = Field(default=None, max_length=255)
    cap: str | None = Field(default=None, max_length=16)
    province: str | None = Field(default=None, max_length=2)
    phone: str | None = Field(default=None, max_length=64)
    email: str | None = Field(default=None, max_length=255)
    deceased: bool | None = None
    notes: str | None = None


class ContactCreate(ContactInput):
    """ContactInput plus where the data come from: "puntofisco" when pasted from there."""

    source: Literal["puntofisco", "manuale"] = "manuale"


class ContactRow(BaseModel):
    id: uuid.UUID
    tax_code: str
    kind: ContactKind
    display_name: str
    last_name: str | None = None
    first_name: str | None = None
    birth_date: date | None = None
    birth_place: str | None = None
    address: str | None = None
    city: str | None = None
    cap: str | None = None
    province: str | None = None
    phone: str | None = None
    email: str | None = None
    deceased: bool
    source: ContactSource
    selected_for_letter: bool
    notes: str | None = None
    parcels_count: int = 0
    in_letter_area: bool = False
    address_complete: bool = False
    letter_status: str | None = None
    declaration_status: DeclarationStatus = "none"


class DeclarationInput(SurveyInput):
    parcels_text: str = ""
    provenance: str = ""
    possession_over_20_years: bool = False
    authorizes_merge: bool = False
    place: str | None = Field(default=None, max_length=100)
    signed_on: OptionalDate = None
    official_name: str | None = Field(default=None, max_length=200)


class Declaration(RiordinoSchema):
    id: uuid.UUID
    contact_id: uuid.UUID
    parcels_text: str
    provenance: str
    possession_over_20_years: bool
    authorizes_merge: bool
    place: str | None = None
    signed_on: date | None = None
    official_name: str | None = None
    # Not a column: set it from the declaration's signed_filename, never by loading the PDF.
    has_signed_pdf: bool = False
    signed_filename: str | None = None
    updated_at: datetime


class ContactDetail(ContactRow):
    parcels: list[ParcelRow] = Field(default_factory=list)
    declaration: Declaration | None = None


class ContactPage(BaseModel):
    items: list[ContactRow]
    total: int


class SelectionInput(SurveyInput):
    """Either the contacts listed or everybody matching the filter."""

    contact_ids: list[uuid.UUID] | None = None
    filter: ContactFilter | None = None
    selected: bool


class SelectionResult(BaseModel):
    changed: int
    selected_total: int


class PuntoFiscoInput(BaseModel):
    text: str = Field(min_length=1, max_length=50_000)


class PuntoFiscoResult(BaseModel):
    fields: ContactInput
    warnings: list[str] = Field(default_factory=list)
