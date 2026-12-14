"""Paginated operator register. Each dispatch or archived receipt occupies one row."""

from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response
from pydantic import BaseModel, Field
from sqlalchemy import and_, case, func, literal, or_, select
from sqlalchemy.orm import Session

from app.api.deps import require_active_user
from app.core.database import get_db
from app.models.application_user import ApplicationUser
from app.services.permission_resolver import can_access_section

from . import modes
from .mailbox_jobs import copy_status
from .models import (
    CommunicationAccount,
    CommunicationAttempt,
    CommunicationJob,
    CommunicationMessage,
    CommunicationReceipt,
)
from .receipt_details import receipt_details
from .resend import safe_failure
from .schemas import Channel

router = APIRouter()
# Per-message reads follow the message's module, not the Ruolo register section.
message_router = APIRouter()


def _dispatches(db, user):
    job, message = CommunicationJob, CommunicationMessage
    return (
        _dispatch_fields(job, message, db, user)
        .join(message, message.id == job.message_id)
        .where(job.kind.in_(("dispatch_pec", "dispatch_email")), modes.official(message.mode))
    )


def _dispatch_fields(job, message, db, user):
    attempts = (
        select(func.count(CommunicationAttempt.id))
        .where(CommunicationAttempt.job_id == job.id)
        .scalar_subquery()
    )
    return select(
        job.id,
        job.created_at,
        *_dispatch_identity(message, db, user),
        message.sender,
        message.channel,
        message.state,
        job.error_code,
        copy_status(job),
        attempts.label("smtp_attempts"),
        and_(
            job.state == "failed",
            message.state == "failed",
            safe_failure(message.id) & (message.source_module == "ruolo"),
            can_access_section(db, user, "ruolo.tributi.manage_status"),
        ).label("can_resend"),
    )


def _dispatch_identity(message, db, user):
    editable = (user.module_utenze or user.is_super_admin) and can_access_section(
        db, user, "ruolo.tributi.manage_status"
    )
    source = _ruolo_source(message) if editable else literal(None)
    return message.id.label("message_id"), message.notice_number, message.recipient, source.label("editable_notice_id")


def _ruolo_source(message):
    """Only Ruolo sources open the Ruolo notice editor; other modules have their pages."""
    return case((message.source_module == "ruolo", message.source_entity_id))


def _receipts(user):
    receipt, account, message = CommunicationReceipt, CommunicationAccount, CommunicationMessage
    query = (
        select(
            receipt.id,
            receipt.created_at,
            receipt.message_id,
            message.notice_number,
            message.recipient,
            account.sender,
            account.channel,
            receipt.kind.label("state"),
            receipt.classification,
            receipt.occurred_at,
        )
        .join(account, account.id == receipt.account_id)
        .outerjoin(message, message.id == receipt.message_id)
    )
    if user.role not in {"super_admin", "admin"}:
        query = query.where(receipt.message_id.is_not(None), receipt.classification == "matched")
    return modes.without_test_receipts(query)


class RegisterFilters(BaseModel):
    view: Literal["dispatches", "receipts"] = "dispatches"
    channel: Channel | None = None
    q: str = Field("", max_length=250)
    notice_number: str | None = Field(None, max_length=250)
    page: int = Field(1, ge=1)
    page_size: int = Field(25, ge=1, le=100)


def _filtered_register(rows, filters):
    query = select(rows)
    if filters.channel:
        query = query.where(rows.c.channel == filters.channel)
    if filters.notice_number:
        query = query.where(rows.c.notice_number == filters.notice_number)
    if term := filters.q.strip():
        query = query.where(
            or_(
                rows.c.notice_number.icontains(term, autoescape=True),
                rows.c.recipient.icontains(term, autoescape=True),
            )
        )
    return query


@router.get("/register")
def delivery_register(
    response: Response,
    filters: Annotated[RegisterFilters, Query()],
    db: Session = Depends(get_db),
    user: ApplicationUser = Depends(require_active_user),
):
    response.headers["Cache-Control"] = "private, no-store"
    rows = (_dispatches(db, user) if filters.view == "dispatches" else _receipts(user)).subquery()
    query = _filtered_register(rows, filters)
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    ordered = query.order_by(rows.c.created_at.desc(), rows.c.id.desc())
    items = db.execute(
        ordered.offset((filters.page - 1) * filters.page_size).limit(filters.page_size)
    ).mappings()
    return {"total": total, "items": list(items)}


@message_router.get("/messages/{identity}/receipt-status")
def message_receipt_status(identity: UUID, response: Response, db: Session = Depends(get_db)):
    """The router dependency has already checked that the message exists and is readable."""
    response.headers["Cache-Control"] = "private, no-store"
    return receipt_details(db, db.get(CommunicationMessage, identity))
