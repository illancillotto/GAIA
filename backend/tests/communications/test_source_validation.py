"""inCASS numbers require exact canonical provenance; reconciled Poste notices can receive digital copies."""

from uuid import UUID

import pytest
from sqlalchemy import delete, select

from app.modules.communications import ruolo_source, source_validation
from app.modules.communications.policy import Conflict
from app.modules.ruolo.models import (
    RuoloAvviso,
    RuoloTributiNoticeNumber,
    RuoloTributiRegisteredMail,
)
from app.modules.ruolo.notice_register_models import NoticeAttempt, NoticeDocument
from app.modules.ruolo.poste_dispatch_models import PosteDispatchItem, PosteDispatchLot
from app.modules.utenze.models import AnagraficaPaymentNotice, AnagraficaSubject

from .test_template_preview import preview, template

NUMBER = "020210012992910"


def incass(api, monkeypatch):
    AnagraficaPaymentNotice.__table__.create(api.engine, checkfirst=True)
    monkeypatch.setattr(source_validation, "incass_year_checker", lambda db: lambda year: True)
    with api.session() as db:
        db.execute(delete(RuoloTributiNoticeNumber))
        item = ruolo_source.source_item(db, api.source_id)
        subject = AnagraficaSubject(source_name_raw="Synthetic inCASS")
        db.add(subject)
        db.flush()
        item.subject_id = subject.id
        item.payload_json = {**item.payload_json, "notice_number": NUMBER}
        avviso = db.get(RuoloAvviso, UUID(item.avviso_ids_json[0]))
        avviso.codice_cnc = f"01.{NUMBER[:-1]}"
        avviso.subject_id = item.subject_id
        document = db.scalar(
            select(NoticeDocument).where(NoticeDocument.source_system == "gaia_batch_item")
        )
        document.document_number = NUMBER
        notice = AnagraficaPaymentNotice(
            subject_id=item.subject_id,
            source_system="incass",
            source_notice_id=NUMBER,
            codice_fiscale=item.codice_fiscale,
            anno="2021",
        )
        db.add(notice)
        db.commit()
        return notice.id


def test_incass_number_without_gaia_reservation_has_readonly_canonical_provenance(api, monkeypatch):
    incass(api, monkeypatch)
    with api.session() as db:
        source, doc, _, _ = ruolo_source.inspect(db, api.source_id)
        assert source.notice_number_id is None
        assert doc.document_number == NUMBER
        assert db.scalar(select(RuoloTributiNoticeNumber)) is None
    assert preview(api, template(api)).json()["send_blockers"] == []


@pytest.mark.parametrize(
    "change",
    [
        "unknown",
        "cnc",
        "owner",
        "year",
        "identifier",
        "rule",
        "number",
        "empty",
        "multiple",
        "reservation",
        "reservation_state",
    ],
)
def test_unverified_numbers_remain_blocked(api, monkeypatch, change):
    notice_id = incass(api, monkeypatch)
    with api.session() as db:
        item = ruolo_source.source_item(db, api.source_id)
        notice = db.get(AnagraficaPaymentNotice, notice_id)
        avviso = db.get(RuoloAvviso, UUID(item.avviso_ids_json[0]))
        if change == "unknown":
            db.delete(notice)
        elif change == "cnc":
            avviso.codice_cnc = "01.02021001299292"
        elif change == "owner":
            notice.subject_id = None
        elif change == "year":
            notice.anno = "2022"
        elif change == "identifier":
            notice.codice_fiscale = "DIFFERENT"
        elif change == "rule":
            monkeypatch.setattr(
                source_validation, "incass_year_checker", lambda db: lambda year: False
            )
        elif change == "number":
            item.payload_json = {**item.payload_json, "notice_number": "invalid"}
        elif change == "empty":
            item.avviso_ids_json = []
        elif change == "multiple":
            item.avviso_ids_json = item.avviso_ids_json * 2
        else:
            reservation = RuoloTributiNoticeNumber(
                emission_year=2026,
                progressive=1,
                notice_number="other" if change == "reservation" else NUMBER,
                identity_key="b" * 64,
                status="reserved",
            )
            db.add(reservation)
            db.flush()
            item.notice_number_id = reservation.id
        db.commit()
        with pytest.raises(Conflict):
            ruolo_source.inspect(db, item.id)


@pytest.mark.parametrize("kind", ["register", "dispatch"])
def test_sent_poste_allows_individual_digital_copies(api, kind, monkeypatch):
    with api.session() as db:
        item = ruolo_source.source_item(db, api.source_id)
        mail = RuoloTributiRegisteredMail(
            source_shipment_id="9999", recipient_index=0, tracking_number="SYNTHETIC"
        )
        db.add(mail)
        db.flush()
        if kind == "register":
            document = db.scalar(
                select(NoticeDocument).where(NoticeDocument.source_system == "gaia_batch_item")
            )
            db.add(
                NoticeAttempt(
                    document_id=document.id,
                    registered_mail_id=mail.id,
                    source_system="synthetic",
                    source_key="9999",
                    channel="raccomandata",
                    tracking_code="SYNTHETIC",
                )
            )
        else:
            lot = PosteDispatchLot(title="Synthetic", created_by=1, postal_options={})
            db.add(lot)
            db.flush()
            db.add(
                PosteDispatchItem(
                    lot_id=lot.id,
                    batch_item_id=item.id,
                    notice_number=item.payload_json["notice_number"],
                    shipment_name="Synthetic",
                    status="sent",
                    recipient={},
                    artifact_sha256="a" * 64,
                    artifact_size=0,
                    registered_mail_id=mail.id,
                    active_key=None,
                    active_source_key=None,
                )
            )
        db.commit()
        ruolo_source.inspect(db, ruolo_source.DeliveryRequest(item.id, "email"))
        ruolo_source.inspect(db, item.id)
        with pytest.raises(Conflict, match="revisione non consentita"):
            source_validation.exclude_mailed_pdf_revision(db, item)
    result = preview(api, template(api)).json()
    assert result["subject"].startswith("Avviso ")
    assert result["send_blockers"] == []
    from .test_worker_receipts import queued, run_job

    for channel in ("pec", "email"):
        items = api.client.get(f"/communications/ruolo/candidates?channel={channel}").json()[
            "items"
        ]
        assert items[0]["message_id"] is None
        message, job = queued(api, channel)
        worker = run_job(api, job, monkeypatch)
        assert len(worker.smtp.sent) == 1
        assert (
            api.client.get(f"/communications/messages/{message['id']}").json()["state"]
            == "submitted"
        )
    for channel in ("pec", "email"):
        with api.session() as db, pytest.raises(Conflict, match="già prenotato"):
            ruolo_source.inspect(db, ruolo_source.DeliveryRequest(api.source_id, channel))


def test_unrelated_registered_notice_cannot_authorize_a_copy(api):
    with api.session() as db:
        document = db.scalar(select(NoticeDocument).where(NoticeDocument.source_system == "incass"))
        document.document_number = "different"
        mail = RuoloTributiRegisteredMail(source_shipment_id="unrelated", recipient_index=0)
        db.add(mail)
        db.flush()
        db.add(
            NoticeAttempt(
                document_id=document.id,
                channel="posta",
                registered_mail_id=mail.id,
                source_system="poste",
                source_key="unrelated",
            )
        )
        db.commit()
        with pytest.raises(Conflict, match="documento diverso"):
            ruolo_source.inspect(db, ruolo_source.DeliveryRequest(api.source_id, "email"))


@pytest.mark.parametrize(("number", "blocked"), [("different", False), (None, True)])
def test_revision_is_frozen_only_by_a_raccomandata_of_the_same_document(api, number, blocked):
    with api.session() as db:
        item = ruolo_source.source_item(db, api.source_id)
        other = db.scalar(select(NoticeDocument).where(NoticeDocument.source_system == "incass"))
        other.document_number = number or item.payload_json["notice_number"]
        mail = RuoloTributiRegisteredMail(source_shipment_id="shared", recipient_index=0)
        db.add(mail)
        db.flush()
        db.add(
            NoticeAttempt(
                document_id=other.id,
                channel="posta",
                registered_mail_id=mail.id,
                source_system="poste",
                source_key="shared",
            )
        )
        db.commit()
        if blocked:
            with pytest.raises(Conflict, match="revisione non consentita"):
                source_validation.exclude_mailed_pdf_revision(db, item)
        else:
            source_validation.exclude_mailed_pdf_revision(db, item)


def test_postal_notification_requires_evidence_from_allowed_attempt(api):
    from datetime import date

    from app.modules.ruolo.notice_register_models import NoticeEvidence, NoticeNotification

    with api.session() as db:
        document = db.scalar(
            select(NoticeDocument).where(NoticeDocument.source_system == "gaia_batch_item")
        )
        mail = RuoloTributiRegisteredMail(source_shipment_id="completed", recipient_index=0)
        db.add(mail)
        db.flush()
        attempt = NoticeAttempt(
            document_id=document.id,
            channel="raccomandata",
            registered_mail_id=mail.id,
            source_system="poste",
            source_key="completed",
        )
        db.add(attempt)
        db.flush()
        evidence = NoticeEvidence(
            document_id=document.id,
            attempt_id=attempt.id,
            source_system="poste",
            source_key="proof",
            kind="consegna",
            reference="Ricevuta sintetica",
            original_json={},
        )
        db.add(evidence)
        db.flush()
        notification = db.get(NoticeNotification, document.id)
        notification.state, notification.evidence_id, notification.notified_on = (
            "perfezionata",
            evidence.id,
            date.today(),
        )
        db.flush()
        request = ruolo_source.DeliveryRequest(api.source_id, "pec")
        ruolo_source.inspect(db, request)
        evidence.attempt_id = None
        db.flush()
        with pytest.raises(Conflict, match="notifica_perfezionata"):
            ruolo_source.inspect(db, request)
        notification.state, notification.notified_on = "da_verificare", None
        db.flush()
        with pytest.raises(Conflict, match="notifica_da_verificare"):
            ruolo_source.inspect(db, request)


def test_cancelled_postal_reservation_does_not_open_second_channel(api):
    from .conftest import approved

    with api.session() as db:
        item = ruolo_source.source_item(db, api.source_id)
        lot = PosteDispatchLot(title="Cancelled", created_by=1, postal_options={})
        db.add(lot)
        db.flush()
        db.add(
            PosteDispatchItem(
                lot_id=lot.id,
                batch_item_id=item.id,
                notice_number=item.payload_json["notice_number"],
                shipment_name="Old",
                status="cancelled",
                recipient={},
                artifact_sha256="b" * 64,
                artifact_size=0,
            )
        )
        db.commit()
    approved(api, "email")
    with api.session() as db, pytest.raises(Conflict, match="già prenotato"):
        ruolo_source.inspect(db, ruolo_source.DeliveryRequest(api.source_id, "pec"))
