"""A cumulative notice keeps a single debt and a separately approved PDF per recipient."""

from datetime import UTC, date, datetime
from decimal import Decimal
from io import BytesIO
from uuid import UUID, uuid4

import pytest
from pypdf import PdfReader
from sqlalchemy import select

from app.models.application_user import ApplicationUser
from app.models.posta_online import PostaOnlineRegisteredMailSyncJob
from app.models.section_permission import Section
from app.modules.communications import ruolo_source
from app.modules.communications.models import CommunicationMessage
from app.modules.elaborazioni.step.models import StepContribuente, StepDocumento, StepRuoloLink
from app.modules.ruolo.models import (
    RuoloAvviso,
    RuoloTributiNoticeNumber,
    RuoloTributiPayment,
    RuoloTributiYearManager,
)
from app.modules.ruolo.models import RuoloTributiReminderBatch as Batch
from app.modules.ruolo.models import RuoloTributiReminderBatchItem as Item
from app.modules.ruolo.notice_cumulative_models import (
    CumulativeNotice,
    CumulativePosition,
    CumulativeQualification,
    CumulativeRecipient,
)
from app.modules.ruolo.notice_register_models import (
    NoticeAttempt,
    NoticeDocument,
    NoticeNotification,
    NoticePosition,
    NoticeRecovery,
)
from app.modules.ruolo.poste_dispatch_models import PosteDispatchItem
from app.modules.ruolo.routes.notice_cumulative_routes import router
from app.modules.ruolo.services import notice_drafts, poste_dispatch, poste_preparation
from app.modules.ruolo.services import notice_recipient_copy as copies
from app.modules.ruolo.services.notice_generation import register_batch_item
from app.modules.ruolo.services.poste_dispatch_state import DispatchConflict
from app.modules.ruolo.services.td896 import td896_customer_code
from app.modules.ruolo.tributi_policy_model import RuoloTributiCalculationPolicy
from app.modules.utenze.contact_models import AnagraficaElectronicContact
from app.modules.utenze.models import AnagraficaPaymentNotice, AnagraficaPerson, AnagraficaSubject
from tests.communications.conftest import create, pdf
from tests.ruolo.poste_dispatch_fixtures import seed_account, seed_batch_item
from tests.ruolo.test_campaign_2021_pdf import payload
from tests.ruolo.test_notice_register import _avviso

URL = "/ruolo/tributi/solleciti/cumulativi"
REAL_ACCOUNTING = ruolo_source.repo.get_tributi_avviso
REAL_CORES = ruolo_source.repo._precompute_tributi_effective_cores


def _person(db, name, index):
    identity = uuid4()
    db.add(AnagraficaSubject(id=identity, subject_type="person", source_name_raw=name))
    db.flush()
    db.add(
        AnagraficaPerson(
            subject_id=identity,
            nome=name,
            cognome="Rossi",
            codice_fiscale=f"RSSMRA80A01G11{index}A",
            indirizzo="Via Roma 1",
            cap="09170",
            comune_residenza="Oristano (OR)",
            email=f"recipient{index}@example.org",
        )
    )
    db.add(
        AnagraficaElectronicContact(
            subject_id=identity,
            address=f"pec{index}@example.org",
            channel="pec",
            state="active",
            source="manual",
            evidence_reference="Recapito di collaudo",
        )
    )
    return identity


def _source(db, item, avviso, owner, name):
    avviso.subject_id = owner
    avviso.codice_fiscale_raw = item.codice_fiscale
    avviso.codice_utenza = f"UT-{avviso.anno_tributario}"
    avviso.importo_totale_euro = Decimal("10.00")
    item.avviso_ids_json = [str(avviso.id)]
    item.years_json = [avviso.anno_tributario]
    saved = payload(0, "0.00")
    source_row = {
        **saved["avvisi"][0],
        "id": str(avviso.id),
        "anno_tributario": avviso.anno_tributario,
    }
    item.payload_json = {
        **saved,
        "notice_number": item.payload_json["notice_number"],
        "display_name": name,
        "avvisi": [source_row],
    }
    return str(item.id)


def _setup(api, monkeypatch, *, layout="v2"):
    from app.modules.ruolo.services import notice_cumulative

    api.client.app.include_router(router, prefix="/ruolo")
    monkeypatch.setattr(copies, "reminder_storage_dir", lambda: api.tmp_path)
    monkeypatch.setattr("app.core.config.settings.td896_sample_mode", True)
    monkeypatch.setattr(
        notice_cumulative,
        "notice_print_policy_payload",
        lambda *_: {
            "print_bollettino": True,
            "bollettino_version": layout,
        },
    )
    for model in (
        RuoloTributiPayment,
        AnagraficaPaymentNotice,
        RuoloTributiCalculationPolicy,
        RuoloTributiYearManager,
        CumulativeNotice,
        CumulativePosition,
        CumulativeRecipient,
        CumulativeQualification,
    ):
        model.__table__.create(api.engine, checkfirst=True)
    api.summary["adjusted_due_amount"] = "10.00"
    with api.session() as db:
        db.get(ApplicationUser, 1).module_utenze = True
        db.add(
            Section(
                key="ruolo.tributi.manage_payments",
                label="Pagamenti",
                module="ruolo",
                min_role="admin",
            )
        )
        first = db.get(Item, api.source_id)
        first_avviso = db.get(RuoloAvviso, UUID(first.avviso_ids_json[0]))
        owners = [_person(db, "Mario", 1), _person(db, "Paolo", 2)]
        heirs = [_person(db, "Anna", 3), _person(db, "Luca", 4)]
        first_id = _source(db, first, first_avviso, owners[0], "Mario Rossi")
        second = seed_batch_item(db, api.tmp_path, display_name="Paolo Rossi")
        second.codice_fiscale = "RSSPLA84A01G119A"
        second.payload_json = {**second.payload_json, "notice_number": "020220001528730"}
        second_avviso = _avviso(db, year=2022)
        second_id = _source(db, second, second_avviso, owners[1], "Paolo Rossi")
        for system, key in (("gaia_batch_item", second_id), ("incass", "historical-2")):
            document = NoticeDocument(
                source_system=system,
                source_key=key,
                document_number=second.payload_json["notice_number"],
                tax_code=second.codice_fiscale,
                original_json={},
            )
            db.add(document)
            db.flush()
            position = NoticePosition(
                document_id=document.id,
                source_namespace="gaia",
                source_reference=str(second_avviso.id),
                tax_year=2022,
                avviso_id=second_avviso.id,
            )
            db.add(position)
            db.flush()
            db.add(NoticeNotification(document_id=document.id, state="nessuna_evidenza"))
            db.add(
                NoticeRecovery(
                    position_id=position.id,
                    state="non_affidato_verificato",
                    verified_on=date.today(),
                    evidence_reference="Verifica sintetica",
                )
            )
        seed_account(db)
        db.commit()
    return {
        "sources": [first_id, second_id],
        "recipients": [
            {
                "subject_id": str(heir),
                "roles": {str(owners[0]): "heir", str(owners[1]): "coobligor"},
            }
            for heir in heirs
        ],
    }


@pytest.mark.parametrize("layout", ["v1", "v2"])
def test_publish_cumulative_preserves_positions_and_prints_each_qualification(
    api, monkeypatch, layout
):
    body = _setup(api, monkeypatch, layout=layout)
    assert (
        api.client.get(f"{URL}/avvisi", params={"q": "020220"}).json()[0]["id"]
        == body["sources"][1]
    )
    assert (
        api.client.get(f"{URL}/avvisi", params={"q": "UT-2022"}).json()[0]["id"]
        == body["sources"][1]
    )
    prepared = api.client.post(URL, json=body)
    assert prepared.status_code == 200, prepared.text
    draft = prepared.json()
    assert draft["number"][5:9] == "2122"
    code_on_slip = td896_customer_code(draft["number"])
    hashes = {}
    for person in draft["recipients"]:
        response = api.client.get(f"{URL}/{draft['id']}/anteprima/{person['item_id']}")
        assert response.status_code == 200, response.text
        pdf = PdfReader(BytesIO(response.content))
        for page in (pdf.pages[0], pdf.pages[-1]):
            text = " ".join(page.extract_text().split())
            assert "in qualità di erede di Mario Rossi" in text, text
            assert "in qualità di coobbligato di Paolo Rossi" in text, text
        assert code_on_slip in " ".join(pdf.pages[-1].extract_text().split())
        hashes[person["item_id"]] = response.headers["X-Notice-SHA256"]
    publish = f"{URL}/{draft['id']}/pubblica"
    assert (
        api.client.post(publish, json={"hashes": dict(list(hashes.items())[:1])}).status_code == 409
    )
    success = api.client.post(publish, json={"hashes": hashes})
    assert success.status_code == 200, success.text
    assert api.client.post(publish, json={"hashes": hashes}).json() == success.json()
    digital = _digital_drafts(api, draft)
    with api.session() as db:
        assert all(
            db.get(Item, UUID(identity)).status == "archived" for identity in body["sources"]
        )
        row = db.get(CumulativeNotice, UUID(draft["id"]))
        assert row.total == Decimal("20.00") + row.fee
        assert len(db.scalars(select(CumulativePosition)).all()) == 2
        related = db.scalars(select(CumulativeRecipient)).all()
        assert len(related) == 2
        assert len(db.scalars(select(CumulativeQualification)).all()) == 4
        items = [db.get(Item, person.item_id) for person in related]
        assert {item.payload_json["notice_number"] for item in items} == {row.number}
        assert {item.payload_json["notice_total_amount"] for item in items} == {str(row.total)}
        assert len({item.payload_json["heir_delivery"]["reference"] for item in items}) == 2
        old = db.get(Item, UUID(body["sources"][0]))
        duplicate = seed_batch_item(db, api.tmp_path, avviso_ids_json=old.avviso_ids_json)
        batch = db.get(Batch, duplicate.batch_id)
        batch.generated_by = 1
        with pytest.raises(ValueError, match="già inclusa"):
            register_batch_item(db, duplicate, preview_only=False)
        db.delete(duplicate)
        for item in items:
            checked, *_ = ruolo_source.inspect(db, item.id)
            assert checked.years_json == [2021, 2022]

        first = ruolo_source.inspect(db, items[0].id)[1]
        db.add(
            NoticeAttempt(
                document_id=first.id,
                source_system="gaia_communications",
                source_key="simulated-first-dispatch",
                channel="pec",
                sent_at=datetime.now(UTC),
            )
        )
        db.commit()
        api.summary["reminder_enabled"] = False
        assert ruolo_source.inspect(db, items[1].id)[0].id == items[1].id
        snapshot = items[1].payload_json
        altered = {**snapshot["heir_delivery"], "reference": "IDENTITA-DISCORDANTE"}
        items[1].payload_json = {**snapshot, "heir_delivery": altered}
        with pytest.raises(ValueError, match="Identità destinatario erede discordante"):
            poste_preparation.prepare(db, item_ids=[items[1].id], credential_id=1, actor_id=1)
        db.rollback()
        lot = poste_preparation.prepare(db, item_ids=[items[1].id], credential_id=1, actor_id=1)
        assert lot.id is not None
        shipment = db.scalar(select(PosteDispatchItem).where(PosteDispatchItem.lot_id == lot.id))
        with pytest.raises(DispatchConflict, match="Copia erede approvata"):
            poste_dispatch.update_recipient(
                db, lot.id, shipment.id, {"address": "VIA DA VERIFICARE"}, actor_id=1
            )
        if layout == "v2":
            shipment.status = "draft_created"
            shipment.poste_draft_id = "1234"
            db.scalar(select(PostaOnlineRegisteredMailSyncJob)).status = "succeeded"
        prepayment_status = shipment.status
        shipment_id = shipment.id
        db.commit()
        code, amount = row.payment_code, str(row.total)
        item_ids = [item.id for item in items]
    assert notice_drafts.published_document_path(items[1]) is None
    _without_current_incass_accreditation(api, monkeypatch)
    path = f"{URL}/{code}/pagamento"
    payment = {"amount": amount, "reference": "accredito-1", "paid_at": "2026-12-02T10:00:00+01:00"}
    assert api.client.post(f"{URL}/numero-sconosciuto/pagamento", json=payment).status_code == 404
    assert api.client.post(path, json={**payment, "amount": "10.00"}).status_code == 409
    _change_incass_residual(api, "8.00", "2.00")
    changed = api.client.post(path, json=payment)
    assert changed.status_code == 409
    assert "Il saldo di una posizione è cambiato" in changed.json()["detail"]
    with api.session() as db:
        assert all(db.get(Item, identity).status == "generated" for identity in item_ids)
        assert all(db.get(CommunicationMessage, identity).state == "draft" for identity in digital)
        assert db.get(PosteDispatchItem, shipment_id).status == prepayment_status
        assert db.get(CumulativeNotice, UUID(draft["id"])).payment_reference is None
        assert list(db.scalars(select(RuoloTributiPayment.id))) == []
    _change_incass_residual(api, "10.00", "0.00")
    result = api.client.post(path, json=payment)
    assert result.status_code == 200, result.text
    assert api.client.post(path, json=payment).json() == result.json()
    assert api.client.post(path, json={**payment, "reference": "second-payment"}).status_code == 409
    with api.session() as db:
        amounts = db.scalars(select(RuoloTributiPayment.amount)).all()
        assert amounts == [Decimal("10.00"), Decimal("10.00")]
        assert all(db.get(Item, identity).status == "archived" for identity in item_ids)
        final_shipment_status = "cancel_requested" if layout == "v2" else "cancelled"
        assert db.get(PosteDispatchItem, shipment_id).status == final_shipment_status
        if layout == "v2":
            delete = db.scalar(
                select(PostaOnlineRegisteredMailSyncJob).where(
                    PostaOnlineRegisteredMailSyncJob.mode == "poste_dispatch_delete"
                )
            )
            assert delete.status == "pending"
        assert all(
            db.get(CommunicationMessage, identity).state == "cancelled" for identity in digital
        )
        ledger, _ = ruolo_source.repo.list_tributi_avvisi(db, payment_status="paid")
        assert len(ledger) == 2
        for position in db.scalars(select(CumulativePosition)):
            current = REAL_ACCOUNTING(db, position.avviso_id)
            assert current["payment_status"] == "paid"
            assert current["saldo_amount"] == 0
            assert current["incass_notice"]["importo_residuo"] == "10.00"
    _change_incass_residual(api, "-2.00", "12.00")
    with api.session() as db:
        ledger, _ = ruolo_source.repo.list_tributi_avvisi(db, payment_status="overpaid")
        assert len(ledger) == 1
        assert ledger[0]["saldo_amount"] == -2


def _change_incass_residual(api, residual, paid):
    with api.session() as db:
        notice = db.scalar(
            select(AnagraficaPaymentNotice).where(AnagraficaPaymentNotice.anno == "2022")
        )
        notice.importo_residuo = residual
        notice.importo_riscosso = paid
        db.commit()


def _digital_drafts(api, draft):
    identities = []
    for channel in ("pec", "email"):
        candidates = api.client.get(
            "/communications/ruolo/candidates", params={"channel": channel, "q": draft["number"]}
        ).json()["items"]
        assert len(candidates) == 2
        candidate = candidates[0]
        assert candidate["years"] == [2021, 2022]
        assert Decimal(str(candidate["amount"])) == Decimal(str(draft["total"]))
        message = create(
            api,
            channel,
            source_entity_id=candidate["id"],
            recipient=candidate[channel],
            purpose="courtesy" if channel == "email" else "pec_notice",
        )
        identities.append(UUID(message["id"]))
    return identities


def _without_current_incass_accreditation(api, monkeypatch):
    monkeypatch.setattr(ruolo_source.repo, "get_tributi_avviso", REAL_ACCOUNTING)
    monkeypatch.setattr(ruolo_source.repo, "_precompute_tributi_effective_cores", REAL_CORES)
    with api.session() as db:
        for index, position in enumerate(db.scalars(select(CumulativePosition))):
            avviso = db.get(RuoloAvviso, position.avviso_id)
            db.add(
                AnagraficaPaymentNotice(
                    source_system="incass",
                    source_notice_id=avviso.codice_cnc,
                    anno=str(avviso.anno_tributario),
                    codice_fiscale=avviso.codice_fiscale_raw,
                    detail_url=f"https://example.test/avvisi/{index}",
                    importo_carico="10.00",
                    importo_riscosso="0.00",
                    importo_residuo="10.00",
                )
            )
        db.commit()


def test_cumulative_prints_new_holder_for_the_selected_owner(api, monkeypatch):
    body = _setup(api, monkeypatch)
    roles = body["recipients"][0]["roles"]
    roles[next(key for key in roles if roles[key] == "coobligor")] = "new_holder"
    prepared = api.client.post(URL, json=body)
    assert prepared.status_code == 200, prepared.text
    draft = prepared.json()
    recipient = next(person for person in draft["recipients"] if "nuovo" in person["qualification"])
    response = api.client.get(f"{URL}/{draft['id']}/anteprima/{recipient['item_id']}")
    assert response.status_code == 200, response.text
    pages = PdfReader(BytesIO(response.content)).pages
    for page in (pages[0], pages[-1]):
        text = " ".join(page.extract_text().split())
        assert "in qualità di erede di Mario Rossi" in text
        assert "in qualità di nuovo intestatario in sostituzione di Paolo Rossi" in text


def test_cumulative_refuses_missing_qualifications(api, monkeypatch):
    body = _setup(api, monkeypatch)
    body["recipients"][0]["roles"].pop(next(iter(body["recipients"][0]["roles"])))
    result = api.client.post(URL, json=body)
    assert result.status_code == 409
    assert "devono coincidere" in result.json()["detail"]


def test_prepare_rejects_repeated_sources_and_unavailable_recipients(api, monkeypatch):
    body = _setup(api, monkeypatch)
    sources = body["sources"]
    assert (
        api.client.post(URL, json={**body, "sources": [sources[0], sources[0]]}).status_code == 409
    )
    assert api.client.get(f"{URL}/avvisi/{uuid4()}").status_code == 409
    first, second = body["recipients"]
    assert api.client.post(URL, json={**body, "recipients": [first, first]}).status_code == 409
    owner = next(iter(second["roles"]))
    assert (
        api.client.post(
            URL, json={**body, "recipients": [{**second, "subject_id": owner}]}
        ).status_code
        == 409
    )
    result = api.client.post(
        URL, json={**body, "recipients": [{**second, "subject_id": str(uuid4())}]}
    )
    assert result.status_code == 409 and "attivo in Utenze" in result.json()["detail"]


def test_rechecks_changed_balances_at_publication_and_blocks_paid_sources(api, monkeypatch):
    body = _setup(api, monkeypatch)
    result = api.client.post(URL, json=body)
    assert result.status_code == 200, result.text
    draft = result.json()
    hashes = {draft["recipients"][0]["item_id"]: "f" * 64}
    api.summary["saldo_amount"] = "12.00"
    rejected = api.client.post(f"{URL}/{draft['id']}/pubblica", json={"hashes": hashes})
    assert rejected.status_code == 409 and "Posizioni aggiornate" in rejected.json()["detail"]
    assert api.client.get(f"{URL}/{draft['id']}/anteprima/{uuid4()}").status_code == 404
    copy_id = draft["recipients"][0]["item_id"]
    assert api.client.get(f"{URL}/{uuid4()}/anteprima/{copy_id}").status_code == 404
    api.summary.update(saldo_amount="0.00", payment_status="paid")
    rejected = api.client.post(URL, json=body)
    assert rejected.status_code == 409 and "saldata" in rejected.json()["detail"]
    with api.session() as db:
        assert db.get(CumulativeNotice, UUID(draft["id"])).status == "draft"
        assert db.get(Item, UUID(body["sources"][0])).status == "generated"


def test_cumulative_uses_gaia_number_for_the_full_range_of_annualities(api, monkeypatch):
    body = _setup(api, monkeypatch)
    second = body["sources"][1]
    included = [second]
    with api.session() as db:
        item = db.get(Item, UUID(second))
        owner = db.get(RuoloAvviso, UUID(item.avviso_ids_json[0])).subject_id
        for year in (2023, 2024, 2025):
            item = seed_batch_item(db, api.tmp_path, display_name="Paolo Rossi")
            item.codice_fiscale = "RSSPLA84A01G119A"
            item.payload_json = {**item.payload_json, "notice_number": f"0{year}00001528730"}
            identity = _source(db, item, _avviso(db, year=year), owner, "Paolo Rossi")
            db.get(Batch, item.batch_id).generated_by = 1
            register_batch_item(db, item, preview_only=False)
            included.append(identity)
        db.commit()
    body["sources"] = included[::-1]
    for person in body["recipients"]:
        person["roles"] = {str(owner): person["roles"][str(owner)]}
    result = api.client.post(URL, json=body)
    assert result.status_code == 200, result.text
    with api.session() as db:
        row = db.get(CumulativeNotice, UUID(result.json()["id"]))
        reservation = db.get(RuoloTributiNoticeNumber, row.number_id)
        assert row.number == f"1{reservation.emission_year}2225{reservation.progressive:05d}"
        assert row.draft["payload"]["notice_reference_years"] == [2022, 2023, 2024, 2025]
        assert row.payment_code == td896_customer_code(row.number)


def test_cumulative_reserves_manual_number_and_rejects_equivalent_payment_codes(api, monkeypatch):
    body = _setup(api, monkeypatch)
    for invalid in ("0000", "12A45", "1234567890123456", ""):
        assert api.client.post(URL, json={**body, "notice_number": invalid}).status_code == 422

    number = "00012345"
    response = api.client.post(URL, json={**body, "notice_number": number})
    assert response.status_code == 200, response.text
    assert response.json()["number"] == number
    with api.session() as db:
        row = db.get(CumulativeNotice, UUID(response.json()["id"]))
        assert db.get(RuoloTributiNoticeNumber, row.number_id).notice_number == number
        assert row.payment_code == td896_customer_code(number)
        assert row.draft["payload"]["bollettino_causale"] == number

    response = api.client.post(URL, json={**body, "notice_number": "12345"})
    assert response.status_code == 409
    assert "codice di pagamento è già utilizzato" in response.json()["detail"]


def test_automatic_cumulative_skips_candidate_with_an_equivalent_manual_number(api, monkeypatch):
    from app.modules.ruolo.services.tributi_notice_registry import (
        build_notice_number,
        next_notice_progressive,
    )

    body = _setup(api, monkeypatch)
    year = datetime.now(UTC).year
    with api.session() as db:
        following_progressive = next_notice_progressive(db, emission_year=year) + 1
    next_number = build_notice_number(
        emission_year=year, reference_years=[2021, 2022], progressive=following_progressive
    )
    manual = api.client.post(URL, json={**body, "notice_number": "0" + next_number})
    assert manual.status_code == 200, manual.text
    automatic = api.client.post(URL, json=body)
    assert automatic.status_code == 200, automatic.text
    assert automatic.json()["number"] == build_notice_number(
        emission_year=year, reference_years=[2021, 2022], progressive=following_progressive + 1
    )


def test_manual_cumulative_handles_a_progressive_collision_and_exhaustion(api, monkeypatch):
    from app.modules.ruolo.services import notice_cumulative
    from app.modules.ruolo.services.tributi_notice_registry import MAX_NOTICE_PROGRESSIVE

    body = _setup(api, monkeypatch)
    first = api.client.post(URL, json={**body, "notice_number": "12345"})
    assert first.status_code == 200, first.text
    with api.session() as db:
        row = db.get(CumulativeNotice, UUID(first.json()["id"]))
        reservation = db.get(RuoloTributiNoticeNumber, row.number_id)
        progressive = reservation.progressive
        reservation_id = reservation.id

    with monkeypatch.context() as concurrent:
        concurrent.setattr(notice_cumulative, "next_notice_progressive", lambda *_a, **_kw: progressive)
        collision = api.client.post(URL, json={**body, "notice_number": "23456"})
    assert collision.status_code == 409
    assert "Numero di avviso non disponibile" in collision.json()["detail"]

    with api.session() as db:
        db.get(RuoloTributiNoticeNumber, reservation_id).progressive = MAX_NOTICE_PROGRESSIVE
        db.commit()
    exhausted = api.client.post(URL, json={**body, "notice_number": "23456"})
    assert exhausted.status_code == 409
    assert "Progressivi sollecito esauriti" in exhausted.json()["detail"]
    with api.session() as db:
        assert db.scalars(select(CumulativeNotice.number)).all() == ["12345"]


@pytest.mark.parametrize("layout", ["v1", "v2"])
def test_preview_rejects_qualification_that_would_be_clipped(api, monkeypatch, layout):
    body = _setup(api, monkeypatch, layout=layout)
    with api.session() as db:
        item = db.get(Item, UUID(body["sources"][0]))
        extended_name = "Gianfranco Alessandro Massimiliano " * 7
        item.payload_json = {**item.payload_json, "display_name": extended_name.strip()}
        db.commit()
    response = api.client.post(URL, json=body)
    assert response.status_code == 200, response.text
    draft = response.json()
    copy_id = draft["recipients"][0]["item_id"]
    result = api.client.get(f"{URL}/{draft['id']}/anteprima/{copy_id}")
    assert result.status_code == 409
    assert "La qualifica completa non entra" in result.json()["detail"]


def test_prepare_holds_overlapping_active_notices_for_review(api, monkeypatch):
    body = _setup(api, monkeypatch)
    with api.session() as db:
        item = db.get(Item, UUID(body["sources"][0]))
        other = seed_batch_item(db, api.tmp_path, avviso_ids_json=item.avviso_ids_json)
        db.get(Batch, other.batch_id).generated_by = 1
        other.payload_json = {**item.payload_json, "notice_number": "020210001528733"}
        register_batch_item(db, other, preview_only=False)
        db.commit()
    result = api.client.post(URL, json=body)
    assert result.status_code == 409
    assert "anche in un altro avviso GAIA ancora attivo" in result.json()["detail"]
    repeated = api.client.post(URL, json={**body, "sources": [*body["sources"], str(other.id)]})
    assert repeated.status_code == 409
    assert "presente in più avvisi selezionati" in repeated.json()["detail"]
    with api.session() as db:
        assert db.get(Item, other.id).status == "generated"
        assert not db.scalars(select(CumulativeNotice.id)).all()


def test_prepare_respects_bollettino_policy(api, monkeypatch):
    from app.modules.ruolo.services import notice_cumulative

    body = _setup(api, monkeypatch)
    monkeypatch.setattr(
        notice_cumulative, "notice_print_policy_payload", lambda *_: {"print_bollettino": False}
    )
    result = api.client.post(URL, json=body)
    assert result.status_code == 409
    assert "Una regola di ruolo esclude la stampa del bollettino" in result.json()["detail"]


def test_prepare_requires_a_usable_recipient_contact(api, monkeypatch):
    body = _setup(api, monkeypatch)
    recipient = UUID(body["recipients"][0]["subject_id"])
    with api.session() as db:
        person = db.get(AnagraficaPerson, recipient)
        person.indirizzo = person.cap = person.comune_residenza = person.email = None
        contact = db.scalar(
            select(AnagraficaElectronicContact).where(
                AnagraficaElectronicContact.subject_id == recipient
            )
        )
        contact.state = "revoked"
        db.commit()
    result = api.client.post(URL, json=body)
    assert result.status_code == 409
    assert "Completa l'indirizzo o il recapito del destinatario" in result.json()["detail"]


@pytest.mark.parametrize(
    ("changed", "error"),
    [
        ("archived", "Seleziona avvisi originali ancora disponibili"),
        ("unlinked", "L'avviso deve avere un intestatario univoco collegato a Utenze"),
        ("stale_snapshot", "Le posizioni dell'avviso non coincidono con il Registro"),
    ],
)
def test_prepare_rejects_unavailable_or_inconsistent_source(api, monkeypatch, changed, error):
    body = _setup(api, monkeypatch)
    with api.session() as db:
        item = db.get(Item, UUID(body["sources"][0]))
        if changed == "archived":
            item.status = "archived"
        elif changed == "unlinked":
            db.get(RuoloAvviso, UUID(item.avviso_ids_json[0])).subject_id = None
        else:
            item.payload_json = {**item.payload_json, "avvisi": []}
        db.commit()
    result = api.client.post(URL, json=body)
    assert result.status_code == 409
    assert error in result.json()["detail"]


def test_step_assignment_does_not_block_cumulative_copies(api, monkeypatch):
    body = _setup(api, monkeypatch)
    now = datetime.now(UTC)
    with api.session() as db:
        item = db.get(Item, UUID(body["sources"][0]))
        avviso = db.get(RuoloAvviso, UUID(item.avviso_ids_json[0]))
        debtor = StepContribuente(
            cod_ent="0044",
            codice_fiscale=avviso.codice_fiscale_raw,
            summary_raw_json={},
            summary_fingerprint="fixture",
            last_seen_at=now,
        )
        db.add(debtor)
        db.flush()
        document = StepDocumento(
            contribuente_id=debtor.id,
            num_doc="STEP-TEST",
            prg_coo="1",
            raw_json={},
            source_fingerprint="fixture",
        )
        db.add(document)
        db.flush()
        db.add(
            StepRuoloLink(
                documento_id=document.id,
                reference_key="STEP:1",
                status="linked",
                ruolo_avviso_id=avviso.id,
                imp_carico=Decimal("10.00"),
                resolved_at=now,
            )
        )
        ruolo_source.repo.upsert_year_manager(
            db,
            manager_key="gaia",
            manager_label="GAIA",
            year_from=2021,
            year_to=2022,
            calculation_policy="internal_gaia",
            is_active=True,
            notes=None,
            updated_by=1,
        )
        for recovery in db.scalars(
            select(NoticeRecovery).join(NoticePosition).where(NoticePosition.avviso_id == avviso.id)
        ):
            recovery.state = "affidato"
            recovery.case_reference = "STEP-TEST-001"
        db.commit()
        listed, _ = ruolo_source.repo.list_tributi_avvisi(db, manager_key="gaia")
        assert avviso.id not in {entry["avviso"].id for entry in listed}

    source = api.client.get(f"{URL}/avvisi/{body['sources'][0]}")
    assert source.status_code == 200, source.text
    monkeypatch.setattr(copies, "preview", lambda _: pdf())
    draft = _publish_for_payment(api, body)
    api.summary.update(
        reminder_enabled=False, annuality_manager_key="step", calculation_policy="external_recovery"
    )
    for channel in ("pec", "email"):
        candidates = api.client.get(
            "/communications/ruolo/candidates",
            params={"channel": channel, "q": draft["number"], "step_assigned": "false"},
        ).json()["items"]
        assert len(candidates) == 2 and all(row["step_assigned"] for row in candidates)
        create(
            api,
            channel,
            source_entity_id=candidates[0]["id"],
            recipient=candidates[0][channel],
        )
    identity = UUID(draft["recipients"][0]["item_id"])
    with api.session() as db:
        lot = poste_preparation.prepare(db, item_ids=[identity], credential_id=1, actor_id=1)
        assert lot.id is not None
        db.rollback()
    api.summary.update(payment_status="paid", saldo_amount="0")
    result = api.client.get(f"/communications/ruolo/candidates/{identity}/eligibility")
    assert result.status_code == 409 and "saldo_non_esigibile" in result.json()["detail"]
    api.summary.update(
        payment_status="unpaid",
        saldo_amount="10.00",
        calculation_policy="external_ade",
        annuality_manager_key="agenzia_entrate",
    )
    result = api.client.get(f"/communications/ruolo/candidates/{identity}/eligibility")
    assert result.status_code == 409 and "gestione_esterna" in result.json()["detail"]


def _publish_for_payment(api, body):
    response = api.client.post(URL, json=body)
    assert response.status_code == 200, response.text
    draft = response.json()
    hashes = {}
    for person in draft["recipients"]:
        preview = api.client.get(f"{URL}/{draft['id']}/anteprima/{person['item_id']}")
        assert preview.status_code == 200
        hashes[person["item_id"]] = preview.headers["X-Notice-SHA256"]
    published = api.client.post(f"{URL}/{draft['id']}/pubblica", json={"hashes": hashes})
    assert published.status_code == 200, published.text
    return draft


def test_one_bank_reference_cannot_settle_two_cumulative_notices(api, monkeypatch):
    first_body = _setup(api, monkeypatch)
    monkeypatch.setattr(copies, "preview", lambda _: pdf())
    with api.session() as db:
        other_sources = []
        for source_id, year in zip(first_body["sources"], (2024, 2025), strict=True):
            original = db.get(Item, UUID(source_id))
            avviso = db.get(RuoloAvviso, UUID(original.avviso_ids_json[0]))
            other = seed_batch_item(db, api.tmp_path, display_name=original.display_name)
            other.codice_fiscale = original.codice_fiscale
            other.payload_json = {**other.payload_json, "notice_number": f"0{year}00001528730"}
            identity = _source(
                db,
                other,
                _avviso(db, year=year),
                avviso.subject_id,
                original.payload_json["display_name"],
            )
            db.get(Batch, other.batch_id).generated_by = 1
            register_batch_item(db, other, preview_only=False)
            other_sources.append(identity)
        db.commit()

    first = _publish_for_payment(api, first_body)
    second = _publish_for_payment(api, {**first_body, "sources": other_sources})
    payment = {
        "amount": first["total"],
        "reference": "accredito-1",
        "paid_at": "2026-12-02T10:00:00+01:00",
    }
    assert api.client.post(f"{URL}/{first['number']}/pagamento", json=payment).status_code == 200
    duplicate = api.client.post(f"{URL}/{second['number']}/pagamento", json=payment)
    assert duplicate.status_code == 409
    assert "Riferimento di accredito già registrato" in duplicate.json()["detail"]
    with api.session() as db:
        notice = db.get(CumulativeNotice, UUID(second["id"]))
        items = [db.get(Item, UUID(value["item_id"])) for value in second["recipients"]]
        assert notice.status == "generated" and notice.payment_reference is None
        assert all(item.status == "generated" for item in items)
        assert len(db.scalars(select(RuoloTributiPayment.id)).all()) == 2
        for source in first_body["sources"]:
            reopened = db.get(Item, UUID(source))
            reopened.status = "generated"
            reopened.payload_json = {
                key: value
                for key, value in reopened.payload_json.items()
                if key not in {"cumulative_replaced", "recipient_replaced"}
            }
        db.commit()
    rejected = api.client.post(URL, json=first_body)
    assert rejected.status_code == 409
    assert "Una posizione è già inclusa in un cumulativo" in rejected.json()["detail"]


def test_register_legacy_document_requires_complete_positions_and_an_operator(api, monkeypatch):
    body = _setup(api, monkeypatch)
    with api.session() as db:
        item = db.get(Item, UUID(body["sources"][0]))
        document_count = len(db.scalars(select(NoticeDocument.id)).all())
        db.get(Batch, item.batch_id).generated_by = 1
        register_batch_item(db, item, preview_only=False)
        assert len(db.scalars(select(NoticeDocument.id)).all()) == document_count

        incomplete = seed_batch_item(db, api.tmp_path, avviso_ids_json=[str(uuid4())])
        batch = db.get(Batch, incomplete.batch_id)
        batch.generated_by = None
        with pytest.raises(ValueError, match="Operatore obbligatorio"):
            register_batch_item(db, incomplete, preview_only=False)
        batch.generated_by = 1
        with pytest.raises(ValueError, match="Posizioni GAIA incomplete"):
            register_batch_item(db, incomplete, preview_only=False)
        assert len(db.scalars(select(NoticeDocument.id)).all()) == document_count


def test_accounting_does_not_match_an_incass_notice_without_a_tax_code(api, monkeypatch):
    body = _setup(api, monkeypatch)
    with api.session() as db:
        item = db.get(Item, UUID(body["sources"][0]))
        avviso = db.get(RuoloAvviso, UUID(item.avviso_ids_json[0]))
        avviso.codice_fiscale_raw = None
        db.flush()
        current = REAL_ACCOUNTING(db, avviso.id)
        assert current["incass_notice"]["source_notice_id"] is None
        assert current["saldo_amount"] == 10
        assert not current["reminder_enabled"]


def _seed_imported_source(api, monkeypatch):
    from app.modules.ruolo.models import RuoloPartita

    body = _setup(api, monkeypatch)
    RuoloPartita.__table__.create(api.engine)
    with api.session() as db:
        item = db.get(Item, UUID(body["sources"][0]))
        owner = db.get(RuoloAvviso, UUID(item.avviso_ids_json[0]))
        avviso = _avviso(db, year=2024)
        avviso.subject_id = owner.subject_id
        avviso.codice_cnc = "01.02024001234567"
        avviso.codice_fiscale_raw = owner.codice_fiscale_raw
        avviso.nominativo_raw = "Mario Rossi"
        avviso.codice_utenza = "UT-IMPORT"
        avviso.importo_totale_euro = Decimal("53.00")
        db.add(
            AnagraficaPaymentNotice(
                source_system="incass",
                subject_id=avviso.subject_id,
                source_notice_id="020240012345670",
                codice_fiscale=avviso.codice_fiscale_raw,
                anno="2024",
                detail_url="https://example.test/avviso",
                importo_carico="53.00",
                importo_riscosso="0.00",
                importo_residuo="53.00",
            )
        )
        db.commit()
        identity = str(avviso.id)
        original_owner = str(avviso.subject_id)
    monkeypatch.setattr(ruolo_source.repo, "get_tributi_avviso", REAL_ACCOUNTING)
    body["sources"][1] = identity
    for person in body["recipients"]:
        person["roles"] = {original_owner: "heir"}
    return body, identity


def test_search_and_publish_imported_ruolo_avviso_by_cnc_and_incass_code(api, monkeypatch):
    body, identity = _seed_imported_source(api, monkeypatch)
    for query in ("02024001234567", "020240012345670", "UT-IMPORT", "Mario Rossi"):
        result = api.client.get(f"{URL}/avvisi", params={"q": query})
        assert result.status_code == 200
        assert identity in {row["id"] for row in result.json()}
    detail = api.client.get(f"{URL}/avvisi/{identity}")
    assert detail.status_code == 200, detail.text
    assert detail.json()["positions"][0]["saldo_amount"] == "53.00"
    response = api.client.post(URL, json=body)
    assert response.status_code == 200, response.text
    draft = response.json()
    assert draft["number"][5:9] == "2124"
    hashes = {}
    for person in draft["recipients"]:
        preview = api.client.get(f"{URL}/{draft['id']}/anteprima/{person['item_id']}")
        assert preview.status_code == 200, preview.text
        document = PdfReader(BytesIO(preview.content))
        assert "2024" in " ".join(document.pages[0].extract_text().split())
        hashes[person["item_id"]] = preview.headers["X-Notice-SHA256"]
    published = api.client.post(f"{URL}/{draft['id']}/pubblica", json={"hashes": hashes})
    assert published.status_code == 200, published.text
    with api.session() as db:
        direct = db.get(CumulativePosition, UUID(identity))
        assert direct.amount == Decimal("53.00") and direct.source_id is None
        original = db.get(Item, UUID(body["sources"][0]))
        assert original.status == "archived"
        assert (
            db.get(CumulativePosition, UUID(original.avviso_ids_json[0])).source_id == original.id
        )


def test_imported_sources_need_a_gaia_original_and_canonical_utenze_link(api, monkeypatch):
    body, identity = _seed_imported_source(api, monkeypatch)
    with api.session() as db:
        source = db.get(RuoloAvviso, UUID(identity))
        extra = _avviso(db, year=2025)
        extra.subject_id = source.subject_id
        extra.codice_fiscale_raw = source.codice_fiscale_raw
        extra.importo_totale_euro = Decimal("10.00")
        db.commit()
        extra_id = str(extra.id)
    result = api.client.post(URL, json={**body, "sources": [identity, extra_id]})
    assert result.status_code == 409
    assert "Apri un avviso definitivo GAIA" in result.json()["detail"]
    with api.session() as db:
        db.get(RuoloAvviso, UUID(identity)).subject_id = None
        db.commit()
    assert api.client.get(f"{URL}/avvisi", params={"q": "UT-IMPORT"}).json() == []
    result = api.client.get(f"{URL}/avvisi/{identity}")
    assert result.status_code == 409
    assert "intestatario collegato a Utenze" in result.json()["detail"]
