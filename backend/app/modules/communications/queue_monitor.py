"""Read-only job counts and a bounded preview for the communications administrator."""

from sqlalchemy import func, select

from . import modes
from .models import CommunicationAccount, CommunicationJob, CommunicationMessage

PREVIEW_LIMIT = 50


def queue_snapshot(db):
    job = CommunicationJob
    counts = (
        select(
            job.state,
            func.count().label("total"),
            func.count()
            .filter(job.kind.in_(("dispatch_pec", "dispatch_email")))
            .label("dispatches"),
        )
        .group_by(job.state)
        .subquery()
    )
    pending = (
        select(
            job.id,
            job.kind,
            job.created_at,
            CommunicationAccount.name.label("account"),
            CommunicationAccount.channel,
            modes.marked_notice_number(),
            CommunicationMessage.recipient,
        )
        .select_from(job)
        .join(CommunicationAccount, CommunicationAccount.id == job.account_id)
        .outerjoin(CommunicationMessage, CommunicationMessage.id == job.message_id)
        .where(job.state == "pending")
        .order_by(job.created_at, job.id)
        .limit(PREVIEW_LIMIT)
        .subquery()
    )
    # One statement keeps the counters and rows consistent when the worker claims a job.
    snapshot = (
        select(counts, pending)
        .select_from(counts.outerjoin(pending, counts.c.state == "pending"))
        .order_by(pending.c.created_at, pending.c.id)
    )
    rows = db.execute(snapshot).mappings().all()
    return _summary(rows, pending.c.keys())


def _summary(rows, preview_columns):
    queues = {row["state"]: row["total"] for row in rows}
    dispatches = {row["state"]: row["dispatches"] for row in rows}
    items = [row for row in rows if row["id"] is not None]
    return {
        "queues": queues,
        "queue_counts": {
            "dispatches": dispatches,
            "service": {state: total - dispatches[state] for state, total in queues.items()},
        },
        "pending_preview": {
            "total": queues.get("pending", 0),
            "dispatches": dispatches.get("pending", 0),
            "items": [{key: row[key] for key in preview_columns} for row in items],
        },
    }
