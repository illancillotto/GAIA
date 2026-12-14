"""Attach shipments and scanned files to the imported 2023 acts.

A row is linked only on an exact key (act number or registered letter code) and
a matching name. Everything else waits in the review queue. No event completes
a notification: postcards are evidence the operator still has to read.
"""

from dataclasses import dataclass
from datetime import datetime
from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.ruolo.notice_import_models import NoticeImportBatch, NoticeImportRow
from app.modules.ruolo.notice_register_models import (
    NoticeAttempt,
    NoticeAudit,
    NoticeDocument,
    NoticeEvidence,
    active_attempt,
)
from app.modules.ruolo.services.notice_import_atti import ATTI_SOURCE
from app.modules.ruolo.services.notice_import_names import same_person

SHIPMENTS_SOURCE = "atti_2023_invii"
FILES_SOURCE = "atti_2023_file"
EVENT_SOURCES = (SHIPMENTS_SOURCE, FILES_SOURCE)
ACT_FILE, CARD_FILE = "atto_pdf", "cartolina_ar"
REVIEW_REASONS = {
    "atto_non_trovato",
    "destinatario_diverso_dall_atto",
    "raccomandata_gia_registrata",
    "raccomandata_non_trovata",
    "destinatario_diverso_dalla_raccomandata",
}


@dataclass(frozen=True)
class Operator:
    actor_id: int
    reason: str


@dataclass(frozen=True)
class Target:
    document_id: object = None
    attempt_id: object = None
    problem: str | None = None


def find_act(db: Session, act_number: str | None) -> NoticeDocument | None:
    return db.scalar(
        select(NoticeDocument).where(
            NoticeDocument.source_system == ATTI_SOURCE,
            NoticeDocument.source_key == act_number,
            NoticeDocument.reconciled_into_id.is_(None),
        )
    )


def tracking_taken(db: Session, tracking: str | None) -> bool:
    if tracking is None:
        return False
    query = (
        select(NoticeAttempt.id)
        .where(NoticeAttempt.tracking_code == tracking, active_attempt())
        .limit(1)
    )
    return db.scalar(query) is not None


def _shipment_target(db: Session, payload: dict) -> Target:
    document = find_act(db, payload["act_number"])
    if document is None:
        return Target(problem="atto_non_trovato")
    recipients = document.original_json["recipients"]
    if not any(same_person(payload["name"], item["name"]) for item in recipients):
        return Target(problem="destinatario_diverso_dall_atto")
    if tracking_taken(db, payload["tracking_code"]):
        return Target(problem="raccomandata_gia_registrata")
    return Target(document.id)


def _act_file_target(db: Session, payload: dict) -> Target:
    document = find_act(db, payload["act_number"])
    return Target(document.id) if document else Target(problem="atto_non_trovato")


def _card_target(db: Session, payload: dict) -> Target:
    found = db.execute(
        select(NoticeAttempt, NoticeEvidence)
        .join(
            NoticeEvidence,
            (NoticeEvidence.source_system == NoticeAttempt.source_system)
            & (NoticeEvidence.source_key == NoticeAttempt.source_key),
        )
        .where(
            NoticeAttempt.source_system == SHIPMENTS_SOURCE,
            NoticeAttempt.tracking_code == payload["tracking_code"],
            active_attempt(),
        )
    ).first()
    if found is None:
        return Target(problem="raccomandata_non_trovata")
    attempt, shipment = found
    if not same_person(payload["name"], shipment.original_json["name"]):
        return Target(problem="destinatario_diverso_dalla_raccomandata")
    return Target(attempt.document_id, attempt.id)


def _target(db: Session, payload: dict) -> Target:
    if "file" not in payload:
        return _shipment_target(db, payload)
    if payload["file"]["kind"] == CARD_FILE:
        return _card_target(db, payload)
    return _act_file_target(db, payload)


def _existing(db: Session, batch: NoticeImportBatch, row: NoticeImportRow):
    return db.scalar(
        select(NoticeEvidence).where(
            NoticeEvidence.source_system == batch.source,
            NoticeEvidence.source_key == row.source_key,
        )
    )


def _evaluate(db: Session, batch: NoticeImportBatch, row: NoticeImportRow) -> Target | None:
    """Set the outcome; return the target only for a row that can be published."""
    existing = _existing(db, batch, row)
    known = [name for name in row.anomalies if name not in REVIEW_REASONS]
    if existing is not None:
        same = existing.original_json.get("import_fingerprint") == row.fingerprint
        row.outcome, row.anomalies = "duplicate" if same else "conflict", known
        row.document_id = existing.document_id
        return None
    target = _target(db, row.payload)
    if target.problem:
        row.outcome, row.anomalies = "review", [*known, target.problem]
        return None
    row.outcome, row.anomalies = "new", known
    return target


def classify_event(db: Session, batch: NoticeImportBatch, row: NoticeImportRow) -> str:
    _evaluate(db, batch, row)
    return row.outcome


def publish_event(db: Session, batch: NoticeImportBatch, row: NoticeImportRow, operator: Operator):
    target = _evaluate(db, batch, row)
    if target is not None:
        record_event(db, batch, row, target, operator)
        row.outcome = "imported"
        db.flush()


def _attempt(db: Session, row: NoticeImportRow, document_id) -> NoticeAttempt:
    payload = row.payload
    attempt = NoticeAttempt(
        id=uuid4(),
        document_id=document_id,
        source_system=SHIPMENTS_SOURCE,
        source_key=row.source_key,
        channel="raccomandata",
        tracking_code=payload["tracking_code"],
        # Midday keeps the calendar day of the distinta in every display timezone.
        sent_at=datetime.fromisoformat(f"{payload['shipped_on']}T12:00:00+00:00"),
    )
    db.add(attempt)
    db.flush()
    return attempt


def _description(payload: dict) -> tuple[str, str]:
    if "file" in payload:
        kind = payload["file"]["kind"]
        label = "Cartolina" if kind == CARD_FILE else "PDF atto"
        return kind, f"{label} {payload['file']['name']}"
    tracking = payload["tracking_code"] or "numero assente"
    return "spedizione_da_distinta", f"{payload['sheet']} | {payload['name']} | {tracking}"


def record_event(
    db: Session,
    batch: NoticeImportBatch,
    row: NoticeImportRow,
    target: Target,
    operator: Operator,
) -> NoticeEvidence:
    document = db.scalar(
        select(NoticeDocument)
        .where(NoticeDocument.id == target.document_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    attempt_id = target.attempt_id
    if batch.source == SHIPMENTS_SOURCE:
        attempt_id = _attempt(db, row, document.id).id
    kind, description = _description(row.payload)
    evidence = NoticeEvidence(
        id=uuid4(),
        document_id=document.id,
        attempt_id=attempt_id,
        source_system=batch.source,
        source_key=row.source_key,
        kind=kind,
        reference=description,
        original_json={
            "import_fingerprint": row.fingerprint,
            "batch_id": str(batch.id),
            "row_id": str(row.id),
            **row.payload,
        },
    )
    document.version += 1
    db.add_all(
        [
            evidence,
            NoticeAudit(
                document_id=document.id,
                version=document.version,
                actor_id=operator.actor_id,
                reason=operator.reason,
                action="import_event",
                before_json={},
                after_json={
                    "batch_id": str(batch.id),
                    "row_id": str(row.id),
                    "evidence_id": str(evidence.id),
                    "attempt_id": str(attempt_id) if attempt_id else None,
                    "kind": kind,
                },
            ),
        ]
    )
    row.document_id = document.id
    db.flush()
    return evidence
