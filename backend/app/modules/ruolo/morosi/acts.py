"""Atti del Registro avvisi collegati agli avvisi aperti.

Un atto riguarda un avviso solo se ne riporta il numero inCASS o se un operatore
ha collegato la posizione: nome e codice fiscale non bastano.
"""

from collections import defaultdict
from dataclasses import dataclass, field
from uuid import UUID

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.modules.ruolo.models import RuoloAvviso
from app.modules.ruolo.morosi.notices import reference_key
from app.modules.ruolo.morosi.schemas import Act, ActPosition, ActRecipient, Situation
from app.modules.ruolo.notice_register_models import (
    NoticeAttempt,
    NoticeDocument,
    NoticeEvidence,
    NoticeNotification,
    NoticePosition,
    NoticeRecovery,
    active_attempt,
)
from app.modules.ruolo.services.incass_notice_match import cnc_notice_prefix
from app.modules.ruolo.services.notice_import_events import ACT_FILE, CARD_FILE


@dataclass(slots=True)
class Citation:
    """Gli atti che citano un avviso e quanto è avanzato il recupero."""

    documents: set[UUID] = field(default_factory=set)
    notified: bool = False
    entrusted: bool = False

    @property
    def situation(self) -> Situation:
        if self.entrusted:
            return "affidato_step"
        if self.notified:
            return "notificato"
        return "notifica_da_verificare" if self.documents else "senza_atto"


NO_ACT = Citation()


def citations(db: Session) -> dict[str, Citation]:
    """Per ogni numero inCASS (14 cifre) gli atti non riconciliati che lo riportano."""
    position = NoticePosition
    query = (
        select(
            position.document_id,
            position.source_reference,
            RuoloAvviso.codice_cnc,
            NoticeNotification.state,
            NoticeRecovery.state,
        )
        .join(NoticeDocument, NoticeDocument.id == position.document_id)
        .outerjoin(RuoloAvviso, RuoloAvviso.id == position.avviso_id)
        .outerjoin(NoticeNotification, NoticeNotification.document_id == position.document_id)
        .outerjoin(NoticeRecovery, NoticeRecovery.position_id == position.id)
        .where(NoticeDocument.reconciled_into_id.is_(None))
    )
    found: dict[str, Citation] = defaultdict(Citation)
    for document_id, reference, cnc, notification, recovery in db.execute(query):
        # Il collegamento confermato dall'operatore prevale sul riferimento originale.
        citation = found[reference_key(cnc_notice_prefix(cnc) or reference)]
        citation.documents.add(document_id)
        citation.notified |= notification == "perfezionata"
        citation.entrusted |= recovery == "affidato"
    return dict(found)


def subject_acts(db: Session, cited: set[UUID], tax_codes: set[str]) -> list[Act]:
    """Gli atti che citano gli avvisi aperti e gli altri con lo stesso codice fiscale."""
    document = NoticeDocument
    query = (
        select(document, NoticeNotification)
        .outerjoin(NoticeNotification, NoticeNotification.document_id == document.id)
        .where(
            document.reconciled_into_id.is_(None),
            or_(document.id.in_(cited), func.upper(func.trim(document.tax_code)).in_(tax_codes)),
        )
        .order_by(document.document_number, document.id)
    )
    rows = db.execute(query).all()
    ids = [item.id for item, _ in rows]
    positions, dispatches = _positions(db, ids), _dispatches(db, ids)
    files = _files(db, ids)
    return [
        Act(
            id=item.id,
            document_number=item.document_number,
            source_system=item.source_system,
            notification_state=notification.state if notification else "da_verificare",
            notified_on=notification.notified_on if notification else None,
            positions=positions[item.id],
            recipients=[
                ActRecipient(**{key: entry.get(key) for key in ActRecipient.model_fields})
                for entry in item.original_json.get("recipients", [])
            ],
            dispatches=dispatches.get(item.id, (0, None))[0],
            last_sent_at=dispatches.get(item.id, (0, None))[1],
            pdf_count=files.get((item.id, ACT_FILE), 0),
            receipt_count=files.get((item.id, CARD_FILE), 0),
        )
        for item, notification in rows
    ]


def _positions(db: Session, ids: list[UUID]) -> dict[UUID, list[ActPosition]]:
    position = NoticePosition
    query = (
        select(position, NoticeRecovery.state)
        .outerjoin(NoticeRecovery, NoticeRecovery.position_id == position.id)
        .where(position.document_id.in_(ids))
        .order_by(position.tax_year, position.source_reference)
    )
    found = defaultdict(list)
    for item, state in db.execute(query):
        found[item.document_id].append(
            ActPosition(
                tax_year=item.tax_year,
                reference=item.source_reference,
                recovery_state=state or "da_verificare",
            )
        )
    return found


def _dispatches(db: Session, ids: list[UUID]) -> dict:
    attempt = NoticeAttempt
    query = (
        select(attempt.document_id, func.count(), func.max(attempt.sent_at))
        .where(attempt.document_id.in_(ids), active_attempt())
        .group_by(attempt.document_id)
    )
    return {document_id: (count, sent_at) for document_id, count, sent_at in db.execute(query)}


def _files(db: Session, ids: list[UUID]) -> dict[tuple[UUID, str], int]:
    evidence = NoticeEvidence
    query = (
        select(evidence.document_id, evidence.kind, func.count())
        .where(evidence.document_id.in_(ids), evidence.kind.in_((ACT_FILE, CARD_FILE)))
        .group_by(evidence.document_id, evidence.kind)
    )
    return {(document_id, kind): count for document_id, kind, count in db.execute(query)}
