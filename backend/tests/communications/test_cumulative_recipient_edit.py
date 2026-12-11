"""A published cumulative accepts another recipient; its sources point to it."""

from hashlib import sha256
from uuid import UUID

import pytest
from sqlalchemy import select

from app.modules.ruolo.models import RuoloTributiReminderBatchItem as Item
from app.modules.ruolo.notice_cumulative_models import (
    CumulativeNotice,
    CumulativeQualification,
    CumulativeRecipient,
)
from app.modules.ruolo.services import notice_recipient_copy as copies
from app.modules.ruolo.services.poste_dispatch_state import DispatchConflict
from app.modules.ruolo.services.solleciti_workspace_replacements import (
    add_replacements,
    replacement,
)

from .test_notice_cumulative import _person, _publish_for_payment, _setup


def _published(api, monkeypatch):
    body = _setup(api, monkeypatch)
    draft = _publish_for_payment(api, body)
    with api.session() as db:
        notice = db.get(CumulativeNotice, UUID(draft["id"]))
        recipients = db.scalars(
            select(CumulativeRecipient).where(CumulativeRecipient.notice_id == notice.id)
        ).all()
        return body, notice.number, [row.item_id for row in recipients]


def _save(db, source, subject_id):
    copy = copies.prepare(db, source, subject_id, "heir")
    return copies.save(db, copy, sha256(copies.preview(copy)).hexdigest(), 1)


def test_cumulative_copy_is_its_own_source_and_accepts_a_new_recipient(api, monkeypatch):
    body, number, copy_ids = _published(api, monkeypatch)
    with api.session() as db:
        source = copies.load_source(db, copy_ids[0])
        assert source.id == copy_ids[0]
        newcomer = _person(db, "Giulia", 5)
        db.commit()
        item = _save(db, copies.load_source(db, copy_ids[0], lock=True), newcomer)
        db.commit()
        assert item.payload_json["notice_number"] == number
        assert item.payload_json["recipient_copy"]["subject_id"] == str(newcomer)
        assert len(db.scalars(select(CumulativeRecipient)).all()) == 3
        assert len(db.scalars(select(CumulativeQualification)).all()) == 6
        existing = db.get(CumulativeRecipient, copy_ids[1]).subject_id
        with pytest.raises(DispatchConflict, match="Esiste già una copia di questo cumulativo"):
            _save(db, copies.load_source(db, copy_ids[0], lock=True), existing)
        db.rollback()
        with pytest.raises(DispatchConflict, match=f"sostituito dal cumulativo {number}"):
            copies.load_source(db, UUID(body["sources"][0]))
        original = db.get(Item, UUID(body["sources"][0]))
        summary = replacement(db, original.payload_json)
        assert summary["number"] == number and summary["cumulative"] is True
        assert summary["recipients"] == sorted(
            db.get(Item, identity).display_name for identity in [*copy_ids, item.id]
        )


def test_replacement_for_individual_copies_and_untouched_notices(api, monkeypatch):
    _, _, copy_ids = _published(api, monkeypatch)
    with api.session() as db:
        copy = db.get(Item, copy_ids[0])
        number = copy.payload_json["notice_number"]
        assert replacement(db, {"notice_number": number, "recipient_replaced": True}) == {
            "number": number,
            "recipients": sorted(db.get(Item, identity).display_name for identity in copy_ids),
            "cumulative": False,
        }
        rows = add_replacements(db, [{"item_id": copy.id}], [copy])
        assert rows == [{"item_id": copy.id, "replaced_by": None}]
