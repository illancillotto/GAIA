"""A never-sent duplicate stops blocking the cumulative of the notice that is kept."""

from datetime import UTC, datetime
from uuid import UUID, uuid4

import pytest
from sqlalchemy import select

from app.modules.communications.models import CommunicationMessage
from app.modules.ruolo.models import RuoloTributiReminderBatch as Batch
from app.modules.ruolo.models import RuoloTributiReminderBatchItem as Item
from app.modules.ruolo.notice_register_models import (
    NoticeAttempt,
    NoticeAudit,
    NoticeDocument,
    NoticeEvidence,
    NoticeNotification,
    NoticePosition,
)
from app.modules.ruolo.poste_dispatch_models import PosteDispatchItem
from app.modules.ruolo.services import notice_duplicate_cancellation as service
from app.modules.ruolo.services import poste_preparation
from app.modules.ruolo.services.notice_generation import register_batch_item
from app.modules.ruolo.services.poste_dispatch_state import DispatchConflict, DispatchNotFound
from tests.communications.test_notice_cumulative import URL, _setup
from tests.ruolo.poste_dispatch_fixtures import seed_batch_item
from tests.ruolo.test_notice_register import _avviso

REASON = {"reason": "Doppione del lotto di prova mai spedito"}


def _duplicate(api, monkeypatch):
    body = _setup(api, monkeypatch)
    with api.session() as db:
        kept = db.get(Item, UUID(body["sources"][0]))
        other = seed_batch_item(db, api.tmp_path, avviso_ids_json=kept.avviso_ids_json)
        db.get(Batch, other.batch_id).generated_by = 1
        other.payload_json = {**kept.payload_json, "notice_number": "020210001528733"}
        register_batch_item(db, other, preview_only=False)
        db.commit()
        return body, kept.id, other.id


def _document(db, item_id):
    return db.scalar(
        select(NoticeDocument).where(
            NoticeDocument.source_system == "gaia_batch_item",
            NoticeDocument.source_key == str(item_id),
        )
    )


def _path(kept, other):
    return f"{URL}/avvisi/{kept}/doppioni/{other}"


def test_cancelling_an_unsent_duplicate_unblocks_the_cumulative(api, monkeypatch):
    body, kept, other = _duplicate(api, monkeypatch)
    assert "ancora attivo" in api.client.post(URL, json=body).json()["detail"]
    listed = api.client.get(f"{URL}/avvisi/{kept}/doppioni")
    assert listed.status_code == 200
    [row] = listed.json()
    assert row["id"] == str(other)
    assert row["cancellable"] is True
    assert row["blocker"] is None
    assert row["recipient_copy"] is False

    result = api.client.post(f"{_path(kept, other)}/annulla", json=REASON)
    assert result.status_code == 200, result.text
    assert result.json() == {"id": str(other), "kept_item_id": str(kept)}
    with api.session() as db:
        item = db.get(Item, other)
        assert item.status == "archived"
        marker = item.payload_json["duplicate_cancelled"]
        assert marker["kept_item_id"] == str(kept)
        assert marker["reason"] == REASON["reason"]
        assert marker["actor_id"] == 1
        target = _document(db, kept)
        assert _document(db, other).reconciled_into_id == target.id
        audits = db.scalars(select(NoticeAudit).where(NoticeAudit.action == service.ACTION)).all()
        assert {audit.document_id for audit in audits} == {target.id, _document(db, other).id}
        assert {audit.reason for audit in audits} == {REASON["reason"]}
    assert api.client.get(f"{URL}/avvisi/{kept}/doppioni").json() == []
    assert "ancora attivo" not in api.client.post(URL, json=body).text
    again = api.client.post(f"{_path(kept, other)}/annulla", json=REASON)
    assert again.status_code == 409
    assert "non è più attivo" in again.json()["detail"]


def _poste(db, item_id):
    return poste_preparation.prepare(db, item_ids=[item_id], credential_id=1, actor_id=1)


def _message(api, db, item_id, state):
    db.add(
        CommunicationMessage(
            source_entity_id=item_id,
            document_id=_document(db, item_id).id,
            notice_number="020210001528733",
            channel="pec",
            account_id=api.account_ids[0],
            account_digest="0" * 64,
            sender="sender@example.org",
            recipient="recipient@example.org",
            subject="Sollecito",
            body="Testo",
            source_digest="0" * 64,
            state=state,
            created_by=1,
        )
    )


def _attempt(db, item_id):
    db.add(
        NoticeAttempt(
            document_id=_document(db, item_id).id,
            source_system="gaia_communications",
            source_key=f"attempt-{uuid4()}",
            channel="pec",
            sent_at=datetime.now(UTC),
        )
    )


def _evidence(db, item_id):
    db.add(
        NoticeEvidence(
            document_id=_document(db, item_id).id,
            source_system="manual",
            source_key=f"evidence-{uuid4()}",
            kind="pec_delivery",
            reference="Ricevuta di collaudo",
            original_json={},
        )
    )


def _notified(db, item_id):
    db.get(NoticeNotification, _document(db, item_id).id).state = "invio_in_corso"


def _extra_position(db, item_id):
    avviso = _avviso(db, year=2023)
    db.add(
        NoticePosition(
            document_id=_document(db, item_id).id,
            source_namespace="gaia",
            source_reference=str(avviso.id),
            tax_year=2023,
            avviso_id=avviso.id,
        )
    )


@pytest.mark.parametrize(
    ("change", "error"),
    [
        (lambda api, db, item: _poste(db, item), "spedizione Poste"),
        (lambda api, db, item: _message(api, db, item, "ready"), "invio PEC o email"),
        (lambda api, db, item: _attempt(db, item), "prove di notifica"),
        (lambda api, db, item: _evidence(db, item), "prove di notifica"),
        (lambda api, db, item: _notified(db, item), "prove di notifica"),
        (lambda api, db, item: _extra_position(db, item), "non riporta"),
    ],
)
def test_a_duplicate_already_in_delivery_is_never_cancelled(api, monkeypatch, change, error):
    _, kept, other = _duplicate(api, monkeypatch)
    with api.session() as db:
        change(api, db, other)
        db.commit()
    [row] = api.client.get(f"{URL}/avvisi/{kept}/doppioni").json()
    assert row["cancellable"] is False
    assert error in row["blocker"]
    result = api.client.post(f"{_path(kept, other)}/annulla", json=REASON)
    assert result.status_code == 409
    assert error in result.json()["detail"]
    with api.session() as db:
        assert db.get(Item, other).status == "generated"
        assert _document(db, other).reconciled_into_id is None


def test_cancelled_deliveries_do_not_count_as_sent(api, monkeypatch):
    _, kept, other = _duplicate(api, monkeypatch)
    with api.session() as db:
        _poste(db, other)
        db.scalar(select(PosteDispatchItem)).status = "cancelled"
        _message(api, db, other, "cancelled")
        db.commit()
    assert api.client.post(f"{_path(kept, other)}/annulla", json=REASON).status_code == 200


def test_rejects_missing_or_inactive_notices(api, monkeypatch):
    _, kept, other = _duplicate(api, monkeypatch)
    assert api.client.post(f"{_path(kept, uuid4())}/annulla", json=REASON).status_code == 404
    assert api.client.get(f"{URL}/avvisi/{uuid4()}/doppioni").status_code == 404
    assert api.client.post(f"{_path(kept, other)}/annulla", json={"reason": " "}).status_code == 422
    with api.session() as db:
        with pytest.raises(ValueError, match="motivo"):
            service.cancel(db, kept, other, reason="  ", actor_id=1)
        with pytest.raises(ValueError, match="diverso"):
            service.cancel(db, kept, kept, reason="Motivo", actor_id=1)
        with pytest.raises(DispatchNotFound):
            service.cancel(db, kept, uuid4(), reason="Motivo", actor_id=1)
        db.rollback()
        db.get(Item, kept).status = "archived"
        db.commit()
    inactive = api.client.get(f"{URL}/avvisi/{kept}/doppioni")
    assert inactive.status_code == 409
    with api.session() as db:
        db.get(Item, kept).status = "generated"
        _document(db, kept).source_key = "unregistered"
        db.commit()
        with pytest.raises(DispatchConflict, match="non è registrato"):
            service.duplicates(db, kept)
