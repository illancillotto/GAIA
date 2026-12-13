"""Schemas for Riordino registered mails and their registry links."""

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field


class RegistrySubject(BaseModel):
    subject_id: UUID
    display_name: str
    subject_type: str
    tax_code: str | None = None


class RegisteredMailLinkInfo(RegistrySubject):
    link_source: str
    created_at: datetime | None = None


class RiordinoRegisteredMailItem(BaseModel):
    id: UUID
    sent_at: datetime | None = None
    shipment_id: str
    shipment_name: str | None = None
    tracking_number: str | None = None
    status_label: str | None = None
    recipient_name: str | None = None
    recipient_address: str | None = None
    recipient_city: str | None = None
    recipient_tax_code: str | None = None
    price_amount: float | None = None
    link: RegisteredMailLinkInfo | None = None
    candidates: list[RegistrySubject] = Field(default_factory=list)


class RiordinoRegisteredMailList(BaseModel):
    items: list[RiordinoRegisteredMailItem]
    total: int
    page: int
    page_size: int


class RiordinoRegisteredMailSummary(BaseModel):
    total: int
    linked: int
    unlinked: int


class RiordinoRegisteredMailLinkRequest(BaseModel):
    subject_id: UUID


class TaxCodeLinkReport(BaseModel):
    applied: bool
    linked: int
    ambiguous: int
    not_found: int
    without_tax_code: int


LinkStatus = Literal["linked", "unlinked"]
