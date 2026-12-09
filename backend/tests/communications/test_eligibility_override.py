from uuid import UUID

import pytest
from sqlalchemy import select

from app.models.application_user import ApplicationUser
from app.modules.communications import models
from app.modules.communications.policy import Conflict
from app.modules.ruolo.notice_register_models import NoticeDocument

from .conftest import approved, create
from .test_worker_receipts import FakeSMTP, run_job


def role(api, value):
    with api.session() as db:
        db.get(ApplicationUser, 1).role = value
        db.commit()


def review(api, channel):
    return api.client.get(
        f"/communications/ruolo/candidates/{api.source_id}/override-preview",
        params={"channel": channel},
    )


def request_draft(api, override, channel="pec"):
    return api.client.post(
        "/communications/messages",
        json={
            "source_entity_id": str(api.source_id),
            "channel": channel,
            "subject": "Test",
            "recipient": "recipient@example.org",
            "body": "Test",
            "eligibility_override": override,
        },
    )


def requested(api, channel, reason="Copia richiesta dall'ufficio"):
    response = review(api, channel)
    assert response.status_code == 200, response.text
    assert response.json()["warnings"]
    return {"confirmed": True, "fingerprint": response.json()["fingerprint"], "reason": reason}


def ruolo_access(api, enabled):
    with api.session() as db:
        db.get(ApplicationUser, 1).module_ruolo = enabled
        db.commit()


@pytest.mark.parametrize("channel", ["pec", "email"])
def test_operator_confirms_warnings_at_every_step_and_is_audited(api, channel, monkeypatch):
    api.summary.update(payment_status="paid", saldo_amount="0")
    role(api, "admin")
    override = requested(api, channel, reason=None)
    assert request_draft(api, None, channel).status_code == 409
    assert request_draft(api, {**override, "confirmed": False}, channel).status_code == 422
    message = approved(api, channel, eligibility_override=override)
    base = f"/communications/messages/{message['id']}"
    audit = next(
        e for e in api.client.get(f"{base}/events").json() if e["kind"] == "eligibility_override"
    )
    assert audit["actor_id"] == 1 and audit["detail"]["reason"] is None
    assert "saldo_non_esigibile" in str(audit["detail"]["blocks"])
    command = {"expected_version": 1}
    queued = api.client.post(f"{base}/dispatch", json=command)
    assert queued.status_code == 202, queued.text
    smtp = FakeSMTP()
    ruolo_access(api, False)
    with pytest.raises(Conflict, match="non più autorizzato"):
        run_job(api, UUID(queued.json()["id"]), monkeypatch, smtp)
    assert smtp.sent == []
    ruolo_access(api, True)
    run_job(api, UUID(queued.json()["id"]), monkeypatch, smtp)
    assert len(smtp.sent) == 1
    assert review(api, channel).status_code == 409
    other = "email" if channel == "pec" else "pec"
    second = approved(api, other, eligibility_override=requested(api, other))
    assert second["id"] != message["id"]


def test_eligible_notice_has_no_warnings_and_rejects_a_confirmation(api):
    assert review(api, "pec").json() == {"warnings": [], "fingerprint": None}
    stale = {"confirmed": True, "fingerprint": "a" * 64}
    assert request_draft(api, stale).status_code == 409


def test_confirmation_requires_an_operator_who_manages_notices(api):
    api.summary["reminder_enabled"] = False
    override = requested(api, "pec")
    role(api, "operator")
    assert review(api, "pec").status_code == 403
    assert request_draft(api, override).status_code == 403


def test_override_cannot_be_reused_or_survive_source_changes(api):
    api.summary["reminder_enabled"] = False
    override = requested(api, "pec")
    assert request_draft(api, override, "email").status_code == 409
    assert request_draft(api, {**override, "reason": "x" * 501}).status_code == 422
    message = create(api, eligibility_override=override)
    api.summary["reminder_enabled"] = True
    assert request_draft(api, override).status_code == 409
    result = api.client.post(
        f"/communications/messages/{message['id']}/validate", json={"expected_version": 1}
    )
    assert result.status_code == 409 and "cambiati" in result.text
    with api.session() as db:
        doc = db.scalar(
            select(NoticeDocument).where(NoticeDocument.source_system == "gaia_batch_item")
        )
        doc.tax_code = "DIFFERENT"
        db.commit()
    assert "destinatario_discordante" in review(api, "pec").text
    assert request_draft(api, override).status_code == 409
    with api.session() as db:
        assert db.scalar(select(models.CommunicationJob)) is None
