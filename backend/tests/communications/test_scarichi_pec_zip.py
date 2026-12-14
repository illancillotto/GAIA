"""PEC scarichi with one ZIP of the accessory files, and test messages kept apart.

Every value below is invented; no message leaves the process (FakeSMTP only).
"""

import io
import random
import zipfile
from datetime import UTC, datetime
from email import policy as email_policy
from email.message import EmailMessage
from email.parser import BytesParser
from email.policy import SMTP
from pathlib import Path
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from alembic.operations import Operations
from alembic.util import load_python_file
from sqlalchemy import create_engine, event, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.pool import StaticPool

from app.modules.communications import (
    admin,
    delivery_register,
    models,
    modes,
    outbox,
    packaging,
    policy,
    queue,
    queue_monitor,
    receipts,
    resend,
    store,
    transports,
)
from app.modules.communications import worker as worker_module
from app.modules.communications.notice_attachment_name import component
from app.modules.communications.policy import Conflict, sha256
from app.modules.communications.schemas import VersionCommand
from app.modules.communications.transports import SafeFailure
from app.modules.communications.worker import Worker
from app.modules.ruolo.notice_register_models import NoticeAttempt, NoticeEvidence
from app.modules.ruolo.scarichi import notices
from app.modules.ruolo.scarichi.models import ScarichiNotice, ScarichiPecTest

from . import test_scarichi_pec as base
from .test_scarichi_pec import PEC, SCARICHI_ONLY, TAX_CODE, _metadata, _subject, draft, queued
from .test_scarichi_pec import ScarichiPayer as Payer
from .test_worker_receipts import FakeSMTP, pec_raw, run_job, verified

api = base.api  # The Scarichi outbox fixture, requested by name.
VERSIONS = Path(__file__).resolve().parents[2] / "alembic" / "versions"


def _attachments(mime):
    return [
        (part.get_content_type(), part.get_filename(), part.get_payload(decode=True))
        for part in mime.iter_attachments()
    ]


def _test_message(db, official, **changes):
    """A test copy of an official draft: no Register document and no active key."""
    fields = (
        "source_module", "source_entity_id", "notice_number", "channel", "account_id",
        "account_digest", "sender", "recipient", "subject", "body", "purpose", "source_digest",
        "packaging", "package_filename",
    )  # fmt: skip
    value = models.CommunicationMessage(
        **{key: getattr(official, key) for key in fields},
        id=uuid4(),
        mode=modes.TEST,
        version=1,
        state="draft",
        created_by=1,
    )
    for key, item in changes.items():
        setattr(value, key, item)
    db.add(value)
    db.flush()
    for part in store.attachments(db, official.id):
        db.add(
            models.CommunicationAttachment(
                message_id=value.id,
                primary_document=part.primary_document,
                filename=part.filename,
                mime_type=part.mime_type,
                size=part.size,
                sha256=part.sha256,
                content=part.content,
                pages=part.pages,
            )
        )
    db.flush()
    return value


def test_new_scarichi_pec_carries_the_notice_and_one_deterministic_zip(api, monkeypatch):
    value, identity = queued(api)
    with api.session() as db:
        number = db.get(ScarichiNotice, api.notice_id).notice_number
    name = f"allegati_avviso_{component(number)}_{TAX_CODE}.zip"
    assert value["packaging"] == "pdf_zip_v1" and value["package_filename"] == name
    assert value["mode"] == "official"
    smtp = FakeSMTP()
    run_job(api, identity, monkeypatch, smtp=smtp)
    mime = BytesParser(policy=email_policy.default).parsebytes(smtp.sent[0][2])
    assert mime["X-TipoRicevuta"] == "breve"
    [(pdf_type, pdf_name, pdf), (zip_type, zip_name, archive)] = _attachments(mime)
    assert (pdf_type, pdf_name) == ("application/pdf", f"avviso_scarichi_{number}.pdf")
    assert sha256(pdf) == value["attachments"][0]["sha256"]
    assert (zip_type, zip_name) == ("application/zip", name)
    with zipfile.ZipFile(io.BytesIO(archive)) as opened:
        entries = opened.infolist()
        assert [entry.filename for entry in entries] == [
            "01_Ente_Finto_dettaglio_aree.pdf",
            "02_Ente_Finto.pdf",
        ]
        assert {entry.compress_type for entry in entries} == {zipfile.ZIP_STORED}
        assert {entry.date_time for entry in entries} == {packaging.ZIP_DATE}
        assert [sha256(opened.read(entry)) for entry in entries] == [
            part["sha256"] for part in value["attachments"][1:]
        ]
    with api.session() as db:
        message = db.get(models.CommunicationMessage, UUID(value["id"]))
        parts = store.attachments(db, message.id)
        assert packaging.build_zip(parts[1:]) == archive
        assert packaging.package_sha256(message, parts) == sha256(archive)
        assert db.scalar(select(NoticeAttempt)).channel == "pec"


def test_courtesy_email_keeps_one_pdf_part_per_file(api):
    with api.session() as db:
        payer = db.get(Payer, (2024, TAX_CODE))
        payer.subject_id = _subject(db, pec=PEC, email="ufficio@example.org").id
        db.commit()
    value = draft(api, channel="email")
    assert value["packaging"] == "pdf_parts" and value["package_filename"] is None


def test_legacy_pdf_parts_mime_is_byte_identical(monkeypatch):
    monkeypatch.setattr(transports, "now", lambda: datetime(2026, 12, 13, 9, 0, tzinfo=UTC))
    account = SimpleNamespace(display_name="Ufficio", max_bytes=10_000_000)
    message = SimpleNamespace(
        id=uuid4(), sender="ufficio@pec.example.org", recipient="ente@pec.example.org",
        subject="Avviso", body="Testo", channel="pec", source_module="scarichi",
        packaging="pdf_parts", package_filename=None,
    )  # fmt: skip
    parts = [
        SimpleNamespace(content=b"%PDF-1", filename="avviso.pdf", primary_document=True),
        SimpleNamespace(content=b"%PDF-2", filename="01_mappa.pdf", primary_document=False),
    ]
    expected = EmailMessage(policy=SMTP)
    transports._headers(expected, message, account, "<id@example.org>")
    transports.set_message_content(expected, message.body)
    for part in parts:
        expected.add_attachment(
            part.content, maintype="application", subtype="pdf", filename=part.filename
        )
    random.seed(7)  # Same MIME boundary for both builds.
    legacy = expected.as_bytes()
    random.seed(7)
    assert transports.mime_message(message, account, parts, "<id@example.org>") == legacy
    del message.packaging  # Objects without the column, such as trial doubles, stay legacy.
    random.seed(7)
    assert transports.mime_message(message, account, parts, "<id@example.org>") == legacy


def test_real_mime_size_beyond_the_account_is_a_safe_failure():
    account = SimpleNamespace(display_name="Ufficio", max_bytes=100)
    message = SimpleNamespace(
        id=uuid4(), sender="ufficio@pec.example.org", recipient="ente@pec.example.org",
        subject="Avviso", body="Testo", channel="pec", packaging="pdf_parts",
    )  # fmt: skip
    with pytest.raises(SafeFailure) as error:
        transports.mime_message(message, account, [], "<id@example.org>")
    assert error.value.code == "mime_oversized" and not error.value.retryable


def test_worker_fails_an_oversized_mime_without_sending(api, monkeypatch):
    value, identity = queued(api)

    def oversized(*_):
        raise SafeFailure("mime_oversized")

    monkeypatch.setattr(worker_module, "mime_message", oversized)
    smtp = FakeSMTP()
    with pytest.raises(SafeFailure) as error:
        run_job(api, identity, monkeypatch, smtp=smtp)
    with api.session() as db:
        token = db.get(models.CommunicationJob, identity).lease_token
    Worker(api.session, smtp=smtp, test_mode=True)._unexpected(
        (identity, token), worker_module._failure_code(error.value)
    )
    assert smtp.sent == []
    with api.session() as db:
        message = db.get(models.CommunicationMessage, UUID(value["id"]))
        assert message.state == "failed"
        assert db.get(models.CommunicationJob, identity).error_code == "mime_oversized"
        assert db.scalar(select(NoticeAttempt)) is None


def _part(name, content=b"%PDF", primary=False):
    return SimpleNamespace(
        id=uuid4(), filename=name, content=content, sha256=sha256(content), size=len(content),
        mime_type="application/pdf", primary_document=primary,
    )  # fmt: skip


def test_zip_names_manifest_and_packaging_without_accessories():
    assert packaging.zip_filename(None, "RSSMRA80A01H501U") == (
        "allegati_avviso_BOZZA_RSSMRA80A01H501U.zip"
    )
    long = packaging.zip_filename("1" * 200, "CF")
    assert len(long) == packaging.FILENAME_MAX and long.endswith(".zip")
    primary, other = _part("avviso.pdf", primary=True), _part("01_mappa.pdf")
    assert packaging.manifest([primary, other])[1] == {
        "position": 2, "id": str(other.id), "filename": "01_mappa.pdf", "sha256": other.sha256,
        "size": 4, "mime_type": "application/pdf",
    }  # fmt: skip
    message = SimpleNamespace(packaging="pdf_zip_v1", package_filename="a.zip")
    assert packaging.mime_parts(message, [primary]) == [
        packaging.MimePart(b"%PDF", "pdf", "avviso.pdf")
    ]
    assert packaging.package_sha256(message, [primary]) is None
    with pytest.raises(Conflict, match="duplicati"):
        packaging.build_zip([other, _part("01_mappa.pdf")])


def test_envelope_digest_changes_only_for_non_default_packaging_or_mode():
    fields = {
        key: "x"
        for key in (
            "source_module", "source_entity_id", "document_id", "notice_number", "channel",
            "account_id", "account_digest", "sender", "recipient", "subject", "body", "purpose",
            "template_id", "source_digest", "version",
        )
    }  # fmt: skip
    parts = [SimpleNamespace(id=1, filename="a.pdf", sha256="0", size=1, version=1)]
    legacy = policy.digest(
        {"message": fields, "attachments": [("1", "a.pdf", "0", 1, 1)]}
    )  # The digest of every authorization given before the new columns.
    assert policy.envelope_digest(SimpleNamespace(**fields), parts) == legacy
    unflushed = SimpleNamespace(**fields, mode=None, packaging=None, package_filename=None)
    assert policy.envelope_digest(unflushed, parts) == legacy
    defaults = SimpleNamespace(**fields, mode="official", packaging="pdf_parts")
    assert policy.envelope_digest(defaults, parts) == legacy
    zipped = SimpleNamespace(**fields, packaging="pdf_zip_v1", package_filename="a.zip")
    test = SimpleNamespace(**fields, mode="test")
    assert len({legacy, *(policy.envelope_digest(v, parts) for v in (zipped, test))}) == 3


def test_mode_never_changes_once_persisted(api):
    value = draft(api)
    with api.session() as db:
        message = db.get(models.CommunicationMessage, UUID(value["id"]))
        message.mode = modes.OFFICIAL  # Same value: not a change.
        with pytest.raises(Conflict, match="modalità"):
            message.mode = modes.TEST
        assert modes.require_official(message) is message
        test = _test_message(db, message)
        assert modes.is_test(test) and not modes.is_test(SimpleNamespace())
        with pytest.raises(Conflict, match="prova"):
            modes.require_official(test)
        with pytest.raises(Conflict, match="modalità"):
            test.mode = modes.OFFICIAL


@pytest.mark.parametrize(
    "changes",
    [
        {"mode": modes.OFFICIAL},  # An official message needs its Register document.
        {"active_key": "BLOCCA"},  # A test never reserves the notice.
        {"packaging": "zip_libero"},
        {"mode": "altro"},
    ],
)
def test_database_constraints_keep_tests_apart(api, changes):
    value = draft(api)
    with api.session() as db:
        official = db.get(models.CommunicationMessage, UUID(value["id"]))
        with pytest.raises(IntegrityError):
            _test_message(db, official, **changes)


def test_generic_routes_and_commands_ignore_test_messages(api):
    value = draft(api)
    with api.session() as db:
        official = db.get(models.CommunicationMessage, UUID(value["id"]))
        test = _test_message(db, official)
        db.commit()
        identity = test.id
    base = f"/communications/messages/{identity}"
    api.call("GET", base, 404)
    api.call("GET", f"{base}/receipt-status", 404)
    api.call("POST", f"{base}/validate", 404, json={"expected_version": 1})
    with api.session() as db:
        command = VersionCommand(expected_version=1)
        with pytest.raises(Conflict, match="prova"):
            outbox.validate(db, identity, command, SCARICHI_ONLY)
        with pytest.raises(Conflict, match="prova"):
            outbox.add_attachment(db, identity, 1, b"%PDF", SCARICHI_ONLY)
        with pytest.raises(Conflict, match="prova"):
            resend.prepare(db, identity, command, SCARICHI_ONLY)
    status = api.call("GET", f"{api.notice_path}/delivery")
    assert [row["id"] for row in status["channels"]["pec"]] == [value["id"]]


def test_test_messages_never_reach_the_register_or_block_the_notice(api, monkeypatch):
    value = draft(api)
    with api.session() as db:
        official = db.get(models.CommunicationMessage, UUID(value["id"]))
        test = _test_message(db, official, state="queued", technical_id="<prova@example.org>")
        job = models.CommunicationJob(
            kind="dispatch_pec", account_id=test.account_id, message_id=test.id,
            idempotency_key=f"scarichi-test:{test.id}", state="pending",
        )  # fmt: skip
        db.add(job)
        db.flush()
        snapshot = queue_monitor.queue_snapshot(db)
        [row] = snapshot["pending_preview"]["items"]
        assert row["notice_number"] == f"[PROVA] {official.notice_number}"
        store.transition(db, test, "sending")
        queue.uncertain(db, job, test, "smtp_outcome_unknown")
        assert receipts.official_attempt(db, test) is None
        db.flush()
        account = db.get(models.CommunicationAccount, test.account_id)
        raw = pec_raw(identifier=test.technical_id, recipient=PEC)
        receipts.ingest(db, account, raw, parser=verified)
        db.flush()
        assert test.state == "delivered"
        communications = NoticeEvidence.source_system == "gaia_communications"
        assert db.scalar(select(NoticeAttempt)) is None
        assert db.scalar(select(NoticeEvidence).where(communications)) is None
        receipt = db.scalar(select(models.CommunicationReceipt))
        assert receipt.message_id == test.id
        unmatched = models.CommunicationReceipt(
            account_id=account.id, kind="unverified_pec", classification="unmatched",
            sha256="f" * 64, original=b"x",
        )  # fmt: skip
        db.add(unmatched)
        notices._refresh_undispatched(db, db.get(ScarichiNotice, api.notice_id))
        test.state = "uncertain"
        db.commit()
    with api.session() as db:
        user = db.get(worker_module.ApplicationUser, 1)
        rows = db.execute(delivery_register._dispatches(db, user)).all()
        assert all(row.message_id != test.id for row in rows)
        listed = {row.id for row in db.execute(delivery_register._receipts(user))}
        assert listed == {unmatched.id}
        monitor = admin.monitor(db)
        assert (monitor["uncertain"], monitor["uncertain_tests"]) == (0, 1)


def _migration(name):
    return load_python_file(str(VERSIONS), name)


def test_migration_matches_the_models_and_refuses_to_drop_tests(monkeypatch):
    engine = create_engine(
        "sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False}
    )
    event.listen(engine, "connect", lambda raw, _: raw.execute("PRAGMA foreign_keys=ON"))
    _metadata().create_all(engine)
    migration = _migration("20261213_2300_scarichi_pec_test.py")
    names = ("communication_messages", ScarichiPecTest.__tablename__)
    with engine.begin() as connection:
        context = MigrationContext.configure(connection)
        with Operations.context(context):
            migration.downgrade()
            columns = {column["name"] for column in _columns(connection)}
            assert not {"mode", "packaging", "package_filename"} & columns
            migration.upgrade()
            changes = compare_metadata(context, _metadata())
            assert not [change for change in changes if any(name in str(change) for name in names)]
            connection.exec_driver_sql(
                "UPDATE communication_messages SET mode = 'test'"
            )  # No rows: the guard reads a count.
    monkeypatch.setattr(migration.op, "get_bind", lambda: SimpleNamespace(scalar=lambda _: 2))
    with pytest.raises(RuntimeError, match="2 PEC di prova"):
        migration.downgrade()


def _columns(connection):
    from sqlalchemy import inspect

    return inspect(connection).get_columns("communication_messages")


def test_test_pec_settings_are_off_and_normalize_the_allowlist(monkeypatch):
    from app.core.scarichi_pec_settings import ScarichiPecSettings

    monkeypatch.delenv("SCARICHI_PEC_TEST_ENABLED", raising=False)
    monkeypatch.delenv("SCARICHI_PEC_TEST_RECIPIENTS", raising=False)
    default = ScarichiPecSettings(_env_file=None)
    assert not default.scarichi_pec_test_enabled
    assert default.scarichi_pec_test_allowlist == frozenset()
    monkeypatch.setenv("SCARICHI_PEC_TEST_ENABLED", "true")
    monkeypatch.setenv(
        "SCARICHI_PEC_TEST_RECIPIENTS", " Prova@PEC.example.org, ,altra@pec.example.org"
    )
    configured = ScarichiPecSettings(_env_file=None)
    assert configured.scarichi_pec_test_enabled
    assert configured.scarichi_pec_test_allowlist == {
        "prova@pec.example.org",
        "altra@pec.example.org",
    }


def test_a_message_gone_after_the_access_check_is_not_found(api):
    from fastapi import HTTPException

    from app.modules.communications.router import _resource

    with api.session() as db, pytest.raises(HTTPException) as error:
        _resource(db, uuid4())
    assert error.value.status_code == 404
