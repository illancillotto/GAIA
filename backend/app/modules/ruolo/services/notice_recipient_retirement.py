"""Remove original delivery work without rewriting evidence of past dispatches."""

from sqlalchemy import select

from app.modules.communications import store
from app.modules.communications.models import CommunicationJob, CommunicationMessage
from app.modules.ruolo.models import RuoloTributiReminderBatchItem as Item
from app.modules.ruolo.services import poste_dispatch
from app.modules.ruolo.services.notice_recipient_pending import original_poste_drafts
from app.modules.ruolo.services.poste_dispatch_state import DispatchConflict

PENDING = {"draft", "ready", "approved", "queued", "failed"}


def retire_originals(db, number, actor_id):
    originals = list(
        db.scalars(
            select(Item)
            .where(
                Item.payload_json["notice_number"].as_string() == number,
                Item.payload_json["heir_delivery"]["reference"].as_string().is_(None),
                Item.status == "generated",
            )
            .order_by(Item.id)
            .with_for_update()
        )
    )
    ids = [row.id for row in originals]
    _retire_postal(db, number, actor_id)
    _retire_digital(db, ids, actor_id)
    for row in originals:
        row.status = "archived"
        row.payload_json = {**row.payload_json, "recipient_replaced": True}


def _retire_postal(db, number, actor_id):
    cancel_postal(db, db.scalars(original_poste_drafts(number).with_for_update()).all(), actor_id)


def cancel_postal(db, rows, actor_id):
    """Unsent Poste items of an original: cancelled here, or deleted on the portal."""
    lots = {_cancel_postal_draft(db, row, actor_id) for row in rows}
    for lot_id in sorted(lots - {None}):
        poste_dispatch.request_job(db, lot_id, "delete", actor_id=actor_id)


def _cancel_postal_draft(db, row, actor_id):
    if row.status == "cancel_requested":
        return None
    local = row.status in poste_dispatch._LOCAL_CANCEL_STATUSES
    if not local and row.status not in {"draft_created", "draft_priced"}:
        raise DispatchConflict(
            "Aggiorna l'esito della spedizione Poste dell'originale prima di salvare"
        )
    poste_dispatch.cancel_item(db, row.lot_id, row.id, actor_id=actor_id)
    return None if local else row.lot_id


def _retire_digital(db, ids, actor_id):
    cancel_digital(db, (CommunicationMessage.source_entity_id.in_(ids),), actor_id)


def cancel_digital(db, conditions, actor_id):
    """Messages not yet with the provider are cancelled with their jobs; any other refuses."""
    messages = db.scalars(
        select(CommunicationMessage)
        .where(*conditions, CommunicationMessage.state.in_(PENDING | {"sending", "uncertain"}))
        .with_for_update(nowait=True)
    )
    for message in messages:
        if message.state not in PENDING:
            raise DispatchConflict("Aggiorna l'esito dell'invio PEC o email dell'originale")
        jobs = db.scalars(
            select(CommunicationJob)
            .where(
                CommunicationJob.message_id == message.id,
                CommunicationJob.state.in_(("pending", "processing")),
            )
            .with_for_update(nowait=True)
        )
        for job in jobs:
            job.state = "cancelled"
        message.active_key = None
        store.transition(db, message, "cancelled", actor_id=actor_id)
