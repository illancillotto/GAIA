"""Operator receipt details, with append-only hints kept apart from evidence."""

from email import policy
from email.parser import BytesParser
from uuid import UUID

from sqlalchemy import func, select

from . import store
from .models import CommunicationEvent, CommunicationMessage, CommunicationReceipt
from .policy import MAX_BYTES
from .receipt_parser import _pec_xml

PENDING_EVENT = "receipt_verification_pending"
_PENDING_KINDS = {"accepted", "delivered", "not_delivered"}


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


def _pending_hint(raw):
    if len(raw) > MAX_BYTES:
        return None
    message = BytesParser(policy=policy.default).parsebytes(raw)
    hint = _pec_xml(_xml(message))
    return hint if hint.kind in _PENDING_KINDS else None


def record_pending(db, receipt):
    """Unsigned metadata is only a hint, even when the envelope identifies the send."""
    hint = _pending_hint(receipt.original) if receipt.kind == "unverified_pec" else None
    if hint is None:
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
        db, message_id, PENDING_EVENT,
        receipt_id=str(receipt.id), acquired_at=receipt.created_at.isoformat(), receipt_kind=hint.kind,
    )
    return True


def _legacy_kinds(db, account_id, missing):
    receipt = CommunicationReceipt
    originals = db.execute(
        select(receipt.id, receipt.original)
        .where(
            receipt.id.in_(missing), receipt.account_id == account_id, receipt.kind == "unverified_pec"
        )
        .execution_options(yield_per=1)
    )
    return {str(identity): hint.kind for identity, raw in originals if (hint := _pending_hint(raw))}


def _pending_receipts(db, account_id, pending):
    missing = {UUID(identity) for identity, detail in pending.items() if not detail.get("receipt_kind")}
    legacy = _legacy_kinds(db, account_id, missing) if missing else {}
    return [
        {
            "id": identity,
            "created_at": detail["acquired_at"],
            "kind": detail.get("receipt_kind") or legacy.get(identity),
        }
        for identity, detail in pending.items()
    ]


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
            pending[receipt_id] = event.detail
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
        "pending": _pending_receipts(db, message.account_id, pending),
    }


def readable(db, message, receipt_id):
    """A receipt of this message: correlated, or only recognised as its own and still to verify."""
    value = db.get(CommunicationReceipt, receipt_id)
    if value is None or value.message_id == message.id:
        return value
    if value.message_id is not None or value.account_id != message.account_id:
        return None
    hinted = select(CommunicationEvent.id).where(
        CommunicationEvent.aggregate_id == message.id,
        CommunicationEvent.kind == PENDING_EVENT,
        CommunicationEvent.detail["receipt_id"].as_string() == str(value.id),
    )
    return value if db.scalar(hinted.limit(1)) is not None else None


def archived(db, message):
    """(receipt, kind, verified) of every receipt of the message, in order of arrival."""
    details = receipt_details(db, message)
    kinds = {item["id"]: (item["kind"], True) for item in details["receipts"]}
    kinds |= {UUID(item["id"]): (item["kind"], False) for item in details["pending"]}
    rows = db.scalars(
        select(CommunicationReceipt)
        .where(
            CommunicationReceipt.id.in_(kinds),
            CommunicationReceipt.account_id == message.account_id,
        )
        .order_by(CommunicationReceipt.created_at, CommunicationReceipt.id)
    )
    return [(row, *kinds[row.id]) for row in rows]
