"""List state queries stay bounded as the page grows; canonical state values are retained."""

from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from uuid import UUID, uuid4

from ruolo.poste_dispatch_fixtures import seed_batch_item
from ruolo.test_notice_register import _avviso
from sqlalchemy import event

from app.modules.communications import candidate_states, models, ruolo_source
from app.modules.elaborazioni.step.models import StepContribuente, StepDocumento, StepRuoloLink
from app.modules.ruolo.models import RuoloTributiRegisteredMail
from app.modules.ruolo.notice_register_models import (
    NoticeAttempt,
    NoticeDocument,
    NoticeNotification,
    NoticePosition,
)
from app.modules.ruolo.poste_dispatch_models import PosteDispatchItem, PosteDispatchLot

from .conftest import create


def test_empty_page_does_not_query_the_accounting_detail(api):
    with api.session() as db:
        assert candidate_states.page_states(db, []) == ({}, {})
        assert candidate_states.item_states(SimpleNamespace(avviso_ids_json=[]), {}, {}) == {
            "payment_state": "da_verificare",
            "notification_state": "da_verificare",
        }


def test_exclude_settled_uses_effective_payments_before_count_and_pagination(
    api, tmp_path, monkeypatch
):
    with api.session() as db:
        source = ruolo_source.source_item(db, api.source_id)
        paid = UUID(source.avviso_ids_json[0])
        excess, partial, unpaid, uncertain = (_avviso(db, year=2021).id for _ in range(4))
        statuses = {
            paid: "paid",
            excess: "overpaid",
            partial: "partial",
            unpaid: "unpaid",
            uncertain: "to_review",
        }
        cases = (
            ("Eccedenza", [excess]),
            ("Misto saldato", [paid, excess]),
            ("Misto parziale", [paid, partial]),
            ("Scoperto", [unpaid]),
            ("Incerto", [paid, uncertain]),
            ("Posizione mancante", [paid, uuid4()]),
            ("Senza posizioni", []),
        )
        for index, (name, positions) in enumerate(cases, start=1):
            seed_batch_item(
                db,
                tmp_path,
                display_name=name,
                avviso_ids_json=[str(value) for value in positions],
                created_at=source.created_at - timedelta(seconds=index),
            )
        db.commit()
    # Canonical effective states can differ from the raw SQL payment expression.
    monkeypatch.setattr(
        ruolo_source.repo,
        "_precompute_tributi_effective_cores",
        lambda db, *, rows: {row[0].id: {"payment_status": statuses[row[0].id]} for row in rows},
    )

    def listing(**params):
        response = api.client.get(
            "/communications/ruolo/candidates", params={"channel": "pec", **params}
        )
        assert response.status_code == 200, response.text
        return response.json()

    assert listing()["total"] == 8
    for page, expected in (
        (1, ["Misto parziale", "Scoperto"]),
        (2, ["Incerto", "Posizione mancante"]),
        (3, ["Senza posizioni"]),
        (4, []),
    ):
        data = listing(payment_state="not_settled", page=page, page_size=2)
        assert data["total"] == 5
        assert [row["display_name"] for row in data["items"]] == expected
    assert listing(payment_state="not_settled", q="saldato")["total"] == 0
    assert listing(q="saldato")["total"] == 1


def test_state_queries_are_bounded_for_25_candidates_and_do_not_load_full_detail(api, monkeypatch):
    def forbidden(*args, **kwargs):
        raise AssertionError("List must not load per-notice details, payments or notes")

    monkeypatch.setattr(ruolo_source.repo, "get_tributi_avviso", forbidden)
    statements = []

    def count(conn, cursor, statement, parameters, context, executemany):
        statements.append(statement)

    event.listen(api.engine, "before_cursor_execute", count)
    try:
        with api.session() as db:
            source = ruolo_source.source_item(db, api.source_id)
            items = [
                SimpleNamespace(id=uuid4(), avviso_ids_json=source.avviso_ids_json)
                for _ in range(25)
            ]
            for size in (1, 25):
                statements.clear()
                payment, notifications = candidate_states.page_states(db, items[:size])
                messages = candidate_states.channel_messages(
                    db, [i.id for i in items[:size]], candidate_states.channel_message_query("pec")
                )
                assert len(statements) <= 8
                assert messages == {}
                assert candidate_states.item_states(items[0], payment, notifications) == {
                    "payment_state": "unpaid",
                    "notification_state": "nessuna_evidenza",
                }
    finally:
        event.remove(api.engine, "before_cursor_execute", count)


def test_multiple_positions_notifications_and_latest_message_are_deterministic(api):
    first, second = create(api), create(api)
    with api.session() as db:
        source = ruolo_source.source_item(db, api.source_id)
        older = db.get(models.CommunicationMessage, UUID(first["id"]))
        newer = db.get(models.CommunicationMessage, UUID(second["id"]))
        older.created_at = newer.created_at - timedelta(seconds=1)
        older.state, newer.state = "cancelled", "draft"
        document_id = newer.document_id
        db.get(NoticeNotification, document_id).state = "invio_in_corso"
        db.flush()
        payment, notifications = candidate_states.page_states(db, [source])
        messages = candidate_states.channel_messages(
            db, [source.id], candidate_states.channel_message_query("pec")
        )
        assert messages[source.id].id == newer.id
        assert candidate_states.item_states(source, payment, notifications) == {
            "payment_state": "unpaid",
            "notification_state": "invio_in_corso, nessuna_evidenza",
        }
        missing = uuid4()
        other = uuid4()
        mixed = SimpleNamespace(avviso_ids_json=[*source.avviso_ids_json, str(missing), str(other)])
        payment[other] = "paid"
        assert candidate_states.item_states(mixed, payment, notifications)["payment_state"] == (
            "da_verificare, paid, unpaid"
        )
        assert db.query(NoticePosition).count() == 2


def test_step_filter_and_badge_use_every_position_before_pagination(api, tmp_path):
    with api.session() as db:
        source = ruolo_source.source_item(db, api.source_id)
        position_id = UUID(source.avviso_ids_json[0])
        source.avviso_ids_json = [str(uuid4()), str(position_id)]
        free = seed_batch_item(db, tmp_path)
        free_id = str(free.id)
        subject = StepContribuente(
            cod_ent="test",
            codice_fiscale="TEST",
            summary_raw_json={},
            summary_fingerprint="test",
            last_seen_at=datetime.now(UTC),
        )
        db.add(subject)
        db.flush()
        document = StepDocumento(
            contribuente_id=subject.id,
            num_doc="test",
            prg_coo="1",
            raw_json={},
            source_fingerprint="test",
        )
        db.add(document)
        db.flush()
        link = StepRuoloLink(
            documento_id=document.id,
            reference_key="test",
            status="linked",
            ruolo_avviso_id=position_id,
            imp_carico=50,
            resolved_at=datetime.now(UTC),
        )
        db.add(link)
        db.commit()
        link_id = link.id

    def listing(channel, **params):
        result = api.client.get(
            "/communications/ruolo/candidates", params={"channel": channel, **params}
        )
        assert result.status_code == 200, result.text
        return result.json()

    for channel in ("pec", "email"):
        all_rows = listing(channel)
        assert all_rows["total"] == 2
        assert {item["id"]: item["step_assigned"] for item in all_rows["items"]} == {
            str(api.source_id): True,
            free_id: False,
        }
        for assigned, expected in ((True, str(api.source_id)), (False, free_id)):
            filtered = listing(channel, step_assigned=assigned, page_size=1)
            assert filtered["total"] == 1
            assert filtered["items"][0]["id"] == expected
            assert listing(channel, step_assigned=assigned, page_size=1, page=2)["items"] == []

    with api.session() as db:
        # A charge closed by payment remains with STEP. A full discharge releases it.
        link = db.get(StepRuoloLink, link_id)
        link.imp_carico_pagato = 50
        db.commit()
    assert listing("email", step_assigned=True)["total"] == 1
    with api.session() as db:
        link = db.get(StepRuoloLink, link_id)
        link.imp_carico_pagato, link.imp_discaricato = 0, 50
        db.commit()
    assert listing("email", step_assigned=True)["total"] == 0
    assert listing("email", step_assigned=False)["total"] == 2


def test_only_postal_sent_matches_the_shipped_document_before_pagination(api, tmp_path):
    with api.session() as db:
        source = ruolo_source.source_item(db, api.source_id)
        number = source.payload_json["notice_number"]
        shipped = seed_batch_item(db, tmp_path)
        pending = seed_batch_item(db, tmp_path)
        lot = PosteDispatchLot(title="Posta Online", created_by=1, postal_options={})
        db.add(lot)
        db.flush()
        for item, state, recorded_number in (
            (shipped, "sent", shipped.payload_json["notice_number"]),
            (pending, "address_review", pending.payload_json["notice_number"]),
            (pending, "cancelled", pending.payload_json["notice_number"]),
            (pending, "sent", "documento-diverso"),
        ):
            db.add(
                PosteDispatchItem(
                    lot_id=lot.id,
                    batch_item_id=item.id,
                    notice_number=recorded_number,
                    shipment_name="Test",
                    status=state,
                    recipient={},
                    artifact_sha256="a" * 64,
                    artifact_size=0,
                )
            )
        mail = RuoloTributiRegisteredMail(source_shipment_id="archivio", recipient_index=0)
        db.add(mail)
        db.flush()
        document = (
            db.query(NoticeDocument)
            .filter_by(source_system="gaia_batch_item", source_key=str(source.id))
            .one()
        )
        attempt = NoticeAttempt(
            document_id=document.id,
            registered_mail_id=mail.id,
            source_system="registered_mail_link",
            source_key="test",
            channel="posta",
        )
        db.add(attempt)
        db.commit()
        shipped_id, mail_id, doc_id = str(shipped.id), mail.id, document.id

    def listing(channel, **params):
        response = api.client.get(
            "/communications/ruolo/candidates", params={"channel": channel, **params}
        )
        assert response.status_code == 200
        return response.json()

    assert listing("pec", only_postal_sent=True)["total"] == 1
    with api.session() as db:
        db.get(RuoloTributiRegisteredMail, mail_id).sent_at = datetime.now(UTC)
        db.commit()
    for channel in ("pec", "email"):
        assert listing(channel)["total"] == listing(channel, only_postal_sent=False)["total"] == 3
        pages = [
            listing(
                channel, only_postal_sent=True, step_assigned=False, q=number, page_size=1, page=n
            )
            for n in (1, 2, 3)
        ]
        assert [p["total"] for p in pages] == [2, 2, 2]
        assert {row["id"] for p in pages for row in p["items"]} == {str(api.source_id), shipped_id}
        assert pages[2]["items"] == []
    with api.session() as db:
        db.get(NoticeDocument, doc_id).document_number = "altro-numero"
        db.commit()
    assert listing("email", only_postal_sent=True)["total"] == 1
