"""Operator decisions on event rows that could not be linked with certainty."""

from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.ruolo.notice_import_models import NoticeImportBatch, NoticeImportRow
from app.modules.ruolo.notice_import_schemas import ReviewDecision
from app.modules.ruolo.notice_register_models import NoticeAttempt, NoticeDocument, active_attempt
from app.modules.ruolo.services.notice_import import require_batch, row_summary
from app.modules.ruolo.services.notice_import_events import (
    EVENT_SOURCES,
    SHIPMENTS_SOURCE,
    Operator,
    Target,
    find_act,
    publish_event,
    record_event,
    tracking_taken,
)
from app.modules.ruolo.services.notice_register import RegisterConflict, RegisterNotFound


def _confirmed_batch(db: Session, batch_id: UUID) -> NoticeImportBatch:
    batch = require_batch(db, batch_id, lock=True)
    if batch.status != "confirmed" or batch.source not in EVENT_SOURCES:
        raise RegisterConflict("Abbinamenti disponibili solo dopo la conferma")
    return batch


def _open_row(db: Session, batch: NoticeImportBatch, row_id: UUID, fingerprint: str):
    row = db.get(NoticeImportRow, row_id, with_for_update=True, populate_existing=True)
    if row is None or row.batch_id != batch.id:
        raise RegisterNotFound("Riga di importazione non trovata")
    if row.outcome != "review" or row.resolution is not None or row.fingerprint != fingerprint:
        raise RegisterConflict("La riga non e piu da abbinare: ricaricare")
    return row


def _card_attempt(db: Session, document: NoticeDocument, tracking: str | None):
    """The letter of this act with the same code, whatever check digit was typed."""
    attempts = db.scalars(
        select(NoticeAttempt).where(NoticeAttempt.document_id == document.id, active_attempt())
    )
    same = [item.id for item in attempts if tracking and _same_letter(item, tracking)]
    return same[0] if len(same) == 1 else None


def _same_letter(attempt: NoticeAttempt, tracking: str) -> bool:
    return (attempt.tracking_code or "")[:11] == tracking[:11]


def _associate(db: Session, batch, row, payload: ReviewDecision, operator: Operator):
    document = find_act(db, payload.act_number)
    if document is None:
        raise RegisterNotFound("Atto 2023 non presente nel registro")
    tracking = row.payload["tracking_code"]
    if batch.source == SHIPMENTS_SOURCE:
        if tracking_taken(db, tracking):
            raise RegisterConflict("Raccomandata gia registrata")
        target = Target(document.id)
    else:
        target = Target(document.id, _card_attempt(db, document, tracking))
    evidence = record_event(db, batch, row, target, operator)
    return {
        "document_id": str(document.id),
        "document_version": document.version,
        "evidence_id": str(evidence.id),
    }


def resolve_review(
    db: Session, batch_id: UUID, row_id: UUID, payload: ReviewDecision, actor_id: int
) -> NoticeImportRow:
    batch = _confirmed_batch(db, batch_id)
    row = _open_row(db, batch, row_id, payload.fingerprint)
    links = {"document_id": None, "document_version": None, "evidence_id": None}
    if payload.decision == "associate":
        links = _associate(db, batch, row, payload, Operator(actor_id, payload.reason))
    row.resolution = {
        "decision": payload.decision,
        "actor_id": actor_id,
        "reason": payload.reason,
        "decided_at": datetime.now(UTC).isoformat(),
        **links,
    }
    db.flush()
    return row


def rematch(db: Session, batch_id: UUID, operator: Operator) -> NoticeImportBatch:
    """Retry the open rows, e.g. after the remaining acts or letters were imported."""
    batch = _confirmed_batch(db, batch_id)
    rows = db.scalars(
        select(NoticeImportRow)
        .where(NoticeImportRow.batch_id == batch.id)
        .order_by(NoticeImportRow.row_number)
    ).all()
    for row in rows:
        if row.outcome == "review" and row.resolution is None:
            publish_event(db, batch, row, operator)
    batch.summary = row_summary(batch.summary, rows)
    db.flush()
    return batch
