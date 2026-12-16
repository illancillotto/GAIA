from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class RegisteredMailReviewEvidence(BaseModel):
    source_sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    sheet: str = Field(pattern=r"^Dati$")
    row: int = Field(ge=2)
    ref_2022: str
    ref_2023: str


class RegisteredMailReferenceCheckRequest(BaseModel):
    ref_2022: str = Field(min_length=1, max_length=128)
    ref_2023: str = Field(min_length=1, max_length=128)


class RuoloTributiRegisteredMailAssociationRequest(BaseModel):
    avviso_id: uuid.UUID | None = None
    avviso_ids: list[uuid.UUID] | None = None
    review_evidence: RegisteredMailReviewEvidence | None = None


class RuoloTributiRegisteredMailSummaryResponse(BaseModel):
    total: int
    associated: int
    anomalies: int
    riordino: int = 0
    atti_2023: int = 0
    archivio_cartoline: int = 0


class RegisteredMailCategoryRequest(BaseModel):
    mail_ids: list[uuid.UUID] = Field(default_factory=list, max_length=5000)
    shipment_ids: list[str] = Field(default_factory=list, max_length=200)
    category: Literal["riordino_fondiario"] | None
    reason: str = Field(min_length=3, max_length=1000)


class RegisteredMailCategoryResponse(BaseModel):
    updated: int
    category: str | None


class RuoloTributiRegisteredMailResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    import_job_id: uuid.UUID | None = None
    avviso_id: uuid.UUID | None = None
    avviso_ids: list[uuid.UUID] = Field(default_factory=list)
    subject_id: uuid.UUID | None = None
    source_system: str
    source_shipment_id: str
    recipient_index: int
    shipment_name: str | None = None
    service: str | None = None
    status_label: str | None = None
    sent_at: datetime | None = None
    recipient_name: str | None = None
    recipient_address: str | None = None
    recipient_city: str | None = None
    recipient_province: str | None = None
    recipient_zipcode: str | None = None
    tracking_number: str | None = None
    price_amount: float | None = None
    annualita_json: list[int] | None = None
    match_status: str
    match_score: int | None = None
    match_reason: str | None = None
    anomaly_key: str | None = None
    recovery_status: str
    recovered_payment_id: uuid.UUID | None = None
    raw_payload_json: dict | None = None
    category: str | None = None
    category_reason: str | None = None
    category_updated_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class RuoloTributiRegisteredMailListResponse(BaseModel):
    items: list[RuoloTributiRegisteredMailResponse]
    total: int
    page: int
    page_size: int
