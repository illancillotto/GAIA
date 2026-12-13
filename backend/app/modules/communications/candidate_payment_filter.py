"""Paginate candidates using the same effective payment status as the badges."""

from uuid import UUID

from sqlalchemy import func, select

from app.modules.ruolo.models import RuoloTributiReminderBatchItem

from .candidate_states import payment_states

_SETTLED = {"paid", "overpaid"}


def candidate_page(db, query, page, page_size, *, exclude_paid):
    item = RuoloTributiReminderBatchItem
    offset = (page - 1) * page_size
    ordered = query.order_by(item.created_at.desc(), item.id)
    if exclude_paid:
        remaining = _not_settled_ids(db, ordered)
        ids = remaining[offset : offset + page_size]
        rows = db.execute(ordered.where(item.id.in_(ids))).all() if ids else []
        return rows, len(remaining)
    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    rows = db.execute(ordered.offset(offset).limit(page_size)).all() if total else []
    return rows, total


def _not_settled_ids(db, ordered):
    item = RuoloTributiReminderBatchItem
    positions = ordered.with_only_columns(item.id, item.avviso_ids_json)
    result = []
    for batch in db.execute(positions).partitions(500):
        mapped = {item_id: {UUID(value) for value in values or []} for item_id, values in batch}
        ids = set().union(*mapped.values())
        payment = payment_states(db, ids)
        result.extend(
            item_id
            for item_id, linked in mapped.items()
            if not linked or any(payment.get(position) not in _SETTLED for position in linked)
        )
    return result
