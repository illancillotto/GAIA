from types import SimpleNamespace
from unittest.mock import Mock
from uuid import UUID

import pytest
from sqlalchemy import func, select

from app.modules.communications import imap_folders, mailbox_jobs, models, queue
from app.modules.communications.policy import sha256
from app.modules.communications.transports import SafeFailure

from .test_worker_receipts import FakeSMTP, queued, run_job

Job = models.CommunicationJob


class Mailbox:
    def __init__(self, names):
        self.names = names
        self.box = None
        self.content = {}
        self.validity = b"10"
        self.disconnect = False
        self.appends = 0

    def connect(self, account):
        return self

    def logout(self):
        pass

    def list(self):
        return "OK", self.names

    def select(self, folder, readonly):
        assert readonly
        self.box = folder
        return "OK", []

    def response(self, name):
        assert name == "UIDVALIDITY"
        return name, [self.validity]

    def uid(self, command, charset, *criteria):
        assert command == "search" and charset is None
        ids = sorted(self.content.get(self.box, {}))
        return "OK", [b" ".join(str(i).encode() for i in ids)]

    def _read(self, client, uid):
        return self.content[self.box][int(uid)]

    def append(self, folder, flags, date, content):
        assert flags == r"(\Seen)" and date
        self.content.setdefault(folder, {})[1] = content
        self.appends += 1
        if self.disconnect:
            raise ConnectionResetError
        return "OK", []


def service_jobs(api):
    with api.session() as db:
        queue.heartbeat_and_schedule(db)
        queue.heartbeat_and_schedule(db)
        rows = db.execute(
            select(Job.kind, Job.id).where(Job.kind.in_((mailbox_jobs.COPY, mailbox_jobs.FOLDERS)))
        ).all()
        assert len(rows) == len(dict(rows))
        return dict(rows)


def register_row(api):
    return api.client.get("/communications/register").json()["items"][0]


@pytest.mark.parametrize("channel,folder", [("pec", b"INBOX.Inviata"), ("email", b"INBOX.Sent")])
def test_existing_submission_archived_after_lost_append_ack_without_resend(
    api, monkeypatch, channel, folder
):
    _, dispatch = queued(api, channel)
    smtp = FakeSMTP()
    assert register_row(api)["sent_copy"] is None
    run_job(api, dispatch, monkeypatch, smtp=smtp)
    service = service_jobs(api)
    box = Mailbox([b'() "." ' + folder])
    box.disconnect = True
    copy = service[mailbox_jobs.COPY]
    run_job(api, copy, monkeypatch, smtp=smtp, imap=box)
    with api.session() as db:
        job = db.get(Job, copy)
        assert job.state == "pending" and job.error_code == "imap_sync_failed"
        assert job.lease_token is None
    assert register_row(api)["sent_copy"] == "pending"
    run_job(api, copy, monkeypatch, smtp=smtp, imap=box)
    assert box.content[folder][1] == smtp.sent[0][2]
    assert box.appends == len(smtp.sent) == 1
    assert register_row(api)["sent_copy"] == "done"
    assert register_row(api)["state"] == "submitted"
    assert service_jobs(api) == service


def test_receipt_folders_have_independent_uidvalidity_and_deduplicate_originals(api, monkeypatch):
    _, dispatch = queued(api, "email")
    run_job(api, dispatch, monkeypatch)
    with api.session() as db:
        identifier = db.scalar(select(models.CommunicationAttempt.technical_id))
    a, b = b"INBOX.DSN", b"INBOX.Ricevute"
    box = Mailbox([b'() "." ' + a, b'() "." ' + b, b'() "." INBOX.Sent'])
    raw = (
        f"Content-Type: message/delivery-status\r\n\r\nOriginal-Message-ID: {identifier}\r\n\r\n"
        "Final-Recipient: rfc822; recipient@example.org\r\nAction: delivered\r\n\r\n"
    ).encode()
    box.content = {a: {1: raw}, b: {1: raw}}
    job = service_jobs(api)[mailbox_jobs.FOLDERS]
    run_job(api, job, monkeypatch, imap=box)
    run_job(api, job, monkeypatch, imap=box)
    box.validity = b"11"
    run_job(api, job, monkeypatch, imap=box)
    with api.session() as db:
        receipt = db.scalars(select(models.CommunicationReceipt)).one()
        assert (
            receipt.original == raw
            and receipt.kind == "dsn_delivered"
            and receipt.classification == "matched"
        )
        assert (
            db.scalar(
                select(func.count())
                .select_from(models.CommunicationEvent)
                .where(models.CommunicationEvent.kind == "imap_folder_cursor")
            )
            == 4
        )


def test_no_copy_when_ambiguous_folder_conflicting_message_or_corrupt_snapshot():
    attempt = SimpleNamespace(
        technical_id="<test@example.invalid>", mime_content=b"source", mime_sha256=sha256(b"source")
    )
    adapter = Mailbox(
        [None, b"garbage", rb'(\Noselect) "." Inviati', b"() NIL Sent", b'() "." INBOX.Inviata']
    )
    with pytest.raises(SafeFailure) as ambiguous:
        imap_folders.copy_sent(adapter, None, attempt)
    assert ambiguous.value.code == "imap_sent_folder_unavailable"
    adapter.names.append(rb'(\Sent) "." Primary')
    adapter.content[b"Primary"] = {1: b"other content"}
    with pytest.raises(SafeFailure) as conflicting:
        imap_folders.copy_sent(adapter, None, attempt)
    assert conflicting.value.code == "imap_sent_copy_conflict"
    attempt.mime_sha256 = "changed"
    with pytest.raises(SafeFailure) as corrupt:
        imap_folders.copy_sent(adapter, None, attempt)
    assert corrupt.value.code == "sent_snapshot_changed" and adapter.appends == 0


def test_discovery_and_cursor_failures_do_not_consume_mail():
    client = Mock()
    client.list.return_value = ("NO", [])
    with pytest.raises(SafeFailure) as denied:
        imap_folders.folders(client)
    assert denied.value.code == "imap_list_failed"
    client.select.return_value = ("OK", [])
    client.response.return_value = ("UIDVALIDITY", [None])
    with pytest.raises(SafeFailure) as invalid:
        list(imap_folders.folder_messages(None, client, b"Receipts", {}, "01-Dec-2026"))
    assert invalid.value.code == "imap_uidvalidity_missing"
    client.uid.assert_not_called()


def test_sender_change_defers_account_copy_and_never_uses_another_mailbox(api, monkeypatch):
    message, dispatch = queued(api, "pec")
    run_job(api, dispatch, monkeypatch)
    copy = service_jobs(api)[mailbox_jobs.COPY]
    with api.session() as db:
        db.get(
            models.CommunicationAccount, UUID(message["account_id"])
        ).sender = "changed@example.org"
        db.commit()
    run_job(api, copy, monkeypatch, imap=Mock(spec=[]))
    with api.session() as db:
        job = db.get(Job, copy)
        assert job.error_code == "imap_sender_changed" and job.state == "pending"


def test_inaccessible_receipt_folder_does_not_hide_other_folders(api, monkeypatch):
    _, dispatch = queued(api)
    run_job(api, dispatch, monkeypatch)
    job = service_jobs(api)[mailbox_jobs.FOLDERS]
    box = Mailbox([b'() "." INBOX.Accettazione', b'() "." INBOX.Consegne'])
    box.content[b"INBOX.Consegne"] = {1: b"Message-ID: <provider>\r\n\r\noriginal"}
    select_folder = box.select
    monkeypatch.setattr(
        box,
        "select",
        lambda name, readonly: (
            ("NO", []) if name.endswith(b"Accettazione") else select_folder(name, readonly)
        ),
    )
    run_job(api, job, monkeypatch, imap=box)
    with api.session() as db:
        assert db.get(Job, job).error_code == "imap_receipt_folder_unavailable"
        assert (
            db.scalars(select(models.CommunicationReceipt.original)).one()
            == box.content[b"INBOX.Consegne"][1]
        )
