"""Cartelle AdER: le estrazioni della consultazione ruoli dell'area enti.

Ogni estrazione è una fotografia completa: una riga resta finché compare
nell'ultimo import del suo tipo. Del contribuente si tiene solo il codice
fiscale; nome e indirizzo restano nell'anagrafica GAIA.
"""

from datetime import date, datetime
from decimal import Decimal
from uuid import UUID, uuid4

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    String,
    UniqueConstraint,
    Uuid,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

TIPI_FILE = ("articoli", "cartelle")


def _importo() -> Mapped[Decimal]:
    return mapped_column(Numeric(14, 2), default=Decimal("0"))


def _ultimo_import() -> Mapped[UUID]:
    return mapped_column(ForeignKey("ruolo_ader_import.id", ondelete="RESTRICT"), index=True)


class RuoloAderImport(Base):
    """Un file AdER caricato, con i conteggi dell'esito."""

    __tablename__ = "ruolo_ader_import"
    __table_args__ = (
        CheckConstraint("tipo IN ('articoli', 'cartelle')", name="ck_ruolo_ader_import_tipo"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    tipo: Mapped[str] = mapped_column(String(16), index=True)
    nome_file: Mapped[str] = mapped_column(String(255))
    sha256: Mapped[str] = mapped_column(String(64))
    righe: Mapped[int] = mapped_column(Integer)
    scartate: Mapped[int] = mapped_column(Integer)
    nuove: Mapped[int] = mapped_column(Integer)
    sparite: Mapped[int] = mapped_column(Integer)
    agganciate: Mapped[int] = mapped_column(Integer)
    created_by: Mapped[int | None] = mapped_column(
        ForeignKey("application_users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class RuoloAderArticolo(Base):
    """Un tributo dentro una partita di ruolo affidata ad AdER.

    `avviso_id` collega la partita all'avviso consortile quando le ultime 14 cifre
    dell'ID partita ente coincidono con il CNC dello stesso anno tributo.
    """

    __tablename__ = "ruolo_ader_articoli"
    __table_args__ = (
        UniqueConstraint(
            "anno_ruolo",
            "numero_ruolo",
            "id_partita_ente",
            "progressivo_tributo",
            name="uq_ruolo_ader_articoli_chiave",
        ),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    anno_ruolo: Mapped[int] = mapped_column(Integer)
    numero_ruolo: Mapped[int] = mapped_column(Integer)
    id_partita_ente: Mapped[str] = mapped_column(String(100))
    progressivo_tributo: Mapped[int] = mapped_column(Integer)
    cartella: Mapped[str] = mapped_column(String(20), index=True)
    codice_fiscale: Mapped[str] = mapped_column(String(16), index=True)
    codice_tributo: Mapped[str] = mapped_column(String(4))
    anno_tributo: Mapped[int | None] = mapped_column(Integer, nullable=True)
    tipo_imposta: Mapped[str | None] = mapped_column(String(1), nullable=True)
    carico: Mapped[Decimal] = _importo()
    discarico: Mapped[Decimal] = _importo()
    sgravato: Mapped[Decimal] = _importo()
    riscosso: Mapped[Decimal] = _importo()
    rimborso: Mapped[Decimal] = _importo()
    mora: Mapped[Decimal] = _importo()
    rendicontato: Mapped[Decimal] = _importo()
    residuo: Mapped[Decimal] = _importo()
    diminuzione_da_norma: Mapped[Decimal] = _importo()
    sospeso: Mapped[bool] = mapped_column(default=False)
    provvedimento_agevolazione: Mapped[str | None] = mapped_column(String(16), nullable=True)
    agevolazione_da_coobbligato: Mapped[bool] = mapped_column(default=False)
    stato_agevolazione: Mapped[str | None] = mapped_column(String(1), nullable=True)
    flag_tributo_agevolazione: Mapped[str | None] = mapped_column(String(1), nullable=True)
    avviso_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("ruolo_avvisi.id", ondelete="SET NULL"), nullable=True, index=True
    )
    ultimo_import_id: Mapped[UUID] = _ultimo_import()


class RuoloAderCartella(Base):
    """I dati della cartella che gli articoli non hanno: notifica, minuta e ambito.

    Gli importi e le agevolazioni si ricavano dagli articoli: le righe del file
    cartelle non portano l'ID partita e non si possono attribuire a una partita.
    """

    __tablename__ = "ruolo_ader_cartelle"
    __table_args__ = (
        UniqueConstraint(
            "anno_ruolo", "numero_ruolo", "cartella", name="uq_ruolo_ader_cartelle_chiave"
        ),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    anno_ruolo: Mapped[int] = mapped_column(Integer)
    numero_ruolo: Mapped[int] = mapped_column(Integer)
    cartella: Mapped[str] = mapped_column(String(20), index=True)
    codice_fiscale: Mapped[str] = mapped_column(String(16), index=True)
    data_notifica: Mapped[date | None] = mapped_column(Date, nullable=True)
    data_minuta: Mapped[date | None] = mapped_column(Date, nullable=True)
    numero_minuta: Mapped[int | None] = mapped_column(Integer, nullable=True)
    ambito: Mapped[str | None] = mapped_column(String(3), nullable=True)
    ultimo_import_id: Mapped[UUID] = _ultimo_import()
