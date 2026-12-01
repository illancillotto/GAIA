"""Operator receipt details, with append-only hints kept apart from evidence."""

from email import policy
from email.parser import BytesParser

from sqlalchemy import func, select

from . import store
from .models import CommunicationEvent, CommunicationMessage, CommunicationReceipt
from .policy import MAX_BYTES
from .receipt_parser import _pec_xml

PENDING_EVENT = "receipt_verification_pending"


def _xml(message):
    parts = [
        part for part in message.walk() if (part.get_filename() or "").lower() == "daticert.xml"
    ]
    if len(parts) != 1:
        return b""
    content = parts[0].get_payload(decode=True) or b""
    if len(content) > 256 * 1024 or b"<!" in content or b"\0" in content:
        return b""
    return content


def record_pending(db, receipt):
    """Unsigned metadata is only a hint, even when the envelope identifies the send."""
    if receipt.kind != "unverified_pec" or len(receipt.original) > MAX_BYTES:
        return False
    mime = BytesParser(policy=policy.default).parsebytes(receipt.original)
    hint = _pec_xml(_xml(mime))
    if hint.kind not in {"accepted", "delivered", "not_delivered"}:
        return False
    message_id = db.scalar(
        select(CommunicationMessage.id)
        .where(
            CommunicationMessage.account_id == receipt.account_id,
            CommunicationMessage.channel == "pec",
            CommunicationMessage.technical_id == hint.correlated_id,
            func.lower(CommunicationMessage.recipient) == hint.recipient,
        )
        .with_for_update()
    )
    if message_id is None:
        return False
    existing = db.scalar(
        select(CommunicationEvent.id).where(
            CommunicationEvent.aggregate_id == message_id,
            CommunicationEvent.kind == PENDING_EVENT,
            CommunicationEvent.detail["receipt_id"].as_string() == str(receipt.id),
        )
    )
    if existing is not None:
        return False
    store.event(
        db,
        message_id,
        PENDING_EVENT,
        receipt_id=str(receipt.id),
        acquired_at=receipt.created_at.isoformat(),
    )
    return True


def receipt_details(db, message):
    receipts = db.scalars(
        select(CommunicationReceipt)
        .where(
            CommunicationReceipt.message_id == message.id,
            CommunicationReceipt.classification == "matched",
        )
        .order_by(CommunicationReceipt.created_at.desc(), CommunicationReceipt.id.desc())
    ).all()
    events = db.scalars(
        select(CommunicationEvent)
        .where(
            CommunicationEvent.aggregate_id == message.id,
            CommunicationEvent.kind.in_((PENDING_EVENT, "receipt_archived")),
        )
        .order_by(CommunicationEvent.created_at.desc(), CommunicationEvent.id.desc())
    )
    pending, reasons = {}, {}
    for event in events:
        receipt_id = event.detail["receipt_id"]
        if event.kind == PENDING_EVENT:
            pending[receipt_id] = event.detail["acquired_at"]
        else:
            reasons[receipt_id] = event.detail.get("reason")
    return {
        "receipts": [
            {
                "id": receipt.id,
                "kind": receipt.kind,
                "created_at": receipt.created_at,
                "occurred_at": receipt.occurred_at,
                "reason": reasons.get(str(receipt.id)),
            }
            for receipt in receipts
        ],
        "pending": [
            {"id": receipt_id, "created_at": stamp} for receipt_id, stamp in pending.items()
        ],
    }
