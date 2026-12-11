"""Pratiche tributi: parametri versionati, serie Euribor 3M, pratiche e loro storico."""

from datetime import date, datetime
from decimal import Decimal
from uuid import UUID, uuid4

from sqlalchemy import (
    JSON,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
    Uuid,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


def _utente():
    return mapped_column(ForeignKey("application_users.id", ondelete="SET NULL"), nullable=True)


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


class RuoloPratica(Base):
    """Una pratica di calcolo del dovuto: input, risultato congelato e stato.

    Il risultato salvato è quello mostrato all'operatore; la conferma lo blocca.
    Le pratiche importate dall'app conservano i totali salvati là (`origine`).
    """

    __tablename__ = "ruolo_pratiche"
    __table_args__ = (
        CheckConstraint("stato IN ('bozza', 'confermata', 'annullata')", name="ck_pratiche_stato"),
        CheckConstraint("origine IN ('gaia', 'registro_app')", name="ck_pratiche_origine"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    codice_fiscale: Mapped[str] = mapped_column(String(16), index=True)
    intestatario: Mapped[str] = mapped_column(String(200))
    subject_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("ana_subjects.id", ondelete="SET NULL"), nullable=True, index=True
    )
    stato: Mapped[str] = mapped_column(String(16), index=True)
    origine: Mapped[str] = mapped_column(String(16))
    legacy_id: Mapped[str | None] = mapped_column(String(80), unique=True, nullable=True)
    data_calcolo: Mapped[date] = mapped_column(Date)
    metodo_interessi: Mapped[str] = mapped_column(String(24))
    input_json: Mapped[dict] = mapped_column(JSON)
    risultato_json: Mapped[dict] = mapped_column(JSON)
    totale: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    n_rate: Mapped[int] = mapped_column(Integer)
    totale_rateizzato: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)
    parametri_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("ruolo_pratiche_parametri.id", ondelete="RESTRICT"), nullable=True
    )
    versione: Mapped[int] = mapped_column(Integer)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    motivo_annullamento: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by: Mapped[int | None] = _utente()
    updated_by: Mapped[int | None] = _utente()
    confermata_by: Mapped[int | None] = _utente()
    confermata_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    annullata_by: Mapped[int | None] = _utente()
    annullata_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class RuoloPraticaEvento(Base):
    """Storico della pratica: creazione, modifiche, conferma, annullamento, import.

    `versione` è la versione della pratica prodotta dall'evento e ne dà l'ordine.
    """

    __tablename__ = "ruolo_pratiche_eventi"

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    pratica_id: Mapped[UUID] = mapped_column(
        ForeignKey("ruolo_pratiche.id", ondelete="CASCADE"), index=True
    )
    tipo: Mapped[str] = mapped_column(String(20))
    versione: Mapped[int] = mapped_column(Integer)
    utente_id: Mapped[int | None] = _utente()
    dettaglio: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
