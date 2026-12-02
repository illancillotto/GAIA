from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import update
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.core.database import get_db
from app.models.posta_online import PostaOnlineRegisteredMailSyncJob
from app.modules.ruolo.poste_dispatch_models import PosteDispatchItem
from app.modules.ruolo.router import router

from .poste_dispatch_fixtures import PDF, dispatch_engine, seed_account, seed_batch_item
from .test_notice_register_api import _headers, _seed_auth

URL = "/ruolo/tributi/poste-dispatch"


@pytest.fixture
def api(tmp_path):
    engine = dispatch_engine(poolclass=StaticPool, connect_args={"check_same_thread": False})
    app = FastAPI()
    app.include_router(router, prefix="/ruolo")
    with engine.connect() as connection:
        transaction = connection.begin()
        _seed_auth(connection)

        def session():
            return Session(connection, join_transaction_mode="create_savepoint", autoflush=False)

        def database():
            with session() as db:
                yield db

        app.dependency_overrides[get_db] = database
        with session() as db:
            seed_account(db)
            items = [seed_batch_item(db, tmp_path) for _ in range(2)]
            ids = [str(item.id) for item in items]
            db.commit()
        with TestClient(app) as client:
            client.headers.update(_headers())
            yield SimpleNamespace(client=client, ids=ids, session=session)
        transaction.rollback()
    engine.dispose()


def _create(api, ids=None):
    response = api.client.post(
        f"{URL}/lots", json={"credential_id": 1, "title": "Lotto", "batch_item_ids": ids or api.ids[:1]}
    )
    assert response.status_code == 200, response.text
    return response.json()


def test_operator_builds_a_lot_from_generated_reminders(api):
    candidates = api.client.get(f"{URL}/candidates", params={"q": "rossi"}).json()
    assert candidates["total"] == 2 and candidates["items"][0]["notice_number"] == "020217801062586"
    lot = _create(api)
    assert (
        lot["counts"] == {"address_pending": 1}
        and lot["active_job"]["mode"] == "poste_dispatch_addresses"
    )
    assert lot["items"][0]["shipment_name"] == "GAIA 020217801062586"
    assert api.client.get(f"{URL}/candidates").json()["total"] == 1
    listed = api.client.get(f"{URL}/lots").json()
    assert listed["total"] == 1 and listed["items"][0]["id"] == lot["id"]
    assert api.client.get(f"{URL}/lots/{lot['id']}").json()["title"] == "Lotto"


def test_lot_conflicts_and_unknown_resources_are_reported(api):
    _create(api)
    duplicate = api.client.post(f"{URL}/lots", json={"credential_id": 1, "title": "Bis", "batch_item_ids": api.ids[:1]})
    assert duplicate.status_code == 409
    missing = api.client.post(f"{URL}/lots", json={"credential_id": 1, "title": "X", "batch_item_ids": [str(uuid4())]})
    assert missing.status_code == 404
    assert api.client.get(f"{URL}/lots/{uuid4()}").status_code == 404
    assert api.client.get(f"{URL}/lots/{uuid4()}/items/{uuid4()}/document").status_code == 404


def test_item_commands_and_document(api):
    lot = _create(api)
    item = lot["items"][0]
    base = f"{URL}/lots/{lot['id']}/items/{item['id']}"
    document = api.client.get(f"{base}/document")
    assert document.content == PDF and document.headers["cache-control"] == "no-store, private"
    fields = item["recipient"] | {"address": "via roma 1"}
    updated = api.client.put(f"{base}/recipient", json=fields)
    assert updated.status_code == 200 and updated.json()["recipient"]["address"] == "VIA ROMA 1"
    assert api.client.post(f"{base}/manual-address").status_code == 409
    assert api.client.post(f"{base}/cancel").json()["status"] == "cancelled"


def test_recipient_endpoint_keeps_the_approved_pdf_link_when_address_changes_are_requested(api):
    lot = _create(api)
    item = lot["items"][0]
    metadata = {
        "cumulative_subject_id": str(uuid4()),
        "heir_reference": "GAIA 12026212200110 E123456789ABC",
        "heir_source_item_id": str(uuid4()),
        "heir_pdf_sha256": item["artifact_sha256"],
    }
    recipient = item["recipient"] | metadata
    with api.session() as db:
        db.execute(
            update(PosteDispatchItem).where(PosteDispatchItem.id == UUID(item["id"]))
            .values(recipient=recipient)
        )
        db.commit()
    url = f"{URL}/lots/{lot['id']}/items/{item['id']}/recipient"

    invalid = api.client.put(url, json=recipient | {"address": "VIA VERDI 21"})
    assert invalid.status_code == 422
    assert {error["loc"][-1] for error in invalid.json()["detail"]} == metadata.keys()
    conflict = api.client.put(url, json=item["recipient"] | {"address": "VIA VERDI 21"})
    assert conflict.status_code == 409
    assert conflict.json()["detail"] == "Copia erede approvata: aggiornare prima il PDF e il destinatario"

    saved = api.client.get(f"{URL}/lots/{lot['id']}").json()["items"][0]
    assert saved["recipient"] == recipient
    assert saved["artifact_sha256"] == item["artifact_sha256"]
    assert saved["status"] == item["status"]


def test_jobs_are_queued_one_at_a_time(api):
    lot = _create(api)
    busy = api.client.post(f"{URL}/lots/{lot['id']}/jobs", json={"kind": "reconcile"})
    assert busy.status_code == 409 and "in corso" in busy.json()["detail"]
    assert api.client.post(f"{URL}/lots/{lot['id']}/jobs", json={"kind": "send"}).status_code == 422
    with api.session() as db:
        db.execute(update(PostaOnlineRegisteredMailSyncJob).values(status="succeeded"))
        db.commit()
    queued = api.client.post(f"{URL}/lots/{lot['id']}/jobs", json={"kind": "reconcile"})
    assert queued.status_code == 200 and queued.json()["mode"] == "poste_dispatch_reconcile"


@pytest.mark.parametrize("user,status", [(2, 403), (5, 403)])
def test_commands_need_the_manage_permission(api, user, status):
    response = api.client.post(
        f"{URL}/lots", json={"credential_id": 1, "title": "x", "batch_item_ids": api.ids[:1]}, headers=_headers(user)
    )
    assert response.status_code == status


def test_viewers_can_read_lots(api):
    assert api.client.get(f"{URL}/lots", headers=_headers(2)).status_code == 200


def test_accounts_are_selectable_without_exposing_secrets(api):
    response = api.client.get(f"{URL}/accounts")
    assert response.status_code == 200
    assert response.json() == [{"id": 1, "label": "Account 1", "username": "account-1", "active": True}]
    missing = api.client.post(f"{URL}/lots", json={"title": "X", "batch_item_ids": api.ids[:1]})
    assert missing.status_code == 422
    inactive = api.client.post(f"{URL}/lots", json={"title": "X", "batch_item_ids": api.ids[:1], "credential_id": 999})
    assert inactive.status_code == 409
    lot = _create(api)
    assert lot["credential_id"] == 1 and lot["poste_username"] == "account-1"
    assert api.client.get(f"{URL}/lots", params={"credential_id": 999}).json()["total"] == 0
    assert api.client.get(f"{URL}/lots", params={"credential_id": 1}).json()["total"] == 1
    assert api.client.post(f"{URL}/lots/{lot['id']}/jobs", json={"kind": "reconcile", "credential_id": 2}).status_code == 422


def test_binding_a_historical_account_is_an_audited_manage_command(api):
    from uuid import UUID

    from app.modules.ruolo.poste_dispatch_models import PosteDispatchLot
    lot = _create(api)
    with api.session() as db:
        row = db.get(PosteDispatchLot, UUID(lot["id"]))
        row.credential_id = row.poste_username = row.credential_label = None
        db.execute(update(PostaOnlineRegisteredMailSyncJob).values(status="succeeded"))
        db.commit()
    path = f"{URL}/lots/{lot['id']}/account"
    assert api.client.put(path, json={"credential_id": 1}, headers=_headers(2)).status_code == 403
    bound = api.client.put(path, json={"credential_id": 1})
    assert bound.status_code == 200 and bound.json()["credential_id"] == 1
    assert bound.json()["events"][0]["actor_username"]
    assert api.client.put(path, json={"credential_id": 1}).status_code == 409


def test_duplicate_report_is_readable_by_viewers_and_reports_incomplete_coverage(api):
    _create(api)
    response = api.client.get(f"{URL}/duplicates", headers=_headers(2))
    assert response.status_code == 200
    report = response.json()
    assert report["findings"] == [] and report["coverage_complete"] is False
    assert report["accounts"][0]["poste_username"] == "account-1"
    assert "password" not in response.text


def test_duplicate_report_preserves_module_and_section_permissions(api):
    response = api.client.get(f"{URL}/duplicates", headers=_headers(5))
    assert response.status_code == 403


def test_duplicate_report_identifies_the_other_account_and_draft(api):
    from datetime import UTC, datetime
    from uuid import UUID

    from app.modules.ruolo.poste_dispatch_models import PosteDispatchLot

    lot = _create(api)
    with api.session() as db:
        seed_account(db, 2, "other-poste")
        db.add(PosteDispatchLot(
            title="Other account", created_by=1, credential_id=2,
            poste_username="other-poste", postal_options={},
            portal_snapshot={"checked_at": datetime.now(UTC).isoformat(),
                             "drafts": [{"name": lot["items"][0]["shipment_name"], "draft_id": "99"}]},
        ))
        assert db.get(PosteDispatchLot, UUID(lot["id"])) is not None
        db.commit()
    response = api.client.get(f"{URL}/duplicates")
    assert response.status_code == 200
    [finding] = response.json()["findings"]
    assert finding["portal_drafts"][0]["poste_username"] == "other-poste"
    assert finding["portal_drafts"][0]["draft_id"] == "99"
    assert finding["items"][0]["lot_id"] == lot["id"]
