"""Tabelle della verifica territoriale: una verifica per particella e il suo storico."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal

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
    UniqueConstraint,
    Uuid,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

STATI = ("da_verificare", "in_lavorazione", "verificata", "attesa_documenti", "non_verificabile")
MOTIVAZIONI = (
    "non_rilevata_ruolo",
    "intestatario_da_verificare",
    "possibile_errore_catastale",
    "possibile_mancato_assoggettamento",
    "verifica_avviso",
    "verifica_pagamento",
    "necessaria_visura",
    "altra_anomalia",
)

CERTEZZE = ("visura", "probabile")


def _in_clause(column: str, values: tuple[str, ...]) -> str:
    return f"{column} IN ({', '.join(repr(value) for value in values)})"


class CatVerificaTerritoriale(Base):
    """Stato operativo della verifica di una particella; `version` regola i salvataggi concorrenti."""

    __tablename__ = "cat_verifiche_territoriali"
    __table_args__ = (
        CheckConstraint(_in_clause("stato", STATI), name="ck_cat_verifica_stato"),
        CheckConstraint(
            f"motivazione IS NULL OR {_in_clause('motivazione', MOTIVAZIONI)}",
            name="ck_cat_verifica_motivazione",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    particella_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("cat_particelle.id", ondelete="RESTRICT"), unique=True, nullable=False
    )
    stato: Mapped[str] = mapped_column(String(20), nullable=False, index=True)
    motivazione: Mapped[str | None] = mapped_column(String(40), nullable=True)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    anno_riferimento: Mapped[int] = mapped_column(Integer, nullable=False)
    assegnataria_id: Mapped[int | None] = mapped_column(
        ForeignKey("application_users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    data_verifica: Mapped[date | None] = mapped_column(Date, nullable=True)
    prossima_attivita: Mapped[str | None] = mapped_column(String(300), nullable=True)
    prossima_attivita_entro: Mapped[date | None] = mapped_column(Date, nullable=True)
    documento_ids: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    pratica_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("ruolo_parcel_control_cases.id", ondelete="SET NULL"), nullable=True, index=True
    )
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    aperta_da: Mapped[int | None] = mapped_column(
        ForeignKey("application_users.id", ondelete="SET NULL"), nullable=True
    )
    aperta_il: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    aggiornata_da: Mapped[int | None] = mapped_column(
        ForeignKey("application_users.id", ondelete="SET NULL"), nullable=True
    )
    aggiornata_il: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False, index=True
    )

    __mapper_args__ = {"version_id_col": version}


class CatVerificaTerritorialeEvento(Base):
    """Una riga per ogni salvataggio: chi, quando, cosa è cambiato e lo stato risultante."""

    __tablename__ = "cat_verifiche_territoriali_eventi"
    __table_args__ = (
        UniqueConstraint("verifica_id", "version", name="uq_cat_verifica_evento_version"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    verifica_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("cat_verifiche_territoriali.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    version: Mapped[int] = mapped_column(Integer, nullable=False)
    azione: Mapped[str] = mapped_column(String(30), nullable=False)
    autore_id: Mapped[int | None] = mapped_column(
        ForeignKey("application_users.id", ondelete="SET NULL"), nullable=True
    )
    modifiche: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    fotografia: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    creato_il: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class CatAccorpamento(Base):
    """Particella soppressa e particella AdE in cui è confluita; riscritta a ogni ricalcolo."""

    __tablename__ = "cat_accorpamenti"
    __table_args__ = (
        CheckConstraint(_in_clause("certezza", CERTEZZE), name="ck_cat_accorpamento_certezza"),
        CheckConstraint("particella_id <> assorbente_id", name="ck_cat_accorpamento_diverse"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    particella_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("cat_particelle.id", ondelete="CASCADE"), unique=True, nullable=False
    )
    assorbente_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("cat_particelle.id", ondelete="CASCADE"), nullable=False, index=True
    )
    certezza: Mapped[str] = mapped_column(String(20), nullable=False)
    soppressa_dal: Mapped[date | None] = mapped_column(Date, nullable=True)
    documento_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("catasto_documents.id", ondelete="SET NULL"), nullable=True
    )
    # Parte della vecchia particella finita nell'assorbente: 1 quando vi è contenuta per intero.
    quota: Mapped[Decimal] = mapped_column(Numeric(5, 4), nullable=False)
    superficie_mq: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    superficie_assorbente_mq: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    calcolato_il: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
