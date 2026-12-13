import runpy
from email.message import EmailMessage
from types import SimpleNamespace
from unittest.mock import MagicMock, patch
from uuid import uuid4

import email_worker as worker
import pytest


def test_only_email_database(monkeypatch):
    monkeypatch.setattr(worker, "CHANNEL", "email")
    monkeypatch.setattr(
        worker, "engine", SimpleNamespace(url=SimpleNamespace(host="db", database=worker.DATABASE))
    )
    worker.require_email_trial()
    worker.engine.url.host = "production"
    with pytest.raises(RuntimeError):
        worker.require_email_trial()


def test_only_trial_pdfs():
    n = worker.PREFIX + "00000001"
    db = MagicMock()
    message = SimpleNamespace(notice_number=n, source_entity_id=uuid4())
    item = SimpleNamespace(
        batch_id=uuid4(),
        years_json=[2021],
        payload_json={"notice_number": n},
        generated_document_path="/facsimili/" + n + ".pdf",
    )
    batch = SimpleNamespace(title=worker.BATCH)
    db.get.side_effect = [item, batch, item, SimpleNamespace(title="ordinary"), None]
    assert str(worker.checked_pdf(db, message)) == item.generated_document_path
    with pytest.raises(worker.SafeFailure):
        worker.checked_pdf(db, message)
    with pytest.raises(worker.SafeFailure):
        worker.checked_pdf(db, message)


@pytest.mark.parametrize(
    "scenario", ["ok", "wrong_account", "wrong_subject", "wrong_body", "mismatch", "extra"]
)
def test_email_envelope(monkeypatch, scenario):
    recipient = "ufficio@example.org"
    account = SimpleNamespace(id=uuid4(), channel="email", sender=worker.SENDER)
    subject = "[COLLAUDO GAIA] Test" if scenario != "wrong_subject" else "avviso"
    msg = SimpleNamespace(
        subject=subject,
        recipient=recipient,
        sender=worker.SENDER,
        account_id=account.id,
        channel="email",
        purpose="courtesy",
        body="test" if scenario == "wrong_body" else "Collaudo GAIA",
    )
    mail = EmailMessage()
    mail["To"], mail["Subject"], mail["X-GAIA-Communication-ID"] = recipient, subject, str(uuid4())
    mail.set_content("collaudo")
    mail.add_attachment(
        b"wrong" if scenario == "mismatch" else b"pdf",
        maintype="application",
        subtype="pdf",
        filename="avviso.pdf",
    )
    if scenario == "extra":
        mail.add_attachment(b"other", maintype="application", subtype="pdf", filename="altro.pdf")
    if scenario == "wrong_account":
        account.id = uuid4()
    session = MagicMock()
    session.return_value.__enter__.return_value.get.return_value = msg
    monkeypatch.setattr(worker, "SessionLocal", session)
    monkeypatch.setattr(
        worker, "checked_pdf", lambda db, m: SimpleNamespace(read_bytes=lambda: b"pdf")
    )
    with patch.object(worker.SMTPAdapter, "send") as transport:
        if scenario == "ok":
            worker.TrialSMTP().send(account, recipient, mail.as_bytes())
            transport.assert_called_once()
        else:
            with pytest.raises(worker.SafeFailure):
                worker.TrialSMTP().send(account, recipient, mail.as_bytes())
            transport.assert_not_called()


@pytest.mark.parametrize("scenario", ["empty", "select_error", "search_error", "match"])
def test_email_receipts(monkeypatch, scenario):
    account = SimpleNamespace(id=uuid4())
    session = MagicMock()
    session.return_value.__enter__.return_value.execute.return_value.all.return_value = (
        [] if scenario == "empty" else [("<id>", "Ufficio@example.org")]
    )
    monkeypatch.setattr(worker, "SessionLocal", session)
    client = MagicMock()
    client.select.return_value = ("NO" if scenario == "select_error" else "OK", [])
    client.uid.return_value = ("NO" if scenario == "search_error" else "OK", [b"1 2"])
    transport = worker.TrialIMAP()
    monkeypatch.setattr(transport, "connect", lambda account: client)
    monkeypatch.setattr(transport, "_read", lambda client, uid: bytes([uid]))
    monkeypatch.setattr(
        worker,
        "parse",
        lambda raw, channel: SimpleNamespace(
            correlated_id="<id>",
            recipient="ufficio@example.org" if raw == bytes([2]) else "altro@example.org",
        ),
    )
    if scenario in ("select_error", "search_error"):
        with pytest.raises(worker.SafeFailure):
            list(transport.fetch(account, "1", 0))
    else:
        assert list(transport.fetch(account, "1", 0)) == (
            [] if scenario == "empty" else [("1", 2, bytes([2]))]
        )
    if scenario != "empty":
        client.logout.assert_called_once()


def test_worker_entrypoint(monkeypatch):
    import trial_settings

    from app.core import database

    monkeypatch.setattr(trial_settings, "CHANNEL", "email")
    monkeypatch.setattr(
        database,
        "engine",
        SimpleNamespace(url=SimpleNamespace(host="db", database=worker.DATABASE)),
    )
    with (
        patch("app.modules.communications.worker.Worker") as cls,
        patch("time.sleep", side_effect=KeyboardInterrupt),
        pytest.raises(KeyboardInterrupt),
    ):
        runpy.run_path(worker.__file__, run_name="__main__")
    cls.return_value.tick.assert_called_once()
