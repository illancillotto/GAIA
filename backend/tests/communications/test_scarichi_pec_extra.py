"""Additional PECs of a scarichi taxpayer. Every address and code below is invented."""

from uuid import UUID, uuid4

import pytest
from sqlalchemy import select

from app.modules.communications import models, receipts, scarichi_source
from app.modules.communications.policy import Conflict, sha256
from app.modules.ruolo.notice_register_models import NoticeEvidence
from app.modules.ruolo.scarichi.models import ScarichiAudit, ScarichiNotice, ScarichiPayer

from . import test_scarichi_pec as base
from .test_scarichi_pec import PEC, SCARICHI_ONLY, TAX_CODE, _subject, approve, draft
from .test_worker_receipts import FakeSMTP, pec_raw, run_job, verified

api = base.api  # The Scarichi outbox fixture, requested by name.

EXTRA = "liquidatore.finto@pec.example.org"
PATH = f"/ruolo/scarichi/recipients/{TAX_CODE}/extra-pecs"
FORM = {"label": "Liquidatore", "reference": "Nota prot. 123/2026", "reason": "Liquidazione"}


def add(api, address=EXTRA, expected=201, user=SCARICHI_ONLY, **changes):
    return api.call("POST", PATH, expected, user=user, json=FORM | {"address": address} | changes)


def extra_draft(api, address=EXTRA, expected=201, **body):
    return draft(api, expected, additional=True, recipient=address, **body)


def dispatch(api, value):
    path = f"/communications/messages/{value['id']}/dispatch"
    return UUID(api.call("POST", path, 202, json={"expected_version": value["version"]})["id"])


def test_approver_adds_lists_and_revokes_additional_pecs_with_audit(api):
    row = add(api, address="Liquidatore.Finto@PEC.example.org")
    assert row["address"] == EXTRA and row["state"] == "active" and row["label"] == "Liquidatore"
    add(api, user=2, expected=403)
    assert api.call("GET", PATH, user=2) == {"items": [row], "max_active": 3}
    recipients = api.call("GET", "/ruolo/scarichi/years/2024/recipients")["items"]
    assert [item["address"] for item in recipients[0]["extra_pecs"]] == [EXTRA]
    path = f"/ruolo/scarichi/extra-pecs/{row['id']}"
    api.call("DELETE", path, 422, json={})
    revoked = api.call("DELETE", path, json={"reason": "Liquidazione chiusa"})
    assert revoked["state"] == "revoked" and revoked["revoke_reason"] == "Liquidazione chiusa"
    assert revoked["revoked_by"] == SCARICHI_ONLY and revoked["revoked_at"]
    assert "già ritirata" in api.call("DELETE", path, 409, json={"reason": "x"})["detail"]
    api.call("DELETE", f"/ruolo/scarichi/extra-pecs/{uuid4()}", 404, json={"reason": "x"})
    assert api.call("GET", PATH)["items"][0]["state"] == "revoked"
    assert api.call("GET", "/ruolo/scarichi/years/2024/recipients")["items"][0]["extra_pecs"] == []
    assert add(api)["state"] == "active"
    with api.session() as db:
        rows = db.scalars(select(ScarichiAudit).order_by(ScarichiAudit.id)).all()
        assert [row.action for row in rows] == [
            "extra_pec_add",
            "extra_pec_revoke",
            "extra_pec_add",
        ]
        assert rows[0].entity == f"payer:{TAX_CODE}" and rows[0].reason == "Liquidazione"
        assert rows[1].reason == "Liquidazione chiusa"


def test_additional_pecs_are_validated_and_limited_to_three(api):
    assert "PEC principale" in add(api, address=PEC, expected=409)["detail"]
    with api.session() as db:
        payer = db.get(ScarichiPayer, (2024, TAX_CODE))
        payer.subject_id = _subject(db, pec="utenze@pec.example.org").id
        db.commit()
    assert "PEC principale" in add(api, address="utenze@pec.example.org", expected=409)["detail"]
    add(api, address="non-una-pec", expected=422)
    add(api, expected=422, reason="")
    add(api, expected=422, reference=" ")
    api.call(
        "POST",
        "/ruolo/scarichi/recipients/00000000011/extra-pecs",
        404,
        json=FORM | {"address": EXTRA},
    )
    add(api)
    assert "già registrata" in add(api, expected=409)["detail"]
    add(api, address="due@pec.example.org")
    add(api, address="tre@pec.example.org")
    assert "Al massimo 3" in add(api, address="quattro@pec.example.org", expected=409)["detail"]


def test_one_message_per_additional_pec_with_its_own_reservation(api):
    add(api)
    main = draft(api)
    extra = extra_draft(api, address="Liquidatore.Finto@pec.example.org")
    assert extra["purpose"] == "pec_additional" and extra["recipient"].lower() == EXTRA
    assert (extra["subject"], extra["body"]) == (main["subject"], main["body"])
    assert [part["sha256"] for part in extra["attachments"]] == [
        part["sha256"] for part in main["attachments"]
    ]
    assert "aperta per questo avviso" in extra_draft(api, expected=409)["detail"]
    approved_main = approve(api, main)
    approved = approve(api, extra)
    assert approved_main["active_key"] == main["notice_number"]
    assert approved["active_key"] == f"{main['notice_number']} P{sha256(EXTRA.encode())[:12]}"
    status = api.call("GET", f"/ruolo/scarichi/notices/{api.notice_id}/delivery", user=2)
    assert status["extras"] == [
        {
            "id": status["extras"][0]["id"],
            "address": EXTRA,
            "label": "Liquidatore",
            "message": {
                "id": extra["id"], "state": "approved", "unverified": False,
                "recipient": extra["recipient"], "sent_at": None,
            },
        }
    ]
    assert status["extras_missing"] == 0
    assert [row["recipient"].lower() for row in status["channels"]["pec"]][1] == EXTRA
    [item] = api.call("GET", "/ruolo/scarichi/dispatch")["items"]
    last = item["message"]
    assert (last["id"], last["state"]) == (main["id"], "approved")
    assert item["extras"][0]["message"]["id"] == extra["id"]


def test_additional_pec_requests_must_name_an_active_address(api):
    add(api)
    assert "indirizzo PEC registrato" in draft(api, 409, additional=True)["detail"]
    detail = draft(api, 409, additional=True, channel="email", recipient=EXTRA)["detail"]
    assert "indirizzo PEC registrato" in detail
    assert (
        "non registrata"
        in extra_draft(api, address="altro@pec.example.org", expected=409)["detail"]
    )
    with api.session() as db:
        db.get(ScarichiPayer, (2024, TAX_CODE)).pec = EXTRA
        db.commit()
    assert "PEC principale" in extra_draft(api, expected=409)["detail"]


def test_additional_pecs_leave_even_when_the_main_pec_is_missing(api, monkeypatch):
    add(api)
    with api.session() as db:
        db.get(ScarichiPayer, (2024, TAX_CODE)).pec = None
        db.commit()
    assert "senza PEC" in draft(api, 409)["detail"]
    extra = approve(api, extra_draft(api))
    status = api.call("GET", f"/ruolo/scarichi/notices/{api.notice_id}/delivery")
    assert status["pec"]["blocker"] and status["extras"][0]["message"]["state"] == "approved"
    [item] = api.call("GET", "/ruolo/scarichi/dispatch")["items"]
    assert item["message"] is None and item["blocker"]
    smtp = FakeSMTP()
    run_job(api, dispatch(api, extra), monkeypatch, smtp=smtp)
    assert [row[1].lower() for row in smtp.sent] == [EXTRA]
    with api.session() as db:
        message = db.get(models.CommunicationMessage, UUID(extra["id"]))
        assert message.state == "submitted"
        account = db.get(models.CommunicationAccount, api.account_ids[0])
        raw = pec_raw(identifier=message.technical_id, recipient=EXTRA)
        receipts.ingest(db, account, raw, parser=verified)
        db.flush()
        evidence = db.scalar(
            select(NoticeEvidence).where(NoticeEvidence.source_system == "gaia_communications")
        )
        assert evidence.original_json["recipient"].lower() == EXTRA
        assert evidence.original_json["purpose"] == "pec_additional"
        db.commit()


def test_a_revoked_additional_pec_stops_the_message_not_yet_sent(api, monkeypatch):
    row = add(api)
    extra = approve(api, extra_draft(api))
    identity = dispatch(api, extra)
    api.call("DELETE", f"/ruolo/scarichi/extra-pecs/{row['id']}", json={"reason": "Revocato"})
    smtp = FakeSMTP()
    with pytest.raises(Conflict, match="ritirata"):
        run_job(api, identity, monkeypatch, smtp=smtp)
    assert smtp.sent == []
    status = api.call("GET", f"/ruolo/scarichi/notices/{api.notice_id}/delivery")
    assert status["extras"] == [] and status["extras_missing"] == 0
    assert status["channels"]["pec"][0]["recipient"].lower() == EXTRA


def test_failed_or_missing_additional_pecs_are_still_to_write(api):
    add(api)
    add(api, address="due@pec.example.org", label="Curatore")
    extra = extra_draft(api)
    with api.session() as db:
        db.get(models.CommunicationMessage, UUID(extra["id"])).state = "failed"
        db.commit()
    status = api.call("GET", f"/ruolo/scarichi/notices/{api.notice_id}/delivery")
    assert status["extras_missing"] == 2
    assert [row["label"] for row in status["extras"]] == ["Curatore", "Liquidatore"]
    assert extra_draft(api)["state"] == "draft"


def test_additional_purpose_is_scarichi_only_and_keys_follow_the_purpose(api):
    created = api.call(
        "POST",
        "/communications/messages",
        409,
        user=1,
        json={
            "source_entity_id": str(uuid4()),
            "channel": "pec",
            "recipient": EXTRA,
            "purpose": "pec_additional",
        },
    )
    assert "soltanto per gli avvisi scarichi" in created["detail"]
    with api.session() as db:
        notice = db.get(ScarichiNotice, api.notice_id)
        main = models.CommunicationMessage(
            notice_number="2X", purpose="pec_notice", recipient=PEC, source_entity_id=notice.id
        )
        assert scarichi_source.delivery_key(db, main) == "2X"
        email = models.CommunicationMessage(channel="email", recipient="x@example.org")
        assert scarichi_source.check_recipient(db, notice, email) is None
