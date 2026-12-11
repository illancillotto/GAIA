"""Avvisi created by hand in GAIA: yearly rates and the draft that becomes an avviso."""

from datetime import datetime
from decimal import Decimal
from uuid import UUID, uuid4

from sqlalchemy import (
    JSON,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    Uuid,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

ACTIVE_STATUSES = ("draft", "confirmed")
_ACTIVE_SQL = "status IN ('draft', 'confirmed')"


class RuoloNoticeRate(Base):
    """Yearly rates: 0648 and 0985 per square metre of taxable surface, 0668 per hectare."""

    __tablename__ = "ruolo_crea_avviso_rates"

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    anno_tributario: Mapped[int] = mapped_column(Integer, unique=True)
    aliquota_0648: Mapped[Decimal] = mapped_column(Numeric(12, 8))
    aliquota_0985: Mapped[Decimal | None] = mapped_column(Numeric(12, 8), nullable=True)
    costo_0668: Mapped[Decimal | None] = mapped_column(Numeric(10, 3), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_by: Mapped[int | None] = mapped_column(
        ForeignKey("application_users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class RuoloCreatedNotice(Base):
    """A hand-made avviso: draft until confirmed, then linked to the avviso and its document."""

    __tablename__ = "ruolo_crea_avviso_notices"
    __table_args__ = (
        CheckConstraint(
            "status IN ('draft', 'confirmed', 'discarded')", name="ck_crea_avviso_status"
        ),
        Index(
            "uq_crea_avviso_active_tax_year",
            "codice_fiscale",
            "anno_tributario",
            unique=True,
            postgresql_where=text(_ACTIVE_SQL),
            sqlite_where=text(_ACTIVE_SQL),
        ),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    anno_tributario: Mapped[int] = mapped_column(Integer, index=True)
    subject_id: Mapped[UUID] = mapped_column(
        ForeignKey("ana_subjects.id", ondelete="RESTRICT"), index=True
    )
    codice_fiscale: Mapped[str] = mapped_column(String(16), index=True)
    status: Mapped[str] = mapped_column(String(16), default="draft", index=True)
    input_json: Mapped[dict] = mapped_column(JSON)
    calculation_json: Mapped[dict] = mapped_column(JSON)
    totale: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    avviso_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("ruolo_avvisi.id", ondelete="SET NULL"), nullable=True, index=True
    )
    batch_item_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("ruolo_tributi_reminder_batch_items.id", ondelete="SET NULL"), nullable=True
    )
    notice_number: Mapped[str | None] = mapped_column(String(40), nullable=True)
    created_by: Mapped[int] = mapped_column(ForeignKey("application_users.id", ondelete="RESTRICT"))
    confirmed_by: Mapped[int | None] = mapped_column(
        ForeignKey("application_users.id", ondelete="RESTRICT"), nullable=True
    )
    confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
