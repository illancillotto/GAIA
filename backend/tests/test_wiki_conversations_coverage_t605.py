"""Coverage characterization for the wiki conversation service (slice T605).

Completes the R368 characterization: real in-memory SQLite session, no network, no LLM.
"""

import json
from collections.abc import Iterator
from datetime import datetime
from types import SimpleNamespace
from uuid import uuid4

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from app.core.database import Base
from app.modules.wiki.models import (
    WikiConversation,
    WikiConversationEvent,
    WikiConversationGovernanceConfig,
    WikiConversationMessage,
    WikiToolAuditLog,
)
from app.modules.wiki.schemas import (
    WikiChatResponse,
    WikiConversationFlagUpdate,
    WikiConversationUpdate,
)
from app.modules.wiki.services import conversations as svc

ADMIN = SimpleNamespace(username="admin", role="admin")
ALICE = SimpleNamespace(username="alice", role="viewer")
T0 = datetime(2026, 10, 1, 9, 0, 0)


@pytest.fixture
def db() -> Iterator[Session]:
    engine = create_engine("sqlite://")
    Base.metadata.create_all(
        engine,
        tables=[
            WikiConversation.__table__,
            WikiConversationMessage.__table__,
            WikiConversationEvent.__table__,
            WikiConversationGovernanceConfig.__table__,
            WikiToolAuditLog.__table__,
        ],
    )
    with Session(engine) as session:
        yield session
    engine.dispose()


def _conversation(db: Session, **values: object) -> WikiConversation:
    conversation = WikiConversation(
        id=uuid4(),
        title=values.pop("title", "Titolo"),
        created_by=values.pop("created_by", "alice"),
        status=values.pop("status", "open"),
        priority=values.pop("priority", "medium"),
        created_at=values.pop("created_at", T0),
        updated_at=values.pop("updated_at", T0),
        **values,
    )
    db.add(conversation)
    db.commit()
    return conversation


def _events(db: Session, conversation_id: object, event_type: str) -> list[WikiConversationEvent]:
    return list(
        db.scalars(
            select(WikiConversationEvent).where(
                WikiConversationEvent.conversation_id == conversation_id,
                WikiConversationEvent.event_type == event_type,
            )
        ).all()
    )


@pytest.mark.parametrize("raw", [None, ""])
def test_t605_load_json_list_empty_input(raw: str | None) -> None:
    assert svc._load_json_list(raw) == []


@pytest.mark.parametrize(
    ("question", "expected_title"),
    [
        ("  Come   funziona\n il  ruolo? ", "Come funziona il ruolo?"),
        ("   ", "Nuova conversazione Wiki"),
        ("x" * 130, "x" * 120),
    ],
)
def test_t605_get_or_create_new_conversation(
    db: Session, question: str, expected_title: str
) -> None:
    conversation = svc.get_or_create_wiki_conversation(
        db,
        current_user=ALICE,
        question=question,
        context_article=None,
        conversation_id=None,
    )

    assert (
        conversation.title,
        conversation.created_by,
        conversation.status,
        conversation.priority,
        conversation.context_article,
    ) == (expected_title, "alice", "open", "medium", None)
    created = _events(db, conversation.id, "created")
    assert [(e.actor_username, e.to_status) for e in created] == [("alice", "open")]
    assert json.loads(created[0].payload_json) == {"priority": "medium", "context_article": ""}


def test_t605_get_or_create_new_conversation_with_context(db: Session) -> None:
    conversation = svc.get_or_create_wiki_conversation(
        db,
        current_user=ALICE,
        question="q",
        context_article="art.md",
        conversation_id=None,
    )

    assert conversation.context_article == "art.md"
    created = _events(db, conversation.id, "created")
    assert json.loads(created[0].payload_json) == {
        "priority": "medium",
        "context_article": "art.md",
    }


def test_t605_persist_turn_open_conversation_and_read_messages(db: Session) -> None:
    conversation = _conversation(db, status="open")

    result = svc.persist_wiki_conversation_turn(
        db,
        conversation=conversation,
        question="domanda",
        response=WikiChatResponse(answer="risposta", sources=[], found=False, mode="logic"),
    )

    assert result.conversation_id == conversation.id
    assert conversation.status == "open"
    assert _events(db, conversation.id, "status_changed") == []
    appended = _events(db, conversation.id, "message_appended")
    assert json.loads(appended[0].payload_json) == {"mode": "logic", "found": False}

    read = svc.get_wiki_conversation(db, conversation_id=conversation.id, current_user=ALICE)

    by_role = {message.role: message for message in read.messages}
    assert set(by_role) == {"user", "assistant"}
    user, assistant = by_role["user"], by_role["assistant"]
    assert (user.id, user.content, user.found, user.mode, user.sources) == (
        result.user_message_id,
        "domanda",
        None,
        None,
        [],
    )
    assert (assistant.id, assistant.content, assistant.found, assistant.mode) == (
        result.assistant_message_id,
        "risposta",
        False,
        "logic",
    )
    assert (assistant.sources, assistant.evidences, assistant.tool_calls) == ([], [], [])


def test_t605_list_non_admin_ignores_created_by_filter(db: Session) -> None:
    own = _conversation(db, created_by="alice")
    _conversation(db, created_by="bob")

    items = svc.list_wiki_conversations(db, current_user=ALICE, created_by="bob")

    assert [item.id for item in items] == [own.id]


def test_t605_list_admin_without_filters_returns_all(db: Session) -> None:
    first = _conversation(db, created_by="alice")
    second = _conversation(db, created_by="bob")

    items = svc.list_wiki_conversations(db, current_user=ADMIN)

    assert {item.id for item in items} == {first.id, second.id}


def test_t605_list_search_matches_title_context_and_message(db: Session) -> None:
    by_title = _conversation(db, title="Canone irriguo")
    by_context = _conversation(db, title="Altro", context_article="guida-irriguo.md")
    by_message = _conversation(db, title="Terzo")
    _conversation(db, title="Nessuna corrispondenza")
    db.add(
        WikiConversationMessage(
            id=uuid4(),
            conversation_id=by_message.id,
            role="user",
            content="parlo del servizio IRRIGUO",
        )
    )
    db.commit()

    items = svc.list_wiki_conversations(db, current_user=ADMIN, search="  irriguo  ")

    assert {item.id for item in items} == {by_title.id, by_context.id, by_message.id}
    counts = {item.id: item.message_count for item in items}
    assert counts == {by_title.id: 0, by_context.id: 0, by_message.id: 1}


@pytest.mark.parametrize(
    ("needs_review", "expected"),
    [(True, {"flagged"}), (False, {"plain"}), (None, {"flagged", "plain"})],
)
def test_t605_list_needs_review_filter(
    db: Session, needs_review: bool | None, expected: set[str]
) -> None:
    _conversation(db, title="flagged", review_reason="manual_flag")
    _conversation(db, title="plain")

    items = svc.list_wiki_conversations(db, current_user=ADMIN, needs_review=needs_review)

    assert {item.title for item in items} == expected


def test_t605_list_review_reason_filter(db: Session) -> None:
    flagged = _conversation(db, title="flagged", review_reason="manual_flag")
    _conversation(db, title="plain")

    items = svc.list_wiki_conversations(db, current_user=ADMIN, review_reason="manual_flag")

    assert [(item.id, item.review_reason) for item in items] == [(flagged.id, "manual_flag")]


def test_t605_summary_for_admin_counts_all_conversations(db: Session) -> None:
    _conversation(db, created_by="alice", assigned_to="ops", priority="high")
    _conversation(db, created_by="bob", status="resolved")

    summary = svc.summarize_wiki_conversations(db, current_user=ADMIN)

    assert summary.total == 2
    assert (summary.open_count, summary.resolved_count, summary.high_priority_count) == (1, 1, 1)
    assert sorted((item.key, item.count) for item in summary.backlog_by_owner) == [
        ("ops", 1),
        ("unassigned", 1),
    ]


def test_t605_update_assignment_records_events(db: Session) -> None:
    conversation = _conversation(db, created_by="alice")

    assigned = svc.update_wiki_conversation(
        db,
        conversation_id=conversation.id,
        current_user=ADMIN,
        payload=WikiConversationUpdate(assigned_to="ops"),
    )
    assert (assigned.assigned_to, assigned.status) == ("ops", "open")

    unassigned = svc.update_wiki_conversation(
        db,
        conversation_id=conversation.id,
        current_user=ALICE,
        payload=WikiConversationUpdate(assigned_to=None),
    )
    assert unassigned.assigned_to is None

    events = sorted(
        _events(db, conversation.id, "assignment_changed"),
        key=lambda event: json.loads(event.payload_json)["from"],
    )
    assert [
        (event.actor_username, event.to_status, json.loads(event.payload_json)) for event in events
    ] == [
        ("admin", "open", {"from": "", "to": "ops"}),
        ("alice", "open", {"from": "ops", "to": ""}),
    ]


def test_t605_flag_open_conversation_moves_to_in_review(db: Session) -> None:
    conversation = _conversation(db, status="open")

    flagged = svc.flag_wiki_conversation(
        db,
        conversation_id=conversation.id,
        current_user=ADMIN,
        payload=WikiConversationFlagUpdate(),
    )

    assert (flagged.status, flagged.review_reason) == ("in_review", "manual_flag")
    events = _events(db, conversation.id, "flagged")
    assert [(e.actor_username, e.from_status, e.to_status) for e in events] == [
        ("admin", "open", "in_review")
    ]
    assert json.loads(events[0].payload_json) == {"review_reason": "manual_flag"}
