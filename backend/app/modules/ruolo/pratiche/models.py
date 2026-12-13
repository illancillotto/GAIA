"""Pratiche tributi: parametri versionati, serie Euribor, pratiche, righe e storico."""

from datetime import date, datetime
from decimal import Decimal
from uuid import UUID, uuid4

from sqlalchemy import (
    JSON,
    Boolean,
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
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.modules.utenze.models import AnagraficaPaymentNotice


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


class RuoloPratica(Base):
    """Una pratica di calcolo del dovuto: opzioni, risultato congelato e stato.

    Contribuente e avvisi non si copiano: si collegano ad anagrafica e inCASS.
    `input_json` contiene solo le opzioni del calcolo, `istanza_json` ciò che il
    richiedente ha dichiarato. `atto_json` è la fotografia presa alla conferma
    (intestatario e richiedente come nell'atto firmato) e non segue l'anagrafica.
    Le pratiche importate dall'app conservano i totali salvati là (`origine`).
    """

    __tablename__ = "ruolo_pratiche"
    __table_args__ = (
        CheckConstraint("stato IN ('bozza', 'confermata', 'annullata')", name="ck_pratiche_stato"),
        CheckConstraint("origine IN ('gaia', 'registro_app')", name="ck_pratiche_origine"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    subject_id: Mapped[UUID] = mapped_column(
        ForeignKey("ana_subjects.id", ondelete="RESTRICT"), index=True
    )
    stato: Mapped[str] = mapped_column(String(16), index=True)
    origine: Mapped[str] = mapped_column(String(16))
    legacy_id: Mapped[str | None] = mapped_column(String(80), unique=True, nullable=True)
    data_calcolo: Mapped[date] = mapped_column(Date)
    metodo_interessi: Mapped[str] = mapped_column(String(24))
    input_json: Mapped[dict] = mapped_column(JSON)
    istanza_json: Mapped[dict | None] = mapped_column(JSON(none_as_null=True), nullable=True)
    atto_json: Mapped[dict | None] = mapped_column(JSON(none_as_null=True), nullable=True)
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
    righe: Mapped[list["RuoloPraticaRiga"]] = relationship(
        order_by="RuoloPraticaRiga.posizione", cascade="all, delete-orphan"
    )


class RuoloPraticaRiga(Base):
    """Una riga della pratica: l'avviso inCASS a cui si riferisce e come si calcola.

    `importi` è la fotografia di quanto usato nel calcolo. Se l'operatore li ha
    indicati a mano, `importi_gaia` conserva i valori letti da GAIA e `motivo`
    spiega la differenza. Senza avviso restano le righe AdE-R e, solo per le
    pratiche importate, gli avvisi che GAIA non ha: `riferimento` ne tiene il numero.
    """

    __tablename__ = "ruolo_pratiche_righe"
    __table_args__ = (
        UniqueConstraint("pratica_id", "posizione", name="uq_pratiche_righe_posizione"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    pratica_id: Mapped[UUID] = mapped_column(
        ForeignKey("ruolo_pratiche.id", ondelete="CASCADE"), index=True
    )
    posizione: Mapped[int] = mapped_column(Integer)
    avviso_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("ana_payment_notices.id", ondelete="RESTRICT"), nullable=True, index=True
    )
    riferimento: Mapped[str | None] = mapped_column(String(80), nullable=True)
    ruolo: Mapped[str] = mapped_column(String(10))
    tipo: Mapped[str] = mapped_column(String(12))
    opzioni: Mapped[dict] = mapped_column(JSON)
    importi: Mapped[dict] = mapped_column(JSON)
    importi_manuali: Mapped[bool] = mapped_column(Boolean)
    importi_gaia: Mapped[dict | None] = mapped_column(JSON(none_as_null=True), nullable=True)
    motivo: Mapped[str | None] = mapped_column(Text, nullable=True)
    avviso: Mapped[AnagraficaPaymentNotice | None] = relationship()

    @property
    def numero_avviso(self) -> str | None:
        return self.avviso.source_notice_id if self.avviso else self.riferimento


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
