"""Who sees what: super administrators everything, the others only their mailboxes."""

from typing import Annotated
from uuid import UUID

from fastapi import Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import require_active_user, require_module
from app.core.database import get_db
from app.models.application_user import ApplicationUser

from .models import PostaAccess, PostaEvent, PostaMailbox, PostaMessage


class Viewer:
    """The current person with the mailboxes they may read."""

    def __init__(self, db: Session, user: ApplicationUser):
        self.db, self.user = db, user
        self.admin = user.is_super_admin
        rows = db.execute(
            select(PostaAccess.mailbox_id, PostaAccess.can_delete).where(
                PostaAccess.user_id == user.id
            )
        )
        self.grants = {identity: can_delete for identity, can_delete in rows}

    def mailbox_ids(self) -> list[UUID]:
        if self.admin:
            return list(self.db.scalars(select(PostaMailbox.id)))
        return list(self.grants)

    def can_delete(self, mailbox_id: UUID) -> bool:
        return self.admin or self.grants.get(mailbox_id, False)

    def message(self, identity: UUID) -> PostaMessage:
        """404 also when it exists in a mailbox this person cannot see."""
        message = self.db.get(PostaMessage, identity)
        visible = message is not None and message.purged_at is None
        if visible and message.deleted_at is not None:
            visible = self.can_delete(message.mailbox_id)
        if not visible or not (self.admin or message.mailbox_id in self.grants):
            raise HTTPException(404, "Messaggio non trovato")
        return message

    def record(self, action: str, *, mailbox_id=None, message_id=None, **detail) -> None:
        self.db.add(
            PostaEvent(
                actor_id=self.user.id,
                actor_name=self.user.full_name or self.user.username,
                action=action,
                mailbox_id=mailbox_id,
                message_id=message_id,
                detail=detail,
            )
        )


def get_viewer(
    db: Annotated[Session, Depends(get_db)],
    user: Annotated[ApplicationUser, Depends(require_module("posta"))],
) -> Viewer:
    return Viewer(db, user)


def require_super_admin(
    user: Annotated[ApplicationUser, Depends(require_active_user)],
) -> None:
    if not user.is_super_admin:
        raise HTTPException(403, "Operazione riservata ai super admin")
