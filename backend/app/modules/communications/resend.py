"""Prepare one independently reviewed replacement for a definitively failed dispatch."""

from typing import Annotated
from uuid import UUID, uuid4

from pydantic import Field, StringConstraints
from sqlalchemy import exists, select

from . import eligibility_override, outbox, registry, store
from .models import (
    CommunicationAttachment,
    CommunicationAttempt,
    CommunicationEvent,
    CommunicationJob,
    CommunicationMessage,
    CommunicationReceipt,
)
from .policy import Conflict, account_fingerprint, sha256, verify_snapshots
from .schemas import VersionCommand


class ResendCommand(VersionCommand):
    reason: (
        Annotated[
            str, StringConstraints(strip_whitespace=True), Field(min_length=1, max_length=500)
        ]
        | None
    ) = None


def safe_failure(message_id):
    """Only explicit failures before submission may be prepared again."""
    return ~exists().where(
        CommunicationAttempt.message_id == message_id, CommunicationAttempt.state != "failed"
    ) & ~exists().where(CommunicationReceipt.message_id == message_id)


def prepare(db, identity, payload, actor_id):
    old = store.message(db, identity, expected_version=payload.expected_version)
    if old.eligibility_override is not None:
        eligibility_override.require_override_actor(db, actor_id)
    previous = db.scalar(
        select(CommunicationEvent).where(
            CommunicationEvent.aggregate_id == old.id, CommunicationEvent.kind == "resend_prepared"
        )
    )
    if previous:
        return store.message(db, UUID(previous.detail["message_id"]))
    job = db.scalar(
        select(CommunicationJob.id).where(
            CommunicationJob.message_id == old.id,
            CommunicationJob.kind == f"dispatch_{old.channel}",
            CommunicationJob.state == "failed",
            safe_failure(old.id),
        )
    )
    if old.state != "failed" or job is None:
        raise Conflict("Reinvio disponibile solo per una spedizione fallita con esito certo")
    new = _replacement(db, old, payload, actor_id)
    old.active_key = None
    store.event(db, old.id, "resend_prepared", actor_id=actor_id, message_id=str(new.id))
    store.event(db, new.id, "resend_of", actor_id=actor_id, message_id=str(old.id))
    db.flush()
    return new


def _replacement(db, old, payload, actor_id):
    account = registry.route_account(db, old.channel, actor_id, old.account_id)
    source, document, content, fingerprint = eligibility_override.verify_source(db, old, actor_id)
    if fingerprint != old.source_digest or document.id != old.document_id:
        raise Conflict("Dati dell'avviso cambiati: ricomporre dal documento aggiornato")
    parts = store.attachments(db, old.id)
    verify_snapshots(parts, sha256(content), account.max_bytes, old.body)
    override = old.eligibility_override
    if override is not None:
        if not payload.reason:
            raise Conflict("Indicare il motivo della nuova deroga")
        override = {**override, "reason": payload.reason}
    fields = (
        "source_module",
        "source_entity_id",
        "document_id",
        "notice_number",
        "channel",
        "recipient",
        "subject",
        "body",
        "purpose",
        "template_id",
        "source_digest",
    )
    new = CommunicationMessage(
        **{key: getattr(old, key) for key in fields},
        id=uuid4(),
        account_id=account.id,
        account_digest=account_fingerprint(account),
        sender=account.sender,
        created_by=actor_id,
        version=1,
        state="draft",
        eligibility_override=override,
    )
    outbox._save_draft(db, new, outbox.primary_attachment(db, new, source, content, parts[0].pages))
    for part in parts[1:]:
        db.add(
            CommunicationAttachment(
                message_id=new.id,
                primary_document=False,
                filename=part.filename,
                mime_type=part.mime_type,
                size=part.size,
                sha256=part.sha256,
                content=part.content,
                pages=part.pages,
            )
        )
    return new
