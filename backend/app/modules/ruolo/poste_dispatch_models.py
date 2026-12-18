"""Posta Online outbox: GAIA prepares drafts, an operator presses INVIA on Poste.

Nothing here authorizes a shipment. GAIA never calls the Poste INVIA endpoint;
the archive reconciliation records what the operator actually sent.
"""

from datetime import UTC, datetime
from uuid import UUID, uuid4

from sqlalchemy import (
    JSON,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    LargeBinary,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    Uuid,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

# The Poste worker loads only this outbox: the table its items point to, and those it
# points to in turn, must be known here, or the first write fails for every item, the
# Ruolo reminders included.
from app.modules.communications import models as _communications  # noqa: F401 - registers tables
from app.modules.riordino import models as _riordino  # noqa: F401 - registers tables
from app.modules.ruolo import notice_register_models as _register  # noqa: F401 - registers tables
from app.modules.ruolo.scarichi import models as _scarichi  # noqa: F401 - registers tables


class PosteDispatchLot(Base):
    __tablename__ = "ruolo_poste_dispatch_lots"

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    title: Mapped[str] = mapped_column(String(200))
    status: Mapped[str] = mapped_column(String(24), default="open", index=True)
    postal_options: Mapped[dict] = mapped_column(JSON)
    portal_snapshot: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    credential_id: Mapped[int | None] = mapped_column(
        ForeignKey("posta_online_credentials.id", ondelete="RESTRICT"), index=True
    )
    poste_username: Mapped[str | None] = mapped_column(String(255))
    credential_label: Mapped[str | None] = mapped_column(String(120))
    created_by_username: Mapped[str | None] = mapped_column(String(255))
    created_by: Mapped[int] = mapped_column(ForeignKey("application_users.id", ondelete="RESTRICT"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class PosteDispatchItem(Base):
    __tablename__ = "ruolo_poste_dispatch_items"
    __table_args__ = (
        UniqueConstraint("active_key", name="uq_poste_dispatch_item_active_key"),
        UniqueConstraint("active_source_key", name="uq_poste_dispatch_item_active_source"),
        CheckConstraint(
            "(CASE WHEN batch_item_id IS NULL THEN 0 ELSE 1 END)"
            " + (CASE WHEN scarichi_notice_id IS NULL THEN 0 ELSE 1 END)"
            " + (CASE WHEN riordino_contact_id IS NULL THEN 0 ELSE 1 END) = 1",
            name="ck_poste_dispatch_item_one_source",
        ),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    lot_id: Mapped[UUID] = mapped_column(
        ForeignKey("ruolo_poste_dispatch_lots.id", ondelete="RESTRICT"), index=True
    )
    # Exactly one source: a Ruolo reminder batch item, a scarichi notice or a survey contact.
    batch_item_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("ruolo_tributi_reminder_batch_items.id", ondelete="RESTRICT"),
        index=True,
        nullable=True,
    )
    scarichi_notice_id: Mapped[UUID | None] = mapped_column(
        ForeignKey(
            "ruolo_scarichi_notices.id",
            ondelete="RESTRICT",
            name="fk_poste_dispatch_item_scarichi_notice",
        ),
        index=True,
        nullable=True,
    )
    riordino_contact_id: Mapped[UUID | None] = mapped_column(
        ForeignKey(
            "riordino_survey_contacts.id",
            ondelete="RESTRICT",
            name="fk_poste_dispatch_item_riordino_contact",
        ),
        index=True,
        nullable=True,
    )
    notice_number: Mapped[str] = mapped_column(String(40))
    shipment_name: Mapped[str] = mapped_column(String(40), index=True)
    # Cleared on cancellation so the same notice can be prepared again later.
    active_key: Mapped[str | None] = mapped_column(String(40), nullable=True)
    active_source_key: Mapped[str | None] = mapped_column(String(40), nullable=True)
    status: Mapped[str] = mapped_column(String(24), default="address_pending", index=True)
    recipient: Mapped[dict] = mapped_column(JSON)
    poste_address: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    address_review: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    artifact: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True, deferred=True)
    artifact_sha256: Mapped[str] = mapped_column(String(64))
    artifact_size: Mapped[int] = mapped_column(Integer)
    poste_draft_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    poste_status: Mapped[str | None] = mapped_column(String(80), nullable=True)
    price_amount: Mapped[float | None] = mapped_column(Numeric(12, 2), nullable=True)
    draft_created_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    upload_requested_by_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("application_users.id", ondelete="SET NULL")
    )
    upload_requested_by_username: Mapped[str | None] = mapped_column(String(255))
    upload_job_id: Mapped[int | None] = mapped_column(
        ForeignKey("posta_online_registered_mail_sync_jobs.id", ondelete="SET NULL")
    )
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    tracking_number: Mapped[str | None] = mapped_column(String(40), nullable=True)
    registered_mail_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("ruolo_tributi_registered_mails.id", ondelete="SET NULL"), nullable=True
    )
    error_detail: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class PosteDispatchEvent(Base):
    """Append-only trail of operator commands and portal observations."""

    __tablename__ = "ruolo_poste_dispatch_events"

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    lot_id: Mapped[UUID] = mapped_column(
        ForeignKey("ruolo_poste_dispatch_lots.id", ondelete="RESTRICT"), index=True
    )
    item_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("ruolo_poste_dispatch_items.id", ondelete="RESTRICT"), nullable=True, index=True
    )
    kind: Mapped[str] = mapped_column(String(40))
    from_status: Mapped[str | None] = mapped_column(String(24), nullable=True)
    to_status: Mapped[str | None] = mapped_column(String(24), nullable=True)
    actor_id: Mapped[int | None] = mapped_column(
        ForeignKey("application_users.id", ondelete="SET NULL"), nullable=True
    )
    actor_username: Mapped[str | None] = mapped_column(String(255))
    job_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    detail: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    # Python clock: events written in one transaction keep their order.
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), server_default=func.now()
    )
