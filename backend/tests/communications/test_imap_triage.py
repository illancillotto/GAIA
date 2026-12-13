import runpy
import sys
from contextlib import nullcontext
from pathlib import Path
from unittest.mock import MagicMock
from uuid import uuid4

import pytest
from sqlalchemy import select

from app.core import database
from app.modules.communications import imap_triage, models, policy, queue, transports, worker

SIZE = policy.MAX_BYTES + 1
EXPECTED = ["41", "7", str(SIZE)]


@pytest.fixture
def inbox(api, monkeypatch):
    sizes = {7: SIZE, 8: 17}
    client = MagicMock()
    client.select.return_value = ("OK", [])
    client.response.return_value = ("UIDVALIDITY", [b"41"])

    def uid(command, *args):
        if command == "search":
            return "OK", [b" ".join(str(key).encode() for key in sizes)]
        if args[-1] == "(RFC822.SIZE)":
            return "OK", [f"1 (UID {args[0]} RFC822.SIZE {sizes[int(args[0])]})".encode()]
        assert args == ("8", "(BODY.PEEK[])")
        return "OK", [(b"8", b"Message-ID: <b>\r\n\r\n")]

    client.uid.side_effect = uid
    monkeypatch.setattr(transports.IMAPAdapter, "connect", lambda *_: client)
    monkeypatch.setattr(queue, "account_mutex", lambda *_: nullcontext(True))
    monkeypatch.setenv("COMMUNICATIONS_TRANSPORT_ENABLED", "true")
    return sizes


def test_blocked_worker_and_authorized_triage_then_resume(api, inbox, monkeypatch, capsys):
    identity = api.account_ids[0]
    with api.session() as db:
        account = db.get(models.CommunicationAccount, identity)
        with pytest.raises(transports.SafeFailure) as failure:
            list(transports.IMAPAdapter().fetch(account, "41", 6))
        assert worker._failure_code(failure.value) == "imap_message_oversized"
    monkeypatch.setattr(database, "SessionLocal", api.session)
    monkeypatch.setattr(sys, "argv", ["imap_triage", "--account-id", str(identity)])
    runpy.run_module(imap_triage.__name__, run_name="__main__")
    assert f"UIDVALIDITY=41 UID=7 byte={SIZE}" in capsys.readouterr().out
    with api.session() as db:
        assert db.get(models.CommunicationAccount, identity).imap_last_uid == 0
    with api.session() as db:
        imap_triage.triage(db, identity, EXPECTED)
    with api.session() as db, pytest.raises(policy.Conflict):
        imap_triage.triage(db, identity, EXPECTED)
    with api.session() as db:
        account = db.get(models.CommunicationAccount, identity)
        assert (account.imap_uidvalidity, account.imap_last_uid) == ("41", 7)
        assert list(transports.IMAPAdapter().fetch(account, "41", 7)) == [
            ("41", 8, b"Message-ID: <b>\r\n\r\n")
        ]
        event = db.scalars(
            select(models.CommunicationEvent).where(
                models.CommunicationEvent.kind == "imap_oversized_deferred"
            )
        ).one()
        assert event.aggregate_id == identity
        assert event.detail == {"folder": "INBOX", "validity": "41", "uid": 7, "size_bytes": SIZE}


@pytest.mark.parametrize(
    "reason",
    [
        "disabled",
        "busy",
        "absent",
        "inactive",
        "empty",
        "validity",
        "uid",
        "size",
        "limit",
        "audit",
    ],
)
def test_failed_checks_preserve_cursor_and_audit(api, inbox, monkeypatch, reason):
    identity = api.account_ids[0]
    confirm = EXPECTED.copy()
    if reason == "disabled":
        monkeypatch.setenv("COMMUNICATIONS_TRANSPORT_ENABLED", "false")
    if reason == "busy":
        monkeypatch.setattr(queue, "account_mutex", lambda *_: nullcontext(False))
    if reason == "absent":
        identity = uuid4()
    if reason == "inactive":
        with api.session.begin() as db:
            db.get(models.CommunicationAccount, identity).active = False
    if reason == "empty":
        inbox.clear()
    if reason in ("validity", "uid", "size"):
        confirm[("validity", "uid", "size").index(reason)] = "99"
    if reason == "limit":
        inbox[7] = policy.MAX_BYTES
        confirm[2] = str(policy.MAX_BYTES)
    if reason == "audit":

        def fail(db, *_args, **_kwargs):
            raise RuntimeError("audit")

        monkeypatch.setattr(imap_triage.store, "event", fail)
    with api.session() as db, pytest.raises(RuntimeError if reason == "audit" else policy.Conflict):
        imap_triage.triage(db, identity, confirm)
    with api.session() as db:
        assert db.get(models.CommunicationAccount, api.account_ids[0]).imap_last_uid == 0
        assert not db.scalar(
            select(models.CommunicationEvent.id).where(
                models.CommunicationEvent.kind == "imap_oversized_deferred"
            )
        )


def test_standalone_triage_resolves_audit_foreign_keys():
    import subprocess

    # An isolated interpreter matches docker exec; pytest fixtures preload app.models.
    code = """
from app.modules.communications import imap_triage
from app.modules.communications.models import CommunicationEvent
for fk in CommunicationEvent.__table__.foreign_keys:
    assert fk.column.table.name == "application_users"
"""
    subprocess.run(
        [sys.executable, "-c", code], check=True, cwd=Path(__file__).resolve().parents[2]
    )
