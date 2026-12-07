"""Recognize the two ordinary 2021 PEC documents for the same recipient and debt."""

from collections import defaultdict
from dataclasses import dataclass, field

from sqlalchemy import String, cast, func, select

from app.modules.ruolo.models import RuoloTributiReminderBatchItem as Item

from .models import CommunicationMessage


def _pairs(db):
    number = Item.payload_json["notice_number"].as_string()
    ordinary = select(
        Item.id, Item.subject_id, number.label("number"), Item.avviso_ids_json, Item.interest_amount
    ).where(
        Item.status == "generated",
        Item.subject_id.is_not(None),
        number != "",
        func.replace(cast(Item.years_json, String), " ", "") == "[2021]",
        Item.payload_json["recipient_copy"]["subject_id"].as_string().is_(None),
        Item.payload_json["cumulative_id"].as_string().is_(None),
        Item.payload_json["recipient_replaced"].as_boolean().is_not(True),
    )
    # Window aggregates keep the mixed-number check in one scan of the JSON documents.
    zero_count = func.count().filter(Item.interest_amount == 0)
    amounts = ordinary.add_columns(
        zero_count.over(partition_by=number).label("zero_count"),
        func.max(Item.interest_amount).over(partition_by=number).label("highest"),
    ).subquery()
    mixed = select(amounts).where(amounts.c.zero_count > 0, amounts.c.highest > 0)
    groups = defaultdict(list)
    for row in db.execute(mixed):
        if row.avviso_ids_json:
            key = row.subject_id, row.number, tuple(sorted(row.avviso_ids_json))
            groups[key].append(row)
    return [pair for rows in groups.values() if (pair := _interest_pair(rows))]


def _interest_pair(rows):
    if len(rows) != 2:
        return None
    zero = next((row for row in rows if row.interest_amount == 0), None)
    positive = next((row for row in rows if (row.interest_amount or 0) > 0), None)
    return (zero, positive) if zero and positive else None


@dataclass
class InterestVariants:
    labels: dict = field(default_factory=dict)
    hidden: set = field(default_factory=set)
    reserved: dict = field(default_factory=dict)
    peer_states: dict = field(default_factory=dict)

    @classmethod
    def load(cls, db, channel):
        variants = cls()
        if channel != "pec":
            return variants
        pairs = _pairs(db)
        ids = [row.id for pair in pairs for row in pair]
        reservations = select(CommunicationMessage).where(
            CommunicationMessage.source_entity_id.in_(ids),
            CommunicationMessage.channel == "pec",
            CommunicationMessage.active_key == CommunicationMessage.notice_number,
        )
        variants.reserved = {m.source_entity_id: m for m in db.scalars(reservations)}
        for zero, positive in pairs:
            variants.labels.update({zero.id: "Senza interessi", positive.id: "Con interessi"})
            winner, other = (zero, positive) if zero.id in variants.reserved else (positive, zero)
            variants.hidden.add(other.id)
            if winner.id in variants.reserved:
                variants.peer_states[other.id] = variants.reserved[winner.id].state
        return variants

    def preferred(self, query, enabled):
        if enabled and self.hidden:
            return query.where(Item.id.not_in(self.hidden))
        return query

    def annotate(self, items):
        for item in items:
            identity = item["id"]
            if identity in self.labels:
                item["interest_variant"] = self.labels[identity]
                item["other_pec_state"] = self.peer_states.get(identity)
            if message := self.reserved.get(identity):
                item.update(
                    communication_state=message.state,
                    message_id=message.id,
                    last_event_at=message.updated_at,
                )
        return items
