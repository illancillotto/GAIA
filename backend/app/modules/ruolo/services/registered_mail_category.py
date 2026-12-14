"""Classify registered mails that are not tax reminders, such as Riordino fondiario mailings.

A classified mail leaves the anomaly queue, is skipped by the automatic matcher on
re-import and cannot be associated to avvisi until the category is removed. A
recipient added by a re-import inherits the category when every mail already
stored for its shipment carries it.
"""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Literal

from sqlalchemy import ColumnElement, String, and_, cast, func, or_, select, true
from sqlalchemy.orm import Session

from app.modules.riordino.models.registered_mail_link import RiordinoRegisteredMailLink
from app.modules.ruolo.enums import RuoloTributiRegisteredMailMatchStatus
from app.modules.ruolo.models import RuoloTributiRegisteredMail
from app.modules.ruolo.notice_register_models import NoticeAttempt, active_attempt
from app.modules.ruolo.services import registered_mail_archive as archive
from app.modules.ruolo.services.registered_mail_association import associated_avviso_ids

RIORDINO_CATEGORY = "riordino_fondiario"
CATEGORIES = frozenset({RIORDINO_CATEGORY})
SUMMARY_CATEGORIES = {
    "riordino": RIORDINO_CATEGORY,
    "atti_2023": archive.ATTI_CATEGORY,
    "archivio_cartoline": archive.CARTOLINE_CATEGORY,
}
MAX_MAILS = 5000
MATCHED = RuoloTributiRegisteredMailMatchStatus.MATCHED.value


class CategoryConflict(ValueError):
    """Some mails cannot change category; nothing is written."""

    def __init__(self, message: str, conflicts: dict[str, str]):
        super().__init__(message)
        self.conflicts = conflicts


def is_riordino(mail: RuoloTributiRegisteredMail | None) -> bool:
    return mail is not None and mail.category == RIORDINO_CATEGORY


def association_block(mail: RuoloTributiRegisteredMail) -> str | None:
    """Why a mail cannot be associated to avvisi or to the register; None when it can."""
    if archive.is_archive(mail):
        return "Raccomandata d'archivio: non si associa ad avvisi né al registro"
    if is_riordino(mail):
        return "Raccomandata classificata come Riordino fondiario: togliere prima la categoria"
    return None


def search_filter(q: str) -> ColumnElement:
    """Free text on the list; archive rows are also searched on act, tax code and files."""
    mail = RuoloTributiRegisteredMail
    term = f"%{q.strip()}%"
    columns = (
        mail.source_shipment_id,
        mail.tracking_number,
        mail.recipient_name,
        mail.recipient_address,
        mail.shipment_name,
    )
    archived = and_(
        mail.source_system.in_(archive.SOURCES), cast(mail.raw_payload_json, String).ilike(term)
    )
    return or_(*(func.coalesce(column, "").ilike(term) for column in columns), archived)


def keeps_associations(existing: RuoloTributiRegisteredMail | None, preserve: bool) -> bool:
    """Re-imports never re-run the matcher on a classified mail."""
    return preserve or is_riordino(existing)


def inherited_category(siblings: list[RuoloTributiRegisteredMail]) -> str | None:
    """Category shared by all the mails already stored for one shipment."""
    if siblings and all(is_riordino(mail) for mail in siblings):
        return RIORDINO_CATEGORY
    return None


def inherit(mail: RuoloTributiRegisteredMail, category: str | None, shipment_id: str) -> None:
    if category is None:
        return
    mail.category = category
    mail.category_reason = f"Ereditata dalle raccomandate della spedizione {shipment_id}"
    mail.category_updated_by = None
    mail.category_updated_at = datetime.now(UTC)


@dataclass(frozen=True)
class RegisteredMailScope:
    """List filters on category; usable as a FastAPI query dependency."""

    anomalies_only: bool = False
    category: Literal["tributi", "riordino_fondiario", "atti_2023", "archivio_cartoline"] | None = None


def scope_filter(scope: RegisteredMailScope | None) -> ColumnElement:
    """Explicit category wins; the anomaly queue only shows unmatched tax mailings."""
    scope = scope or RegisteredMailScope()
    column = RuoloTributiRegisteredMail.category
    if scope.anomalies_only:
        unmatched = RuoloTributiRegisteredMail.match_status != MATCHED
        category = column.is_(None) if scope.category is None else _category_filter(scope.category)
        return and_(unmatched, category)
    return true() if scope.category is None else _category_filter(scope.category)


def _category_filter(category: str) -> ColumnElement:
    column = RuoloTributiRegisteredMail.category
    return column.is_(None) if category == "tributi" else column == category


def summary_counts(db: Session) -> dict[str, int]:
    """Anomalies exclude mails classified outside the tax reminders."""
    mail = RuoloTributiRegisteredMail
    associated = and_(
        mail.avviso_id.is_not(None), mail.match_status == MATCHED, mail.anomaly_key.is_(None)
    )
    total, matched = db.execute(
        select(func.count(mail.id), func.count(mail.id).filter(associated))
    ).one()
    categories = _category_counts(db)
    return {
        "total": total,
        "associated": matched,
        "anomalies": total - matched - sum(categories.values()),
        **categories,
    }


def _category_counts(db: Session) -> dict[str, int]:
    """Every category is a summary key: their sum is what leaves the anomaly queue."""
    mail = RuoloTributiRegisteredMail
    query = select(mail.category, func.count(mail.id)).where(mail.category.is_not(None))
    counts = dict(db.execute(query.group_by(mail.category)).tuples().all())
    return {key: counts.get(category, 0) for key, category in SUMMARY_CATEGORIES.items()}


def _select_mails(
    db: Session, mail_ids: list[uuid.UUID], shipment_ids: list[str]
) -> list[RuoloTributiRegisteredMail]:
    query = (
        select(RuoloTributiRegisteredMail)
        .where(
            or_(
                RuoloTributiRegisteredMail.id.in_(mail_ids),
                RuoloTributiRegisteredMail.source_shipment_id.in_(shipment_ids),
            )
        )
        .order_by(RuoloTributiRegisteredMail.id)
        .with_for_update()
    )
    mails = list(db.scalars(query))
    missing = set(mail_ids) - {mail.id for mail in mails}
    if missing:
        raise LookupError("Raccomandata non trovata")
    found_shipments = {mail.source_shipment_id for mail in mails}
    if set(shipment_ids) - found_shipments:
        raise LookupError("Spedizione non trovata")
    if len(mails) > MAX_MAILS:
        raise ValueError(f"Troppe raccomandate in una sola richiesta (massimo {MAX_MAILS})")
    return mails


def _conflicts(db: Session, mails: list[RuoloTributiRegisteredMail], category: str | None):
    archived = {str(mail.id): "raccomandata d'archivio" for mail in mails if archive.is_archive(mail)}
    return archived or _link_conflicts(db, mails, category)


def _link_conflicts(db: Session, mails: list[RuoloTributiRegisteredMail], category: str | None):
    ids = [mail.id for mail in mails]
    if category is None:
        linked = set(
            db.scalars(
                select(RiordinoRegisteredMailLink.registered_mail_id).where(
                    RiordinoRegisteredMailLink.registered_mail_id.in_(ids)
                )
            )
        )
        return {str(item): "collegata a un'anagrafica nel Riordino" for item in linked}
    attempts = set(
        db.scalars(
            select(NoticeAttempt.registered_mail_id).where(
                NoticeAttempt.registered_mail_id.in_(ids), active_attempt()
            )
        )
    )
    result = {str(item): "collegata a un sollecito nel Registro" for item in attempts}
    for mail in mails:
        if associated_avviso_ids(mail):
            result[str(mail.id)] = "associata ad avvisi"
    return result


def set_category(
    db: Session,
    *,
    mail_ids: list[uuid.UUID],
    shipment_ids: list[str],
    category: str | None,
    reason: str,
    actor_id: int,
) -> list[RuoloTributiRegisteredMail]:
    """Caller owns authorization and transaction. All-or-nothing on conflicts."""
    if category is not None and category not in CATEGORIES:
        raise ValueError("Categoria non ammessa")
    if not mail_ids and not shipment_ids:
        raise ValueError("Indicare almeno una raccomandata o una spedizione")
    mails = _select_mails(db, mail_ids, shipment_ids)
    conflicts = _conflicts(db, mails, category)
    if conflicts:
        raise CategoryConflict(
            f"{len(conflicts)} raccomandate non possono cambiare categoria", conflicts
        )
    now = datetime.now(UTC)
    for mail in mails:
        mail.category = category
        mail.category_reason = reason
        mail.category_updated_by = actor_id
        mail.category_updated_at = now
    db.flush()
    return mails
