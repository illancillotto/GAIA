"""Cross-channel fence while an original draft still exists on Poste."""

from sqlalchemy import select

from app.modules.ruolo.poste_dispatch_models import PosteDispatchItem


def original_poste_drafts(number):
    return select(PosteDispatchItem).where(
        PosteDispatchItem.shipment_name == f"GAIA {number}",
        PosteDispatchItem.status.not_in(("sent", "cancelled")),
    )


def original_poste_pending(db, number):
    return (
        db.scalar(original_poste_drafts(number).with_only_columns(PosteDispatchItem.id).limit(1))
        is not None
    )
