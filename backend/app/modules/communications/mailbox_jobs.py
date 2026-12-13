"""Durable IMAP work, independent of SMTP submission and INBOX synchronization."""

from datetime import timedelta
from uuid import uuid4

from sqlalchemy import case, exists, func, or_, select
from sqlalchemy.orm import aliased

from . import imap_folders, receipts, store
from .models import (
    CommunicationAccount,
    CommunicationAttempt,
    CommunicationEvent,
    CommunicationJob,
    CommunicationMessage,
)
from .policy import now
from .transports import SafeFailure

COPY = "archive_sent"
FOLDERS = "receipt_folders"
PREFIX = "sent-copy:"
Job = CommunicationJob
Attempt = CommunicationAttempt


def copy_status(dispatch):
    copy = aliased(Job)
    state = (
        select(copy.state)
        .where(copy.idempotency_key == PREFIX + dispatch.idempotency_key)
        .scalar_subquery()
    )
    return case((dispatch.state == "submitted", func.coalesce(state, "pending"))).label("sent_copy")


def schedule(db):
    """Called under the scheduler's singleton row lock. Includes prior submissions."""
    copy = aliased(Job)
    pending = (
        select(Job)
        .where(
            Job.state == "submitted",
            Job.kind.in_(("dispatch_pec", "dispatch_email")),
            ~exists().where(copy.idempotency_key == PREFIX + Job.idempotency_key),
        )
        .order_by(Job.created_at, Job.id)
        .limit(50)
    )
    for job in db.scalars(pending):
        db.add(
            Job(account_id=job.account_id, kind=COPY, idempotency_key=PREFIX + job.idempotency_key)
        )
    active = select(CommunicationAccount.id).where(
        CommunicationAccount.active.is_(True),
        exists().where(
            Job.account_id == CommunicationAccount.id,
            Job.state.in_(("submitted", "uncertain")),
            Job.kind.in_(("dispatch_pec", "dispatch_email")),
        ),
        ~exists().where(
            Job.account_id == CommunicationAccount.id,
            Job.kind == FOLDERS,
            or_(
                Job.state.in_(("pending", "processing")),
                Job.created_at > now() - timedelta(minutes=2),
            ),
        ),
    )
    for account_id in db.scalars(active):
        db.add(Job(account_id=account_id, kind=FOLDERS, idempotency_key=str(uuid4())))


def _archive(db, job, account, adapter):
    row = db.execute(
        select(Attempt, CommunicationMessage.sender)
        .join(Job, Job.id == Attempt.job_id)
        .join(CommunicationMessage, CommunicationMessage.id == Attempt.message_id)
        .where(
            Job.idempotency_key == job.idempotency_key.removeprefix(PREFIX),
            Job.account_id == account.id,
            Attempt.state == "submitted",
        )
    ).one()
    attempt, sender = row
    if sender.casefold() != account.sender.casefold():
        raise SafeFailure("imap_sender_changed")
    folder = imap_folders.copy_sent(adapter, account, attempt)
    store.event(
        db, attempt.message_id, "sent_copy_archived", folder=folder, sha256=attempt.mime_sha256
    )


def _cursor(db, account_id, folder):
    event = CommunicationEvent
    return (
        db.scalar(
            select(event.detail)
            .where(
                event.aggregate_id == account_id,
                event.kind == "imap_folder_cursor",
                event.detail["folder"].as_string() == folder,
            )
            .order_by(event.created_at.desc(), event.id.desc())
            .limit(1)
        )
        or {}
    )


def _sync_folders(db, job, account, adapter):
    earliest = db.scalar(
        select(func.min(Attempt.created_at))
        .join(Job, Job.id == Attempt.job_id)
        .where(Job.account_id == account.id)
    )
    error = None
    with imap_folders.connection(adapter, account) as client:
        for folder in imap_folders.receipt_folders(client):
            try:
                _sync_folder(db, job, adapter, client, folder, earliest)
            except SafeFailure as exc:
                error = exc
    if error is not None:
        raise error


def _sync_folder(db, job, adapter, client, folder, earliest):
    from .queue import fenced_job

    name = folder.decode("ascii")
    cursor = _cursor(db, job.account_id, name)
    claim = job.id, job.lease_token
    for validity, uid, raw in imap_folders.folder_messages(
        adapter, client, folder, cursor, earliest.strftime("%d-%b-%Y")
    ):
        fenced_job(db, *claim)
        receipts.ingest(db, db.get(CommunicationAccount, job.account_id), raw)
        store.event(
            db, job.account_id, "imap_folder_cursor", folder=name, validity=validity, uid=uid
        )
        db.commit()


def perform(db, job, adapter):
    from .queue import fenced_job

    claim = job.id, job.lease_token
    account = db.get(CommunicationAccount, job.account_id)
    try:
        {COPY: _archive, FOLDERS: _sync_folders}[job.kind](db, job, account, adapter)
    except Exception as exc:
        # The IMAP server may have completed APPEND before a socket or DB failure.
        db.rollback()
        job = fenced_job(db, *claim)
        job.state = "pending"
        job.error_code = exc.code if isinstance(exc, SafeFailure) else "imap_sync_failed"
        job.available_at = now() + timedelta(minutes=min(60, max(1, job.attempts)))
    else:
        job = fenced_job(db, *claim)
        job.state, job.error_code = "done", None
    job.lease_until, job.lease_token = None, None
    db.commit()
