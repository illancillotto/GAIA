"""One financial notice, with distinct source positions and recipient copies."""

from decimal import Decimal
from uuid import UUID, uuid4

from sqlalchemy import JSON, ForeignKey, Numeric, String, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class CumulativeNotice(Base):
    __tablename__ = "ruolo_cumulative_notices"

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    number_id: Mapped[UUID] = mapped_column(
        ForeignKey("ruolo_tributi_notice_numbers.id", ondelete="RESTRICT"), unique=True
    )
    number: Mapped[str] = mapped_column(String(15), unique=True)
    payment_code: Mapped[str] = mapped_column(String(18), unique=True)
    total: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    fee: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    actor_id: Mapped[int] = mapped_column(ForeignKey("application_users.id"))
    draft: Mapped[dict] = mapped_column(JSON)
    status: Mapped[str] = mapped_column(String(16))
    payment_reference: Mapped[str | None] = mapped_column(String(160), unique=True)


class CumulativePosition(Base):
    __tablename__ = "ruolo_cumulative_positions"

    avviso_id: Mapped[UUID] = mapped_column(ForeignKey("ruolo_avvisi.id"), primary_key=True)
    notice_id: Mapped[UUID] = mapped_column(ForeignKey("ruolo_cumulative_notices.id"), index=True)
    source_id: Mapped[UUID | None] = mapped_column(ForeignKey("ruolo_tributi_reminder_batch_items.id"))
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    payment_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("ruolo_tributi_payments.id"), unique=True
    )


class CumulativeRecipient(Base):
    __tablename__ = "ruolo_cumulative_recipients"
    __table_args__ = (UniqueConstraint("notice_id", "subject_id"),)

    item_id: Mapped[UUID] = mapped_column(
        ForeignKey("ruolo_tributi_reminder_batch_items.id"), primary_key=True
    )
    notice_id: Mapped[UUID] = mapped_column(ForeignKey("ruolo_cumulative_notices.id"), index=True)
    subject_id: Mapped[UUID] = mapped_column(ForeignKey("ana_subjects.id"))


class CumulativeQualification(Base):
    __tablename__ = "ruolo_cumulative_qualifications"

    item_id: Mapped[UUID] = mapped_column(
        ForeignKey("ruolo_cumulative_recipients.item_id"), primary_key=True
    )
    avviso_id: Mapped[UUID] = mapped_column(
        ForeignKey("ruolo_cumulative_positions.avviso_id"), primary_key=True
    )
    original_id: Mapped[UUID] = mapped_column(ForeignKey("ana_subjects.id"))
    role: Mapped[str] = mapped_column(String(16))
