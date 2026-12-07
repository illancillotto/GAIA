from datetime import timedelta
from uuid import UUID, uuid4

import pytest
from ruolo.poste_dispatch_fixtures import seed_batch_item

from app.modules.communications.models import CommunicationMessage
from app.modules.ruolo.models import RuoloTributiReminderBatchItem as Item
from app.modules.utenze.models import AnagraficaSubject

from .conftest import create


def listing(api, channel="pec", **params):
    response = api.client.get(
        "/communications/ruolo/candidates", params={"channel": channel, **params}
    )
    assert response.status_code == 200, response.text
    return response.json()


def pair(api, tmp_path):
    with api.session() as db:
        source = db.get(Item, api.source_id)
        subject = AnagraficaSubject(source_name_raw="Sintetico")
        db.add(subject)
        db.flush()
        source.subject_id = subject.id
        source.interest_amount = 0
        source.avviso_ids_json = [*source.avviso_ids_json, str(uuid4())]
        values = dict(
            subject_id=subject.id,
            avviso_ids_json=source.avviso_ids_json[::-1],
            payload_json=source.payload_json,
        )
        positive = seed_batch_item(db, tmp_path, interest_amount=10, **values)
        db.commit()
        return positive.id, values


def test_default_before_pagination_and_comparison(api, tmp_path):
    positive, values = pair(api, tmp_path)
    with api.session() as db:
        separate = seed_batch_item(db, tmp_path, **(values | {"avviso_ids_json": [str(uuid4())]}))
        db.commit()
    assert listing(api, page_size=1)["total"] == 2
    assert {row["id"] for row in listing(api)["items"]} == {str(separate.id), str(positive)}
    assert len(listing(api, page=2, page_size=1)["items"]) == 1
    all_rows = listing(api, prefer_interest=False)["items"]
    assert {r.get("interest_variant") for r in all_rows} == {
        None,
        "Con interessi",
        "Senza interessi",
    }
    with api.session() as db:
        other_batch = str(db.get(Item, api.source_id).batch_id)
    assert listing(api, batch_id=other_batch)["total"] == 0
    assert listing(api, batch_id=other_batch, prefer_interest=False)["total"] == 1
    assert listing(api, channel="email")["total"] == 3
    assert listing(api, channel="email", prefer_interest=True)["total"] == 3


@pytest.mark.parametrize("state", ["queued", "submitted", "uncertain"])
@pytest.mark.parametrize("with_interest", [False, True])
def test_reserved_variant_and_peer_warning(api, tmp_path, state, with_interest):
    message_id = UUID(create(api)["id"])
    positive, _ = pair(api, tmp_path)
    winner = positive if with_interest else api.source_id
    with api.session() as db:
        message = db.get(CommunicationMessage, message_id)
        message.source_entity_id = winner
        message.state = state
        message.active_key = message.notice_number
        db.commit()
    (row,) = listing(api)["items"]
    assert (row["id"], row["communication_state"], row["message_id"]) == (
        str(winner),
        state,
        str(message_id),
    )
    (peer,) = [r for r in listing(api, prefer_interest=False)["items"] if r["id"] != str(winner)]
    assert peer["other_pec_state"] == state
    assert peer["message_id"] is None


def test_ambiguous_missing_or_unrelated_sources_remain_visible(api, tmp_path):
    _, values = pair(api, tmp_path)
    with api.session() as db:
        for changes in (
            {"interest_amount": None},
            {"avviso_ids_json": []},
            {"subject_id": None},
            {"payload_json": values["payload_json"] | {"cumulative_id": str(uuid4())}},
            {
                "payload_json": values["payload_json"]
                | {"recipient_copy": {"subject_id": str(uuid4())}}
            },
            {"avviso_ids_json": [str(uuid4())]},
        ):
            seed_batch_item(db, tmp_path, **(values | changes))
        # Two versions with the same positions and no positive interest.
        position = [str(uuid4())]
        for amount in (0, None):
            seed_batch_item(
                db, tmp_path, **(values | {"avviso_ids_json": position, "interest_amount": amount})
            )
        positive_positions = [str(uuid4())]
        for amount in (2, 5):
            seed_batch_item(
                db,
                tmp_path,
                **(values | {"avviso_ids_json": positive_positions, "interest_amount": amount}),
            )
        db.commit()
    assert listing(api)["total"] == listing(api, prefer_interest=False)["total"] == 12
    assert all("interest_variant" not in row for row in listing(api)["items"])


def test_sent_history_shows_dispatched_version_and_matching_message(api, tmp_path):
    sent_id = UUID(create(api)["id"])
    draft_id = UUID(create(api)["id"])
    email_id = UUID(create(api, channel="email")["id"])
    positive, _ = pair(api, tmp_path)
    with api.session() as db:
        sent = db.get(CommunicationMessage, sent_id)
        draft = db.get(CommunicationMessage, draft_id)
        draft.created_at = sent.created_at + timedelta(seconds=1)
        db.get(CommunicationMessage, email_id).state = "delivered"
        seed_batch_item(db, tmp_path)
        db.commit()
        for state in (
            "draft",
            "ready",
            "approved",
            "queued",
            "sending",
            "uncertain",
            "failed",
            "cancelled",
        ):
            sent.state = state
            db.commit()
            assert listing(api, state="already_sent")["total"] == 0
        for state in ("submitted", "accepted", "delivered", "not_delivered"):
            sent.state = state
            db.commit()
            result = listing(api, state="already_sent", page_size=1, account_id=sent.account_id)
            assert result["total"] == 1
            (row,) = result["items"]
            assert (row["id"], row["message_id"], row["communication_state"]) == (
                str(api.source_id),
                str(sent_id),
                state,
            )
    assert listing(api, state="already_sent", page_size=1, page=2)["items"] == []
    assert listing(api, state="already_sent", account_id=uuid4())["total"] == 0
    assert listing(api, channel="email", state="already_sent")["items"][0]["message_id"] == str(
        email_id
    )
    assert str(positive) in {row["id"] for row in listing(api)["items"]}
