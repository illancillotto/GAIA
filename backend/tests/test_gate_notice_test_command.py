import uuid
from contextlib import contextmanager

import pytest
from fastapi import HTTPException
from test_presenze_whatsapp_admin import _user
from test_presenze_whatsapp_admin import db as db

from app.models.application_user import ApplicationUserRole
from app.modules.operazioni.models.gate_mobile_sync_run import GateMobileActionReceipt
from app.modules.presenze.services import gate_notice_test_command as command
from app.modules.presenze.services.whatsapp_config import environment_whatsapp_config
from app.modules.presenze.services.whatsapp_waha import WhatsAppSendError, WhatsAppSendResult


class FakeSender:
    def __init__(self, known=True, error=None):
        self.known, self.error, self.sent = known, error, []

    def check_number(self, phone):
        return self.known

    def send_text(self, phone, text):
        if self.error:
            raise self.error
        self.sent.append((phone, text))
        return WhatsAppSendResult("SENT", "waha", "id-1")


@pytest.fixture
def outbox(monkeypatch):
    sent = []
    monkeypatch.setattr(command, "send_email", lambda **mail: sent.append(mail))
    return sent


@pytest.fixture
def waha(monkeypatch):
    config = environment_whatsapp_config()
    monkeypatch.setattr(command, "load_whatsapp_config", lambda _db: config)
    state = {"sender": FakeSender(), "providers": []}

    def build(runtime):
        state["providers"].append(runtime.provider)
        if isinstance(state["sender"], Exception):
            raise state["sender"]
        return state["sender"]

    monkeypatch.setattr(command, "build_whatsapp_sender", build)
    return state


def action(user, **payload):
    return {
        "id": str(uuid.uuid4()),
        "action_type": command.ACTION_TYPE,
        "payload_json": {"gaia_user_id": str(user.id), **payload},
    }


def test_email_test_is_sent_once_and_replays_ack(db, outbox):
    user = _user(db)
    item = action(user, channel="email", email=" hr.prova@example.org ")
    kind, body = command.run_test_command(db, item)
    assert kind == "ack" and body["details"] == {"status": "SENT", "to": "hr***@example.org"}
    assert (
        outbox[0]["to_email"] == "hr.prova@example.org" and "Mario Rossi" in outbox[0]["text_body"]
    )
    assert command.run_test_command(db, item) == ("ack", body)
    assert len(outbox) == 1


def test_whatsapp_test_goes_through_waha_even_in_dry_run(db, waha):
    user = _user(db)
    kind, body = command.run_test_command(
        db, action(user, channel="whatsapp", phone="0039 333 123-4567")
    )
    assert kind == "ack" and body["details"] == {"status": "SENT", "to": "+393***567"}
    assert waha["providers"] == ["waha"] and waha["sender"].sent[0][0] == "+393331234567"
    kind, _ = command.run_test_command(db, action(user, channel="whatsapp", phone="393331234567"))
    assert kind == "ack" and waha["sender"].sent[1][0] == "+393331234567"


@pytest.mark.parametrize(
    ("payload", "message"),
    [
        ({"channel": "email", "email": "non-valida"}, "email non valido"),
        ({"channel": "sms"}, "Canale"),
        ({"channel": "whatsapp", "phone": "12"}, "Numero di telefono"),
    ],
)
def test_invalid_requests_fail_without_sending(db, outbox, payload, message):
    user = _user(db)
    kind, body = command.run_test_command(db, action(user, **payload))
    assert (kind, body["error_code"]) == ("fail", "GAIA_TEST_INVALID") and message in body[
        "message"
    ]
    assert outbox == [] and db.query(GateMobileActionReceipt).count() == 0


def test_author_without_presenze_module_is_refused(db, outbox):
    user = _user(db)
    user.module_presenze = False
    db.commit()
    kind, body = command.run_test_command(db, action(user, channel="email", email="a@example.org"))
    assert (kind, body["message"]) == ("fail", "Utente non abilitato al modulo Presenze")
    user.role = ApplicationUserRole.SUPER_ADMIN.value
    db.commit()
    assert (
        command.run_test_command(db, action(user, channel="email", email="a@example.org"))[0]
        == "ack"
    )


def test_smtp_refusal_releases_the_receipt(db, monkeypatch):
    user = _user(db)

    def refuse(**mail):
        raise HTTPException(503, "Email delivery is not enabled")

    monkeypatch.setattr(command, "send_email", refuse)
    item = action(user, channel="email", email="a@example.org")
    kind, body = command.run_test_command(db, item)
    assert (kind, body["error_code"], body["message"]) == (
        "fail",
        "GAIA_EMAIL_FAILED",
        "Email delivery is not enabled",
    )
    assert db.get(GateMobileActionReceipt, item["id"]) is None


def test_interrupted_email_is_not_sent_again(db, monkeypatch):
    user = _user(db)

    def drop(**mail):
        raise OSError("connection reset")

    monkeypatch.setattr(command, "send_email", drop)
    item = action(user, channel="email", email="a@example.org")
    assert command.run_test_command(db, item)[1]["error_code"] == "GAIA_EMAIL_OUTCOME_UNCERTAIN"
    kind, body = command.run_test_command(db, item)
    assert (kind, body["error_code"]) == ("fail", "GAIA_EMAIL_OUTCOME_UNCERTAIN")


@pytest.mark.parametrize(
    ("sender", "code", "message", "retryable"),
    [
        (FakeSender(known=False), "GAIA_WHATSAPP_REFUSED", "Numero senza WhatsApp", False),
        (ValueError("missing"), "GAIA_WHATSAPP_REFUSED", "WAHA non configurato in GAIA", False),
        (
            FakeSender(error=WhatsAppSendError("WAHA HTTP 503", retryable=True, code="http_503")),
            "GAIA_WHATSAPP_REFUSED",
            "WAHA HTTP 503",
            True,
        ),
        (
            FakeSender(
                error=WhatsAppSendError("timeout", retryable=True, code="timeout", uncertain=True)
            ),
            "GAIA_WHATSAPP_OUTCOME_UNCERTAIN",
            command.UNCERTAIN,
            False,
        ),
    ],
)
def test_whatsapp_failures(db, waha, sender, code, message, retryable):
    user = _user(db)
    waha["sender"] = sender
    item = action(user, channel="whatsapp", phone="+393331234567")
    kind, body = command.run_test_command(db, item)
    assert (kind, body["error_code"], body["message"], body["retryable"]) == (
        "fail",
        code,
        message,
        retryable,
    )
    kept = db.get(GateMobileActionReceipt, item["id"]) is not None
    assert kept == (code == "GAIA_WHATSAPP_OUTCOME_UNCERTAIN")
    if kept:
        assert command.run_test_command(db, item)[1]["error_code"] == code


def test_whatsapp_test_waits_while_reminders_are_sending(db, waha, monkeypatch):
    user = _user(db)

    @contextmanager
    def busy(_db):
        yield False

    monkeypatch.setattr(command, "_advisory_lock", busy)
    assert (
        command.run_test_command(db, action(user, channel="whatsapp", phone="+393331234567"))
        is None
    )
    assert waha["providers"] == []
