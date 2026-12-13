"""Contratti HTTP della vista «Avvisi morosi»."""

from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app.modules.ruolo.notice_register_schemas import NotificationState, RecoveryState

# Dal più avanzato: un avviso citato da più atti prende la prima situazione che vale.
Situation = Literal["affidato_step", "notificato", "notifica_da_verificare", "senza_atto"]
# Perché un importo aperto resta fuori dal totale moroso.
Excluded = Literal["ruolo_speciale", "non_scaduto", "credito"]
SearchText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=100)]


class DebtorFilters(BaseModel):
    model_config = ConfigDict(extra="forbid")

    q: SearchText | None = None
    year_from: int | None = Field(default=None, ge=1900, le=9999)
    year_to: int | None = Field(default=None, ge=1900, le=9999)
    situation: Situation | None = None
    min_amount: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=2)
    order: Literal["residuo", "nome", "anno"] = "residuo"
    page: int = Field(default=1, ge=1, le=100000)
    page_size: int = Field(default=25, ge=1, le=100)


class Amount(BaseModel):
    notices: int = 0
    residual: Decimal = Decimal("0.00")


class Debtor(BaseModel):
    subject_id: UUID
    display_name: str | None
    tax_code: str | None
    deceased: bool
    years: list[int]
    notices: int
    residual: Decimal
    installment_residual: Decimal
    situations: dict[Situation, Amount]


class DebtorPage(BaseModel):
    items: list[Debtor]
    total: int
    page: int
    page_size: int
    notices: int
    residual: Decimal
    installment_residual: Decimal
    situations: dict[Situation, Amount]
    # Avvisi aperti che la vista non può attribuire: senza contribuente o con importo illeggibile.
    unassigned: int
    unreadable: int
    synced_at: datetime | None


class DebtorNotice(BaseModel):
    id: UUID
    number: str
    role_code: str
    role_label: str
    status: str | None
    due_on: date | None
    charged: Decimal | None
    residual: Decimal
    installments: bool
    last_dispatch: str | None
    synced_at: datetime | None
    excluded: Excluded | None
    situation: Situation
    document_ids: list[UUID]


class ActRecipient(BaseModel):
    name: str | None
    tax_code: str | None
    role: str | None


class ActPosition(BaseModel):
    tax_year: int
    reference: str
    recovery_state: RecoveryState


class Act(BaseModel):
    id: UUID
    document_number: str
    source_system: str
    notification_state: NotificationState
    notified_on: date | None
    positions: list[ActPosition]
    recipients: list[ActRecipient]
    dispatches: int
    last_sent_at: datetime | None
    pdf_count: int
    receipt_count: int


class DebtorDetail(BaseModel):
    subject_id: UUID
    display_name: str | None
    tax_code: str | None
    deceased: bool
    residual: Decimal
    installment_residual: Decimal
    notices: list[DebtorNotice]
    acts: list[Act]
