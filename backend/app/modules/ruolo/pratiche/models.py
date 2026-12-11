"""Parametri versionati e serie Euribor 3M delle pratiche tributi."""

from datetime import date, datetime
from decimal import Decimal
from uuid import UUID, uuid4

from sqlalchemy import JSON, Date, DateTime, ForeignKey, Numeric, String, Text, Uuid, func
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


class RuoloPraticheEuribor3m(Base):
    """Un valore dell'Euribor 3 mesi (frazione: 0.02618 = 2,618%)."""

    __tablename__ = "ruolo_pratiche_euribor_3m"

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    data: Mapped[date] = mapped_column(Date, unique=True)
    valore: Mapped[Decimal] = mapped_column(Numeric(9, 6))
    fonte: Mapped[str | None] = mapped_column(String(160), nullable=True)
    updated_by: Mapped[int | None] = mapped_column(
        ForeignKey("application_users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
