"""Scarichi notices through the communications outbox. Every value below is invented."""

import io
from decimal import Decimal
from email import policy as email_policy
from email.parser import BytesParser
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pypdf import PdfWriter
from ruolo.test_notice_register_api import _headers, _seed_auth
from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import get_db
from app.models.section_permission import Section, UserSectionPermission
from app.modules.communications import (
    admin,
    models,
    outbox,
    receipts,
    registry,
    scarichi_source,
    sources,
    worker,
)
from app.modules.communications.policy import Conflict, pdf_page_count, pdf_pages, sha256
from app.modules.communications.router import router
from app.modules.communications.schemas import CHECKS, AccountInput
from app.modules.ruolo.notice_register_models import (
    NoticeAttempt,
    NoticeDocument,
    NoticeEvidence,
)
from app.modules.ruolo.poste_dispatch_models import PosteDispatchItem, PosteDispatchLot
from app.modules.ruolo.routes import scarichi_invii_routes, scarichi_routes
from app.modules.ruolo.scarichi import register
from app.modules.ruolo.scarichi.models import (
    TABLES,
    ScarichiAttachment,
    ScarichiNotice,
    ScarichiNoticeAttachment,
    ScarichiNoticePosition,
    ScarichiPayer,
    ScarichiRun,
    ScarichiYear,
)
from app.modules.utenze.contact_models import AnagraficaElectronicContact
from app.modules.utenze.models import AnagraficaCompany, AnagraficaSubject

from .conftest import account_input, metadata, pdf
from .test_worker_receipts import FakeSMTP, pec_raw, run_job, verified

TAX_CODE = "00000000099"
PEC = "ente.finto@pec.example.org"
SCARICHI_ONLY, TRIBUTI_ONLY = 6, 7


def _metadata():
    value = metadata()
    for table in TABLES:
        if table.name not in value.tables:
            table.to_metadata(value)
    return value


def _sections(db):
    db.add_all(
        [
            Section(id=3, key="ruolo.scarichi.view", label="V", module="ruolo", min_role="viewer"),
            Section(
                id=4, key="ruolo.scarichi.approve", label="A", module="ruolo", min_role="admin"
            ),
        ]
    )
    db.flush()
    for user_id, denied in ((SCARICHI_ONLY, (1, 2)), (TRIBUTI_ONLY, (3, 4))):
        db.add(
            worker.ApplicationUser(
                id=user_id,
                username=f"scarichi-pec-{user_id}",
                email=f"scarichi-pec-{user_id}@example.test",
                password_hash="unused",
                role="admin",
                module_ruolo=True,
                is_active=True,
            )
        )
        db.flush()
        db.add_all(
            UserSectionPermission(user_id=user_id, section_id=section, is_granted=False)
            for section in denied
        )


def _subject(db, pec=None, email=None):
    subject = AnagraficaSubject(
        subject_type="company", status="active", source_system="test", source_name_raw="Ente Finto"
    )
    db.add(subject)
    db.flush()
    db.add(
        AnagraficaCompany(subject_id=subject.id, ragione_sociale="Ente Finto", partita_iva=TAX_CODE)
    )
    for channel, address in (("pec", pec), ("email", email)):
        if address:
            db.add(
                AnagraficaElectronicContact(
                    subject_id=subject.id,
                    address=address,
                    channel=channel,
                    state="active",
                    source="test",
                    evidence_reference="test",
                    version=1,
                )
            )
    db.flush()
    return subject


def unique_pdf(pages):
    output = io.BytesIO()
    writer = PdfWriter()
    for _ in range(pages):
        writer.add_blank_page(width=595, height=842)
    writer.add_metadata({"/Title": str(uuid4())})
    writer.write(output)
    return output.getvalue()


def _file(db, kind, name, pages):
    content = unique_pdf(pages)
    row = ScarichiAttachment(
        year=2024,
        tax_code=TAX_CODE,
        kind=kind,
        filename=name,
        content=content,
        sha256=sha256(content),
        size=len(content),
        pages=pages,
        actor_id=1,
    )
    db.add(row)
    db.flush()
    return row


def seed_notice(db, *, status="final", protocol="PROT-2026-1", pec=PEC, files=True):
    if db.get(ScarichiYear, 2024) is None:
        db.add(ScarichiYear(year=2024))
        db.flush()
    run = ScarichiRun(
        year=2024,
        version=(db.scalar(select(ScarichiRun.version).order_by(ScarichiRun.version.desc())) or 0)
        + 1,
        status="approved",
        rules_version="t",
        input_hash="0" * 64,
        amount=Decimal("100"),
        weighted_total=Decimal("1"),
        allocated=Decimal("100"),
        inputs={},
        anomalies=[],
        actor_id=1,
    )
    db.add(run)
    if db.get(ScarichiPayer, (2024, TAX_CODE)) is None:
        db.add(ScarichiPayer(year=2024, tax_code=TAX_CODE, name="Ente Finto", pec=pec))
    content = pdf(2)
    notice = ScarichiNotice(
        tax_code=TAX_CODE,
        name="Ente Finto",
        total=Decimal("1234.50"),
        status=status,
        template_version="t",
        pdf=content,
        sha256=sha256(content),
        actor_id=1,
    )
    db.add(notice)
    db.flush()
    position = ScarichiNoticePosition(
        notice_id=notice.id, year=2024, run_id=run.id, amount=Decimal("1234.50")
    )
    db.add(position)
    if status != "draft":
        register.assign_number(db, notice, [2024])
    if files:
        for index, (kind, name, pages) in enumerate(
            (("detail", "Ente Finto dettaglio aree.pdf", 2), ("map", "Ente Finto.PDF", 1)), 1
        ):
            row = _file(db, kind, name, pages)
            db.add(
                ScarichiNoticeAttachment(notice_id=notice.id, attachment_id=row.id, position=index)
            )
    if protocol:
        notice.protocol_reference = protocol
        register.register(db, notice, [position], 1)
    db.flush()
    return notice


@pytest.fixture
def api(monkeypatch):
    engine = create_engine(
        "sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False}
    )
    event.listen(engine, "connect", lambda raw, _: raw.execute("PRAGMA foreign_keys=ON"))
    _metadata().create_all(engine)
    factory = sessionmaker(engine, autoflush=False, expire_on_commit=False)
    with engine.begin() as connection:
        _seed_auth(connection)
    with factory() as db:
        _sections(db)
        modules = {"allowed_modules": ["ruolo", "scarichi"], "default_modules": ["scarichi"]}
        accounts = [
            registry.save_account(db, account_input(channel, **modules), 1)
            for channel in ("pec", "email")
        ]
        db.add(models.CommunicationControl(id=1, paused=False))
        notice = seed_notice(db)
        db.commit()
        notice_id, account_ids = notice.id, [account.id for account in accounts]
    monkeypatch.setattr(
        "socket.create_connection", lambda *a, **k: pytest.fail("Real network forbidden")
    )
    app = FastAPI()
    app.include_router(router)
    app.include_router(admin.router)
    app.include_router(scarichi_invii_routes.router, prefix="/ruolo")
    app.include_router(scarichi_routes.router, prefix="/ruolo")

    def database():
        with factory() as db:
            yield db

    app.dependency_overrides[get_db] = database
    with TestClient(app) as client:

        def call(method, path, expected=200, user=SCARICHI_ONLY, **options):
            response = client.request(method, path, headers=_headers(user), **options)
            assert response.status_code == expected, response.text
            return (
                response.json() if "json" in response.headers.get("content-type", "") else response
            )

        yield SimpleNamespace(
            call=call,
            session=factory,
            notice_id=notice_id,
            account_ids=account_ids,
            notice_path=f"/ruolo/scarichi/notices/{notice_id}",
        )
    engine.dispose()


def draft(api, expected=201, **body):
    payload = {"subject": "Avviso scarichi", "body": "Testo di prova"} | body
    return api.call("POST", f"{api.notice_path}/pec", expected, json=payload)


def attest(api, value, user=SCARICHI_ONLY):
    base = f"/communications/messages/{value['id']}"
    for part in value["attachments"]:
        preview = api.call("GET", f"{base}/attachments/{part['id']}/preview", user=user)
        api.call(
            "POST",
            f"{base}/attachments/{part['id']}/rendered",
            user=user,
            json={
                "review_id": preview.headers["X-Communication-Review"],
                "expected_version": value["version"],
                "pages": part["pages"],
                "sha256": part["sha256"],
            },
        )


def approve(api, value, user=SCARICHI_ONLY):
    attest(api, value, user)
    body = {"expected_version": value["version"], "confirmed": True}
    return api.call(
        "POST",
        f"/communications/messages/{value['id']}/approve",
        user=user,
        json=body | {"checklist": dict.fromkeys(CHECKS, True)},
    )


def queued(api):
    value = approve(api, draft(api))
    job = api.call(
        "POST",
        f"/communications/messages/{value['id']}/dispatch",
        202,
        json={"expected_version": value["version"]},
    )
    return value, UUID(job["id"])


def test_scarichi_approver_prepares_and_queues_the_pec_with_frozen_files(api):
    value = draft(api)
    assert value["source_module"] == "scarichi" and value["recipient"] == PEC
    assert value["purpose"] == "pec_notice"
    with api.session() as db:
        notice = db.get(ScarichiNotice, api.notice_id)
        assert value["document_id"] == str(notice.register_document_id)
        assert value["notice_number"] == notice.notice_number
        expected = [notice.sha256, *(row.sha256 for row in scarichi_source.frozen(db, notice.id))]
    parts = value["attachments"]
    assert [part["sha256"] for part in parts] == expected
    assert [part["filename"] for part in parts] == [
        f"avviso_scarichi_{value['notice_number']}.pdf",
        "01_Ente_Finto_dettaglio_aree.pdf",
        "02_Ente_Finto.pdf",
    ]
    assert [part["pages"] for part in parts] == [2, 2, 1]
    api.call(
        "POST", f"/communications/messages/{value['id']}/validate", json={"expected_version": 1}
    )
    approved = approve(api, value)
    assert approved["state"] == "approved" and approved["active_key"] == value["notice_number"]
    job = api.call(
        "POST",
        f"/communications/messages/{value['id']}/dispatch",
        202,
        json={"expected_version": 1},
    )
    assert job["kind"] == "dispatch_pec"
    status = api.call("GET", f"{api.notice_path}/delivery", user=2)
    assert status["notification_state"] == "nessuna_evidenza"
    assert status["pec"]["recipient"] == PEC and status["pec"]["blocker"] is None
    [row] = status["channels"]["pec"]
    assert row["state"] == "queued" and row["last_event"]["at"]
    assert status["channels"]["email"] == [] and status["channels"]["poste"] == []


def test_pec_receipts_land_on_the_scarichi_register_document(api, monkeypatch):
    value, identity = queued(api)
    smtp = FakeSMTP()
    run_job(api, identity, monkeypatch, smtp=smtp)
    mime = BytesParser(policy=email_policy.default).parsebytes(smtp.sent[0][2])
    assert mime["X-TipoRicevuta"] == "breve"
    # The notice PDF, then maps and details in one ZIP (pdf_zip_v1).
    assert len(list(mime.iter_attachments())) == 2
    with api.session() as db:
        message = db.get(models.CommunicationMessage, UUID(value["id"]))
        document_id = db.get(ScarichiNotice, api.notice_id).register_document_id
        attempt = db.scalar(select(NoticeAttempt))
        assert attempt.document_id == document_id and attempt.channel == "pec"
        account = db.get(models.CommunicationAccount, api.account_ids[0])
        raw = pec_raw(identifier=message.technical_id, recipient=PEC)
        receipts.ingest(db, account, raw, parser=verified)
        db.flush()
        evidence = db.scalar(
            select(NoticeEvidence).where(NoticeEvidence.source_system == "gaia_communications")
        )
        assert evidence.document_id == document_id and evidence.kind == "pec_delivered"
        assert message.state == "delivered"
        db.commit()
    status = api.call("GET", f"{api.notice_path}/delivery")
    assert status["channels"]["pec"][0]["last_receipt"]["kind"] == "delivered"
    receipt_status = f"/communications/messages/{value['id']}/receipt-status"
    assert api.call("GET", receipt_status, user=SCARICHI_ONLY)
    api.call("GET", receipt_status, 403, user=TRIBUTI_ONLY)
    api.call("POST", f"{api.notice_path}/cancel", 409, json={"reason": "errore"})


def test_worker_rechecks_the_scarichi_approval_section(api, monkeypatch):
    value, identity = queued(api)
    with api.session() as db:
        db.add(UserSectionPermission(user_id=SCARICHI_ONLY, section_id=4, is_granted=False))
        db.commit()
    with pytest.raises(Conflict, match="non più autorizzato"):
        run_job(api, identity, monkeypatch)
    with api.session() as db:
        assert db.get(models.CommunicationMessage, UUID(value["id"])).state == "queued"
        assert worker.authorize_approver(db, 1, "ruolo.scarichi.approve") is None
        with pytest.raises(Conflict):
            worker._authorize_operator(db, SCARICHI_ONLY)


def test_sections_separate_ruolo_and_scarichi_messages(api):
    value = draft(api)
    path = f"/communications/messages/{value['id']}"
    api.call("GET", path, user=2)
    api.call("GET", path, 403, user=TRIBUTI_ONLY)
    api.call("POST", f"{path}/validate", 403, user=2, json={"expected_version": 1})
    api.call("POST", f"{api.notice_path}/pec", 403, user=TRIBUTI_ONLY, json={})
    assert api.call("GET", "/communications/messages", user=TRIBUTI_ONLY)["total"] == 0
    for name in ("messages", "jobs", "register", "accounts", "templates"):
        api.call("GET", f"/communications/{name}", 403)
    options = api.call("GET", "/ruolo/scarichi/pec/options")
    assert {row["channel"] for row in options["accounts"]} == {"pec", "email"}
    assert options["templates"] == []
    api.call("GET", "/ruolo/scarichi/pec/options", 403, user=2)
    api.call("GET", f"/communications/messages/{uuid4()}", 404)
    with api.session() as db:
        db.get(models.CommunicationMessage, UUID(value["id"])).source_module = "altro"
        db.commit()
    api.call("GET", path, 403, user=1)


def test_ruolo_users_keep_their_routes_and_register(api):
    created = api.call(
        "POST",
        "/communications/messages",
        403,
        user=SCARICHI_ONLY,
        json={
            "source_entity_id": str(uuid4()),
            "channel": "pec",
            "recipient": "x@example.org",
        },
    )
    assert created["detail"] == "Section access denied"
    created = api.call(
        "POST",
        "/communications/messages",
        403,
        user=TRIBUTI_ONLY,
        json={
            "source_module": "scarichi",
            "source_entity_id": str(api.notice_id),
            "channel": "pec",
            "recipient": PEC,
        },
    )
    assert "Operatore non autorizzato" in created["detail"]
    with api.session() as db:
        with pytest.raises(sources.Forbidden):
            sources.authorize(db, 4, sources.ScarichiSource)
    value, identity = queued(api)
    with api.session() as db:
        db.get(models.CommunicationMessage, UUID(value["id"])).state = "failed"
        db.get(models.CommunicationJob, identity).state = "failed"
        db.commit()
    rows = api.call("GET", "/communications/register", user=1)["items"]
    assert rows[0]["editable_notice_id"] is None and rows[0]["can_resend"] is False


@pytest.mark.parametrize(
    "change,message",
    [
        (lambda db, n: setattr(n, "status", "draft"), "Avviso non definitivo"),
        (lambda db, n: setattr(n, "status", "cancelled"), "Avviso annullato"),
        (lambda db, n: setattr(n, "protocol_reference", None), "senza protocollo"),
        (lambda db, n: setattr(n, "pdf", b"%PDF-altro"), "PDF dell'avviso alterato"),
        (
            lambda db, n: setattr(
                db.get(NoticeDocument, n.register_document_id), "document_number", "x"
            ),
            "Registro avvisi non coerente",
        ),
        (
            lambda db, n: setattr(db.get(ScarichiPayer, (2024, TAX_CODE)), "pec", None),
            "senza PEC",
        ),
        (
            lambda db, n: setattr(
                db.get(ScarichiPayer, (2024, TAX_CODE)),
                "subject_id",
                _subject(db, pec="a@pec.example.org").id,
            ),
            "PEC da decidere",
        ),
        (
            lambda db, n: setattr(scarichi_source.frozen(db, n.id)[0], "content", pdf(4)),
            "alterato",
        ),
    ],
)
def test_blocked_notices_never_become_drafts(api, change, message):
    with api.session() as db:
        change(db, db.get(ScarichiNotice, api.notice_id))
        db.commit()
    assert message in draft(api, 409)["detail"]


@pytest.mark.parametrize(
    "change",
    [
        lambda db, n: setattr(n, "protocol_reference", "PROT-2026-2"),
        lambda db, n: setattr(
            db.get(ScarichiPayer, (2024, TAX_CODE)), "pec", "altra@pec.example.org"
        ),
        lambda db, n: db.delete(db.scalars(select(ScarichiNoticeAttachment)).first()),
    ],
)
def test_protocol_pec_or_frozen_files_change_invalidates_the_draft(api, change):
    value = draft(api)
    with api.session() as db:
        change(db, db.get(ScarichiNotice, api.notice_id))
        db.commit()
        fingerprint = scarichi_source.inspect(db, api.notice_id, "email")[3]
    assert fingerprint != value["source_digest"]
    path = f"/communications/messages/{value['id']}/validate"
    api.call("POST", path, 409, json={"expected_version": 1})


def test_pec_recipient_and_frozen_order_are_rechecked(api):
    value = draft(api, recipient="altro@pec.example.org")
    path = f"/communications/messages/{value['id']}/validate"
    assert (
        "PEC del contribuente"
        in api.call("POST", path, 409, json={"expected_version": 1})["detail"]
    )
    with api.session() as db:
        notice = db.get(ScarichiNotice, api.notice_id)
        parts = [SimpleNamespace(sha256=notice.sha256)]
        with pytest.raises(Conflict, match="Allegati congelati"):
            scarichi_source.check_parts(db, notice, parts)


def test_email_is_courtesy_with_the_utenze_address(api):
    assert "Nessuna email" in draft(api, 409, channel="email")["detail"]
    with api.session() as db:
        payer = db.get(ScarichiPayer, (2024, TAX_CODE))
        payer.subject_id = _subject(db, pec=PEC, email="ufficio@example.org").id
        db.commit()
    value = draft(api, channel="email")
    assert value["recipient"] == "ufficio@example.org" and value["purpose"] == "courtesy"
    assert "già una comunicazione" in draft(api, 409, channel="email")["detail"]
    api.call("POST", f"/communications/messages/{value['id']}/cancel", json={"expected_version": 1})
    assert draft(api, channel="email")["state"] == "draft"
    status = api.call("GET", f"{api.notice_path}/delivery")
    assert [row["state"] for row in status["channels"]["email"]] == ["cancelled", "draft"]


def test_cancelling_a_notice_waits_for_dispatched_messages(api):
    draft(api)
    api.call("POST", f"{api.notice_path}/cancel", json={"reason": "errore"})
    with api.session() as db:
        notice = seed_notice(db)
        db.commit()
        path = f"/ruolo/scarichi/notices/{notice.id}"
    api.call("POST", f"{path}/pec", 201, json={"subject": "Avviso", "body": "Testo"})
    with api.session() as db:
        message = db.scalar(
            select(models.CommunicationMessage).where(
                models.CommunicationMessage.source_entity_id == notice.id
            )
        )
        message.state = "submitted"
        kept_sha = db.get(ScarichiNotice, notice.id).sha256
        db.commit()
    assert "PEC/email" in api.call("POST", f"{path}/cancel", 409, json={"reason": "x"})["detail"]
    # What has left keeps its PDF: only the recorded protocol is corrected.
    sent = api.call("PUT", f"{path}/protocol", json={"reference": "9/2026"})
    with api.session() as db:
        kept = db.get(ScarichiNotice, notice.id)
        assert (sent["sha256"], kept.protocol_reference) == (kept_sha, "9/2026")


def test_delivery_reports_poste_bookings_blockers_and_missing_notices(api):
    with api.session() as db:
        db.get(ScarichiPayer, (2024, TAX_CODE)).pec = None
        lot = PosteDispatchLot(title="Lotto finto", postal_options={}, created_by=1)
        db.add(lot)
        db.flush()
        notice = db.get(ScarichiNotice, api.notice_id)
        db.add(
            PosteDispatchItem(
                lot_id=lot.id,
                scarichi_notice_id=notice.id,
                notice_number=notice.notice_number,
                shipment_name="S-1",
                recipient={},
                artifact_sha256="0" * 64,
                artifact_size=1,
                tracking_number="RR123",
            )
        )
        draft_notice = seed_notice(db, status="draft", protocol=None, files=False)
        db.commit()
    status = api.call("GET", f"{api.notice_path}/delivery")
    assert status["pec"]["blocker"].startswith("Contribuente senza PEC")
    assert status["channels"]["poste"][0]["tracking_number"] == "RR123"
    unregistered = api.call("GET", f"/ruolo/scarichi/notices/{draft_notice.id}/delivery")
    assert unregistered["notification_state"] is None
    api.call("GET", f"/ruolo/scarichi/notices/{uuid4()}/delivery", 404)


def test_templates_compose_scarichi_variables_only(api):
    admin_call = {"user": 1}
    bad = api.call(
        "POST",
        "/communications/templates",
        409,
        json={
            "code": "scarichi-x",
            "name": "x",
            "channel": "pec",
            "module": "scarichi",
            "subject": "{{importo_documento}}",
            "body": "x",
        },
        **admin_call,
    )
    assert "Variabile" in bad["detail"]
    created = api.call(
        "POST",
        "/communications/templates",
        201,
        json={
            "code": "scarichi-pec",
            "name": "Avviso scarichi",
            "channel": "pec",
            "module": "scarichi",
            "subject": "Avviso {{numero_avviso}} - {{anni}}",
            "body": "{{nome}} ({{codice_fiscale}}): {{totale}} euro, protocollo {{protocollo}}",
        },
        **admin_call,
    )
    api.call("POST", f"/communications/templates/{created['id']}/approve", **admin_call)
    options = api.call("GET", "/ruolo/scarichi/pec/options")
    assert [row["code"] for row in options["templates"]] == ["scarichi-pec"]
    value = draft(api, subject=None, body=None, template_id=created["id"])
    assert value["subject"] == f"Avviso {value['notice_number']} - 2024"
    assert value["body"] == "Ente Finto (00000000099): 1.234,50 euro, protocollo PROT-2026-1"
    with api.session() as db:
        db.get(models.CommunicationTemplate, UUID(created["id"])).module = "ruolo"
        db.commit()
    with api.session() as db:
        with pytest.raises(Conflict, match="Template"):
            registry.module_template(db, UUID(created["id"]), "pec", "scarichi")


def test_accounts_and_overrides_are_scoped_to_the_module(api):
    with api.session() as db:
        for identity in api.account_ids:
            db.get(models.CommunicationAccount, identity).allowed_modules = ["ruolo"]
        db.commit()
    assert "Nessun account" in draft(api, 409)["detail"]
    payload = SimpleNamespace(
        eligibility_override=object(), source_entity_id=api.notice_id, channel="pec"
    )
    with api.session() as db:
        with pytest.raises(Conflict, match="Deroga"):
            sources.ScarichiSource.draft(db, payload, 1)
        with pytest.raises(Conflict, match="non supportata"):
            sources.get("altro")


def test_scarichi_limits_allow_large_maps_and_cap_the_message(api, monkeypatch):
    value = draft(api)
    path = f"/communications/messages/{value['id']}/attachments"
    upload = {"upload": ("extra.pdf", pdf(1), "application/pdf")}
    added = api.call("POST", path, 201, files=upload, data={"expected_version": 1})
    assert len(added["attachments"]) == 4
    monkeypatch.setattr(sources.ScarichiSource, "limits", sources.Limits(4, 1, 1, 10**9, "prova"))
    detail = api.call("POST", path, 409, files=upload, data={"expected_version": 2})["detail"]
    assert detail == "Limite complessivo: prova"
    assert "Limite complessivo" in draft(api, 409, channel="email", recipient="a@b.it")["detail"]
    big = b"%PDF-" + b"0" * (33 * 1024 * 1024)
    with pytest.raises(Conflict, match="oltre 32 MiB"):
        pdf_pages(big)
    with pytest.raises(Conflict, match="illeggibile"):
        pdf_page_count(big, sources.ScarichiSource.limits.file_bytes, strict=True)
    account = AccountInput(**account_input().model_dump() | {"max_bytes": 140 * 1024 * 1024})
    assert account.max_bytes == 140 * 1024 * 1024


def test_failed_scarichi_pec_is_prepared_again_with_the_same_files(api):
    value, identity = queued(api)
    with api.session() as db:
        db.get(models.CommunicationMessage, UUID(value["id"])).state = "failed"
        db.get(models.CommunicationJob, identity).state = "failed"
        db.commit()
    new = api.call(
        "POST", f"/communications/messages/{value['id']}/resend", json={"expected_version": 1}
    )
    assert new["source_module"] == "scarichi" and new["state"] == "draft"
    assert [part["sha256"] for part in new["attachments"]] == [
        part["sha256"] for part in value["attachments"]
    ]
    assert new["attachments"][0]["filename"] == value["attachments"][0]["filename"]


def test_ruolo_source_contract_is_unchanged():
    assert sources.get("ruolo") is sources.RuoloSource
    assert sources.RuoloSource.attachments(None, None) == []
    assert outbox.sources is sources


MESSAGE = "/ruolo/scarichi/pec/message"


def test_common_message_is_saved_once_and_fills_every_pec(api):
    proposed = api.call("GET", MESSAGE, user=2)
    assert proposed["saved"] is False and "{protocollo}" in proposed["body"]
    refused = api.call("POST", f"{api.notice_path}/pec", 409, json={})
    assert "Manca il messaggio PEC" in refused["detail"]
    texts = {"subject": proposed["subject"], "body": proposed["body"]}
    api.call("PUT", MESSAGE, 403, user=2, json=texts)
    for wrong in ({"subject": "Avviso {nme}"}, {"body": "{{nome}}"}, {"subject": "a\nb"}):
        api.call("PUT", MESSAGE, 422, json=texts | wrong)
    assert api.call("PUT", MESSAGE, json=texts) == texts | {"saved": True}
    value = api.call("POST", f"{api.notice_path}/pec", 201, json={})
    assert value["subject"].startswith(f"Avviso di pagamento n. {value['notice_number']} ")
    for text in ("Spett.le Ente Finto,", "(prot. PROT-2026-1)", "per 2024,", "euro 1.234,50."):
        assert text in value["body"]
    assert "{" not in value["subject"] + value["body"]
    assert api.call("PUT", MESSAGE, json=texts | {"body": "Nuovo {nome}"})["body"] == "Nuovo {nome}"
    message = api.call("GET", f"/communications/messages/{value['id']}")
    assert message["body"] == value["body"]
    with api.session() as db:
        rows = db.scalars(
            select(models.CommunicationTemplate).order_by(models.CommunicationTemplate.version)
        )
        assert [(row.version, row.status) for row in rows] == [(1, "deleted"), (2, "approved")]


def test_courtesy_email_has_no_common_message(api):
    body = {"channel": "email", "recipient": "x@example.org"}
    refused = api.call("POST", f"{api.notice_path}/pec", 409, json=body)
    assert "indicare oggetto e testo" in refused["detail"]


def test_overview_tells_where_every_final_notice_stands(api):
    path = "/ruolo/scarichi/dispatch"
    empty = {"notice_id": str(api.notice_id), "message": None, "poste": None, "blocker": None}
    empty |= {"extras": [], "rewritable": False, "poste_sent_at": None, "poste_tracking": None}
    assert api.call("GET", path, user=2) == {"message_saved": False, "items": [empty]}
    value = draft(api)
    [row] = api.call("GET", path)["items"]
    message = {"id": value["id"], "state": "draft", "recipient": value["recipient"]}
    assert row["message"] == message | {"unverified": False, "sent_at": None}
    cancel = f"/communications/messages/{value['id']}/cancel"
    api.call("POST", cancel, json={"expected_version": value["version"]})
    with api.session() as db:
        db.get(ScarichiPayer, (2024, TAX_CODE)).pec = None
        seed_notice(db, status="draft", protocol=None)
        db.commit()
    [row] = api.call("GET", path)["items"]
    assert row["message"] is None and "senza PEC" in row["blocker"]
