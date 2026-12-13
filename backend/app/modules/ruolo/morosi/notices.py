"""Avvisi inCASS con un residuo aperto. inCASS è l'unica fonte degli importi."""

from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.modules.ruolo.morosi.schemas import Excluded
from app.modules.ruolo.services.capacitas_role_codes import classify_capacitas_role_code
from app.modules.ruolo.services.incass_read_model import notice_amount
from app.modules.utenze.models import AnagraficaPaymentNotice

ZERO = Decimal("0.00")
_SETTLED = ("0", "0.00", "0,00")


def reference_key(number: str | None) -> str:
    """Le prime 14 cifre del numero inCASS: la quindicesima è di controllo e manca nel CNC."""
    return (number or "").strip()[:14]


@dataclass(frozen=True, slots=True)
class OpenNotice:
    id: UUID
    subject_id: UUID | None
    number: str
    display_name: str | None
    tax_code: str | None
    role_code: str
    role_label: str
    year: int | None
    status: str | None
    due_on: date | None
    charged: Decimal | None
    residual: Decimal | None
    installments: bool
    last_dispatch: str | None
    synced_at: datetime | None

    @property
    def key(self) -> str:
        return reference_key(self.number)

    def excluded(self, today: date) -> Excluded | None:
        """I ruoli speciali restano fuori dalla morosità finché non c'è una rettifica esplicita."""
        if self.residual is not None and self.residual < 0:
            return "credito"
        if self.year is None:
            return "ruolo_speciale"
        # Senza scadenza in inCASS l'avviso resta nel conto: nasconderlo sarebbe peggio.
        return "non_scaduto" if self.due_on is not None and self.due_on >= today else None


def open_notices(db: Session, subject_id: UUID | None = None) -> list[OpenNotice]:
    notice = AnagraficaPaymentNotice
    query = select(
        notice.id,
        notice.subject_id,
        notice.source_notice_id,
        notice.display_name,
        notice.codice_fiscale,
        notice.partita_iva,
        notice.anno,
        notice.stato_label,
        notice.data_scadenza,
        notice.importo_carico,
        notice.importo_residuo,
        notice.importo_rateizzato,
        notice.ultimo_invio,
        notice.synced_at,
    ).where(
        notice.source_system == "incass",
        or_(notice.importo_residuo.is_(None), notice.importo_residuo.not_in(_SETTLED)),
    )
    if subject_id is not None:
        query = query.where(notice.subject_id == subject_id)
    notices = [_notice(row) for row in db.execute(query)]
    return [item for item in notices if item.residual != ZERO]


def _notice(row) -> OpenNotice:
    role = classify_capacitas_role_code(row.anno)
    return OpenNotice(
        id=row.id,
        subject_id=row.subject_id,
        number=row.source_notice_id,
        display_name=row.display_name,
        tax_code=row.codice_fiscale or row.partita_iva,
        role_code=role.code,
        role_label=role.label,
        year=role.ordinary_year,
        status=row.stato_label,
        due_on=row.data_scadenza,
        charged=notice_amount(row.importo_carico),
        residual=notice_amount(row.importo_residuo),
        installments=bool(notice_amount(row.importo_rateizzato)),
        last_dispatch=row.ultimo_invio,
        synced_at=row.synced_at,
    )


def residual_sum(notices: Iterable[OpenNotice]) -> Decimal:
    return sum((item.residual for item in notices), ZERO)
