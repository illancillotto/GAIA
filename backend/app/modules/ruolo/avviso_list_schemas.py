"""Schemi della lista avvisi del Ruolo, con notifiche e stato di pagamento."""

from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict


class RuoloAvvisoDigitalDeliverySummary(BaseModel):
    source_notice_id: str | None = None
    pec_recipient: str | None = None
    delivery_status: str | None = None
    delivered_at: str | None = None
    accepted_at: str | None = None
    receipt_documents_count: int = 0


class RuoloAvvisoRegisteredMailSummary(BaseModel):
    source_shipment_id: str | None = None
    service: str | None = None
    status_label: str | None = None
    sent_at: datetime | None = None
    tracking_number: str | None = None


class RuoloAvvisoPaymentSummary(BaseModel):
    """Stato di pagamento derivato come nel registro Tributi."""

    payment_status: str
    paid_amount: float
    saldo_amount: float | None = None
    last_payment_at: datetime | None = None


class RuoloAvvisoListItemResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    codice_cnc: str
    anno_tributario: int
    subject_id: uuid.UUID | None = None
    codice_fiscale_raw: str | None = None
    nominativo_raw: str | None = None
    codice_utenza: str | None = None
    importo_totale_0648: float | None = None
    importo_totale_0985: float | None = None
    importo_totale_0668: float | None = None
    importo_totale_euro: float | None = None
    display_name: str | None = None
    is_linked: bool = False
    digital_delivery: RuoloAvvisoDigitalDeliverySummary | None = None
    registered_mail: RuoloAvvisoRegisteredMailSummary | None = None
    payment: RuoloAvvisoPaymentSummary | None = None
    created_at: datetime
    updated_at: datetime


class RuoloAvvisoListResponse(BaseModel):
    items: list[RuoloAvvisoListItemResponse]
    total: int
    page: int
    page_size: int
