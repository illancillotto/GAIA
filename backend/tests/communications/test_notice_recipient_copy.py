"""Recipient copies reach the existing delivery workflows without altering accounting."""

from io import BytesIO
from pathlib import Path
from uuid import uuid4

import pytest
from pypdf import PdfReader
from sqlalchemy import select

from app.models.application_user import ApplicationUser
from app.modules.communications import outbox, ruolo_source
from app.modules.communications.models import CommunicationMessage
from app.modules.ruolo.models import RuoloTributiReminderBatchItem as Item
from app.modules.ruolo.notice_register_models import NoticeDocument
from app.modules.ruolo.routes.notice_recipient_copy_routes import router
from app.modules.ruolo.services import (
    notice_pdf_regeneration,
    poste_preparation,
    solleciti_workspace,
)
from app.modules.ruolo.services import notice_recipient_copy as copies
from app.modules.utenze.contact_models import AnagraficaElectronicContact
from app.modules.utenze.models import AnagraficaPerson, AnagraficaSubject
from tests.ruolo.poste_dispatch_fixtures import seed_account
from tests.ruolo.test_campaign_2021_pdf import payload

from . import test_office_templates as office
from .conftest import approved, create, pdf
from .test_archive_portal_access import seed_access

portal_key = office.portal_key


@pytest.fixture
def scenario(api, monkeypatch):
    api.client.app.include_router(router, prefix="/ruolo")
    monkeypatch.setattr(copies, "reminder_storage_dir", lambda: api.tmp_path)
    monkeypatch.setattr("app.core.config.settings.td896_sample_mode", True)
    ids = [uuid4(), uuid4()]
    with api.session() as db:
        db.get(ApplicationUser, 1).module_utenze = True
        source = db.get(Item, api.source_id)
        saved = payload(0, "0.00")
        source.payload_json = {
            **saved,
            "notice_number": source.payload_json["notice_number"],
            "codice_fiscale": source.codice_fiscale,
            "display_name": "Mario Rossi",
        }
        for index, identity in enumerate(ids, 1):
            db.add(AnagraficaSubject(id=identity, subject_type="person", source_name_raw="Bianchi"))
            db.flush()
            db.add(
                AnagraficaPerson(
                    subject_id=identity,
                    cognome="Bianchi",
                    nome=f"Destinatario {index}",
                    codice_fiscale=f"BNCBNC00A01G113{index}",
                    indirizzo="Via Roma 1",
                    comune_residenza="Oristano (OR)",
                    cap="09170",
                    email=f"erede{index}@example.org",
                )
            )
            db.add(
                AnagraficaElectronicContact(
                    subject_id=identity,
                    address=f"pec{index}@example.org",
                    channel="pec",
                    state="active",
                    source="manual",
                    evidence_reference="Test",
                )
            )
        seed_account(db)
        db.commit()
    return f"/ruolo/tributi/solleciti/items/{api.source_id}/modifica", ids


def _save(api, path, identity, role):
    command = {"subject_id": str(identity), "role": role}
    preview = api.client.post(f"{path}/anteprima", json=command)
    assert preview.status_code == 200, preview.text
    data = {**command, "sha256": preview.headers["X-Notice-SHA256"]}
    saved = api.client.post(path, json=data)
    assert saved.status_code == 200, saved.text
    assert api.client.post(path, json=data).json() == saved.json()
    return saved.json()["item_id"], preview.content


def test_preview_preserves_payment_and_delivers_distinct_copies(api, scenario, portal_key):
    from uuid import UUID

    path, ids = scenario
    seed_access(api, portal_key)
    original = approved(api)
    queued = api.client.post(
        f"/communications/messages/{original['id']}/dispatch", json={"expected_version": 1}
    )
    assert queued.status_code == 202, queued.text
    with api.session() as db:
        original_item = db.get(Item, api.source_id)
        original_pdf = Path(original_item.generated_document_path).read_bytes()
        number = original_item.payload_json["notice_number"]
        assert ruolo_source.template_variables(original_item, db=db)["pin_utenza"] == "0007654"
    assert api.client.get(path).json() == {"number": number, "name": "Mario Rossi"}
    first, first_pdf = _save(api, path, ids[0], "heir")
    second, second_pdf = _save(api, path, ids[1], "coobligor")
    for content, role, index in ((first_pdf, "erede", 1), (second_pdf, "coobbligato", 2)):
        front = " ".join(PdfReader(BytesIO(content)).pages[0].extract_text().split())
        assert f"Destinatario {index} in qualità di {role} di Mario Rossi" in front
        assert number in front
        assert "106,00" in front
    with api.session() as db:
        source = db.get(Item, api.source_id)
        assert source.status == "archived"
        assert Path(source.generated_document_path).read_bytes() == original_pdf
        assert db.get(CommunicationMessage, UUID(original["id"])).state == "cancelled"
        for identity in (first, second):
            copy = db.get(Item, UUID(identity))
            assert copy.codice_fiscale == source.codice_fiscale
            assert copy.avviso_ids_json == source.avviso_ids_json
            assert (
                copy.payload_json["bollettino_causale"] == source.payload_json["bollettino_causale"]
            )
            registered = db.scalar(
                select(NoticeDocument).where(NoticeDocument.source_key == identity)
            )
            assert registered.document_number == number
        poste_preparation.prepare(db, item_ids=[UUID(first)], credential_id=1, actor_id=1)
        db.commit()
        filters = {
            "q": number,
            "year": 2021,
            "account": "all",
            "stage": "all",
            "page": 1,
            "page_size": 20,
        }
        assert solleciti_workspace.workspace(db, filters)["total"] == 2

    response = api.client.get(
        "/communications/ruolo/candidates", params={"channel": "pec", "q": number}
    )
    assert {str(row["id"]): row["pec"] for row in response.json()["items"]} == {
        first: "pec1@example.org",
        second: "pec2@example.org",
    }
    for channel, recipient in (("pec", "pec2@example.org"), ("email", "erede2@example.org")):
        result = create(api, channel, source_entity_id=second, recipient=recipient)
        assert result["notice_number"] == number
    with api.session() as db:
        message = db.get(CommunicationMessage, UUID(result["id"]))
        message.recipient = "original@example.org"
        with pytest.raises(ValueError, match="registrato in Utenze"):
            outbox.verify(db, message, 1)
        with pytest.raises(ValueError, match="Prenotazione Poste"):
            ruolo_source.inspect(db, UUID(first))
    queued_copy = approved(api, "pec", source_entity_id=second, recipient="pec2@example.org")
    assert queued_copy["attachments"][0]["filename"] == f"Destinatario_2_Bianchi_{number}.pdf"
    accepted = api.client.post(
        f"/communications/messages/{queued_copy['id']}/dispatch", json={"expected_version": 1}
    )
    assert accepted.status_code == 202
    with api.session() as db:
        item = db.get(Item, UUID(second))
        variables = ruolo_source.template_variables(item, db=db)
        assert variables["contribuente_nome"] == "Mario Rossi"
        assert variables["codice_fiscale"] == db.get(Item, api.source_id).codice_fiscale
        assert {"codice_utenza", "pin_utenza"}.isdisjoint(variables)
        assert item.payload_json["taxpayer_portal_access"] == []
    with api.session() as db:
        assert db.get(CommunicationMessage, UUID(queued_copy["id"])).active_key == second
        with pytest.raises(ValueError, match="già prenotata"):
            ruolo_source.inspect(db, UUID(second))
        copy = db.get(Item, UUID(second))
        Path(copy.generated_document_path).write_bytes(b"tampered")
        with pytest.raises(ValueError, match="alterato"):
            ruolo_source.read_pdf(copy)


def test_new_holder_is_printed_and_can_be_prepared_for_poste(api, scenario):
    from uuid import UUID

    path, ids = scenario
    identity, content = _save(api, path, ids[0], "new_holder")
    front = " ".join(PdfReader(BytesIO(content)).pages[0].extract_text().split())
    assert "in qualità di nuovo intestatario in sostituzione di Mario Rossi" in front
    with api.session() as db:
        item = db.get(Item, UUID(identity))
        assert item.payload_json["recipient_copy"]["role"] == "new_holder"
        assert item.payload_json["heir_delivery"]["kind"] == "new_holder"
        poste_preparation.prepare(db, item_ids=[item.id], credential_id=1, actor_id=1)


def test_approved_recipient_pdf_cannot_be_regenerated(api, scenario):
    from uuid import UUID

    path, ids = scenario
    identity, approved_pdf = _save(api, path, ids[0], "heir")
    with api.session() as db:
        item = db.get(Item, UUID(identity))
        with pytest.raises(notice_pdf_regeneration.RegenerationSkipped, match="snapshot"):
            notice_pdf_regeneration.regenerate_batch_item(
                db, item, notice_pdf_regeneration.TEMPLATE, actor_id=1, reason="Richiesta operatore"
            )
        assert Path(item.generated_document_path).read_bytes() == approved_pdf
        assert item.status == "generated"


def test_wrong_preview_leaves_an_original_and_no_new_document(api, scenario, monkeypatch):
    path, ids = scenario
    monkeypatch.setattr(copies, "preview", lambda copy: b"expected")
    result = api.client.post(
        path, json={"subject_id": str(ids[0]), "role": "heir", "sha256": "0" * 64}
    )
    assert result.status_code == 409
    with api.session() as db:
        assert db.get(Item, api.source_id).status == "generated"
        assert db.scalars(select(Item.id)).all() == [api.source_id]


def test_an_existing_poste_draft_is_queued_for_removal_before_other_dispatches(
    api, scenario, monkeypatch
):
    from uuid import UUID

    from app.models.posta_online import PostaOnlineRegisteredMailSyncJob
    from app.modules.ruolo.poste_dispatch_models import PosteDispatchItem
    from app.modules.ruolo.services import poste_dispatch_work
    from app.modules.ruolo.services.poste_dispatch_state import DispatchConflict

    path, ids = scenario
    monkeypatch.setattr(copies, "preview", lambda copy: pdf())
    with api.session() as db:
        poste_preparation.prepare(db, item_ids=[api.source_id], credential_id=1, actor_id=1)
        row = db.scalar(select(PosteDispatchItem))
        row.status = "draft_created"
        row.poste_draft_id = "1234"
        db.scalar(select(PostaOnlineRegisteredMailSyncJob)).status = "succeeded"
        db.commit()

    identity, _ = _save(api, path, ids[0], "heir")
    postal_copy, _ = _save(api, path, ids[1], "coobligor")
    with api.session() as db:
        assert db.get(Item, api.source_id).status == "archived"
        assert db.scalar(select(PosteDispatchItem.status)) == "cancel_requested"
        delete = db.scalar(
            select(PostaOnlineRegisteredMailSyncJob).where(
                PostaOnlineRegisteredMailSyncJob.mode == "poste_dispatch_delete"
            )
        )
        assert delete.status == "pending"
        delete_id = delete.id
        original_draft = db.scalar(select(PosteDispatchItem.id))
        filters = {
            "q": db.get(Item, api.source_id).payload_json["notice_number"],
            "year": 2021,
            "account": "all",
            "stage": "all",
            "page": 1,
            "page_size": 20,
        }
        waiting = solleciti_workspace.workspace(db, filters)["items"]
        assert {str(row["item_id"]) for row in waiting} == {identity, postal_copy}
        assert all(row["stage"] == "review" and not row["can_prepare"] for row in waiting)
        assert all(row["download_url"] for row in waiting)
        with pytest.raises(DispatchConflict, match="Attendi la rimozione"):
            poste_preparation.prepare(db, item_ids=[UUID(identity)], credential_id=1, actor_id=1)
        db.rollback()
        with pytest.raises(ValueError, match="Attendi la rimozione"):
            ruolo_source.inspect(db, UUID(identity))
        poste_dispatch_work.record_deleted(db, original_draft, job_id=delete_id)
        db.commit()
        assert ruolo_source.inspect(db, UUID(identity))[0].id == UUID(identity)
        poste_preparation.prepare(db, item_ids=[UUID(postal_copy)], credential_id=1, actor_id=1)
        db.commit()
        assert db.get(PosteDispatchItem, original_draft).status == "cancelled"


def test_poste_history_survives_and_new_copy_is_preparable(api, scenario, monkeypatch):
    from app.modules.ruolo.poste_dispatch_models import PosteDispatchItem

    path, ids = scenario
    monkeypatch.setattr(copies, "preview", lambda copy: b"%PDF-1.4 test")
    with api.session() as db:
        source = db.get(Item, api.source_id)
        number = source.payload_json["notice_number"]
        poste_preparation.prepare(db, item_ids=[api.source_id], credential_id=1, actor_id=1)
        row = db.scalar(select(PosteDispatchItem))
        row.status = "sent"
        db.commit()
        original_id = row.id
    item_id, _ = _save(api, path, ids[0], "heir")
    with api.session() as db:
        filters = {
            "q": number,
            "year": 2021,
            "account": "all",
            "stage": "all",
            "page": 1,
            "page_size": 20,
        }
        view = solleciti_workspace.workspace(db, filters)
        rows = {str(row["item_id"]): row for row in view["items"]}
        archived = rows[str(api.source_id)]
        assert archived["stage"] == "sent"
        assert not archived["can_prepare"]
        assert archived["download_url"]
        assert archived["poste_dispatches"][0]["id"] == original_id
        assert rows[item_id]["can_prepare"]


def test_preconditions_do_not_modify_the_source(api, scenario, monkeypatch):
    from uuid import UUID

    path, ids = scenario
    input = {"subject_id": str(ids[0]), "role": "heir"}
    assert api.client.get(path.replace(str(api.source_id), str(uuid4()))).status_code == 404
    assert api.client.post(f"{path}/anteprima", json={**input, "role": "other"}).status_code == 422
    assert (
        api.client.post(f"{path}/anteprima", json={**input, "subject_id": str(uuid4())}).status_code
        == 409
    )
    with api.session() as db:
        db.get(Item, api.source_id).subject_id = ids[0]
        db.commit()
    assert "diverso" in api.client.post(f"{path}/anteprima", json=input).json()["detail"]
    with api.session() as db:
        db.get(Item, api.source_id).subject_id = None
        person = db.get(AnagraficaPerson, ids[0])
        person.indirizzo = person.email = None
        contact = db.scalar(
            select(AnagraficaElectronicContact).where(
                AnagraficaElectronicContact.subject_id == ids[0]
            )
        )
        db.delete(contact)
        db.commit()
    assert "Completa" in api.client.post(f"{path}/anteprima", json=input).json()["detail"]
    monkeypatch.setattr(copies, "preview", lambda copy: b"%PDF-1.4 test")
    copy, _ = _save(api, path, ids[1], "coobligor")
    with api.session() as db:
        original = db.get(Item, api.source_id)
        original.status = "draft"
        db.commit()
        assert db.get(Item, UUID(copy)).status == "generated"
    result = api.client.get(path.replace(str(api.source_id), copy))
    assert "definitivo" in result.json()["detail"]


def test_validation_handles_renderer_and_storage_failure(api, scenario, monkeypatch):
    from hashlib import sha256
    from unittest.mock import Mock

    path, ids = scenario
    body = {"subject_id": str(ids[0]), "role": "heir"}
    with monkeypatch.context() as patches:
        patches.setattr(copies, "generate_batch_reminder_pdf", Mock(side_effect=RuntimeError()))
        response = api.client.post(f"{path}/anteprima", json=body)
        assert "generare il PDF" in response.json()["detail"]

    content = b"%PDF-1.4 test"
    monkeypatch.setattr(copies, "preview", lambda copy: content)
    bad_storage = api.tmp_path / "not-a-directory"
    bad_storage.write_text("test")
    monkeypatch.setattr(copies, "reminder_storage_dir", lambda: bad_storage)
    response = api.client.post(path, json={**body, "sha256": sha256(content).hexdigest()})
    assert "salvare il PDF" in response.json()["detail"]
    with api.session() as db:
        assert db.get(Item, api.source_id).status == "generated"
        assert db.scalars(select(Item.id)).all() == [api.source_id]


def test_source_and_copy_identity_are_explicit(api, scenario, monkeypatch):
    from hashlib import sha256
    from uuid import UUID

    path, ids = scenario
    content = b"%PDF-1.4 test"
    monkeypatch.setattr(copies, "preview", lambda copy: content)
    with api.session() as db:
        source = db.get(Item, api.source_id)
        source.payload_json = {
            **source.payload_json,
            "display_name": "Pagatore precedente",
            "payer_assignment": {
                "intestatario": "Mario Rossi",
                "codice_fiscale": source.codice_fiscale,
            },
        }
        db.commit()
    assert api.client.get(path).json()["name"] == "Mario Rossi"
    copy, _ = _save(api, path, ids[0], "heir")
    data = {"subject_id": str(ids[0]), "role": "coobligor", "sha256": sha256(content).hexdigest()}
    assert "Esiste già" in api.client.post(path, json=data).json()["detail"]
    with api.session() as db:
        item = db.get(Item, UUID(copy))
        assert (
            item.payload_json["recipient_copy"]["qualification"]
            == "in qualità di erede di Mario Rossi"
        )
        item.payload_json = {
            **item.payload_json,
            "recipient_copy": {"source_item_id": str(uuid4())},
        }
        source_doc = db.scalar(
            select(NoticeDocument).where(NoticeDocument.source_key == str(api.source_id))
        )
        source_doc.document_number = "invalid"
        db.commit()
    assert api.client.get(path.replace(str(api.source_id), copy)).status_code == 404
    assert "non verificato" in api.client.get(path).json()["detail"]


@pytest.mark.parametrize("channel", ["pec", "poste"])
def test_unresolved_inflight_original_is_held(api, scenario, monkeypatch, channel):
    from hashlib import sha256
    from uuid import UUID

    from app.modules.ruolo.poste_dispatch_models import PosteDispatchItem

    path, ids = scenario
    content = b"%PDF-1.4 test"
    monkeypatch.setattr(copies, "preview", lambda copy: content)
    digital = create(api) if channel == "pec" else None
    with api.session() as db:
        if digital:
            db.get(CommunicationMessage, UUID(digital["id"])).state = "sending"
        else:
            poste_preparation.prepare(db, item_ids=[api.source_id], credential_id=1, actor_id=1)
            db.scalar(select(PosteDispatchItem)).status = "draft_creating"
        db.commit()
    outcome = api.client.post(
        path,
        json={"subject_id": str(ids[0]), "role": "heir", "sha256": sha256(content).hexdigest()},
    )
    assert outcome.status_code == 409
    assert "Aggiorna l'esito" in outcome.json()["detail"]


@pytest.mark.parametrize("code", ["55P03", "unrelated"])
def test_copy_route_recognizes_active_concurrent_work(api, scenario, monkeypatch, code):
    from types import SimpleNamespace
    from unittest.mock import Mock

    from sqlalchemy.exc import OperationalError

    path, ids = scenario
    error = OperationalError(None, None, SimpleNamespace(sqlstate=code))
    monkeypatch.setattr(copies, "save", Mock(side_effect=error))
    command = {"subject_id": str(ids[0]), "role": "heir", "sha256": "0" * 64}
    if code == "55P03":
        assert "in corso" in api.client.post(path, json=command).json()["detail"]
    else:
        with pytest.raises(OperationalError):
            api.client.post(path, json=command)


def test_retried_generation_reuses_the_archived_original_without_requeueing(
    api, scenario, monkeypatch
):
    from app.modules.ruolo.services import solleciti_generation

    path, ids = scenario
    monkeypatch.setattr(copies, "preview", lambda copy: pdf())
    _save(api, path, ids[0], "heir")
    with api.session() as db:
        original = db.get(Item, api.source_id)
        monkeypatch.setattr(
            solleciti_generation.generation,
            "_candidates",
            lambda *args: [{"avvisi": [{"id": uid} for uid in original.avviso_ids_json]}],
        )
        result = solleciti_generation.generate(
            db, year=2021, tax_code=original.codice_fiscale, actor_id=1
        )
        assert result == {"reused": [api.source_id], "created": [], "problems": []}
        assert original.status == "archived"
        with pytest.raises(ValueError, match="solo PDF definitivi"):
            ruolo_source.inspect(db, original.id)
