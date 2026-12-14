"""Cancel a wrongly recorded shipment. The row stays readable; the change is audited.

A cancelled attempt no longer counts as a shipment anywhere in GAIA. A notification
already perfected on its evidence must be reviewed first. Evidence stays attached.
"""

from __future__ import annotations

from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.ruolo.notice_register_models import (
    NoticeAttempt,
    NoticeDocument,
    NoticeEvidence,
    NoticeNotification,
)
from app.modules.ruolo.notice_register_schemas import OperatorChange
from app.modules.ruolo.services.notice_register import (
    RegisterNotFound,
    _audit,
    _document,
    _reset_notification,
    _snapshot,
)

# Assessments that only describe the shipment itself and fall with it.
SHIPMENT_STATES = frozenset({"invio_in_corso", "tentativo_senza_notifica"})


class CancellationRefused(ValueError):
    """The attempt cannot be cancelled as it stands; nothing is written."""


def _based_on(db: Session, notification: NoticeNotification | None, attempt_id: UUID) -> bool:
    if notification is None or notification.evidence_id is None:
        return False
    evidence = db.get(NoticeEvidence, notification.evidence_id)
    return evidence is not None and evidence.attempt_id == attempt_id


def refusal(db: Session, attempt: NoticeAttempt | None) -> str | None:
    """Why the attempt cannot be cancelled, or None."""
    if attempt is None:
        return "Tentativo non trovato"
    if attempt.cancelled_at is not None:
        return "Spedizione gia annullata"
    document = db.get(NoticeDocument, attempt.document_id)
    if document.reconciled_into_id is not None:
        return "Documento riconciliato: annullare dal documento di destinazione"
    notification = db.get(NoticeNotification, attempt.document_id)
    if notification is not None and notification.state == "perfezionata":
        if _based_on(db, notification, attempt.id):
            return (
                "La notifica perfezionata si basa su questa spedizione: rivedere prima la notifica"
            )
    return None


def _locked_attempt(db: Session, document_id: UUID, attempt_id: UUID) -> NoticeAttempt:
    attempt = db.scalar(
        select(NoticeAttempt)
        .where(NoticeAttempt.id == attempt_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if attempt is None or attempt.document_id != document_id:
        raise RegisterNotFound("Tentativo non appartenente al documento")
    return attempt


def cancel_attempt(
    db: Session,
    document_id: UUID,
    attempt_id: UUID,
    change: OperatorChange,
    *,
    now: datetime | None = None,
) -> NoticeAttempt:
    """Caller owns authorization and commit/rollback."""
    document = _document(db, document_id, change)
    attempt = _locked_attempt(db, document.id, attempt_id)
    problem = refusal(db, attempt)
    if problem is not None:
        raise CancellationRefused(problem)
    notification = db.get(NoticeNotification, document.id)
    before = {
        "attempt": _snapshot(attempt),
        "notification": _snapshot(notification) if notification else None,
    }
    if notification is not None and notification.state != "perfezionata":
        if _based_on(db, notification, attempt.id) or notification.state in SHIPMENT_STATES:
            _reset_notification(notification)
    attempt.cancelled_at = now or datetime.now(UTC)
    attempt.cancelled_by = change.actor_id
    attempt.cancellation_reason = change.reason
    db.flush()
    evidence = db.scalars(
        select(NoticeEvidence.id)
        .where(NoticeEvidence.attempt_id == attempt.id)
        .order_by(NoticeEvidence.id)
    )
    _audit(
        db,
        document,
        change,
        {
            "action": "cancel_attempt",
            "before_json": before,
            "after_json": {
                "attempt": _snapshot(attempt),
                "notification": _snapshot(notification) if notification else None,
                "evidence_ids": [str(item) for item in evidence],
            },
        },
    )
    return attempt


def cancel_attempts(
    db: Session, attempt_ids: list[UUID], *, reason: str, actor_id: int, apply: bool
) -> dict:
    """Bulk cancellation, all or nothing. Without ``apply`` nothing is written.

    The caller commits when ``report["applied"]`` is true, otherwise rolls back.
    """
    change = OperatorChange(actor_id=actor_id, reason=reason, expected_version=1)
    attempts = {item: db.get(NoticeAttempt, item) for item in dict.fromkeys(attempt_ids)}
    refused = {
        str(item): problem
        for item, attempt in attempts.items()
        if (problem := refusal(db, attempt)) is not None
    }
    report = {
        "requested": len(attempts),
        "cancellable": len(attempts) - len(refused),
        "refused": refused,
        "documents": len({item.document_id for item in attempts.values() if item is not None}),
        "applied": False,
    }
    if not apply or refused:
        return report
    for attempt_id, attempt in attempts.items():
        document_id = attempt.document_id
        version = db.scalar(
            select(NoticeDocument.version)
            .where(NoticeDocument.id == document_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        cancel_attempt(
            db,
            document_id,
            attempt_id,
            change.model_copy(update={"expected_version": version}),
        )
    report["applied"] = True
    return report
