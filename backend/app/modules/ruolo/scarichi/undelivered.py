"""A main PEC that came back: the office corrects the address, then writes a new one.

The refusal is the provider's receipt. While its signature is not verified the message
stays «submitted» and the receipt is only a hint: enough to let an approver write a new
PEC to a different address, never to change the state or the evidence of the old one.
"""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.communications import scarichi_source, store
from app.modules.communications.models import CommunicationEvent, CommunicationMessage
from app.modules.communications.policy import Conflict
from app.modules.communications.receipt_details import PENDING_EVENT

# What a receipt tells, from the strongest: a delivery is never undone by a later refusal.
OUTCOMES = ("delivered", "not_delivered", "accepted")


def outcome(db: Session, message: CommunicationMessage) -> str:
    """The state to read: receipts still to verify tell it before the evidence does."""
    if message.state not in ("submitted", "accepted"):
        return message.state
    kinds = db.scalars(
        select(CommunicationEvent.detail["receipt_kind"].as_string()).where(
            CommunicationEvent.aggregate_id == message.id, CommunicationEvent.kind == PENDING_EVENT
        )
    ).all()
    return next((kind for kind in OUTCOMES if kind in kinds), message.state)


def refused(db: Session, message: CommunicationMessage) -> bool:
    """Not delivered, by a verified receipt or by one still to verify."""
    return outcome(db, message) == "not_delivered"


def rewritable(db: Session, notice, message: CommunicationMessage) -> bool:
    """A refused main PEC, when the taxpayer now has another address."""
    if message.channel != "pec" or message.purpose == scarichi_source.ADDITIONAL:
        return False
    if not refused(db, message):
        return False
    try:
        address = scarichi_source.recipient_pec(scarichi_source.contacts(db, notice))
    except Conflict:
        return False
    return address != message.recipient.strip().lower()


def release(db: Session, refused: list[CommunicationMessage], new_id, actor_id: int) -> None:
    """The refused PECs keep their history and leave the reservation of the notice."""
    for old in refused:
        old.active_key = None
        store.event(db, old.id, "undelivered_rewritten", actor_id=actor_id, message_id=str(new_id))
