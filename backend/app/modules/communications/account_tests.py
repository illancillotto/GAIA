"""Last requested SMTP/IMAP test for each mailbox, independent of receipt jobs."""

from sqlalchemy import select

from .models import CommunicationAccount, CommunicationJob


def latest_tests(db):
    job = CommunicationJob
    latest_id = (
        select(job.id)
        .where(job.account_id == CommunicationAccount.id, job.kind == "test")
        .order_by(job.created_at.desc(), job.id.desc())
        .limit(1)
        .correlate(CommunicationAccount)
        .scalar_subquery()
    )
    rows = db.execute(
        select(job.account_id, job.id, job.created_at, job.state)
        .select_from(CommunicationAccount)
        .join(job, job.id == latest_id)
    ).mappings()
    return {
        str(row["account_id"]): {
            "id": row["id"],
            "created_at": row["created_at"],
            "state": row["state"],
        }
        for row in rows
    }
