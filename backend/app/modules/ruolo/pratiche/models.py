"""Parametri versionati delle pratiche tributi e serie Euribor."""

from datetime import date, datetime
from decimal import Decimal
from uuid import UUID, uuid4

from sqlalchemy import (
    JSON,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    Uuid,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class RuoloPraticheParametri(Base):
    """Una versione dei parametri di calcolo, valida da `valido_dal` fino alla successiva.

    Le versioni non si modificano: una correzione è una nuova versione, così ogni
    pratica resta riproducibile con i parametri con cui è stata calcolata.
    """

    __tablename__ = "ruolo_pratiche_parametri"

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    valido_dal: Mapped[date] = mapped_column(Date, unique=True)
    config: Mapped[dict] = mapped_column(JSON)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by: Mapped[int | None] = mapped_column(
        ForeignKey("application_users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class RuoloEuribor(Base):
    """Un valore dell'Euribor (frazione: 0.02618 = 2,618%) per durata e giorno.

    Una sola tabella per tutte le durate: oggi le pratiche salvano la serie 3M.
    """

    __tablename__ = "ruolo_euribor"
    __table_args__ = (
        UniqueConstraint("durata", "data", name="uq_ruolo_euribor_durata_data"),
        CheckConstraint("durata IN ('3M', '6M')", name="ck_ruolo_euribor_durata"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    durata: Mapped[str] = mapped_column(String(2))
    data: Mapped[date] = mapped_column(Date)
    valore: Mapped[Decimal] = mapped_column(Numeric(9, 6))
    fonte: Mapped[str | None] = mapped_column(String(160), nullable=True)
    updated_by: Mapped[int | None] = mapped_column(
        ForeignKey("application_users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
