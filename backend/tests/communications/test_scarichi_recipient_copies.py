"""Recipient copies of a scarichi notice through the outbox. Every value below is invented."""

from types import SimpleNamespace
from uuid import UUID

import pytest
from sqlalchemy import select

from app.modules.communications import models, scarichi_source
from app.modules.communications.policy import Conflict, sha256
from app.modules.ruolo.poste_dispatch_models import PosteDispatchItem, PosteDispatchLot
from app.modules.ruolo.scarichi import document, notices, recipient_copies
from app.modules.ruolo.scarichi.common import Conflict as ScarichiConflict
from app.modules.ruolo.scarichi.models import ScarichiNotice
from app.modules.utenze.contact_models import AnagraficaElectronicContact
from app.modules.utenze.models import AnagraficaPerson, AnagraficaSubject

from . import test_scarichi_pec as base
from .conftest import pdf
from .test_scarichi_pec import PEC, approve, draft
from .test_scarichi_pec_extra import EXTRA, add, extra_draft

api = base.api  # The Scarichi outbox fixture, requested by name.
HEIR_PEC = "erede.finto@pec.example.org"
HEIR_CF = "VRDLGU70A01G113X"


def _heir(db, pec=HEIR_PEC):
    subject = AnagraficaSubject(subject_type="person", status="active", source_name_raw="Erede")
    db.add(subject)
    db.flush()
    db.add(
        AnagraficaPerson(
            subject_id=subject.id, cognome="Verdi", nome="Luigi", codice_fiscale=HEIR_CF,
            indirizzo="Via Erede 5", cap="09170", comune_residenza="Oristano (OR)",
        )
    )  # fmt: skip
    if pec:
        db.add(
            AnagraficaElectronicContact(
                subject_id=subject.id, address=pec, channel="pec", state="active",
                source="test", evidence_reference="test", version=1,
            )
        )  # fmt: skip
    db.flush()
    return subject.id


@pytest.fixture
def copy(api, monkeypatch):
    """Saves a protocolled copy for an heir; returns a function doing it on demand."""
    content = pdf(2)
    monkeypatch.setattr(document, "render", lambda *_: content)
    # The synthetic notice has no texts: the approval fingerprint needs a document anyway.
    monkeypatch.setattr(document, "html", lambda notice, _pages: f"<p>{notice.recipient_name}</p>")

    def make(protocol=True):
        with api.session() as db:
            source = recipient_copies.load_source(db, api.notice_id, lock=True)
            body = SimpleNamespace(subject_id=_heir(db), role="heir", confirm_category=False)
            value = recipient_copies.prepare(db, source, body)
            saved = recipient_copies.save(db, value, recipient_copies.fingerprint(value), 1)
            if protocol:
                notices.set_protocol(db, saved.id, "PROT-COPIA-1", 1)
            db.commit()
            return saved.id

    return make


def _copy_draft(api, copy_id, expected=201, **body):
    payload = {"subject": "Avviso scarichi", "body": "Testo di prova"} | body
    return api.call("POST", f"/ruolo/scarichi/notices/{copy_id}/pec", expected, json=payload)


def test_the_copy_goes_to_its_recipient_and_the_original_stops(api, copy):
    add(api)
    pending = draft(api)
    extra = extra_draft(api)
    copy_id = copy()
    with api.session() as db:
        states = {
            row.id: row.state for row in db.scalars(select(models.CommunicationMessage)).all()
        }
    assert states == {UUID(pending["id"]): "cancelled", UUID(extra["id"]): "cancelled"}
    assert "sostituito dalle copie" in draft(api, 409)["detail"]

    value = _copy_draft(api, copy_id)
    assert value["recipient"] == HEIR_PEC and value["notice_number"] == pending["notice_number"]
    with api.session() as db:
        notice = db.get(ScarichiNotice, copy_id)
        assert value["document_id"] == str(notice.register_document_id)
        identity = sha256(str(notice.recipient_subject_id).encode())[:12]
    approved = approve(api, value)
    assert approved["active_key"] == f"{value['notice_number']} E{identity}"
    detail = _copy_draft(api, copy_id, 409, additional=True, recipient=EXTRA)["detail"]
    assert "restano sull'avviso originale" in detail

    status = api.call("GET", f"/ruolo/scarichi/notices/{copy_id}/delivery")
    assert status["extras"] == [] and status["pec"]["recipient"] == HEIR_PEC
    original = api.call("GET", f"/ruolo/scarichi/notices/{api.notice_id}/delivery")
    assert original["pec"]["blocker"] == "Sostituito dalle copie per destinatario"
    items = api.call("GET", "/ruolo/scarichi/dispatch")["items"]
    assert [row["notice_id"] for row in items] == [str(copy_id)]
    assert items[0]["message"]["state"] == "approved" and items[0]["extras"] == []


def test_a_message_of_the_original_with_an_uncertain_outcome_refuses_the_copy(api, copy):
    value = draft(api)
    with api.session() as db:
        db.get(models.CommunicationMessage, UUID(value["id"])).state = "uncertain"
        db.commit()
    with pytest.raises(ScarichiConflict, match="esito dell'invio"):
        copy()


def test_a_queued_message_of_the_original_is_cancelled_with_its_job(api, copy):
    value, job_id = base.queued(api)
    copy_id = copy()
    with api.session() as db:
        assert db.get(models.CommunicationJob, job_id).state == "cancelled"
        message = db.get(models.CommunicationMessage, UUID(value["id"]))
        assert message.state == "cancelled" and message.active_key is None
        assert db.get(ScarichiNotice, copy_id).copy_of_id == api.notice_id


def test_the_copy_waits_for_the_original_letter_to_leave_posta_online(api, copy):
    copy_id = copy()
    with api.session() as db:
        lot = PosteDispatchLot(title="Lotto finto", postal_options={}, created_by=1)
        db.add(lot)
        db.flush()
        db.add(
            PosteDispatchItem(
                lot_id=lot.id, scarichi_notice_id=api.notice_id, notice_number="2X",
                shipment_name="GAIA 2X", status="cancel_requested", recipient={},
                artifact_sha256="0" * 64, artifact_size=0,
            )
        )  # fmt: skip
        db.commit()
    assert "Attendi la rimozione" in _copy_draft(api, copy_id, 409)["detail"]
    with api.session() as db:
        notice = db.get(ScarichiNotice, copy_id)
        with pytest.raises(Conflict, match="Attendi la rimozione"):
            scarichi_source.inspect(db, notice.id, "pec")


def test_an_unprotocolled_copy_and_the_main_pec_rules(api, copy):
    copy_id = copy(protocol=False)
    assert "senza protocollo" in _copy_draft(api, copy_id, 409)["detail"]
    with api.session() as db:
        notice = db.get(ScarichiNotice, copy_id)
        found = scarichi_source.contacts(db, notice)
        assert found["pec"] == HEIR_PEC and found["utenze_pec"] == HEIR_PEC
        assert PEC not in found.values()
