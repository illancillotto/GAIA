"""A recipient added to a published cumulative notice joins its recipients."""

from uuid import UUID

from sqlalchemy import select

from app.modules.ruolo.notice_cumulative_models import (
    CumulativeNotice,
    CumulativeQualification,
    CumulativeRecipient,
)
from app.modules.ruolo.services.notice_generation import register_batch_item
from app.modules.ruolo.services.poste_dispatch_state import DispatchConflict


def source_reference(db, payload):
    """The item to copy from: a cumulative copy is its own source, a plain copy its original."""
    reject_replaced_source(db, payload)
    if payload.get("cumulative_id"):
        return None
    return payload.get("recipient_copy", payload.get("heir_delivery", {})).get("source_item_id")


def register_recipient_copy(db, item, copy):
    register_batch_item(db, item, preview_only=False)
    register_cumulative_copy(db, item, copy)


def register_cumulative_copy(db, item, copy):
    identity = copy.payload.get("cumulative_id")
    if not identity:
        return
    notice = db.get(CumulativeNotice, UUID(identity))
    duplicate = select(CumulativeRecipient.item_id).where(
        CumulativeRecipient.notice_id == notice.id,
        CumulativeRecipient.subject_id == copy.recipient_id,
    )
    if db.scalar(duplicate) is not None:
        raise DispatchConflict("Esiste già una copia di questo cumulativo per il destinatario")
    db.add(CumulativeRecipient(item_id=item.id, notice_id=notice.id, subject_id=copy.recipient_id))
    db.flush()
    for source in notice.draft["sources"]:
        for position in source["positions"]:
            db.add(
                CumulativeQualification(
                    item_id=item.id,
                    avviso_id=UUID(position["id"]),
                    original_id=UUID(source["subject_id"]),
                    role=copy.role,
                )
            )
    db.flush()


def reject_replaced_source(db, payload):
    """A source retired into a cumulative is edited through the cumulative, which names it."""
    if identity := payload.get("cumulative_replaced"):
        number = db.get(CumulativeNotice, UUID(identity)).number
        raise DispatchConflict(f"Avviso sostituito dal cumulativo {number}: modifica il cumulativo")
