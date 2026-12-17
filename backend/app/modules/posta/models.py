"""Mailboxes, archived messages and their audit trail. Originals live on disk."""

from datetime import UTC, datetime
from uuid import UUID, uuid4

from sqlalchemy import (
    JSON,
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    LargeBinary,
    String,
    Text,
    UniqueConstraint,
    Uuid,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


def now() -> datetime:
    return datetime.now(UTC)


class PostaMailbox(Base):
    __tablename__ = "posta_mailboxes"
    __table_args__ = (
        CheckConstraint("kind IN ('pec','email')", name="ck_posta_mailbox_kind"),
        CheckConstraint(
            "state IN ('misura','da_confermare','attiva','pausa','bloccata')",
            name="ck_posta_mailbox_state",
        ),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    name: Mapped[str] = mapped_column(String(120))
    address: Mapped[str] = mapped_column(String(254), unique=True)
    kind: Mapped[str] = mapped_column(String(10))
    imap_host: Mapped[str] = mapped_column(String(253))
    username: Mapped[str] = mapped_column(String(254))
    password_encrypted: Mapped[bytes] = mapped_column(LargeBinary)
    state: Mapped[str] = mapped_column(String(20), default="misura")
    measured_messages: Mapped[int | None] = mapped_column(Integer)
    measured_bytes: Mapped[int | None] = mapped_column(BigInteger)
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    backfill_done: Mapped[bool] = mapped_column(Boolean, default=False)
    next_check_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    last_sync_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_error: Mapped[str | None] = mapped_column(String(300))
    login_failures: Mapped[int] = mapped_column(Integer, default=0)
    created_by_id: Mapped[int | None] = mapped_column(
        ForeignKey("application_users.id", ondelete="SET NULL")
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class PostaFolder(Base):
    """Two cursors: new mail grows above `high_uid`, history is read downwards from `low_uid`."""

    __tablename__ = "posta_folders"
    __table_args__ = (UniqueConstraint("mailbox_id", "wire_name", name="uq_posta_folder"),)

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    mailbox_id: Mapped[UUID] = mapped_column(ForeignKey("posta_mailboxes.id"))
    wire_name: Mapped[str] = mapped_column(String(500))
    label: Mapped[str] = mapped_column(String(300))
    sent: Mapped[bool] = mapped_column(Boolean, default=False)
    uidvalidity: Mapped[str | None] = mapped_column(String(40))
    high_uid: Mapped[int] = mapped_column(BigInteger, default=0)
    low_uid: Mapped[int] = mapped_column(BigInteger, default=1)


class PostaSkipped(Base):
    """A message the server has and GAIA could not copy: never hidden from administrators."""

    __tablename__ = "posta_skipped"
    __table_args__ = (UniqueConstraint("folder_id", "uidvalidity", "uid", name="uq_posta_skipped"),)

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    mailbox_id: Mapped[UUID] = mapped_column(ForeignKey("posta_mailboxes.id"), index=True)
    folder_id: Mapped[UUID] = mapped_column(ForeignKey("posta_folders.id"))
    uidvalidity: Mapped[str] = mapped_column(String(40))
    uid: Mapped[int] = mapped_column(BigInteger)
    reason: Mapped[str] = mapped_column(String(200))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class PostaMessage(Base):
    """After the purge only mailbox, hash and deletion data remain, so it is never re-downloaded."""

    __tablename__ = "posta_messages"
    __table_args__ = (
        UniqueConstraint("mailbox_id", "sha256", name="uq_posta_message_content"),
        CheckConstraint("direction IN ('in','out')", name="ck_posta_message_direction"),
        CheckConstraint(
            "(deleted_at IS NULL) = (purge_after IS NULL)", name="ck_posta_message_trash"
        ),
        Index("ix_posta_messages_list", "mailbox_id", "sent_at"),
        Index("ix_posta_messages_related", "mailbox_id", "related_id"),
        Index(
            "ix_posta_messages_search",
            "search_text",
            postgresql_using="gin",
            postgresql_ops={"search_text": "gin_trgm_ops"},
        ),
        Index(
            "ix_posta_messages_purge",
            "purge_after",
            postgresql_where=text("purge_after IS NOT NULL AND purged_at IS NULL"),
        ),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    mailbox_id: Mapped[UUID] = mapped_column(ForeignKey("posta_mailboxes.id"))
    folder_label: Mapped[str] = mapped_column(String(300), default="")
    sha256: Mapped[str] = mapped_column(String(64))
    size: Mapped[int] = mapped_column(BigInteger)
    direction: Mapped[str] = mapped_column(String(3))
    kind: Mapped[str] = mapped_column(String(12))
    receipt_type: Mapped[str | None] = mapped_column(String(40))
    message_id: Mapped[str] = mapped_column(String(500), default="")
    related_id: Mapped[str | None] = mapped_column(String(500))
    subject: Mapped[str] = mapped_column(Text, default="")
    sender: Mapped[str] = mapped_column(Text, default="")
    recipients: Mapped[str] = mapped_column(Text, default="")
    copies: Mapped[str] = mapped_column(Text, default="")
    body_text: Mapped[str] = mapped_column(Text, default="")
    attachment_count: Mapped[int] = mapped_column(Integer, default=0)
    readable: Mapped[bool] = mapped_column(Boolean, default=True)
    search_text: Mapped[str] = mapped_column(Text, default="", deferred=True)
    sent_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    archived_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    deleted_by_id: Mapped[int | None] = mapped_column(
        ForeignKey("application_users.id", ondelete="SET NULL")
    )
    delete_reason: Mapped[str | None] = mapped_column(String(500))
    purge_after: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    purged_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class PostaAttachment(Base):
    __tablename__ = "posta_attachments"
    __table_args__ = (UniqueConstraint("message_id", "position", name="uq_posta_attachment"),)

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    message_id: Mapped[UUID] = mapped_column(ForeignKey("posta_messages.id"))
    position: Mapped[int] = mapped_column(Integer)
    filename: Mapped[str] = mapped_column(Text)
    content_type: Mapped[str] = mapped_column(String(200))
    size: Mapped[int] = mapped_column(BigInteger)
    text_content: Mapped[str] = mapped_column(Text, default="", deferred=True)


class PostaAccess(Base):
    __tablename__ = "posta_access"

    mailbox_id: Mapped[UUID] = mapped_column(ForeignKey("posta_mailboxes.id"), primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("application_users.id", ondelete="CASCADE"), primary_key=True
    )
    can_delete: Mapped[bool] = mapped_column(Boolean, default=False)


class PostaEvent(Base):
    """Who did what. `actor_id` is empty for the worker."""

    __tablename__ = "posta_events"

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    actor_id: Mapped[int | None] = mapped_column(
        ForeignKey("application_users.id", ondelete="SET NULL")
    )
    actor_name: Mapped[str] = mapped_column(String(255), default="GAIA")
    action: Mapped[str] = mapped_column(String(40))
    mailbox_id: Mapped[UUID | None] = mapped_column(ForeignKey("posta_mailboxes.id"))
    message_id: Mapped[UUID | None] = mapped_column(ForeignKey("posta_messages.id"), index=True)
    detail: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


TABLES = (
    PostaMailbox,
    PostaFolder,
    PostaSkipped,
    PostaMessage,
    PostaAttachment,
    PostaAccess,
    PostaEvent,
)
