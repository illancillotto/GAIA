"""Which stored row a Poste Online recipient updates when a shipment is re-imported.

The detail page of a shipment was read only up to its first 50 recipients, so the
same shipments are imported again to add the missing ones. The row position in the
recipient table is not a stable identity across reads: a recipient carrying a
tracking number is matched by that number first, and a position already taken by
another tracked recipient is never overwritten (the newcomer takes the next free
index). Rows without tracking keep the historical position-based behaviour.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.ruolo.models import RuoloTributiRegisteredMail
from app.modules.ruolo.services import registered_mail_category


@dataclass(frozen=True)
class RecipientSlot:
    existing: RuoloTributiRegisteredMail | None
    recipient_index: int
    inherited_category: str | None
    preserve_associations: bool


def resolve_slot(
    db: Session, shipment_id: str, row: dict[str, Any], preserve: bool = False
) -> RecipientSlot:
    """Classified mails, and new rows inheriting a category, never reach the matcher."""
    existing, index, inherited = _locate(db, shipment_id, row)
    keep = registered_mail_category.keeps_associations(existing, preserve or bool(inherited))
    return RecipientSlot(existing, index, inherited, keep)


def _locate(
    db: Session, shipment_id: str, row: dict[str, Any]
) -> tuple[RuoloTributiRegisteredMail | None, int, str | None]:
    siblings = list(
        db.scalars(
            select(RuoloTributiRegisteredMail).where(
                RuoloTributiRegisteredMail.source_system == "posta_online",
                RuoloTributiRegisteredMail.source_shipment_id == shipment_id,
            )
        )
    )
    tracking = row.get("tracking_number")
    by_tracking = next((m for m in siblings if tracking and m.tracking_number == tracking), None)
    if by_tracking is not None:
        return by_tracking, by_tracking.recipient_index, None
    index = row["recipient_index"]
    at_index = next((m for m in siblings if m.recipient_index == index), None)
    if at_index is not None and not (tracking and at_index.tracking_number):
        return at_index, index, None
    if at_index is not None:
        index = max(m.recipient_index for m in siblings) + 1
    return None, index, registered_mail_category.inherited_category(siblings)
