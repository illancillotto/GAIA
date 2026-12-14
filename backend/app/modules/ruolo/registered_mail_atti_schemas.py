"""Responses of the read-only view of the 2023 act letters."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel


class AttiMailFile(BaseModel):
    evidence_id: uuid.UUID
    document_id: uuid.UUID
    name: str


class AttiMailResponse(BaseModel):
    origin: Literal["atti_2023"]
    attempt_id: uuid.UUID
    document_id: uuid.UUID
    act_number: str
    tax_code: str | None = None
    recipient_name: str | None = None
    channel: str
    tracking_code: str | None = None
    sent_at: datetime | None = None
    distinta: str | None = None
    registered_mail_id: uuid.UUID | None = None
    notification_state: str
    notified_on: date | None = None
    act_files: list[AttiMailFile]
    card_files: list[AttiMailFile]


class AttiMailListResponse(BaseModel):
    items: list[AttiMailResponse]
    total: int
    page: int
    page_size: int


class AttiMailSummaryResponse(BaseModel):
    total: int
    with_card: int
    notified: int
