"""Retire the pending delivery work of the sources or the paid recipient copies."""

from uuid import UUID

from sqlalchemy import select

from app.modules.ruolo.models import RuoloTributiReminderBatchItem as Item
from app.modules.ruolo.notice_cumulative_models import CumulativeRecipient
from app.modules.ruolo.poste_dispatch_models import PosteDispatchItem
from app.modules.ruolo.services import poste_dispatch
from app.modules.ruolo.services.notice_recipient_retirement import (
    _cancel_postal_draft,
    _retire_digital,
    retire_originals,
)


def retire_sources(db, notice_id, sources, actor_id):
    for number in sorted({source["number"] for source in sources}):
        retire_originals(db, number, actor_id)
    for identity in _gaia_sources(sources):
        item = db.get(Item, identity)
        item.payload_json = {**item.payload_json, "cumulative_replaced": str(notice_id)}


def _gaia_sources(sources):
    return [UUID(source["id"]) for source in sources if not source.get("ruolo_position")]


def retire_copies(db, notice_id, actor_id):
    items = db.scalars(
        select(Item)
        .join(CumulativeRecipient, CumulativeRecipient.item_id == Item.id)
        .where(CumulativeRecipient.notice_id == notice_id)
        .order_by(Item.id)
        .with_for_update(of=Item)
    ).all()
    ids = [item.id for item in items]
    postal = (
        select(PosteDispatchItem)
        .where(
            PosteDispatchItem.batch_item_id.in_(ids),
            PosteDispatchItem.status.not_in(("sent", "cancelled")),
        )
        .order_by(PosteDispatchItem.id)
        .with_for_update()
    )
    lots = {_cancel_postal_draft(db, row, actor_id) for row in db.scalars(postal)}
    for lot_id in sorted(lots - {None}):
        poste_dispatch.request_job(db, lot_id, "delete", actor_id=actor_id)
    _retire_digital(db, ids, actor_id)
    for item in items:
        item.status = "archived"
        item.payload_json = {**item.payload_json, "recipient_replaced": True}
