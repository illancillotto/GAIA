"""Tell the operator which new recipient replaced a retired notice."""

from uuid import UUID

from sqlalchemy import select

from app.modules.ruolo.models import RuoloTributiReminderBatchItem as Item
from app.modules.ruolo.notice_cumulative_models import CumulativeNotice, CumulativeRecipient
from app.modules.ruolo.services.solleciti_workspace_payments import add_payment_states


def annotate(db, rows, items):
    return add_replacements(db, add_payment_states(db, rows, items), items)


def add_replacements(db, rows, items):
    payloads = {item.id: item.payload_json or {} for item in items}
    for row in rows:
        row["replaced_by"] = replacement(db, payloads[row["item_id"]])
    return rows


def replacement(db, payload):
    if identity := payload.get("cumulative_replaced"):
        notice = db.get(CumulativeNotice, UUID(identity))
        names = (
            select(Item.display_name)
            .join(CumulativeRecipient, CumulativeRecipient.item_id == Item.id)
            .where(CumulativeRecipient.notice_id == notice.id, Item.status == "generated")
        )
        return _summary(db, notice.number, names, cumulative=True)
    if payload.get("recipient_replaced"):
        number = payload.get("notice_number")
        names = select(Item.display_name).where(
            Item.payload_json["notice_number"].as_string() == number,
            Item.payload_json["heir_delivery"]["reference"].as_string().is_not(None),
            Item.status == "generated",
        )
        return _summary(db, number, names, cumulative=False)
    return None


def _summary(db, number, names, *, cumulative):
    recipients = sorted({name for name in db.scalars(names) if name})
    return {"number": number, "recipients": recipients, "cumulative": cumulative}
