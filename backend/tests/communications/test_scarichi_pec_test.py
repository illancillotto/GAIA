"""PEC preview and test PECs of Scarichi notices.

Every value below is invented; no message leaves the process (FakeSMTP only).
"""

import io
import json
import zipfile
from email import policy as email_policy
from email.parser import BytesParser
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from app.core.config import get_settings
from app.modules.communications import models, modes, receipts, rich_template, sources
from app.modules.communications.policy import Conflict, sha256
from app.modules.communications.scarichi_test_source import TestSource
from app.modules.communications.transports import SafeFailure
from app.modules.ruolo.notice_register_models import NoticeAttempt
from app.modules.ruolo.scarichi import package, pec_test
from app.modules.ruolo.scarichi.common import Conflict as PackageConflict
from app.modules.ruolo.scarichi.models import (
    ScarichiAttachment,
    ScarichiAudit,
    ScarichiExtraPec,
    ScarichiNotice,
    ScarichiNoticeAttachment,
    ScarichiPayer,
    ScarichiPecTest,
)

from . import test_scarichi_pec as base
from .test_scarichi_pec import MESSAGE, SCARICHI_ONLY, TAX_CODE, TRIBUTI_ONLY, seed_notice
from .test_worker_receipts import FakeSMTP, pec_raw, run_job, verified

api = base.api  # The Scarichi outbox fixture, requested by name.
TESTER = "collaudo@pec.example.org"


def _env(monkeypatch, **values):
    """The server reads its settings once: tests clear the cache after changing them."""
    for name, value in values.items():
        monkeypatch.setenv(name, value)
    get_settings.cache_clear()


@pytest.fixture(autouse=True)
def fresh_settings():
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


@pytest.fixture
def enabled(monkeypatch):
    _env(
        monkeypatch,
        SCARICHI_PEC_TEST_ENABLED="true",
        SCARICHI_PEC_TEST_RECIPIENTS=f" {TESTER.upper()} , altro@pec.example.org",
    )


def _save_message(api):
    proposed = api.call("GET", MESSAGE)
    api.call("PUT", MESSAGE, json={"subject": proposed["subject"], "body": proposed["body"]})


def _preview(api, path=None, **params):
    return api.call("GET", f"{path or api.notice_path}/pec/preview", params=params)


def _send(api, preview, expected=201, path=None, **changes):
    body = {
        "account_id": str(api.account_ids[0]),
        "recipient": TESTER,
        "expected_preview_fingerprint": preview["preview_fingerprint"],
        "idempotency_key": f"prova-{uuid4()}",
    } | changes
    return api.call("POST", f"{path or api.notice_path}/pec/test", expected, json=body)


def _draft_notice(api, files=True):
    with api.session() as db:
        notice = seed_notice(db, status="draft", protocol=None, files=False)
        if files:
            base._file(db, "other", "Nota aggiuntiva.pdf", 1)
        db.commit()
        return notice.id, f"/ruolo/scarichi/notices/{notice.id}"


def _job(db, test_id):
    return db.scalar(
        select(models.CommunicationJob).where(
            models.CommunicationJob.idempotency_key == f"scarichi-test:{test_id}"
        )
    )


def _notice_state(db, notice_id):
    notice = db.get(ScarichiNotice, notice_id)
    links = db.scalar(select(func.count()).where(ScarichiNoticeAttachment.notice_id == notice_id))
    return notice.status, notice.notice_number, notice.protocol_reference, notice.sha256, links


def test_preview_of_a_final_notice_shows_the_frozen_package(api):
    value = _preview(api, account_id=str(api.account_ids[0]))
    with api.session() as db:
        notice = db.get(ScarichiNotice, api.notice_id)
        number = notice.notice_number
    assert value["notice"]["frozen"] is True and value["notice"]["status"] == "final"
    assert value["primary"]["filename"] == f"avviso_scarichi_{number}.pdf"
    assert value["primary"]["sha256"] == notice.sha256 and value["primary"]["id"] is None
    assert [row["filename"] for row in value["files"]] == [
        "01_Ente_Finto_dettaglio_aree.pdf",
        "02_Ente_Finto.pdf",
    ]
    assert value["package"]["filename"] == f"allegati_avviso_{number}_{TAX_CODE}.zip"
    assert [row["position"] for row in value["package"]["entries"]] == [1, 2]
    assert value["official_recipient"] == base.PEC and value["official_recipient_issue"] is None
    assert value["template"] is None and value["packaging"] == "pdf_zip_v1"
    assert value["subject"].startswith(f"Avviso di pagamento n. {number} ")
    assert "(prot. PROT-2026-1)" in value["body"]
    assert value["sizes"]["mime"] > value["sizes"]["sources"] > 0
    assert value["blocks"] == [
        "Messaggio PEC non salvato: la prova non parte con il testo proposto"
    ]
    assert value["account"]["id"] == str(api.account_ids[0])
    assert _preview(api) == value  # The default account of the module.
    _save_message(api)
    saved = _preview(api)
    assert saved["blocks"] == [] and saved["template"]["version"] == 1
    assert saved["preview_fingerprint"] != value["preview_fingerprint"]


def test_preview_of_a_draft_uses_its_active_files_and_placeholders(api):
    notice_id, path = _draft_notice(api)
    before = None
    with api.session() as db:
        before = _notice_state(db, notice_id)
    value = _preview(api, path)
    assert value["notice"]["frozen"] is False and value["notice"]["notice_number"] is None
    assert value["primary"]["filename"] == f"avviso_scarichi_BOZZA_{TAX_CODE}.pdf"
    # Active files of the exact tax code, maps first: nothing frozen, nothing reduced.
    assert [row["filename"] for row in value["files"]] == [
        "01_Ente_Finto.pdf",
        "02_Ente_Finto_dettaglio_aree.pdf",
        "03_Nota_aggiuntiva.pdf",
    ]
    assert value["package"]["filename"] == f"allegati_avviso_BOZZA_{TAX_CODE}.zip"
    assert f"n. {pec_test.PLACEHOLDER}" in value["subject"]
    assert f"(prot. {pec_test.PLACEHOLDER})" in value["body"]
    with api.session() as db:
        assert _notice_state(db, notice_id) == before


def test_preview_zip_is_private_and_needs_files(api):
    response = api.call("GET", f"{api.notice_path}/pec/preview/zip")
    assert response.headers["content-type"] == "application/zip"
    assert response.headers["cache-control"] == "private, no-store"
    assert "allegati_avviso_" in response.headers["content-disposition"]
    with zipfile.ZipFile(io.BytesIO(response.content)) as opened:
        assert opened.namelist() == ["01_Ente_Finto_dettaglio_aree.pdf", "02_Ente_Finto.pdf"]
    _, path = _draft_notice(api, files=False)
    with api.session() as db:
        for row in db.scalars(select(ScarichiAttachment)):
            row.superseded_by = row.id
        db.commit()
    refused = api.call("GET", f"{path}/pec/preview/zip", 409)
    assert "Nessun allegato" in refused["detail"]
    assert _preview(api, path)["package"] is None


def test_preview_reports_blocks_and_refuses_unusable_sources(api, monkeypatch):
    with api.session() as db:
        db.get(ScarichiPayer, (2024, TAX_CODE)).pec = None
        db.commit()
    value = _preview(api)
    assert value["official_recipient"] is None and "senza PEC" in value["official_recipient_issue"]
    assert not any(text.startswith("PEC ufficiale") for text in value["blocks"])
    missing = f"/ruolo/scarichi/notices/{uuid4()}"
    api.call("GET", f"{missing}/pec/preview", 404)
    api.call("GET", f"{missing}/pec/tests", 404)
    api.call("GET", f"{api.notice_path}/pec/tests/{uuid4()}", 404)
    api.call("GET", f"{api.notice_path}/pec/preview", 404, params={"account_id": str(uuid4())})
    api.call("GET", f"{api.notice_path}/pec/preview", 403, user=TRIBUTI_ONLY)
    monkeypatch.setattr(package, "PEC_BUDGET_BYTES", 10)
    assert "oltre 70 MB" in api.call("GET", f"{api.notice_path}/pec/preview", 409)["detail"]


@pytest.mark.parametrize(
    ("change", "message"),
    [
        (lambda db, notice: setattr(notice, "status", "cancelled"), "Avviso annullato"),
        (lambda db, notice: setattr(notice, "pdf", b"%PDF-altro"), "PDF dell'avviso"),
        (lambda db, notice: setattr(notice, "pdf", b""), "PDF dell'avviso"),
        (
            lambda db, notice: setattr(
                package.attachments.frozen(db, notice.id)[0], "content", b"%PDF-altro"
            ),
            "alterato",
        ),
    ],
)
def test_package_refuses_cancelled_or_altered_notices(api, change, message):
    with api.session() as db:
        change(db, db.get(ScarichiNotice, api.notice_id))
        db.commit()
    assert message in api.call("GET", f"{api.notice_path}/pec/preview", 409)["detail"]


def test_test_options_explain_why_tests_are_disabled(api, monkeypatch):
    path = f"{api.notice_path}/pec/test-options"
    value = api.call("GET", path)
    assert value["enabled"] is False and "SCARICHI_PEC_TEST_ENABLED" in value["reason"]
    assert value["recipients"] == []
    assert [row["id"] for row in value["accounts"]] == [str(api.account_ids[0])]
    _env(monkeypatch, SCARICHI_PEC_TEST_ENABLED="true")
    assert "SCARICHI_PEC_TEST_RECIPIENTS" in api.call("GET", path)["reason"]
    _env(monkeypatch, SCARICHI_PEC_TEST_RECIPIENTS=TESTER)
    value = api.call("GET", path)
    assert value["enabled"] is True and value["reason"] is None
    assert value["recipients"] == [TESTER]
    api.call("GET", path, 403, user=TRIBUTI_ONLY)


def test_test_pec_goes_through_the_worker_and_changes_nothing(api, monkeypatch, enabled):
    _save_message(api)
    with api.session() as db:
        before = _notice_state(db, api.notice_id)
        attempts = db.scalar(select(func.count()).select_from(NoticeAttempt))
    preview = _preview(api)
    key = f"prova-{uuid4()}"
    created = _send(api, preview, idempotency_key=key, recipient=TESTER.upper())
    assert created["state"] == "queued" and created["state_label"] == "In coda"
    assert created["recipient"] == TESTER and created["notice_status"] == "final"
    assert created["subject"].startswith(pec_test.TEST_PREFIX + "Avviso di pagamento n. ")
    assert created["actor"] == f"scarichi-pec-{SCARICHI_ONLY}" and created["error_code"] is None
    assert _send(api, preview, idempotency_key=key)["id"] == created["id"]
    other = _send(api, preview, 409, idempotency_key=key, recipient="altro@pec.example.org")
    assert "idempotenza" in other["detail"]
    test_id = UUID(created["id"])
    with api.session() as db:
        test = db.get(ScarichiPecTest, test_id)
        message = db.get(models.CommunicationMessage, test.message_id)
        assert (message.mode, message.document_id, message.active_key) == ("test", None, None)
        assert message.packaging == "pdf_zip_v1" and message.template_id is not None
        assert message.notice_number == before[1]
        assert test.package_sha256 and test.mime_size > 0
        audit = db.scalar(select(ScarichiAudit).where(ScarichiAudit.action == "pec_test"))
        assert audit.after["test"] == str(test_id)
        identity = _job(db, test_id).id
    smtp = FakeSMTP()
    run_job(api, identity, monkeypatch, smtp=smtp)
    [(_, recipient, content)] = smtp.sent
    assert recipient == TESTER
    mime = BytesParser(policy=email_policy.default).parsebytes(content)
    assert mime["Subject"].startswith(pec_test.TEST_PREFIX)
    assert mime.get_body(("plain",)).get_content().startswith(pec_test.WARNING)
    assert [part.get_content_type() for part in mime.iter_attachments()] == [
        "application/pdf",
        "application/zip",
    ]
    listed = api.call("GET", f"{api.notice_path}/pec/tests")["items"]
    assert [row["id"] for row in listed] == [created["id"]]
    assert listed[0]["state"] == "submitted"
    assert "attesa delle ricevute" in listed[0]["state_label"]
    with api.session() as db:
        message = db.get(models.CommunicationMessage, test.message_id)
        account = db.get(models.CommunicationAccount, api.account_ids[0])
        raw = pec_raw(identifier=message.technical_id, recipient=TESTER)
        receipts.ingest(db, account, raw, parser=verified)
        db.commit()
        assert _notice_state(db, api.notice_id) == before
        assert db.scalar(select(func.count()).select_from(NoticeAttempt)) == attempts
    detail = api.call("GET", f"{api.notice_path}/pec/tests/{created['id']}")
    assert detail["state"] == "delivered" and detail["state_label"] == "Consegnata"
    assert [row["kind"] for row in detail["receipts"]] == ["delivered"]
    assert detail["pending"] == []
    api.call("GET", f"/ruolo/scarichi/notices/{uuid4()}/pec/tests/{created['id']}", 404)
    official = api.call("GET", f"{api.notice_path}/delivery")
    assert official["channels"]["pec"] == [] and official["pec"]["blocker"] is None


def _twin_body(api, preview):
    return SimpleNamespace(
        account_id=api.account_ids[0],
        recipient=TESTER,
        expected_preview_fingerprint=preview["preview_fingerprint"],
        idempotency_key=f"prova-{uuid4()}",
    )


@pytest.mark.parametrize("found_after", [True, False])
def test_concurrent_twins_with_the_same_key_return_the_same_test(
    api, monkeypatch, enabled, found_after
):
    """Both twins pass the key check under the shared lock; the unique key settles it."""
    _save_message(api)
    body = _twin_body(api, _preview(api))
    existing, twin = pec_test._existing, []

    def missed_twin(db, request_body, request):
        if not twin:  # The twin is stored while this request is past its own check.
            twin.append(None)
            twin[0] = pec_test.send(db, api.notice_id, request_body, SCARICHI_ONLY)
            return None
        return existing(db, request_body, request) if found_after else None

    monkeypatch.setattr(pec_test, "_existing", missed_twin)
    with api.session() as db:
        if not found_after:
            with pytest.raises(IntegrityError):
                pec_test.send(db, api.notice_id, body, SCARICHI_ONLY)
            return
        assert pec_test.send(db, api.notice_id, body, SCARICHI_ONLY)["id"] == twin[0]["id"]
        count = select(func.count()).select_from(ScarichiPecTest)
        assert db.scalar(count.where(ScarichiPecTest.idempotency_key == body.idempotency_key)) == 1


def test_test_pec_is_refused_unless_enabled_allowlisted_current_and_approved(api, monkeypatch):
    preview = _preview(api)
    refused = _send(api, preview, 409)
    assert "SCARICHI_PEC_TEST_ENABLED" in refused["detail"]
    _env(monkeypatch, SCARICHI_PEC_TEST_ENABLED="true", SCARICHI_PEC_TEST_RECIPIENTS=TESTER)
    assert "non previsto" in _send(api, preview, 409, recipient=base.PEC)["detail"]
    assert "testo approvato" in _send(api, preview, 409)["detail"]
    _save_message(api)
    assert "non più attuale" in _send(api, preview, 409)["detail"]
    current = _preview(api)
    with api.session() as db:
        db.get(models.CommunicationAccount, api.account_ids[0]).max_bytes = 1000
        db.commit()
    small = _preview(api)
    assert small["sizes"]["mime"] is None
    assert "oltre il limite" in small["blocks"][0]
    assert "oltre il limite" in _send(api, small, 409)["detail"]
    assert "non più attuale" in _send(api, current, 409)["detail"]
    api.call("POST", f"{api.notice_path}/pec/test", 422, json={"recipient": TESTER})
    with api.session() as db:
        assert db.scalar(select(func.count()).select_from(ScarichiPecTest)) == 0
        assert (
            db.scalar(select(func.count()).where(models.CommunicationMessage.mode == modes.TEST))
            == 0
        )


def test_a_written_address_is_accepted_unless_it_belongs_to_a_taxpayer(api, monkeypatch):
    _env(
        monkeypatch, SCARICHI_PEC_TEST_ENABLED="true", SCARICHI_PEC_TEST_FREE_RECIPIENT="true"
    )
    _save_message(api)
    value = api.call("GET", f"{api.notice_path}/pec/test-options")
    assert (value["enabled"], value["recipients"], value["free_recipient"]) == (True, [], True)
    with api.session() as db:
        db.add(
            ScarichiExtraPec(
                id=uuid4(), tax_code="ALTRO", address="aggiuntiva@pec.example.org", label="x",
                reference="x", state="active", reason="x", actor_id=SCARICHI_ONLY,
            )
        )  # fmt: skip
        db.commit()
    preview = _preview(api)
    for address in (base.PEC.upper(), "aggiuntiva@pec.example.org"):
        refused = _send(api, preview, 409, recipient=address)
        assert "indirizzo di un contribuente" in refused["detail"]
    assert _send(api, preview, recipient="Collega@pec.example.org")["recipient"] == (
        "collega@pec.example.org"
    )


def test_worker_refuses_a_written_address_that_became_a_taxpayers(api, monkeypatch):
    _env(
        monkeypatch, SCARICHI_PEC_TEST_ENABLED="true", SCARICHI_PEC_TEST_FREE_RECIPIENT="true"
    )
    _save_message(api)
    message_id, identity = _queued_test(api, recipient="collega@pec.example.org")
    with api.session() as db:
        db.scalars(select(ScarichiPayer)).first().pec = "collega@pec.example.org"
        db.commit()
    smtp = FakeSMTP()
    run_job_safely(api, identity, monkeypatch, smtp)
    _assert_failed(api, message_id, identity, "scarichi_test_not_allowed", smtp)


def _queued_test(api, path=None, **changes):
    preview = _preview(api, path)
    created = _send(api, preview, path=path, **changes)
    with api.session() as db:
        test = db.get(ScarichiPecTest, UUID(created["id"]))
        return test.message_id, _job(db, test.id).id


@pytest.mark.parametrize(
    ("change", "code"),
    [
        ({"SCARICHI_PEC_TEST_ENABLED": "false"}, "scarichi_test_not_allowed"),
        ({"SCARICHI_PEC_TEST_RECIPIENTS": "altro@pec.example.org"}, "scarichi_test_not_allowed"),
    ],
)
def test_worker_refuses_a_test_when_the_switch_or_allowlist_changed(
    api, monkeypatch, enabled, change, code
):
    _save_message(api)
    message_id, identity = _queued_test(api)
    _env(monkeypatch, **change)
    smtp = FakeSMTP()
    run_job_safely(api, identity, monkeypatch, smtp)
    _assert_failed(api, message_id, identity, code, smtp)


def run_job_safely(api, identity, monkeypatch, smtp):
    """The worker loop records a failure of the preparation; the test calls the same path."""
    from app.modules.communications.worker import _failure_code

    try:
        run_job(api, identity, monkeypatch, smtp=smtp)
    except SafeFailure as exc:
        with api.session() as db:
            job = db.get(models.CommunicationJob, identity)
            claim = (job.id, job.lease_token)
        worker = base.worker.Worker(api.session, smtp=smtp, test_mode=True)
        worker._unexpected(claim, _failure_code(exc))
    else:
        pytest.fail("The worker sent a test PEC it should have refused")


def _assert_failed(api, message_id, identity, code, smtp):
    assert smtp.sent == []
    with api.session() as db:
        assert db.get(models.CommunicationMessage, message_id).state == "failed"
        job = db.get(models.CommunicationJob, identity)
        assert (job.state, job.error_code) == ("failed", code)
        assert (
            db.scalar(
                select(func.count()).where(models.CommunicationAttempt.message_id == message_id)
            )
            == 0
        )
    listed = api.call("GET", f"{api.notice_path}/pec/tests")["items"]
    assert listed[0]["state"] == "failed" and listed[0]["error_code"] == code


def _withdraw_first_file(db, notice, test):
    row = package.attachments.active_for(db, notice.tax_code)[0]
    row.superseded_by = row.id


@pytest.mark.parametrize(
    ("change", "code"),
    [
        (lambda db, notice, test: setattr(notice, "status", "cancelled"), "source_changed"),
        (_withdraw_first_file, "source_changed"),
        (lambda db, notice, test: setattr(test, "recipient", "altro@pec.example.org"), "allowed"),
        (lambda db, notice, test: db.delete(test), "allowed"),
    ],
)
def test_worker_refuses_a_test_when_the_notice_or_its_record_changed(
    api, monkeypatch, enabled, change, code
):
    _save_message(api)
    _, path = _draft_notice(api)
    message_id, identity = _queued_test(api, path)
    with api.session() as db:
        test = db.scalar(select(ScarichiPecTest).where(ScarichiPecTest.message_id == message_id))
        change(db, db.get(ScarichiNotice, test.notice_id), test)
        db.commit()
    smtp = FakeSMTP()
    run_job_safely(api, identity, monkeypatch, smtp)
    with api.session() as db:
        job = db.get(models.CommunicationJob, identity)
        assert job.error_code == f"scarichi_test_not_{code}".replace("not_source", "source")
        assert db.get(models.CommunicationMessage, message_id).state == "failed"
    assert smtp.sent == []


def test_test_messages_have_their_own_source_and_marks():
    stranger = SimpleNamespace(mode=modes.TEST, source_module="ruolo")
    with pytest.raises(Conflict, match="non prevista"):
        sources._delivery_source(stranger)
    assert (
        sources._delivery_source(SimpleNamespace(mode=modes.TEST, source_module="scarichi"))
        is TestSource
    )
    plain = SimpleNamespace(subject="x" * 260, body="Testo")
    pec_test._marked(plain)
    assert len(plain.subject) == pec_test.SUBJECT_MAX and plain.subject.endswith("…")
    assert plain.body == f"{pec_test.WARNING}\n\nTesto"
    blocks = [{"kind": "paragraph", "text": "Testo"}]
    rich = SimpleNamespace(subject="Avviso", body=rich_template.PREFIX + json.dumps(blocks))
    pec_test._marked(rich)
    assert rich_template.decode(rich.body)[0] == {"kind": "paragraph", "text": pec_test.WARNING}
    full = SimpleNamespace(subject="Avviso", body=rich_template.PREFIX + json.dumps(blocks * 60))
    with pytest.raises(PackageConflict, match="60 blocchi"):
        pec_test._marked(full)
    assert sha256(b"") == package.sha256(b"")
