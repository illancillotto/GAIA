"""Accoda la spedizione esplicita di un facsimile nel database di collaudo."""

import re
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends
from prove import guard
from sqlalchemy import select
from sqlalchemy.orm import Session
from trial_settings import BATCH, CHANNEL, PREFIX, SENDER

from app.api.deps import require_section
from app.core.database import get_db
from app.models.application_user import ApplicationUser
from app.modules.communications import outbox, store
from app.modules.communications.models import CommunicationAuthorization
from app.modules.communications.policy import Conflict, envelope_digest
from app.modules.communications.router import command
from app.modules.communications.schemas import VersionCommand
from app.modules.ruolo.models import RuoloTributiReminderBatch, RuoloTributiReminderBatchItem

router = APIRouter()


def verify_trial(db, message):
    item = db.get(RuoloTributiReminderBatchItem, message.source_entity_id)
    if item is None or not re.fullmatch(PREFIX + r"[0-9]{8}", message.notice_number):
        raise Conflict("Il comando richiede un avviso di prova")
    batch = db.scalar(
        select(RuoloTributiReminderBatch.title).where(RuoloTributiReminderBatch.id == item.batch_id)
    )
    if (
        batch,
        item.years_json,
        item.payload_json.get("notice_number"),
        message.channel,
        message.sender,
    ) != (BATCH, [2021], message.notice_number, CHANNEL, SENDER):
        raise Conflict("Il comando richiede un facsimile 2021 della casella di prova")
    if not message.subject.startswith("[COLLAUDO GAIA]") or "collaudo" not in message.body.lower():
        raise Conflict("Conservare la dicitura di collaudo in oggetto e testo")


def queue_trial(db, identity, payload, actor_id):
    guard(db)
    message = store.message(db, identity, expected_version=payload.expected_version)
    verify_trial(db, message)
    if message.state in {"draft", "ready"}:
        parts = outbox.verify(db, message, actor_id)
        if len(parts) != 1:
            raise Conflict("Il comando di prova richiede il solo PDF del facsimile")
        if message.state == "draft":
            store.transition(db, message, "ready", actor_id=actor_id)
        message.active_key = message.notice_number
        db.add(
            CommunicationAuthorization(
                message_id=message.id,
                version=message.version,
                actor_id=actor_id,
                digest=envelope_digest(message, parts),
                checklist={"trial_dispatch": True},
            )
        )
        store.transition(db, message, "approved", actor_id=actor_id, mode="trial_dispatch")
        db.flush()
    return outbox.dispatch(db, identity, payload, actor_id)


@router.post("/communications/messages/{identity}/trial-dispatch", status_code=202)
def send_trial(
    identity: UUID,
    payload: VersionCommand,
    db: Annotated[Session, Depends(get_db)],
    actor: Annotated[ApplicationUser, Depends(require_section("ruolo.tributi.manage_status"))],
):
    job = command(db, lambda: queue_trial(db, identity, payload, actor.id))
    return {"id": job.id}
