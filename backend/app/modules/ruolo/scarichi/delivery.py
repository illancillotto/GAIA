"""Delivery of a scarichi notice: PEC and email through communications, Poste bookings.

GAIA prepares drafts only. Verification, PDF reading attestation, approval and
queueing stay with the existing /communications commands.
"""

from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.communications import outbox, registry, scarichi_source, store
from app.modules.communications.models import (
    CommunicationAccount,
    CommunicationEvent,
    CommunicationMessage,
    CommunicationReceipt,
    CommunicationTemplate,
)
from app.modules.communications.policy import Conflict as MessageConflict
from app.modules.communications.schemas import MessageCreate
from app.modules.ruolo.notice_register_models import NoticeNotification
from app.modules.ruolo.poste_dispatch_models import PosteDispatchItem
from app.modules.ruolo.scarichi import pec_message, schemas
from app.modules.ruolo.scarichi.common import Conflict, plain
from app.modules.ruolo.scarichi.models import ScarichiNotice

MODULE = scarichi_source.MODULE
CLOSED = ("cancelled", "failed")
ACCOUNT_FIELDS = ("id", "name", "channel", "provider", "sender", "display_name", "paused", "max_bytes")


def _messages(db: Session, notice_id: UUID) -> list[CommunicationMessage]:
    query = select(CommunicationMessage).where(
        CommunicationMessage.source_module == MODULE,
        CommunicationMessage.source_entity_id == notice_id,
    )
    return list(db.scalars(query.order_by(CommunicationMessage.created_at)))


def _latest(db: Session, model, *conditions):
    query = select(model).where(*conditions).order_by(model.created_at.desc(), model.id.desc())
    return db.scalar(query.limit(1))


def _message(db: Session, value: CommunicationMessage) -> dict:
    event = _latest(db, CommunicationEvent, CommunicationEvent.aggregate_id == value.id)
    receipt = _latest(db, CommunicationReceipt, CommunicationReceipt.message_id == value.id)
    return {
        "id": str(value.id),
        "channel": value.channel,
        "state": value.state,
        "recipient": value.recipient,
        "version": value.version,
        "created_at": plain(value.created_at),
        "last_event": {"kind": event.kind, "at": plain(event.created_at)} if event else None,
        "last_receipt": (
            {"kind": receipt.kind, "at": plain(receipt.occurred_at or receipt.created_at)}
            if receipt
            else None
        ),
    }


def _poste(db: Session, notice_id: UUID) -> list[dict]:
    query = select(PosteDispatchItem).where(PosteDispatchItem.scarichi_notice_id == notice_id)
    return [
        {
            "id": str(item.id),
            "lot_id": str(item.lot_id),
            "status": item.status,
            "tracking_number": item.tracking_number,
            "sent_at": plain(item.sent_at),
        }
        for item in db.scalars(query.order_by(PosteDispatchItem.created_at))
    ]


def _pec_state(db: Session, notice) -> dict:
    found = scarichi_source.contacts(db, notice)
    try:
        return {**found, "recipient": scarichi_source.recipient_pec(found), "blocker": None}
    except MessageConflict as exc:
        return {**found, "recipient": None, "blocker": str(exc)}


def status(db: Session, notice_id: UUID) -> dict:
    notice = scarichi_source.notice(db, notice_id)
    notification = None
    if notice.register_document_id is not None:
        notification = db.scalar(
            select(NoticeNotification.state).where(
                NoticeNotification.document_id == notice.register_document_id
            )
        )
    messages = [_message(db, value) for value in _messages(db, notice.id)]
    return {
        "notice_id": str(notice.id),
        "notice_number": notice.notice_number,
        "status": notice.status,
        "protocol_reference": notice.protocol_reference,
        "register_document_id": plain(notice.register_document_id),
        "notification_state": notification,
        "pec": _pec_state(db, notice),
        "channels": {
            "pec": [row for row in messages if row["channel"] == "pec"],
            "email": [row for row in messages if row["channel"] == "email"],
            "poste": _poste(db, notice.id),
        },
    }


def _outcome(db: Session, notice: ScarichiNotice) -> dict:
    messages = [
        row for row in _messages(db, notice.id) if row.channel == "pec" and row.state != "cancelled"
    ]
    poste = [row["status"] for row in _poste(db, notice.id) if row["status"] != "cancelled"]
    return {
        "notice_id": str(notice.id),
        "message": (
            {"id": str(messages[-1].id), "state": messages[-1].state} if messages else None
        ),
        "poste": poste[-1] if poste else None,
        "blocker": _pec_state(db, notice)["blocker"],
    }


def overview(db: Session) -> dict:
    """Where the sending of every final notice stands, for the last step of the procedure."""
    query = select(ScarichiNotice).where(ScarichiNotice.status == "final")
    return {
        "message_saved": pec_message.describe(db)["saved"],
        "items": [_outcome(db, notice) for notice in db.scalars(query.order_by(ScarichiNotice.id))],
    }


def create_draft(db: Session, notice_id: UUID, body: schemas.PecInput, actor_id: int):
    """One open message per notice and channel; a failed or cancelled one can be redone."""
    notice = scarichi_source.notice(db, notice_id)
    rows = _messages(db, notice.id)
    if any(row.channel == body.channel and row.state not in CLOSED for row in rows):
        raise Conflict("Esiste già una comunicazione aperta per questo avviso e canale")
    recipient = body.recipient or scarichi_source.default_recipient(db, notice, body.channel)
    payload = MessageCreate(
        source_module=MODULE,
        source_entity_id=notice.id,
        channel=body.channel,
        account_id=body.account_id,
        recipient=recipient,
        subject=body.subject,
        body=body.body,
        template_id=pec_message.template_id(db, body),
        purpose="pec_notice" if body.channel == "pec" else "courtesy",
    )
    value = outbox.create(db, payload, actor_id)
    return store.detail(db, value)


def options(db: Session, actor_id: int) -> dict:
    """Accounts and approved templates the actor may use for scarichi messages."""
    accounts = db.scalars(select(CommunicationAccount).order_by(CommunicationAccount.priority))
    templates = select(CommunicationTemplate).where(
        CommunicationTemplate.status == "approved", CommunicationTemplate.module == MODULE
    )
    return {
        "accounts": [
            {name: plain(getattr(account, name)) for name in ACCOUNT_FIELDS}
            for account in accounts
            if registry.module_allowed(account, account.channel, actor_id, MODULE)
        ],
        "templates": [
            {name: plain(value) for name, value in store.public_model(template).items()}
            for template in db.scalars(templates.order_by(CommunicationTemplate.code))
        ],
    }
