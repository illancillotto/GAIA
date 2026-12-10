import uuid
from datetime import date

import pytest
from fastapi import HTTPException
from sqlalchemy import select
from test_gate_whatsapp_command import REASON
from test_gate_whatsapp_command import sample as sample
from test_presenze_whatsapp_admin import _user
from test_presenze_whatsapp_admin import db as db

from app.models.application_user import ApplicationUser
from app.modules.operazioni.models.gate_mobile_sync_run import GateMobileActionReceipt
from app.modules.presenze.models import PresenzeCollaborator
from app.modules.presenze.services import gate_email_command as command
from app.modules.presenze.whatsapp_models import PresenzeAnomalyEmail, PresenzeNoticeContact


@pytest.fixture
def outbox(monkeypatch):
    sent = []
    monkeypatch.setattr(command, "send_email", lambda **mail: sent.append(mail))
    return sent


def action(record, user, **payload):
    return {
        "id": str(uuid.uuid4()),
        "action_type": command.ACTION_TYPE,
        "payload_json": {
            "gaia_user_id": str(user.id),
            "record_id": str(record.id),
            "reason": REASON,
            **payload,
        },
    }


def test_sends_once_per_day_and_replays_ack(db, sample, outbox):
    record, user = sample
    item = action(record, user)
    kind, body = command.run_email_command(db, item)
    assert kind == "ack" and body["details"]["status"] == "SENT"
    assert outbox[0]["to_email"] == user.email and REASON in outbox[0]["text_body"]
    assert body["details"]["to"].endswith("@" + user.email.split("@")[1])
    assert command.run_email_command(db, item) == ("ack", body)
    kind, again = command.run_email_command(db, action(record, user))
    assert (kind, again["error_code"]) == ("fail", "GAIA_EMAIL_REFUSED")
    assert len(outbox) == 1


def test_entered_email_goes_to_the_notice_field_only(db, sample, outbox):
    record, user = sample
    account = user.email
    kind, _ = command.run_email_command(db, action(record, user, email=" mario.rossi@example.org "))
    assert kind == "ack" and outbox[0]["to_email"] == "mario.rossi@example.org"
    assert db.get(ApplicationUser, user.id).email == account
    contact = db.get(PresenzeNoticeContact, user.id)
    assert (contact.email, contact.updated_by_user_id) == ("mario.rossi@example.org", user.id)


def test_entered_email_replaces_the_previous_one(db, sample, outbox, monkeypatch):
    record, user = sample
    db.add(PresenzeNoticeContact(application_user_id=user.id, email="vecchia@example.org"))
    db.commit()
    assert command.run_email_command(db, action(record, user, email="a.b@example.org"))[0] == "ack"
    assert db.get(PresenzeNoticeContact, user.id).email == "a.b@example.org"
    assert outbox[0]["to_email"] == "a.b@example.org"


@pytest.mark.parametrize(
    ("mutation", "code"),
    [
        ("bad_address", "GAIA_CONTACT_EMAIL_MISSING"),
        ("bad_entered", "GAIA_EMAIL_INVALID"),
        ("short_reason", "GAIA_EMAIL_INVALID"),
        ("inactive", "GAIA_EMAIL_REFUSED"),
        ("today", "GAIA_EMAIL_REFUSED"),
        ("no_user", "GAIA_EMAIL_REFUSED"),
    ],
)
def test_refusals(db, sample, outbox, mutation, code):
    record, user = sample
    item = action(record, user)
    collaborator = db.get(PresenzeCollaborator, record.collaborator_id)
    if mutation == "bad_address":
        user.email = "senza-chiocciola"
    if mutation == "bad_entered":
        item["payload_json"]["email"] = "mario@"
    if mutation == "short_reason":
        item["payload_json"]["reason"] = "x"
    if mutation == "inactive":
        collaborator.is_active = False
    if mutation == "today":
        record.work_date = date.today()
    if mutation == "no_user":
        collaborator.application_user_id = None
    db.commit()
    kind, body = command.run_email_command(db, item)
    assert (kind, body["error_code"]) == ("fail", code)
    assert outbox == [] and db.get(GateMobileActionReceipt, item["id"]) is None


def test_smtp_refusal_allows_a_new_request(db, sample, monkeypatch):
    record, user = sample

    def refuse(**mail):
        raise HTTPException(503, "Email delivery is not enabled")

    monkeypatch.setattr(command, "send_email", refuse)
    item = action(record, user)
    kind, body = command.run_email_command(db, item)
    assert (kind, body["error_code"]) == ("fail", "GAIA_EMAIL_FAILED")
    assert db.scalar(select(PresenzeAnomalyEmail)).status == "FAILED"
    assert db.get(GateMobileActionReceipt, item["id"]) is None
    monkeypatch.setattr(command, "send_email", lambda **mail: None)
    assert command.run_email_command(db, action(record, user))[0] == "ack"


def test_lost_connection_is_never_resent(db, sample, monkeypatch, outbox):
    record, user = sample

    def drop(**mail):
        raise TimeoutError("timed out")

    monkeypatch.setattr(command, "send_email", drop)
    item = action(record, user)
    kind, body = command.run_email_command(db, item)
    assert (kind, body["error_code"]) == ("fail", "GAIA_EMAIL_OUTCOME_UNCERTAIN")
    assert db.scalar(select(PresenzeAnomalyEmail)).status == "UNKNOWN"
    assert command.run_email_command(db, item)[1]["error_code"] == "GAIA_EMAIL_OUTCOME_UNCERTAIN"
    assert (
        command.run_email_command(db, action(record, user))[1]["error_code"] == "GAIA_EMAIL_REFUSED"
    )


def test_author_must_see_the_day(db, sample, outbox):
    record, _ = sample
    outsider = _user(db, "capo")
    outsider.role = "viewer"
    db.commit()
    kind, _ = command.run_email_command(db, action(record, outsider))
    assert kind == "fail" and outbox == []
