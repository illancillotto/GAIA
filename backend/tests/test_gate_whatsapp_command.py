import asyncio
import json
import uuid
from dataclasses import replace
from datetime import date, time, timedelta

import httpx
import pytest
from fastapi import HTTPException
from sqlalchemy import select
from test_presenze_whatsapp_admin import _collaborator, _user
from test_presenze_whatsapp_admin import db as db

from app.modules.operazioni.models.gate_mobile_sync_run import GateMobileActionReceipt
from app.modules.operazioni.models.organizational import OperatorProfile
from app.modules.presenze.models import PresenzeDailyPunch, PresenzeDailyRecord
from app.modules.presenze.services import gate_notice_commands as notices
from app.modules.presenze.services import gate_whatsapp_command as command
from app.modules.presenze.services import whatsapp_manual_preview as preview
from app.modules.presenze.services import whatsapp_manual_send as sending
from app.modules.presenze.services.whatsapp_config import environment_whatsapp_config
from app.modules.presenze.whatsapp_models import PresenzeWhatsAppMessage

REASON = "doppia timbratura alle 14:00: fai il cambio verso dell'uscita."


@pytest.fixture
def sample(db, monkeypatch):
    user = _user(db)
    user.role = "hr_manager"
    collaborator = _collaborator(db, user.id)
    db.add(OperatorProfile(user_id=user.id, phone="+393331234567", is_active=True))
    record = PresenzeDailyRecord(
        collaborator_id=collaborator.id,
        application_user_id=user.id,
        work_date=date.today() - timedelta(days=10),
        teo_minutes=480,
        validation_status="pending",
    )
    db.add(record)
    db.flush()
    db.add(PresenzeDailyPunch(daily_record_id=record.id, sequence=1, entry_time=time(8)))
    db.commit()
    config = replace(environment_whatsapp_config(), provider="dry_run", min_delay_seconds=25)
    monkeypatch.setattr(preview, "load_whatsapp_config", lambda _: config)
    monkeypatch.setattr(sending, "load_whatsapp_config", lambda _: config)
    monkeypatch.setattr(sending, "is_within_send_window", lambda *args: True)
    return record, user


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


def test_sends_with_gate_reason_and_replays_ack(db, sample):
    record, user = sample
    item = action(record, user)
    kind, body = command.run_whatsapp_command(db, item)
    assert kind == "ack" and body["details"] == {"status": "DRY_RUN", "record_id": str(record.id)}
    message = db.scalar(select(PresenzeWhatsAppMessage))
    assert REASON in message.text_body and message.days_json[0]["requested_by_user_id"] == user.id
    assert command.run_whatsapp_command(db, item) == ("ack", body)
    assert (
        db.scalar(
            select(PresenzeWhatsAppMessage.id).where(PresenzeWhatsAppMessage.id != message.id)
        )
        is None
    )


def test_deferred_refusals_keep_the_command_queued(db, sample, monkeypatch):
    record, user = sample
    monkeypatch.setattr(sending, "is_within_send_window", lambda *args: False)
    item = action(record, user)
    assert command.run_whatsapp_command(db, item) is None
    assert db.get(GateMobileActionReceipt, item["id"]) is None
    monkeypatch.setattr(sending, "is_within_send_window", lambda *args: True)
    assert command.run_whatsapp_command(db, item)[0] == "ack"


@pytest.mark.parametrize(
    ("mutation", "code", "retryable"),
    [
        ("validated", "GAIA_WHATSAPP_REFUSED", False),
        ("short_reason", "GAIA_WHATSAPP_INVALID", False),
        ("no_record", "GAIA_WHATSAPP_INVALID", False),
        ("phone", "GAIA_CONTACT_PHONE_MISSING", False),
        ("bad_phone", "GAIA_WHATSAPP_INVALID", False),
        ("no_user", "GAIA_WHATSAPP_REFUSED", False),
        ("unreachable", "GAIA_WHATSAPP_REFUSED", True),
    ],
)
def test_refusals_fail_with_readable_reason(db, sample, monkeypatch, mutation, code, retryable):
    record, user = sample
    item = action(record, user)
    if mutation == "validated":
        record.validation_status = "validated"
    if mutation == "short_reason":
        item["payload_json"]["reason"] = "x"
    if mutation == "no_record":
        del item["payload_json"]["record_id"]
    if mutation == "phone":
        db.scalar(select(OperatorProfile)).phone = None
    if mutation == "bad_phone":
        item["payload_json"]["phone"] = "123"
    if mutation == "no_user":
        item["payload_json"]["phone"] = "+393339999999"
        db.get(command.PresenzeCollaborator, record.collaborator_id).application_user_id = None
    if mutation == "unreachable":

        def refuse(*args):
            raise HTTPException(502, "Impossibile verificare il numero")

        monkeypatch.setattr(command, "send_manual", refuse)
    db.commit()
    kind, body = command.run_whatsapp_command(db, item)
    assert (kind, body["error_code"], body["retryable"]) == ("fail", code, retryable)
    assert body["message"] and db.get(GateMobileActionReceipt, item["id"]) is None
    if mutation == "phone":
        assert body["message"].startswith("Numero WhatsApp mancante")


def test_phone_entered_in_gate_is_saved_before_sending(db, sample):
    record, user = sample
    db.scalar(select(OperatorProfile)).phone = None
    db.commit()
    kind, _ = command.run_whatsapp_command(db, action(record, user, phone="0039 333 111-2233"))
    assert kind == "ack"
    assert db.scalar(select(OperatorProfile)).phone == "+393331112233"


def test_author_must_see_the_day(db, sample):
    record, _ = sample
    outsider = _user(db, "hr2")
    outsider.role = "hr_manager"
    outsider.module_presenze = False
    db.commit()
    kind, body = command.run_whatsapp_command(db, action(record, outsider))
    assert kind == "fail" and "non abilitato" in body["message"]


@pytest.mark.parametrize("role", ["admin", "super_admin", "operator", "viewer", None])
def test_only_hr_can_send(db, sample, role):
    record, user = sample
    if role is None:
        item = action(record, user, gaia_user_id="999999")
    else:
        item = action(record, _user(db, f"u-{role}"))
        db.get(type(user), int(item["payload_json"]["gaia_user_id"])).role = role
        db.commit()
    kind, body = command.run_whatsapp_command(db, item)
    assert (kind, body["error_code"], body["retryable"]) == ("fail", "GAIA_WHATSAPP_HR_ONLY", False)
    assert db.scalar(select(PresenzeWhatsAppMessage)) is None
    assert db.get(GateMobileActionReceipt, item["id"]) is None


def test_interrupted_send_is_never_repeated(db, sample):
    record, user = sample
    item = action(record, user)
    db.add(GateMobileActionReceipt(action_id=item["id"], payload_hash="0" * 64, acknowledgement={}))
    db.commit()
    kind, body = command.run_whatsapp_command(db, item)
    assert (kind, body["error_code"]) == ("fail", "GAIA_WHATSAPP_OUTCOME_UNCERTAIN")
    assert db.scalar(select(PresenzeWhatsAppMessage)) is None


def test_poll_completes_commands_and_tolerates_older_gate(db, sample):
    record, user = sample
    item = action(record, user)
    calls = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append((request.method, request.url.path))
        if request.method == "GET" and request.url.params["action_type"] != command.ACTION_TYPE:
            return httpx.Response(200, json={"actions": []})
        if request.method == "GET":
            return httpx.Response(
                200, json={"actions": [{"id": "other", "action_type": "x"}, item]}
            )
        assert json.loads(request.content)["gaia_entity_type"] == "presenze_whatsapp_message"
        return httpx.Response(200, json={})

    asyncio.run(poll(db, handler))
    assert ("POST", f"{notices.PATH}/{item['id']}/ack") in calls
    asyncio.run(poll(db, lambda request: httpx.Response(400, json={})))


def test_poll_leaves_deferred_commands_untouched(db, sample, monkeypatch):
    record, user = sample
    monkeypatch.setattr(sending, "is_within_send_window", lambda *args: False)
    methods = []

    def handler(request):
        methods.append(request.method)
        if request.url.params["action_type"] != command.ACTION_TYPE:
            return httpx.Response(200, json={"actions": []})
        return httpx.Response(200, json={"actions": [action(record, user)]})

    asyncio.run(poll(db, handler))
    assert methods == ["GET", "GET", "GET"]


async def poll(db, handler):
    async with httpx.AsyncClient(
        base_url="https://gate.test", transport=httpx.MockTransport(handler)
    ) as client:
        await notices.process_notice_commands(db, client, {})
