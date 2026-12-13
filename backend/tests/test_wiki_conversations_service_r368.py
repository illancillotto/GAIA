"""Coverage characterization for the wiki conversation service (slice R368).

Real in-memory SQLite session, no network, no LLM, no API key.
"""

from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from uuid import uuid4

import pytest
from sqlalchemy import create_engine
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
BOB = SimpleNamespace(username="bob", role="viewer")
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


def _empty_audit_stats() -> svc._ConversationAuditStats:
    return svc._ConversationAuditStats(*({} for _ in range(11)))


def test_r368_json_and_time_helpers() -> None:
    assert svc._dump_json(None) is None
    assert svc._load_json_list("{not json") == []
    assert svc._load_json_list('{"a": 1}') == []
    now = datetime(2026, 10, 10, 12, 0, tzinfo=UTC)
    assert svc._aging_bucket(now, datetime(2026, 10, 10, 1, 0)) == "lt_24h"
    assert svc._aging_bucket(now, datetime(2026, 10, 8, 12, 0, tzinfo=UTC)) == "1d_7d"
    assert svc._aging_bucket(now, datetime(2026, 9, 1, 12, 0)) == "gt_7d"
    assert svc._hours_between(None, now) is None
    assert svc._hours_between(now, None) is None
    assert svc._hours_between(datetime(2026, 10, 10, 9, 0), now) == 3
    assert svc._hours_between(now, datetime(2026, 10, 10, 6, 0)) == 0


def test_r368_event_stats_count_reopen_and_latest_owner_change(db: Session) -> None:
    conversation = _conversation(db)
    for minutes, event_type, from_status, to_status in [
        (1, "assignment_changed", None, "open"),
        (2, "status_changed", "resolved", "open"),
        (3, "status_changed", "open", "resolved"),
        (4, "status_changed", "resolved", "open"),
        (5, "assignment_changed", None, "open"),
    ]:
        db.add(
            WikiConversationEvent(
                id=uuid4(),
                conversation_id=conversation.id,
                event_type=event_type,
                from_status=from_status,
                to_status=to_status,
                created_at=T0 + timedelta(minutes=minutes),
            )
        )
    db.commit()

    stats = svc._build_conversation_event_stats(db)

    assert stats.last_event_type == {conversation.id: "assignment_changed"}
    assert stats.last_owner_change_at == {conversation.id: T0 + timedelta(minutes=5)}
    assert stats.reopen_count == {conversation.id: 2}


def test_r368_review_wrappers_without_config_use_defaults() -> None:
    conversation = WikiConversation(
        id=uuid4(), review_reason="manual_flag", priority=None, status=None
    )
    stats = _empty_audit_stats()

    assert svc._derive_review_reason(conversation, stats) == "manual_flag"
    assert svc._needs_review(conversation, stats) is True
    assert svc._review_score(conversation, stats) == svc._review_score_with_config(
        conversation, stats, review_config=None
    )


@pytest.mark.parametrize(
    ("payload_json", "expected"),
    [(None, None), ("{broken", None), ("[1, 2]", None), ('{"k": "v"}', {"k": "v"})],
)
def test_r368_serialize_event_payload(payload_json: str | None, expected: object) -> None:
    event = WikiConversationEvent(
        id=uuid4(),
        conversation_id=uuid4(),
        event_type="flagged",
        payload_json=payload_json,
        created_at=T0,
    )

    assert svc._serialize_event(event).payload == expected


def test_r368_sync_review_state_keeps_manual_flag(db: Session) -> None:
    conversation = _conversation(db, review_reason="manual_flag")

    svc.sync_conversation_review_state(db, conversation=conversation)

    assert conversation.review_reason == "manual_flag"


def test_r368_get_or_create_existing_conversation(db: Session) -> None:
    conversation = _conversation(db, created_by="alice")

    with pytest.raises(ValueError, match="non trovata o non accessibile"):
        svc.get_or_create_wiki_conversation(
            db, current_user=ALICE, question="q", context_article=None, conversation_id=uuid4()
        )
    with pytest.raises(ValueError, match="non trovata o non accessibile"):
        svc.get_or_create_wiki_conversation(
            db,
            current_user=BOB,
            question="q",
            context_article=None,
            conversation_id=conversation.id,
        )

    same = svc.get_or_create_wiki_conversation(
        db,
        current_user=ALICE,
        question="q",
        context_article="art.md",
        conversation_id=conversation.id,
    )
    assert same is conversation
    assert conversation.context_article == "art.md"
    again = svc.get_or_create_wiki_conversation(
        db,
        current_user=ALICE,
        question="q",
        context_article="other.md",
        conversation_id=conversation.id,
    )
    assert again.context_article == "art.md"


def test_r368_persist_turn_reopens_resolved_conversation(db: Session) -> None:
    conversation = _conversation(db, status="resolved", resolved_by="admin", resolved_at=T0)

    svc.persist_wiki_conversation_turn(
        db,
        conversation=conversation,
        question="ancora?",
        response=WikiChatResponse(answer="si", sources=[], found=True),
    )

    assert (conversation.status, conversation.resolved_by, conversation.resolved_at) == (
        "open",
        None,
        None,
    )
    reopened = [
        event for event in db.query(WikiConversationEvent).all() if event.from_status == "resolved"
    ]
    assert [(event.event_type, event.to_status) for event in reopened] == [
        ("status_changed", "open")
    ]


def test_r368_get_missing_conversation_returns_none(db: Session) -> None:
    assert svc.get_wiki_conversation(db, conversation_id=uuid4(), current_user=ADMIN) is None


def test_r368_list_filters_for_admin(db: Session) -> None:
    match = _conversation(
        db,
        created_by="alice",
        context_article="a.md",
        status="in_review",
        assigned_to="ops",
        priority="high",
    )
    _conversation(db, created_by="alice", context_article="a.md", status="open")
    _conversation(db, created_by="bob", context_article="a.md", status="in_review")

    items = svc.list_wiki_conversations(
        db,
        current_user=ADMIN,
        created_by="alice",
        context_article="a.md",
        status="in_review",
        assigned_to="ops",
        priority="high",
    )

    assert [item.id for item in items] == [match.id]


def test_r368_summary_for_non_admin_counts_signals(db: Session) -> None:
    own = _conversation(
        db,
        created_by="alice",
        review_reason="manual_flag",
        last_reviewed_at=T0 + timedelta(hours=2),
        resolved_at=T0 + timedelta(hours=4),
    )
    _conversation(db, created_by="alice", title="Senza audit")
    _conversation(db, created_by="bob")
    db.add(
        WikiToolAuditLog(
            id=uuid4(),
            username="alice",
            role="viewer",
            question_hash="h",
            question_preview="p",
            intent="lookup",
            mode="hybrid",
            tool_name="search",
            conversation_id=own.id,
            created_at=T0,
        )
    )
    db.commit()

    summary = svc.summarize_wiki_conversations(db, current_user=ALICE)

    assert summary.total == 2
    assert (summary.top_mode, summary.top_tool) == ("hybrid", "search")
    assert [(item.key, item.count) for item in summary.top_review_reasons] == [("manual_flag", 1)]
    assert summary.avg_time_to_review_hours == 2
    assert summary.avg_time_to_resolve_hours == 4


def test_r368_update_permissions_and_status_transitions(db: Session) -> None:
    conversation = _conversation(db, created_by="alice")
    missing = svc.update_wiki_conversation(
        db, conversation_id=uuid4(), current_user=ADMIN, payload=WikiConversationUpdate()
    )
    assert missing is None

    with pytest.raises(PermissionError, match="Permessi insufficienti"):
        svc.update_wiki_conversation(
            db,
            conversation_id=conversation.id,
            current_user=BOB,
            payload=WikiConversationUpdate(status="resolved"),
        )

    resolved = svc.update_wiki_conversation(
        db,
        conversation_id=conversation.id,
        current_user=ADMIN,
        payload=WikiConversationUpdate(status="resolved"),
    )
    assert (resolved.status, resolved.resolved_by) == ("resolved", "admin")
    assert resolved.resolved_at is not None

    reopened = svc.update_wiki_conversation(
        db,
        conversation_id=conversation.id,
        current_user=ADMIN,
        payload=WikiConversationUpdate(status="waiting_user"),
    )
    assert (reopened.status, reopened.resolved_by, reopened.resolved_at) == (
        "waiting_user",
        None,
        None,
    )

    reprioritized = svc.update_wiki_conversation(
        db,
        conversation_id=conversation.id,
        current_user=ALICE,
        payload=WikiConversationUpdate(priority="high"),
    )
    assert (reprioritized.status, reprioritized.priority) == ("waiting_user", "high")


def test_r368_flag_guards_and_non_open_status(db: Session) -> None:
    conversation = _conversation(db, status="waiting_user")
    payload = WikiConversationFlagUpdate()

    assert (
        svc.flag_wiki_conversation(db, conversation_id=uuid4(), current_user=ADMIN, payload=payload)
        is None
    )
    with pytest.raises(PermissionError, match="Solo admin"):
        svc.flag_wiki_conversation(
            db, conversation_id=conversation.id, current_user=ALICE, payload=payload
        )

    flagged = svc.flag_wiki_conversation(
        db, conversation_id=conversation.id, current_user=ADMIN, payload=payload
    )

    assert (flagged.status, flagged.review_reason) == ("waiting_user", "manual_flag")
