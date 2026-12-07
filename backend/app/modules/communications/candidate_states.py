"""Load list-only states once per page, using the canonical accounting calculation."""

from uuid import UUID

from sqlalchemy import JSON, String, case, cast, func, select, true, tuple_

from app.modules.ruolo import tributi_repositories as repo
from app.modules.ruolo.models import (
    RuoloAvviso,
    RuoloTributiRegisteredMail,
    RuoloTributiReminderBatchItem,
)
from app.modules.ruolo.notice_register_models import (
    NoticeAttempt,
    NoticeDocument,
    NoticeNotification,
    NoticePosition,
)
from app.modules.ruolo.poste_dispatch_models import PosteDispatchItem
from app.modules.ruolo.services.notice_eligibility import step_assigned_avvisi

from .models import CommunicationMessage


def step_assignment(db):
    """True when any position of this batch item is still managed by STEP."""
    item = RuoloTributiReminderBatchItem
    if db.get_bind().dialect.name == "postgresql":
        # Old batch items can contain JSON null instead of an array.
        arrays = case((func.json_typeof(item.avviso_ids_json) == "array", item.avviso_ids_json))
        elements = func.json_array_elements_text(cast(arrays, JSON)).table_valued("value")
    else:
        elements = func.json_each(item.avviso_ids_json).table_valued("value")
    managed = step_assigned_avvisi().subquery()
    managed_ids = select(func.replace(cast(managed.c.ruolo_avviso_id, String), "-", ""))
    matched = func.replace(func.lower(elements.c.value), "-", "").in_(managed_ids)
    # Keep this independent of the outer page so filtered counts can hash it once.
    managed_items = select(item.id).join_from(item, elements, true()).where(matched).correlate(None)
    return item.id.in_(managed_items)


def filter_postal_shipments(query, only_sent):
    """Match the specific batch item and notice number, including historical mail."""
    if not only_sent:
        return query
    item = RuoloTributiReminderBatchItem
    number = item.payload_json["notice_number"].as_string()
    dispatches = select(PosteDispatchItem.batch_item_id, PosteDispatchItem.notice_number).where(
        PosteDispatchItem.status == "sent"
    )
    registered = (
        select(func.replace(NoticeDocument.source_key, "-", ""), NoticeDocument.document_number)
        .join(NoticeAttempt, NoticeAttempt.document_id == NoticeDocument.id)
        .join(
            RuoloTributiRegisteredMail,
            RuoloTributiRegisteredMail.id == NoticeAttempt.registered_mail_id,
        )
        .where(
            NoticeDocument.source_system == "gaia_batch_item",
            NoticeDocument.reconciled_into_id.is_(None),
            NoticeAttempt.channel.in_(("posta", "raccomandata")),
            func.coalesce(NoticeAttempt.sent_at, RuoloTributiRegisteredMail.sent_at).is_not(None),
        )
    )
    source_key = func.replace(cast(item.id, String), "-", "")
    return query.where(
        tuple_(item.id, number).in_(dispatches) | tuple_(source_key, number).in_(registered)
    )


def page_states(db, items):
    avviso_ids = {UUID(value) for item in items for value in item.avviso_ids_json or []}
    if not items:
        return {}, {}
    payment = payment_states(db, avviso_ids)
    notifications = {}
    for identity, state in db.execute(
        select(NoticePosition.avviso_id, NoticeNotification.state)
        .join(NoticeNotification, NoticeNotification.document_id == NoticePosition.document_id)
        .where(NoticePosition.avviso_id.in_(avviso_ids))
    ):
        notifications.setdefault(identity, set()).add(state)
    return payment, notifications


def payment_states(db, avviso_ids):
    query, _, _ = repo._base_tributi_query()
    rows = db.execute(query.where(RuoloAvviso.id.in_(avviso_ids))).all()
    cores = repo._precompute_tributi_effective_cores(db, rows=rows)
    return {identity: value["payment_status"] for identity, value in cores.items()}


SENT_STATES = ("submitted", "accepted", "delivered", "not_delivered")


def channel_message_query(channel, state=None, account_id=None):
    query = select(CommunicationMessage).where(CommunicationMessage.channel == channel)
    if state:
        states = SENT_STATES if state == "already_sent" else (state,)
        query = query.where(CommunicationMessage.state.in_(states))
    if account_id:
        query = query.where(CommunicationMessage.account_id == account_id)
    return query


def channel_messages(db, identities, query):
    messages = {}
    for message in db.scalars(
        query.where(CommunicationMessage.source_entity_id.in_(identities))
        .order_by(CommunicationMessage.created_at.desc(), CommunicationMessage.id.desc())
    ):
        messages.setdefault(message.source_entity_id, message)
    return messages


def _state_label(values):
    return ", ".join(sorted(set(values))) or "da_verificare"


def item_states(item, payment, notices):
    ids = [UUID(value) for value in item.avviso_ids_json or []]
    return {
        "payment_state": _state_label(payment.get(uid, "da_verificare") for uid in ids),
        "notification_state": _state_label(state for uid in ids for state in notices.get(uid, ())),
    }
