"""Verifica il primo UID in INBOX e registra il rinvio manuale di un EML oltre 32 MiB."""

import argparse
from uuid import UUID

import app.models  # noqa: F401 - register the audit actor foreign key for standalone CLI sessions
from app.core.database import SessionLocal

from . import queue, store
from .models import CommunicationAccount
from .policy import MAX_BYTES, Conflict, transport_enabled
from .transports import IMAPAdapter


def _first_entry(account):
    adapter = IMAPAdapter()
    with adapter.inbox_batch(account, account.imap_uidvalidity, account.imap_last_uid) as batch:
        client, validity, uids = batch
        if not uids:
            raise Conflict("Nessun UID da acquisire")
        uid = uids[0]
        return validity, uid, adapter.message_size(client, uid)


def triage(db, account_id, defer=None):
    if not transport_enabled():
        raise Conflict("Trasporto IMAP disabilitato")
    with queue.account_mutex(db.get_bind(), account_id) as acquired, db.begin():
        if not acquired:
            raise Conflict("Casella occupata, riprovare")
        account = db.get(CommunicationAccount, account_id, with_for_update=True)
        if account is None or not account.active:
            raise Conflict("Casella assente o inattiva")
        validity, uid, size = _first_entry(account)
        if defer is not None:
            if defer != [validity, str(uid), str(size)] or size <= MAX_BYTES:
                raise Conflict("UIDVALIDITY, UID o dimensione non idonei al rinvio")
            store.event(
                db,
                account.id,
                "imap_oversized_deferred",
                folder="INBOX",
                validity=validity,
                uid=uid,
                size_bytes=size,
            )
            account.imap_uidvalidity, account.imap_last_uid = validity, uid
    return validity, uid, size


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--account-id", type=UUID, required=True)
    parser.add_argument("--defer", nargs=3, metavar=("UIDVALIDITY", "UID", "BYTE"))
    args = parser.parse_args()
    with SessionLocal() as db:
        validity, uid, size = triage(db, args.account_id, args.defer)
    print(f"INBOX UIDVALIDITY={validity} UID={uid} byte={size}")


if __name__ == "__main__":
    main()
