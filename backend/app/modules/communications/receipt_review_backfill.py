"""Rebuild pending-review hints for one PEC account without changing archived evidence."""

import argparse
from uuid import UUID

from sqlalchemy import select

from app.core.database import SessionLocal

from .models import CommunicationReceipt
from .receipt_details import record_pending


def backfill(session_factory, account_id, *, apply=False):
    with session_factory() as db:
        ids = db.scalars(
            select(CommunicationReceipt.id).where(
                CommunicationReceipt.account_id == account_id,
                CommunicationReceipt.kind == "unverified_pec",
                CommunicationReceipt.classification == "unmatched",
            )
        ).all()
        db.rollback()
        count = 0
        for identity in ids:
            receipt = db.get(CommunicationReceipt, identity)
            count += int(record_pending(db, receipt))
            if apply:
                db.commit()
            else:
                db.rollback()
    return count


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--account-id", type=UUID, required=True)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args(argv)
    print(backfill(SessionLocal, args.account_id, apply=args.apply))


if __name__ == "__main__":
    main()
