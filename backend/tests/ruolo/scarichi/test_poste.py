"""Scarichi notices through the Posta Online outbox. Every name, code and PDF is invented."""

from datetime import UTC, datetime
from hashlib import sha256
from io import BytesIO
from uuid import UUID, uuid4

import pytest
from pypdf import PdfReader, PdfWriter
from sqlalchemy import func, select

from app.models.posta_online import PostaOnlineCredential
from app.modules.ruolo.models import RuoloTributiRegisteredMail
from app.modules.ruolo.notice_register_models import NoticeAttempt, NoticeAudit
from app.modules.ruolo.poste_dispatch_models import PosteDispatchItem
from app.modules.ruolo.scarichi import document
from app.modules.ruolo.scarichi.models import (
    ScarichiAttachment,
    ScarichiNotice,
    ScarichiPayer,
    ScarichiRunPayer,
)
from app.modules.ruolo.services import poste_dispatch as dispatch
from app.modules.ruolo.services import poste_dispatch_reconcile as reconcile
from app.modules.ruolo.services import poste_dispatch_scarichi as scarichi
from app.modules.ruolo.services import poste_dispatch_work as work
from app.modules.ruolo.services.poste_dispatch_duplicates import duplicate_report
from app.modules.ruolo.services.poste_dispatch_state import DispatchConflict, get_lot

from .conftest import PERSON, ROADS, TOWN

A4, A2 = (595.276, 841.89), (1684, 1191)
WHY = {"reason": "prova"}
ALL_TEXTS = {name: "Testo finto" for name in document.NOTICE_TEXTS.values()}


def _pdf(size, label: str) -> bytes:
    writer = PdfWriter()
    writer.add_blank_page(width=size[0], height=size[1])
    writer.add_metadata({"/Title": label})
    output = BytesIO()
    writer.write(output)
    return output.getvalue()


@pytest.fixture
def office(api, monkeypatch):
    """Year 2024 approved and cleared, one Poste account, the notice printed as an A4 PDF."""
    monkeypatch.setattr(document, "render", lambda *args: _pdf(A4, "avviso"))
    api.approved(2024)
    api.call("PUT", "/years/2024/clearance", json={"cleared": True, "note": "nota finta"})
    texts = {**ALL_TEXTS, "payment_text": "Pagamento finto", **WHY}
    api.call("PATCH", "/years/2024", json=texts)
    with api.session() as db:
        db.add(
            PostaOnlineCredential(
                id=1, label="Account 1", username="poste-1", password_encrypted="x"
            )
        )
        db.get(ScarichiPayer, (2024, TOWN)).province = "OR"
        db.commit()
    return api


def _notice(api, tax_code=TOWN, files=(), protocol=True) -> str:
    notice = api.call(
        "POST", "/notices", json={"tax_code": tax_code, "years": [2024], "layout": "separate"}
    )["items"][0]
    with api.session() as db:
        for kind, content in files:
            db.add(
                ScarichiAttachment(
                    year=2024, tax_code=tax_code, kind=kind, filename=f"{kind}-{uuid4().hex}.pdf",
                    content=content, sha256=sha256(content).hexdigest(), size=len(content),
                    pages=1, actor_id=1,
                )
            )  # fmt: skip
        db.commit()
    api.call("POST", f"/notices/{notice['id']}/finalize", json=WHY)
    if protocol:
        api.call("PUT", f"/notices/{notice['id']}/protocol", json={"reference": f"{tax_code}/2026"})
    return notice["id"]


FILES = (
    ("detail", _pdf(A4, "dettaglio")),
    ("map", _pdf(A2, "mappa")),
    ("other", _pdf(A4, "altro")),
)


def _item(db, lot_id) -> PosteDispatchItem:
    return db.scalar(select(PosteDispatchItem).where(PosteDispatchItem.lot_id == UUID(lot_id)))


def _pages(item: PosteDispatchItem) -> list:
    return list(PdfReader(BytesIO(item.artifact)).pages)


def test_lot_ships_one_a4_document_and_blocks_cancellation(office):
    call = office.call
    notice_id = _notice(office, files=FILES)
    lot = call("POST", "/poste/lots", json={"notice_ids": [notice_id]})
    assert lot["title"] == "Avvisi scarichi" and lot["credential_id"] == 1
    assert lot["postal_options"]["include_maps"] is True
    assert lot["postal_options"]["source"] == "scarichi"
    [row] = lot["items"]
    with office.session() as db:
        notice = db.get(ScarichiNotice, UUID(notice_id))
        number = notice.notice_number
        assert row["scarichi_notice_id"] == notice_id and row["batch_item_id"] is None
        assert row["notice_number"] == number and row["shipment_name"] == f"GAIA SCARICHI {number}"
        assert row["status"] == "address_pending"
        assert row["recipient"] == {
            "name": "COMUNE FINTO", "name_extra": "", "address": "VIA UNO 1",
            "city": "FINTO", "cap": "09170", "province": "OR",
        }  # fmt: skip
        item = _item(db, lot["id"])
        assert item.active_key == f"GAIA SCARICHI {number}"
        assert item.active_source_key == f"scarichi:{number}"
        pages = _pages(item)
        assert len(pages) == 4
        assert {tuple(round(float(v), 1) for v in page.mediabox) for page in pages} == {
            (0, 0, 595.3, 841.9)
        }
        # The same account-wide guard of the Ruolo reminders accepts the reservation.
        assert duplicate_report(db)["findings"] == []
        dispatch.active_job(db, item.lot_id).status = "succeeded"
        item.status = "address_ok"
        job = dispatch.enqueue_job(db, get_lot(db, item.lot_id), "drafts", actor_id=1)
        assert work.mark_draft_creating(db, item.id, job_id=job.id) is True
        assert item.status == "draft_creating"
        item.status = "address_ok"
        with pytest.raises(DispatchConflict, match="province"):
            dispatch.update_recipient(
                db, item.lot_id, item.id, {**item.recipient, "province": ""}, actor_id=1
            )
        db.commit()

    detail = call("POST", "/poste/lots", 409, json={"notice_ids": [notice_id]})["detail"]
    assert "già in un altro lotto" in detail
    assert "lotto Poste" in call("POST", f"/notices/{notice_id}/cancel", 409, json=WHY)["detail"]

    with office.session() as db:
        item = _item(db, lot["id"])
        dispatch.cancel_item(db, item.lot_id, item.id, actor_id=1)
        db.commit()
    body = {"notice_ids": [notice_id], "title": "Senza mappe", "include_maps": False}
    second = call("POST", "/poste/lots", json={**body, "credential_id": 1})
    with office.session() as db:
        assert len(_pages(_item(db, second["id"]))) == 3
    assert second["title"] == "Senza mappe" and not second["postal_options"]["include_maps"]


def test_a_notice_in_a_poste_lot_keeps_its_pdf_when_the_protocol_is_corrected(office):
    notice_id = _notice(office)
    office.call("POST", "/poste/lots", json={"notice_ids": [notice_id]})
    with office.session() as db:
        before = db.get(ScarichiNotice, UUID(notice_id)).sha256
    after = office.call("PUT", f"/notices/{notice_id}/protocol", json={"reference": "9/2026"})
    assert after["protocol_reference"] == "9/2026" and after["sha256"] == before


def test_only_final_protocolled_notices_with_a_chosen_account(office):
    call = office.call
    draft = call(
        "POST", "/notices", json={"tax_code": ROADS, "years": [2024], "layout": "separate"}
    )["items"][0]["id"]
    detail = call("POST", "/poste/lots", 409, json={"notice_ids": [draft]})["detail"]
    assert "definitivo e con il protocollo" in detail
    unregistered = _notice(office, tax_code=PERSON, protocol=False)
    call("POST", "/poste/lots", 409, json={"notice_ids": [unregistered]})
    call("POST", "/poste/lots", 404, json={"notice_ids": [str(uuid4())]})
    call("POST", "/poste/lots", 409, json={"notice_ids": [draft, draft]})
    call("POST", "/poste/lots", 422, json={"notice_ids": []})
    call("POST", "/poste/lots", 403, user=2, json={"notice_ids": [draft]})
    with office.session() as db:
        db.add(
            PostaOnlineCredential(
                id=2, label="Account 2", username="poste-2", password_encrypted="x"
            )
        )
        db.commit()
    notice_id = _notice(office)
    detail = call("POST", "/poste/lots", 409, json={"notice_ids": [notice_id]})["detail"]
    assert detail == "Scegliere l'account Poste del lotto"
    lot = call("POST", "/poste/lots", json={"notice_ids": [notice_id], "credential_id": 2})
    assert lot["poste_username"] == "poste-2" and len(_pages_of(office, lot)) == 1


def _pages_of(api, lot):
    with api.session() as db:
        return _pages(_item(db, lot["id"]))


def test_oversized_or_unreadable_documents_are_refused_with_the_reason(office, monkeypatch):
    call = office.call
    notice_id = _notice(office, files=FILES)
    monkeypatch.setattr(dispatch, "MAX_ARTIFACT_BYTES", 100)
    detail = call("POST", "/poste/lots", 409, json={"notice_ids": [notice_id]})["detail"]
    assert "MB, oltre il limite Poste di 7 MB" in detail
    assert detail.endswith("Inviarlo via PEC o creare il lotto senza mappe")
    body = {"notice_ids": [notice_id], "include_maps": False}
    assert call("POST", "/poste/lots", 409, json=body)["detail"].endswith("Inviarlo via PEC")
    broken = _notice(office, tax_code=ROADS, files=(("detail", b"non un pdf"),))
    detail = call("POST", "/poste/lots", 409, json={"notice_ids": [broken]})["detail"]
    assert "PDF non leggibile" in detail and "detail-" in detail


def test_incomplete_or_changed_addresses_wait_for_review(office):
    with office.session() as db:
        db.get(ScarichiPayer, (2024, ROADS)).province = "OR"
        db.get(ScarichiPayer, (2024, ROADS)).address = "Via Nuova 9"
        db.commit()
    lot = office.call("POST", "/poste/lots", json={"notice_ids": [_notice(office, tax_code=ROADS)]})
    [row] = lot["items"]
    assert row["status"] == "address_review" and row["recipient"]["province"] == ""
    assert row["address_review"]["problems"] == ["province: servono 2 lettere"]
    with office.session() as db:
        notice = _notice(office, tax_code=PERSON)
        # A run that already printed the province is used as it is.
        position_payer = db.scalar(
            select(ScarichiRunPayer).where(ScarichiRunPayer.tax_code == PERSON)
        )
        position_payer.recipient = {**position_payer.recipient, "province": "ca"}
        db.commit()
    lot = office.call("POST", "/poste/lots", json={"notice_ids": [notice]})
    assert lot["items"][0]["recipient"]["province"] == "CA"


def _sent(db, lot_id, monkeypatch, tracking="619591492509"):
    item = _item(db, lot_id)
    mail = RuoloTributiRegisteredMail(
        source_shipment_id=f"9{uuid4().int % 10**8}", shipment_name=item.shipment_name,
        tracking_number=tracking, sent_at=datetime(2026, 12, 10, 9, tzinfo=UTC),
    )  # fmt: skip
    db.add(mail)
    db.flush()
    monkeypatch.setattr(reconcile, "_import_detail", lambda *args: mail)
    for queued in filter(None, [dispatch.active_job(db, item.lot_id)]):
        queued.status = "succeeded"
    item.status = "draft_priced"
    job = dispatch.enqueue_job(db, get_lot(db, item.lot_id), "reconcile", actor_id=1)
    reconcile.record_sent(
        db, item.id, job_id=job.id, id_invio=mail.source_shipment_id, detail_html=""
    )
    return item, mail


def _attempts(db, document_id):
    return list(db.scalars(select(NoticeAttempt).where(NoticeAttempt.document_id == document_id)))


def test_sent_shipment_becomes_a_register_attempt_and_freezes_the_notice(office, monkeypatch):
    call = office.call
    town = _notice(office)
    lot = call("POST", "/poste/lots", json={"notice_ids": [town]})
    with office.session() as db:
        item, mail = _sent(db, lot["id"], monkeypatch)
        mail_id = mail.id
        notice = db.get(ScarichiNotice, UUID(town))
        assert item.status == "sent" and item.error_detail is None
        [attempt] = _attempts(db, notice.register_document_id)
        assert (attempt.channel, attempt.tracking_code) == ("raccomandata", "619591492509")
        assert attempt.registered_mail_id == mail.id and attempt.source_key == str(item.id)
        audits = db.scalar(select(func.count()).select_from(NoticeAudit))
        # A repeated reconciliation changes nothing.
        assert scarichi.link_register(db, item, mail, 1) is None
        assert len(_attempts(db, notice.register_document_id)) == 1
        assert db.scalar(select(func.count()).select_from(NoticeAudit)) == audits
        db.commit()
    assert "già spedito" in call("POST", f"/notices/{town}/cancel", 409, json=WHY)["detail"]

    roads = _notice(office, tax_code=ROADS)
    lot = call("POST", "/poste/lots", json={"notice_ids": [roads]})
    with office.session() as db:
        item = _item(db, lot["id"])
        notice = db.get(ScarichiNotice, UUID(roads))
        # The same tracking already belongs to the other notice: reported, never forced.
        claimed = db.get(RuoloTributiRegisteredMail, mail_id)
        assert scarichi.link_register(db, item, claimed, 1).startswith("Registro non aggiornato")
        # An attempt recorded by hand with the same tracking receives the shipment.
        manual = NoticeAttempt(
            document_id=notice.register_document_id, source_system="manual",
            source_key=str(uuid4()), channel="raccomandata", tracking_code="T2",
        )  # fmt: skip
        untracked = RuoloTributiRegisteredMail(source_shipment_id="T0", tracking_number=None)
        db.add_all([manual, untracked])
        db.flush()
        _, linked = _sent(db, lot["id"], monkeypatch, tracking="T2")
        assert manual.registered_mail_id == linked.id
        assert scarichi.link_register(db, item, untracked, 1) is None
        notice.register_document_id = None
        assert scarichi.link_register(db, item, linked, 1).startswith("Avviso non presente")
        db.rollback()


SECOND = {
    "second_name": "Ufficio tecnico", "second_address": "Piazza Due 2",
    "second_city": "Altrove", "second_cap": "09100", "second_province": "ca",
}  # fmt: skip


def _items(db, lot_id) -> list[PosteDispatchItem]:
    query = select(PosteDispatchItem).where(PosteDispatchItem.lot_id == UUID(lot_id))
    return list(db.scalars(query.order_by(PosteDispatchItem.shipment_name)))


def test_second_address_gets_its_own_letter_of_the_same_notice(office):
    call = office.call
    town, roads = _notice(office), _notice(office, tax_code=ROADS)
    detail = call("POST", "/poste/lots", 409, json={"notice_ids": [town], "addresses": "second"})
    assert "nessun secondo indirizzo" in detail["detail"]
    call("PUT", f"/years/2024/payers/{TOWN}", 422, json={"name": "Comune Finto", **SECOND, **WHY})
    payer = {"name": "Comune Finto", **SECOND, "second_province": "CA", **WHY}
    saved = call("PUT", f"/years/2024/payers/{TOWN}", json=payer)
    assert saved["second_address"] == "Piazza Due 2" and saved["second_cap"] == "09100"

    lot = call("POST", "/poste/lots", json={"notice_ids": [town, roads], "addresses": "both"})
    rows = {row["shipment_name"]: row for row in lot["items"]}
    with office.session() as db:
        number = db.get(ScarichiNotice, UUID(town)).notice_number
        other = db.get(ScarichiNotice, UUID(roads)).notice_number
        # ROADS has no second address: only its first letter.
        assert set(rows) == {f"GAIA SCARICHI {number}", f"GAIA SCARICHI {number} B", f"GAIA SCARICHI {other}"}
        assert rows[f"GAIA SCARICHI {number} B"]["recipient"] == {
            "name": "COMUNE FINTO", "name_extra": "UFFICIO TECNICO", "address": "PIAZZA DUE 2",
            "city": "ALTROVE", "cap": "09100", "province": "CA",
        }  # fmt: skip
        second = next(i for i in _items(db, lot["id"]) if i.shipment_name.endswith(" B"))
        assert second.active_source_key == f"scarichi:{number} B"
        assert second.notice_number == f"{number} B" and second.artifact
        assert duplicate_report(db)["findings"] == []
        # A corrected address keeps the letter apart from the first one.
        dispatch.update_recipient(
            db, second.lot_id, second.id, {**second.recipient, "cap": "09101"}, actor_id=1
        )
        assert duplicate_report(db)["findings"] == []
        for item in _items(db, lot["id"]):
            dispatch.cancel_item(db, item.lot_id, item.id, actor_id=1)
        db.commit()

    only = call("POST", "/poste/lots", json={"notice_ids": [town], "addresses": "second"})
    assert [row["shipment_name"] for row in only["items"]] == [f"GAIA SCARICHI {number} B"]
    taken = call("POST", "/poste/lots", 409, json={"notice_ids": [town], "addresses": "both"})
    assert "già in un altro lotto" in taken["detail"]
    call("POST", "/poste/lots", 422, json={"notice_ids": [town], "addresses": "altro"})
