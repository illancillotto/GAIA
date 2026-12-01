from uuid import UUID

import pytest
from ruolo.test_notice_register_api import _headers
from sqlalchemy import func, select

from app.modules.communications import models, policy
from app.modules.communications.transports import SafeFailure, Uncertain

from .conftest import approved, pdf
from .test_eligibility_override import requested, role
from .test_worker_receipts import FakeSMTP, queued, run_job

REGISTER = "/communications/register"


def failed_before_smtp(api, channel, **kwargs):
    message = approved(api, channel, **kwargs)
    base = f"/communications/messages/{message['id']}"
    job = api.client.post(base + "/dispatch", json={"expected_version": 1}).json()
    with api.session() as db:
        account = db.get(models.CommunicationAccount, UUID(message["account_id"]))
        account.version += 1
        db.get(models.CommunicationMessage, UUID(message["id"])).state = "failed"
        db.get(models.CommunicationJob, UUID(job["id"])).state = "failed"
        db.commit()
    return message, base


@pytest.mark.parametrize("channel", ["email", "pec"])
def test_failed_dispatch_prepares_one_new_review_with_current_account_and_original_parts(
    api, channel
):
    message, base = failed_before_smtp(api, channel)
    with api.session() as db:
        content = pdf(2)
        db.add(
            models.CommunicationAttachment(
                message_id=UUID(message["id"]),
                primary_document=False,
                filename="documento.pdf",
                content=content,
                sha256=policy.sha256(content),
                size=len(content),
                pages=2,
            )
        )
        db.commit()
    assert api.client.get(REGISTER).json()["items"][0]["can_resend"]
    assert not api.client.get(REGISTER, headers=_headers(2)).json()["items"][0]["can_resend"]
    command = {"expected_version": 1}
    assert api.client.post(base + "/resend", json=command, headers=_headers(2)).status_code == 403
    assert api.client.post(base + "/resend", json={"expected_version": 2}).status_code == 409
    draft = api.client.post(base + "/resend", json=command)
    assert draft.status_code == 200, draft.text
    new = draft.json()
    assert new["id"] != message["id"] and new["state"] == "draft"
    assert new["account_digest"] != message["account_digest"]
    assert [new[k] for k in ("recipient", "subject", "body")] == [
        message[k] for k in ("recipient", "subject", "body")
    ]
    assert [a["sha256"] for a in new["attachments"]] == [
        message["attachments"][0]["sha256"],
        policy.sha256(content),
    ]
    primary = (
        f"ROSSI_MARIO_{new['notice_number']}.pdf"
        if channel == "pec"
        else f"avviso-{new['id']}.pdf"
    )
    assert [a["filename"] for a in new["attachments"]] == [primary, "documento.pdf"]
    assert api.client.post(base + "/resend", json=command).json()["id"] == new["id"]
    assert api.client.get(base).json()["state"] == "failed"
    events = api.client.get(base + "/events").json()
    assert [e["detail"]["message_id"] for e in events if e["kind"] == "resend_prepared"] == [
        new["id"]
    ]
    next_base = "/communications/messages/" + new["id"]
    assert api.client.post(next_base + "/dispatch", json=command).status_code == 409
    assert api.client.post(next_base + "/validate", json=command).status_code == 200
    with api.session() as db:
        assert db.scalar(select(func.count()).select_from(models.CommunicationJob)) == 1


def test_resend_requires_renewed_super_admin_reason_and_preserves_reservation_on_failure(api):
    api.summary["reminder_enabled"] = False
    role(api, "super_admin")
    message, base = failed_before_smtp(api, "pec", eligibility_override=requested(api, "pec"))
    role(api, "admin")
    assert not api.client.get(REGISTER).json()["items"][0]["can_resend"]
    command = {"expected_version": 1, "reason": "Nuova richiesta"}
    assert api.client.post(base + "/resend", json=command).status_code == 403
    role(api, "super_admin")
    assert api.client.post(base + "/resend", json={"expected_version": 1}).status_code == 409
    assert api.client.get(base).json()["active_key"] == message["notice_number"]
    assert (
        api.client.post(base + "/resend", json=command).json()["eligibility_override"]["reason"]
        == "Nuova richiesta"
    )


@pytest.mark.parametrize(
    "smtp_error,allow",
    [(None, False), (Uncertain(), False), (SafeFailure("smtp_recipient_rejected"), True)],
)
def test_resend_requires_definitive_failure_and_rechecks_source(
    api, monkeypatch, smtp_error, allow
):
    message, job = queued(api)
    path = "/communications/messages/" + message["id"] + "/resend"
    command = {"expected_version": 1}
    assert api.client.post(path, json=command).status_code == 409
    run_job(api, job, monkeypatch, smtp=FakeSMTP(smtp_error))
    assert api.client.get(REGISTER).json()["items"][0]["can_resend"] is allow
    if allow:
        api.summary["saldo_amount"] = "9.50"
        assert "Dati dell'avviso cambiati" in api.client.post(path, json=command).json()["detail"]
        api.summary["saldo_amount"] = "10.00"
    assert api.client.post(path, json=command).status_code == (200 if allow else 409)
