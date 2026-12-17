"""A main PEC refused by the provider, then written to the corrected address. Invented data."""

from uuid import UUID

import pytest
from sqlalchemy import select

from app.modules.communications import models
from app.modules.communications.receipt_details import PENDING_EVENT
from app.modules.ruolo.scarichi.models import ScarichiPayer

from . import test_scarichi_pec as base
from .test_scarichi_pec import PEC, TAX_CODE, approve, draft
from .test_scarichi_pec_extra import EXTRA, add, dispatch, extra_draft
from .test_worker_receipts import FakeSMTP, run_job

api = base.api  # The Scarichi outbox fixture, requested by name.

NEW = "ente.corretto@pec.example.org"


def sent(api, monkeypatch):
    value = approve(api, draft(api))
    run_job(api, dispatch(api, value), monkeypatch, smtp=FakeSMTP())
    return value


def receipt(api, value, *kinds, state=None):
    with api.session() as db:
        message = db.get(models.CommunicationMessage, UUID(value["id"]))
        message.state = state or message.state
        for kind in kinds:
            detail = {"receipt_id": kind, "receipt_kind": kind}
            db.add(
                models.CommunicationEvent(
                    aggregate_id=message.id, kind=PENDING_EVENT, detail=detail
                )
            )
        db.commit()


def correct(api, address=NEW):
    with api.session() as db:
        db.get(ScarichiPayer, (2024, TAX_CODE)).pec = address
        db.commit()


def outcome(api):
    [item] = api.call("GET", "/ruolo/scarichi/dispatch")["items"]
    return item["message"] and item["message"]["state"], item["rewritable"]


@pytest.mark.parametrize(
    "kinds,state", [(("accepted", "not_delivered"), None), ((), "not_delivered")]
)
def test_a_refused_pec_is_written_again_to_the_corrected_address(api, monkeypatch, kinds, state):
    assert outcome(api) == (None, False)
    old = sent(api, monkeypatch)
    assert outcome(api) == ("submitted", False)
    receipt(api, old, *kinds, state=state)
    assert outcome(api) == ("not_delivered", False)
    assert "già una comunicazione" in draft(api, 409)["detail"]
    correct(api)
    assert outcome(api) == ("not_delivered", True)
    new = draft(api)
    assert (old["recipient"], new["recipient"]) == (PEC, NEW)
    assert outcome(api) == ("draft", False)
    assert "già una comunicazione" in draft(api, 409)["detail"]
    approved = approve(api, new)
    assert approved["active_key"] == old["active_key"]
    smtp = FakeSMTP()
    run_job(api, dispatch(api, approved), monkeypatch, smtp=smtp)
    assert [row[1] for row in smtp.sent] == [NEW]
    with api.session() as db:
        kept = db.get(models.CommunicationMessage, UUID(old["id"]))
        assert (kept.state, kept.active_key) == (state or "submitted", None)
        event = db.scalar(
            select(models.CommunicationEvent).where(
                models.CommunicationEvent.aggregate_id == kept.id,
                models.CommunicationEvent.kind == "undelivered_rewritten",
            )
        )
        assert event.detail["message_id"] == new["id"]


def test_a_delivered_waiting_or_undecided_pec_is_never_written_again(api, monkeypatch):
    old = sent(api, monkeypatch)
    receipt(api, old, "accepted")
    correct(api)
    assert outcome(api) == ("accepted", False)
    receipt(api, old, "not_delivered")
    correct(api, None)
    assert outcome(api) == ("not_delivered", False)
    correct(api)
    receipt(api, old, "delivered")
    assert outcome(api) == ("delivered", False)
    assert "già una comunicazione" in draft(api, 409)["detail"]


def test_additional_pecs_keep_their_own_rule(api, monkeypatch):
    add(api)
    extra = approve(api, extra_draft(api))
    run_job(api, dispatch(api, extra), monkeypatch, smtp=FakeSMTP())
    receipt(api, extra, "not_delivered")
    assert "già una comunicazione" in extra_draft(api, address=EXTRA, expected=409)["detail"]


def test_the_list_tells_recipient_date_and_whether_the_receipt_is_verified(api, monkeypatch):
    path = "/ruolo/scarichi/dispatch"
    old = sent(api, monkeypatch)
    [item] = api.call("GET", path)["items"]
    assert (item["message"]["recipient"], item["message"]["unverified"]) == (PEC, False)
    assert item["message"]["sent_at"]
    receipt(api, old, "accepted", "delivered")
    [item] = api.call("GET", path)["items"]
    assert (item["message"]["state"], item["message"]["unverified"]) == ("delivered", True)
    [pec] = api.call("GET", f"{api.notice_path}/delivery")["channels"]["pec"]
    assert (pec["state"], pec["outcome"]) == ("submitted", "delivered")
    receipt(api, old, state="delivered")
    [item] = api.call("GET", path)["items"]
    assert (item["message"]["state"], item["message"]["unverified"]) == ("delivered", False)


def test_an_additional_pec_tells_its_own_outcome(api, monkeypatch):
    add(api)
    extra = approve(api, extra_draft(api))
    run_job(api, dispatch(api, extra), monkeypatch, smtp=FakeSMTP())
    receipt(api, extra, "accepted", "delivered")
    [item] = api.call("GET", "/ruolo/scarichi/dispatch")["items"]
    assert item["message"] is None
    assert item["extras"][0]["message"]["state"] == "delivered"
