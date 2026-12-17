"""Deletion concerns only the GAIA copy: 30 days in the trash, then for good."""

from datetime import timedelta

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from . import storage
from .models import PostaAttachment, PostaEvent, PostaMessage, now
from .settings import TRASH_DAYS


def discard(message: PostaMessage, actor_id: int, reason: str) -> None:
    message.deleted_at = now()
    message.deleted_by_id = actor_id
    message.delete_reason = reason
    message.purge_after = message.deleted_at + timedelta(days=TRASH_DAYS)


def restore(message: PostaMessage) -> None:
    message.deleted_at = message.deleted_by_id = None
    message.delete_reason = message.purge_after = None


def purge_expired(db: Session) -> int:
    """Remove content that spent its 30 days in the trash, keeping who deleted it and why."""
    due = (
        select(PostaMessage)
        .where(PostaMessage.purge_after <= now(), PostaMessage.purged_at.is_(None))
        .limit(500)
        .with_for_update()
    )
    messages = db.scalars(due).all()
    for message in messages:
        storage.remove(message.mailbox_id, message.sha256)
        db.execute(delete(PostaAttachment).where(PostaAttachment.message_id == message.id))
        for name in ("subject", "sender", "recipients", "copies", "body_text", "search_text"):
            setattr(message, name, "")
        message.message_id, message.related_id = "", None
        message.attachment_count, message.purged_at = 0, now()
        db.add(
            PostaEvent(action="cancellato", mailbox_id=message.mailbox_id, message_id=message.id)
        )
    db.commit()
    return len(messages)
