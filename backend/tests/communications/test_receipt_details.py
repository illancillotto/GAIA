import runpy
import sys
from email.message import EmailMessage
from uuid import UUID, uuid4

import pytest
from ruolo.test_notice_register_api import _headers
from sqlalchemy import func, select

from app.modules.communications import (
    models,
    receipt_details,
    receipt_parser,
    receipt_review_backfill,
    receipts,
    store,
)
from app.modules.communications.policy import sha256
from app.modules.ruolo.notice_register_models import NoticeEvidence

from .test_worker_receipts import pec_raw, queued, run_job, verified


def _receipt_url(value):
    return f"/communications/messages/{value['id']}/receipt-status"


def _pending(db, message, raw):
    record = models.CommunicationReceipt(
        account_id=message.account_id,
        kind="unverified_pec",
        classification="unmatched",
        original=raw,
        sha256=sha256(raw),
    )
    db.add(record)
    db.flush()
    return record


def test_pending_hints_for_live_and_already_archived_receipts_do_not_create_evidence(
    api, monkeypatch
):
    monkeypatch.delenv("COMMUNICATIONS_PEC_CA_BUNDLE", raising=False)
    value, job = queued(api)
    run_job(api, job, monkeypatch)
    with api.session() as db:
        message = db.get(models.CommunicationMessage, UUID(value["id"]))
        account = db.get(models.CommunicationAccount, message.account_id)
        archived = _pending(db, message, pec_raw("accettazione", message.technical_id))
        raw = pec_raw(identifier=message.technical_id)
        live = receipts.ingest(db, account, raw)
        assert receipts.ingest(db, account, raw).id == live.id
        wrong = receipts.ingest(
            db, account, pec_raw(identifier=message.technical_id, recipient="recipient@exam_le.org")
        )
        unrelated_account = db.get(models.CommunicationAccount, api.account_ids[1])
        ordinary = receipts.ingest(db, unrelated_account, b"Subject: Unrelated\n\nBody")
        assert ordinary.message_id is None
        unrelated_account.channel = "pec"
        foreign = receipts.ingest(db, unrelated_account, raw)
        assert foreign.message_id is None
        assert wrong.message_id is None and live.message_id is None
        db.commit()
        archived_id, live_id, account_id = str(archived.id), str(live.id), account.id
        wrong_id, foreign_id = wrong.id, foreign.id

    response = api.client.get(_receipt_url(value), headers=_headers(2))
    assert response.headers["cache-control"] == "private, no-store"
    (pending,) = response.json()["pending"]
    assert pending["id"] == live_id and pending["kind"] == "delivered"
    assert response.json()["receipts"] == []
    assert receipt_review_backfill.backfill(api.session, account_id) == 1
    assert [item["id"] for item in api.client.get(_receipt_url(value)).json()["pending"]] == [
        live_id
    ]
    monkeypatch.setattr("app.core.database.SessionLocal", api.session)
    monkeypatch.setattr(
        sys, "argv", ["receipt_review_backfill", "--account-id", str(account_id), "--apply"]
    )
    monkeypatch.delitem(sys.modules, receipt_review_backfill.__name__)
    runpy.run_module(receipt_review_backfill.__name__, run_name="__main__")
    assert receipt_review_backfill.backfill(api.session, account_id, apply=True) == 0
    items = api.client.get(_receipt_url(value)).json()["pending"]
    assert {item["id"]: item["kind"] for item in items} == {
        archived_id: "accepted",
        live_id: "delivered",
    }
    assert api.client.get(_receipt_url(value), headers=_headers(3)).status_code == 403
    assert api.client.get(f"/communications/messages/{uuid4()}/receipt-status").status_code == 404
    # A receipt still to verify is readable from its message; those of others are not.
    path = f"/communications/messages/{value['id']}/receipts"
    original = api.client.get(f"{path}/{live_id}/original")
    assert original.status_code == 200 and original.content == raw
    assert api.client.get(f"{path}/{live_id}/original", headers=_headers(3)).status_code == 403
    assert api.client.get(f"{path}/{live_id}/content", headers=_headers(3)).status_code == 403
    for stranger in (wrong_id, foreign_id, uuid4()):
        for view in ("original", "content"):
            assert api.client.get(f"{path}/{stranger}/{view}").status_code == 404
    with api.session() as db:
        assert db.get(models.CommunicationMessage, UUID(value["id"])).state == "submitted"
        assert db.scalar(select(func.count()).select_from(NoticeEvidence)) == 0
        assert db.get(models.CommunicationReceipt, UUID(live_id)).original == raw


def test_preexisting_pending_hints_decode_archived_original_without_updating_evidence(api, monkeypatch):
    value, job = queued(api)
    run_job(api, job, monkeypatch)
    with api.session() as db:
        message = db.get(models.CommunicationMessage, UUID(value["id"]))
        records = [
            _pending(db, message, pec_raw("accettazione", message.technical_id)),
            _pending(db, message, _pec_with_reason(message.technical_id, "Casella piena")),
            _pending(db, message, b"Subject: unreadable report\r\n\r\nBody"),
        ]
        ids = [str(record.id) for record in records]
        for record in records:
            store.event(
                db, message.id, receipt_details.PENDING_EVENT,
                receipt_id=str(record.id), acquired_at=record.created_at.isoformat(),
            )
        db.commit()
    status = api.client.get(_receipt_url(value)).json()
    assert {item["id"]: item["kind"] for item in status["pending"]} == dict(
        zip(ids, ["accepted", "not_delivered", None], strict=True)
    )
    assert status["receipts"] == []
    with api.session() as db:
        assert db.get(models.CommunicationMessage, UUID(value["id"])).state == "submitted"
        events = db.scalars(select(models.CommunicationEvent).where(
            models.CommunicationEvent.kind == receipt_details.PENDING_EVENT
        )).all()
        assert len(events) == 3 and all("receipt_kind" not in event.detail for event in events)


def test_oversized_original_cannot_supply_a_pending_type(api, monkeypatch):
    value, job = queued(api)
    run_job(api, job, monkeypatch)
    with api.session() as db:
        message = db.get(models.CommunicationMessage, UUID(value["id"]))
        raw = pec_raw(identifier=message.technical_id)
        record = _pending(db, message, raw)
        monkeypatch.setattr(receipt_details, "MAX_BYTES", len(raw) - 1)
        assert receipt_details.record_pending(db, record) is False


def test_correlated_pec_exposes_provider_date_reason_and_unchanged_original(api, monkeypatch):
    value, job = queued(api)
    run_job(api, job, monkeypatch)
    with api.session() as db:
        message = db.get(models.CommunicationMessage, UUID(value["id"]))
        account = db.get(models.CommunicationAccount, message.account_id)
        reason = "Casella piena"
        raw = _pec_with_reason(message.technical_id, reason)
        record = receipts.ingest(db, account, raw, parser=verified)
        db.commit()
    assert record.kind == "not_delivered"
    (result,) = api.client.get(_receipt_url(value)).json()["receipts"]
    assert result["kind"] == "not_delivered"
    assert result["occurred_at"].startswith("2026-11-03T12:00:00")
    assert result["reason"] == reason
    assert (
        api.client.get(
            f"/communications/messages/{value['id']}/receipts/{result['id']}/original"
        ).content
        == raw
    )
    read = api.client.get(f"/communications/messages/{value['id']}/receipts/{result['id']}/content")
    assert read.headers["cache-control"] == "no-store, private"
    assert read.json()["certificate"]["error"] == reason
    with api.session() as db:
        other = models.CommunicationMessage(id=uuid4(), account_id=api.account_ids[0])
        assert receipt_details.readable(db, other, UUID(result["id"])) is None
    params = {"view": "receipts", "notice_number": value["notice_number"], "channel": "pec"}
    assert api.client.get("/communications/register", params=params).json()["total"] == 1
    assert (
        api.client.get(
            "/communications/register",
            params=params | {"notice_number": value["notice_number"][:-1]},
        ).json()["total"]
        == 0
    )


def _pec_with_reason(identifier, reason):
    from email import policy
    from email.parser import BytesParser

    message = BytesParser(policy=policy.default).parsebytes(pec_raw("errore-consegna", identifier))
    part = next(message.iter_attachments())
    xml = part.get_payload(decode=True).replace(
        b"</dati>", f"<errore-esteso>{reason}</errore-esteso></dati>".encode()
    )
    part.set_content(xml, maintype="application", subtype="xml", filename="daticert.xml")
    return message.as_bytes()


def _dsn(identifier, *, diagnostic=None):
    detail = f"Diagnostic-Code: smtp; {diagnostic}\r\n" if diagnostic else ""
    return (
        "Content-Type: multipart/report; boundary=dsn; report-type=delivery-status\r\n"
        "\r\n--dsn\r\nContent-Type: message/delivery-status\r\n\r\n"
        f"Original-Message-ID: {identifier}\r\n\r\n"
        "Final-Recipient: rfc822; recipient@example.org\r\nAction: failed\r\n"
        f"Status: 5.1.1\r\n{detail}\r\n--dsn--\r\n"
    ).encode()


@pytest.mark.parametrize("diagnostic", [None, "Mailbox unavailable"])
def test_email_report_exposes_reason_for_the_same_recipient(api, monkeypatch, diagnostic):
    value, job = queued(api, "email")
    run_job(api, job, monkeypatch)
    with api.session() as db:
        message = db.get(models.CommunicationMessage, UUID(value["id"]))
        account = db.get(models.CommunicationAccount, message.account_id)
        receipts.ingest(db, account, _dsn(message.technical_id, diagnostic=diagnostic))
        db.commit()
    (result,) = api.client.get(_receipt_url(value)).json()["receipts"]
    assert result["kind"] == "not_delivered"
    assert result["reason"] == (f"smtp; {diagnostic}" if diagnostic else "5.1.1")
    assert result["occurred_at"] is None


@pytest.mark.parametrize("invalid", [b"<!!", b"\0", b"x" * (256 * 1024 + 1)])
def test_invalid_or_oversized_xml_cannot_supply_a_receipt_hint(invalid):
    message = EmailMessage()
    message.add_attachment(invalid, maintype="application", subtype="xml", filename="daticert.xml")
    assert receipt_details._xml(message) == b""


def test_empty_dsn_status_block_has_no_delivery_outcome():
    report = EmailMessage()
    report.set_type("message/delivery-status")
    report.set_payload([])
    assert receipt_parser._dsn(report).kind == "unclassified"
