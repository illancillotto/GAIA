"""Automatic reconciliation: GAIA reads Poste until the operator's INVIA shows up.

The operator presses INVIA on the Poste site, so GAIA cannot know when it
happens. The scheduler queues a read-only reconciliation for every lot that
still has drafts waiting on Poste. A Poste account with failed logins is
skipped, so the automatic runs never disable a credential by themselves.
"""

from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.posta_online import PostaOnlineCredential
from app.modules.ruolo.poste_dispatch_models import PosteDispatchItem, PosteDispatchLot
from app.modules.ruolo.services import poste_dispatch as dispatch
from app.modules.ruolo.services.poste_dispatch_state import DispatchConflict

# "letter_missing": a Lettera Online not yet visible in the archive.
WAITING_STATUSES = ("draft_created", "draft_priced", "draft_uncertain", "letter_missing")
# Poste deletes a draft after about seven days: older drafts are not chased forever.
MAX_DRAFT_AGE = timedelta(days=14)


def _waiting_lot_ids(db: Session, now: datetime) -> list:
    return list(
        db.scalars(
            select(PosteDispatchItem.lot_id)
            .where(
                PosteDispatchItem.status.in_(WAITING_STATUSES),
                PosteDispatchItem.draft_created_at >= now - MAX_DRAFT_AGE,
            )
            .distinct()
        )
    )


def _account_is_healthy(db: Session, lot: PosteDispatchLot) -> bool:
    credential = db.get(PostaOnlineCredential, lot.credential_id) if lot.credential_id else None
    return credential is not None and credential.active and credential.consecutive_failures == 0


def queue_due_reconciles(db: Session, *, now: datetime | None = None) -> list[int]:
    """Queue one reconciliation per waiting lot; returns the new job ids."""
    now = now or datetime.now(UTC)
    queued: list[int] = []
    for lot_id in _waiting_lot_ids(db, now):
        lot = db.get(PosteDispatchLot, lot_id)
        if not _account_is_healthy(db, lot) or dispatch.active_job(db, lot.id) is not None:
            continue
        try:
            job = dispatch.enqueue_job(db, lot, "reconcile", actor_id=lot.created_by)
        except DispatchConflict:
            continue
        queued.append(job.id)
    db.commit()
    return queued
