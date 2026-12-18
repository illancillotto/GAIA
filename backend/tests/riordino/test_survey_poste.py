"""Survey letters through the Posta Online outbox. Every name, code and address is invented."""

from datetime import UTC, datetime
from decimal import Decimal
from io import BytesIO
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pypdf import PdfReader, PdfWriter
from ruolo.poste_dispatch_fixtures import dispatch_engine, seed_account, seed_batch_item
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.core.database import get_db
from app.core.security import create_access_token
from app.models.application_user import ApplicationUser
from app.models.posta_online import PostaOnlineRegisteredMailSyncJob as Job
from app.models.section_permission import Section
from app.modules.riordino.models import RiordinoSurvey, RiordinoSurveyContact
from app.modules.riordino.routes.survey_poste import router as survey_router
from app.modules.riordino.services import survey_poste as service
from app.modules.ruolo.models import RuoloTributiRegisteredMail
from app.modules.ruolo.poste_dispatch_models import PosteDispatchEvent, PosteDispatchItem
from app.modules.ruolo.router import router as ruolo_router
from app.modules.ruolo.services import poste_dispatch as dispatch
from app.modules.ruolo.services import poste_dispatch_duplicates as duplicates
from app.modules.ruolo.services import poste_dispatch_final_check as final_check
from app.modules.ruolo.services import poste_dispatch_reconcile as reconcile
from app.modules.ruolo.services import poste_dispatch_work as work
from app.modules.ruolo.services.poste_dispatch_address import match_address
from app.modules.ruolo.services.poste_dispatch_state import (
    DispatchConflict,
    lot_product,
    source_key,
)

RUOLO = "/ruolo/tributi/poste-dispatch"
PROTOCOL = {"protocol_number": "99999", "protocol_date": "2026-12-18"}
TOWN = {
    "street": "VIA FINTA", "number": "7", "city": "BORGOFINTO", "province": "OR", "zipcode": "09999",
}  # fmt: skip


def _letters(count: int) -> bytes:
    """Pages of growing width, to recognise which page went to whom."""
    writer, output = PdfWriter(), BytesIO()
    for index in range(count):
        writer.add_blank_page(width=100 + index, height=200)
    writer.write(output)
    return output.getvalue()


def _headers(user_id: int) -> dict:
    token = create_access_token(str(user_id), "admin", ["riordino", "ruolo"])
    return {"Authorization": f"Bearer {token}"}


def _seed_users(db: Session) -> None:
    for user_id, modules in ((1, ("riordino",)), (2, ("ruolo",)), (3, ("riordino",))):
        user = ApplicationUser(
            id=user_id, username=f"utente-{user_id}", email=f"utente-{user_id}@example.test",
            password_hash="unused", is_active=True, role="viewer" if user_id == 3 else "admin",
        )  # fmt: skip
        for module in modules:
            setattr(user, f"module_{module}", True)
        db.add(user)
    for key, role in (
        ("riordino.indagini", "viewer"),
        ("riordino.indagini.manage", "admin"),
        ("ruolo.tributi.view", "viewer"),
        ("ruolo.tributi.manage_status", "admin"),
    ):
        db.add(Section(key=key, label=key, module=key.split(".")[0], min_role=role))
    db.flush()


def _contact(db: Session, survey_id, index: int, **values) -> RiordinoSurveyContact:
    contact = RiordinoSurveyContact(
        **{
            "survey_id": survey_id, "tax_code": f"FINTO{index:05d}", "kind": "PF",
            "display_name": f"Persona Finta {index:03d}", "address": "Via Finta 7",
            "city": "Borgofinto", "cap": "09999", "selected_for_letter": True,
        } | values
    )  # fmt: skip
    db.add(contact)
    db.flush()
    return contact


@pytest.fixture
def office(monkeypatch):
    engine = dispatch_engine(poolclass=StaticPool, connect_args={"check_same_thread": False})
    rendered = []

    def render(_survey, contacts):
        rendered.append([contact.display_name for contact in contacts])
        return _letters(len(contacts))

    monkeypatch.setattr(service, "render_letters", render)
    app = FastAPI()
    app.include_router(survey_router, prefix="/surveys")
    app.include_router(ruolo_router, prefix="/ruolo")

    def session():
        return Session(engine, autoflush=False)

    def database():
        with session() as db:
            yield db

    app.dependency_overrides[get_db] = database
    with session() as db:
        _seed_users(db)
        seed_account(db)
        seed_account(db, 2, "account-2", active=False)
        surveys = [
            RiordinoSurvey(
                title=f"Indagine {name}", district_code="28", created_by=1,
                letter_area=[], letter_config=dict(PROTOCOL), declaration_config={},
            )
            for name in ("uno", "due")
        ]  # fmt: skip
        db.add_all(surveys)
        db.flush()
        survey_id, other_id = (survey.id for survey in surveys)
        db.commit()
    with TestClient(app) as client:
        client.headers.update(_headers(1))
        yield SimpleNamespace(
            client=client, session=session, survey_id=survey_id, other_id=other_id,
            url=f"/surveys/{survey_id}/poste", rendered=rendered,
        )  # fmt: skip
    engine.dispose()


def _people(office, count=1, survey_id=None, **values) -> list[str]:
    with office.session() as db:
        start = db.scalar(select(func.count()).select_from(RiordinoSurveyContact))
        people = [
            _contact(db, survey_id or office.survey_id, start + index, **values)
            for index in range(count)
        ]
        ids = [str(person.id) for person in people]
        db.commit()
    return ids


def _create(office, status=200, **body):
    response = office.client.post(f"{office.url}/lots", json={"credential_id": 1} | body)
    assert response.status_code == status, response.text
    return response.json()


def _one_item(office):
    [lot] = _create(office)
    [item] = lot["items"]
    return lot, item, f"{office.url}/lots/{lot['id']}/items/{item['id']}"


def test_lots_hold_fifty_letters_each_frozen_for_its_own_recipient(office):
    _people(office, 52)
    _people(office, deceased=True)
    _people(office, cap=" ")
    _people(office, selected_for_letter=False)
    lots = _create(office)
    assert [len(lot["items"]) for lot in lots] == [50, 2]
    assert [len(names) for names in office.rendered] == [50, 2]
    assert [lot["title"] for lot in lots] == [
        "Indagine uno - lettere 1/2",
        "Indagine uno - lettere 2/2",
    ]
    assert all(lot["active_job"]["mode"] == "poste_dispatch_addresses" for lot in lots)
    options = lots[0]["postal_options"]
    assert options["product"] == "lettera_online" and options["source"] == "riordino"
    assert options["excluded"] == {"deceased": 1, "incomplete": 1, "already_prepared": 0}
    with office.session() as db:
        items = list(db.scalars(select(PosteDispatchItem)))
        for item in items:
            [page] = PdfReader(BytesIO(item.artifact)).pages
            person = db.get(RiordinoSurveyContact, item.riordino_contact_id).display_name
            printed = office.rendered[0 if str(item.lot_id) == lots[0]["id"] else 1]
            assert printed[int(page.mediabox.width) - 100] == person
            assert item.recipient["name"] == person.upper()
            assert (
                item.shipment_name == f"GAIA RIORDINO {item.riordino_contact_id.hex[:12].upper()}"
            )
            assert item.active_key == item.shipment_name and len(item.shipment_name) <= 40
            assert item.active_source_key == source_key(item) and len(item.active_source_key) <= 40


def test_nobody_gets_a_second_letter_until_the_first_is_cancelled(office):
    [person] = _people(office)
    lot, item, base = _one_item(office)
    assert "1 con lettera già preparata o spedita" in _create(office, 409)["detail"]
    [new] = _people(office)
    [second] = _create(office)
    assert second["items"][0]["riordino_contact_id"] == new
    assert second["postal_options"]["excluded"]["already_prepared"] == 1
    assert office.client.post(f"{base}/cancel").json()["status"] == "cancelled"
    [again] = _create(office, contact_ids=[person])
    assert again["items"][0]["shipment_name"] == item["shipment_name"] and again["id"] != lot["id"]


def test_chosen_people_must_belong_to_the_survey(office):
    [chosen] = _people(office, selected_for_letter=False)
    [stranger] = _people(office, survey_id=office.other_id)
    assert _create(office, 404, contact_ids=[chosen, stranger])
    [lot] = _create(office, contact_ids=[chosen])
    assert lot["items"][0]["riordino_contact_id"] == chosen
    assert _create(office, 422, contact_ids=[])


@pytest.mark.parametrize("missing", PROTOCOL)
def test_letters_need_the_protocol(office, missing):
    _people(office)
    with office.session() as db:
        survey = db.get(RiordinoSurvey, office.survey_id)
        survey.letter_config = {key: value for key, value in PROTOCOL.items() if key != missing}
        db.commit()
    assert "protocollo" in _create(office, 409)["detail"] and office.rendered == []


def test_a_disabled_account_is_refused_before_printing(office):
    _people(office)
    assert "Account Poste" in _create(office, 409, credential_id=2)["detail"]
    assert office.rendered == []


def test_a_failed_creation_leaves_nothing_behind(office, monkeypatch):
    _people(office, 2)
    monkeypatch.setattr(service, "render_letters", lambda *_: _letters(3))
    assert "2 lettere occupano 3 pagine" in _create(office, 409)["detail"]
    monkeypatch.setattr(service, "render_letters", lambda *_: b"%PDF-rotto")
    assert "non leggibile" in _create(office, 409)["detail"]
    monkeypatch.setattr(service, "render_letters", lambda *_: _letters(2))
    monkeypatch.setattr(dispatch, "MAX_ARTIFACT_BYTES", 10)
    assert "7 MB" in _create(office, 409)["detail"]
    assert office.client.get(f"{office.url}/lots").json()["total"] == 0


def test_the_directory_completes_a_missing_province_without_guessing(office):
    _people(office)
    _create(office)
    with office.session() as db:
        item = db.scalar(select(PosteDispatchItem))
        assert item.recipient["province"] == "" and item.status == "address_pending"
        match = match_address(item.recipient, [TOWN])
        assert match.suggestion["province"] == "OR"
        # The same street in a homonymous town of another province: the operator decides.
        twice = match_address(item.recipient, [TOWN, TOWN | {"province": "NU"}])
        assert twice.suggestion is None and "scegliere a mano" in twice.reason
        job = db.scalar(select(Job.id))
        work.record_address(
            db, item.id, job_id=job, suggestion=match.suggestion, reason=match.reason, labels=[]
        )
        assert item.status == "address_ok" and "(OR)" in item.poste_address["label"]


def test_item_commands_run_on_the_lots_of_the_survey(office):
    _people(office)
    lot, item, base = _one_item(office)
    [account] = office.client.get(f"{office.url}/accounts").json()
    assert account["username"] == "account-1"
    listed = office.client.get(f"{office.url}/lots").json()
    assert [row["id"] for row in listed["items"]] == [lot["id"]]
    document = office.client.get(f"{base}/document")
    assert document.headers["content-type"] == "application/pdf"
    long_name = {**item["recipient"], "name": "X" * 45}
    assert office.client.put(f"{base}/recipient", json=long_name).status_code == 409
    fields = {**item["recipient"], "address": "via nuova 2"}
    updated = office.client.put(f"{base}/recipient", json=fields)
    # The province may stay empty: the directory completes it.
    assert updated.status_code == 200 and updated.json()["recipient"]["address"] == "VIA NUOVA 2"
    with office.session() as db:
        db.get(PosteDispatchItem, UUID(item["id"])).status = "address_review"
        db.scalar(select(Job)).status = "succeeded"
        db.commit()
    refused = office.client.post(f"{base}/manual-address")
    assert refused.status_code == 409 and "province" in refused.json()["detail"]
    office.client.put(f"{base}/recipient", json=fields | {"province": "OR"})
    with office.session() as db:
        db.get(PosteDispatchItem, UUID(item["id"])).status = "address_review"
        db.commit()
    assert office.client.post(f"{base}/manual-address").json()["status"] == "address_ok"
    jobs = f"{office.url}/lots/{lot['id']}/jobs"
    assert office.client.post(jobs, json={"kind": "final_check"}).status_code == 422
    assert (
        office.client.post(jobs, json={"kind": "drafts"}).json()["mode"] == "poste_dispatch_drafts"
    )
    assert office.client.post(f"{base}/cancel").json()["status"] == "cancelled"
    assert office.client.get(f"{base}/document").status_code == 404
    assert office.client.get(f"{office.url}/lots/{lot['id']}").json()["counts"] == {"cancelled": 1}


def test_lots_are_hidden_from_other_surveys_and_from_ruolo(office, tmp_path):
    _people(office)
    lot, item, _ = _one_item(office)
    with office.session() as db:
        reminder = seed_batch_item(db, tmp_path)
        ruolo_lot = dispatch.create_lot(
            db, title="Solleciti", batch_item_ids=[reminder.id], credential_id=1, actor_id=2
        )
        ruolo_id = str(ruolo_lot.id)
        db.commit()
    client, foreign = office.client, f"/surveys/{office.other_id}/poste/lots"
    for lots, lot_id in ((foreign, lot["id"]), (f"{office.url}/lots", ruolo_id)):
        commands = f"{lots}/{lot_id}/items/{item['id']}"
        assert client.get(f"{lots}/{lot_id}").status_code == 404
        assert client.post(f"{lots}/{lot_id}/jobs", json={"kind": "delete"}).status_code == 404
        assert client.put(f"{commands}/recipient", json=item["recipient"]).status_code == 404
        assert client.post(f"{commands}/manual-address").status_code == 404
        assert client.post(f"{commands}/cancel").status_code == 404
        assert client.get(f"{commands}/document").status_code == 404
    assert client.get(foreign).json()["total"] == 0
    assert client.post(f"{office.url}/lots/{lot['id']}/items/{uuid4()}/cancel").status_code == 404
    for path in ("accounts", "lots"):
        assert client.get(f"/surveys/{uuid4()}/poste/{path}").status_code == 404

    client.headers.update(_headers(2))
    assert [row["id"] for row in client.get(f"{RUOLO}/lots").json()["items"]] == [ruolo_id]
    assert client.get(f"{RUOLO}/lots/{ruolo_id}").status_code == 200
    assert client.get(f"{RUOLO}/lots/non-valido").status_code == 422
    assert client.get(f"{RUOLO}/lots/{lot['id']}").status_code == 404
    ruolo_item = f"{RUOLO}/lots/{lot['id']}/items/{item['id']}"
    assert client.post(f"{ruolo_item}/cancel").status_code == 404
    assert client.get(f"{ruolo_item}/document").status_code == 404
    # And the other way round: the Ruolo module does not open the surveys.
    assert client.get(f"{office.url}/lots").status_code == 403


def test_a_reader_sees_the_lots_but_gives_no_commands(office):
    _people(office)
    lot, _, base = _one_item(office)
    office.client.headers.update(_headers(3))
    assert office.client.get(f"{office.url}/lots/{lot['id']}").status_code == 200
    _create(office, 403)
    assert office.client.post(f"{base}/cancel").status_code == 403


def _draft(db) -> PosteDispatchItem:
    """The only letter, ready to be uploaded, with its upload job."""
    item = db.scalar(select(PosteDispatchItem))
    db.scalar(select(Job)).status = "succeeded"
    item.status = "address_ok"
    db.flush()
    return item


def test_the_upload_passes_the_account_wide_guards(office):
    _people(office)
    _create(office)
    with office.session() as db:
        item = _draft(db)
        lot = dispatch.get_lot(db, item.lot_id)
        [listed] = work.lot_items(db, lot.id, ("address_ok",))
        assert listed.product == "lettera_online"
        lot.postal_options = {}
        assert lot_product(lot) == "raccomandata_ar_online"
        job = dispatch.enqueue_job(db, lot, "drafts", actor_id=1)
        assert work.mark_draft_creating(db, item.id, job_id=job.id) is True
        job.status = "succeeded"
        db.flush()
        assert duplicates.duplicate_report(db)["findings"] == []
        evidence = duplicates._item_evidence(item, lot)
        assert evidence["riordino_contact_id"] == str(item.riordino_contact_id)
        check = final_check.start_check(db, actor_id=1)
        assert check.detail["expected_items"][0]["notice_name"] == item.shipment_name


@pytest.mark.parametrize("archived", [datetime(2026, 12, 19, 8, tzinfo=UTC), None])
def test_a_sent_letter_never_becomes_registered_mail(office, archived):
    [person] = _people(office)
    _create(office)
    with office.session() as db:
        item = _draft(db)
        item.status, item.price_amount = "draft_priced", Decimal("1.20")
        job = dispatch.request_job(db, item.lot_id, "reconcile", actor_id=1)
        with pytest.raises(DispatchConflict, match="non è una raccomandata"):
            reconcile.record_sent(db, item.id, job_id=job.id, id_invio="77", detail_html="")
        work.record_letter_sent(
            db, item.id, job_id=job.id, id_invio="77", archived_at=archived,
            price=Decimal("1.50") if archived else None,
        )  # fmt: skip
        db.commit()
        assert item.status == "sent" and item.poste_draft_id == "77" and item.sent_at
        assert item.price_amount == Decimal("1.50" if archived else "1.20")
        assert item.tracking_number is None and item.registered_mail_id is None
        assert item.artifact is None and item.active_key == item.shipment_name
        assert db.scalar(select(func.count()).select_from(RuoloTributiRegisteredMail)) == 0
        event = db.scalar(
            select(PosteDispatchEvent).where(PosteDispatchEvent.kind == "sent_by_operator")
        )
        assert event.detail["sent_at_source"] == ("archivio" if archived else "osservazione")
    assert "già preparata o spedita" in _create(office, 409, contact_ids=[person])["detail"]


def test_a_letter_gone_from_poste_is_never_uploaded_again_by_itself(office):
    _people(office)
    _create(office)
    with office.session() as db:
        item = _draft(db)
        item.status = "draft_priced"
        job = dispatch.request_job(db, item.lot_id, "reconcile", actor_id=1)
        # The second look finds nothing either: one event is enough.
        for _ in range(2):
            assert work.apply_drafts_snapshot(db, item.lot_id, job_id=job.id, rows=[]) == [item.id]
            work.record_missing(db, item.id, job_id=job.id)
        assert item.status == "letter_missing"
        events = select(func.count()).where(PosteDispatchEvent.kind == "letter_missing")
        assert db.scalar(events) == 1
        job.status = "succeeded"
        db.flush()
        with pytest.raises(DispatchConflict, match="pronto"):
            dispatch.request_job(db, item.lot_id, "drafts", actor_id=1)
        with pytest.raises(DispatchConflict, match="modificabile"):
            dispatch.update_recipient(db, item.lot_id, item.id, {}, actor_id=1)
        # Seen again on Poste.
        row = work.DraftRow("5", item.shipment_name, "PREZZATO", Decimal("1.20"))
        work.record_draft_row(db, item.id, job_id=job.id, row=row)
        assert item.status == "draft_priced"
        item.status = "letter_missing"
        db.flush()
        # Only the operator, after looking on Poste, frees the person for a new letter.
        dispatch.cancel_item(db, item.lot_id, item.id, actor_id=1)
        assert item.status == "cancelled" and item.active_source_key is None
