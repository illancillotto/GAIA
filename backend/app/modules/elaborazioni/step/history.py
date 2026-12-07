"""Presence history of STEP contribuenti and timeline shown in the scheda.

After a complete, validated list scan every known contribuente is either in
the list or not. Leaving the list and coming back are appended to
``step_observations`` (kinds ``assente`` and ``riapparso``); the last known
data stay in place. Absence does not explain itself: it is never read as a
payment, a discharge or a revoked assignment.
"""

from __future__ import annotations

import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.modules.elaborazioni.step import parsing
from app.modules.elaborazioni.step.models import StepContribuente, StepObservation
from app.modules.elaborazioni.step.schemas import StepContribuenteRow, StepStoricoOut

# A larger drop looks like a portal fault or a filtered list, not like real closures.
MIN_MISSING_LIMIT = 20
MAX_MISSING_SHARE = 0.05


def _observe(
    db: Session, contribuente: StepContribuente, kind: str, *, job_id: int, now: datetime
) -> None:
    db.add(
        StepObservation(
            id=uuid.uuid4(),
            contribuente_id=contribuente.id,
            job_id=job_id,
            kind=kind,
            fingerprint=contribuente.summary_fingerprint,
            payload_json={"summary": contribuente.summary_raw_json},
            observed_at=now,
        )
    )


def record_presence(db: Session, *, job_id: int, now: datetime) -> dict[str, int]:
    """Compare the archive with the list just read by ``job_id`` (complete scans only)."""

    returned = db.scalars(
        select(StepContribuente).where(
            StepContribuente.last_seen_job_id == job_id,
            StepContribuente.missing_since.is_not(None),
        )
    ).all()
    for contribuente in returned:
        contribuente.missing_since = None
        _observe(db, contribuente, "riapparso", job_id=job_id, now=now)

    enti = select(StepContribuente.cod_ent).where(StepContribuente.last_seen_job_id == job_id)
    present = (StepContribuente.cod_ent.in_(enti), StepContribuente.missing_since.is_(None))
    known = db.scalar(select(func.count()).select_from(StepContribuente).where(*present)) or 0
    vanished = db.scalars(
        select(StepContribuente).where(
            *present, StepContribuente.last_seen_job_id.is_distinct_from(job_id)
        )
    ).all()
    result = {"missing_new": len(vanished), "returned": len(returned), "missing_skipped": 0}
    if len(vanished) > max(MIN_MISSING_LIMIT, known * MAX_MISSING_SHARE):
        return {**result, "missing_new": 0, "missing_skipped": len(vanished)}
    for contribuente in vanished:
        contribuente.missing_since = now
        _observe(db, contribuente, "assente", job_id=job_id, now=now)
    return result


def absent_contribuenti(db: Session) -> list[StepContribuenteRow]:
    rows = db.scalars(
        select(StepContribuente)
        .where(StepContribuente.missing_since.is_not(None))
        .order_by(StepContribuente.missing_since.desc(), StepContribuente.codice_fiscale)
    ).all()
    return [StepContribuenteRow.model_validate(row) for row in rows]


def _discharged(payload: dict) -> Decimal | None:
    amounts = [
        parsing.amount(entry["document"].get("IMP_DIS")) for entry in payload.get("documents") or []
    ]
    known = [amount for amount in amounts if amount is not None]
    return sum(known, Decimal("0")) if known else None


def timeline(db: Session, contribuente_id: uuid.UUID) -> list[StepStoricoOut]:
    rows = db.scalars(
        select(StepObservation)
        .where(StepObservation.contribuente_id == contribuente_id)
        .order_by(StepObservation.observed_at.desc())
    ).all()
    events = []
    for row in rows:
        summary = row.payload_json.get("summary") or {}
        events.append(
            StepStoricoOut(
                id=row.id,
                kind=row.kind,
                observed_at=row.observed_at,
                stato_documenti=parsing.text(summary.get("STATODOC")),
                pagato=parsing.amount(summary.get("PAGATO")),
                residuo=parsing.amount(summary.get("RESIDUO")),
                discaricato=_discharged(row.payload_json),
            )
        )
    return events
