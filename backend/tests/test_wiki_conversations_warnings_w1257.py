"""Characterization for slice W1257 (wiki conversations, Warning reduction).

Real in-memory SQLite session, no network, no LLM. Pins the three deduplicated
decisions: optional audit keys counted only when non-empty, summary counters
fed only by non-empty keys (insertion order kept for ties), and the optional
equality filters of ``list_wiki_conversations`` applied only when truthy, in
the original order.
"""

from collections.abc import Iterator
from datetime import datetime, timedelta
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session

from app.core.database import Base
from app.modules.wiki.models import (
    WikiConversation,
    WikiConversationEvent,
    WikiConversationGovernanceConfig,
    WikiConversationMessage,
    WikiToolAuditLog,
)
from app.modules.wiki.services import conversations as svc

ADMIN = SimpleNamespace(username="admin", role="admin")
ALICE = SimpleNamespace(username="alice", role="viewer")
T0 = datetime(2026, 11, 10, 8, 0, 0)
CONV_A = UUID("00000000-0000-0000-0000-0000000012a1")
CONV_B = UUID("00000000-0000-0000-0000-0000000012b1")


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


def _log(minutes: int, conversation_id: UUID, **values: object) -> WikiToolAuditLog:
    defaults: dict[str, object] = {
        "intent": "lookup",
        "mode": "docs_only",
        "tool_name": "search",
    }
    defaults.update(values)
    return WikiToolAuditLog(
        id=uuid4(),
        username="w1257",
        role="admin",
        question_hash="hash",
        question_preview="preview",
        created_at=T0 + timedelta(minutes=minutes),
        conversation_id=conversation_id,
        success=1,
        found=1,
        latency_ms=10,
        **defaults,
    )


def test_w1257_optional_audit_keys_are_counted_only_when_non_empty(db: Session) -> None:
    # Newest first: B is seen before A, so maps keep that first-claim order.
    db.add_all(
        [
            _log(90, CONV_B, module_key="catasto", intent=""),
            _log(80, CONV_A, module_key=None, intent="lookup"),
            _log(70, CONV_A, module_key="", intent="lookup"),
            _log(60, CONV_A, module_key="ruolo", intent="count"),
            _log(50, CONV_B, module_key="ruolo", intent=""),
            _log(40, CONV_B, module_key="ruolo", intent=""),
        ]
    )
    db.commit()

    stats = svc._build_conversation_audit_stats(db)

    assert list(stats.top_module.items()) == [(CONV_B, "ruolo"), (CONV_A, "ruolo")]
    assert list(stats.top_intent.items()) == [(CONV_A, "lookup")]
    assert list(stats.top_tool_name.items()) == [(CONV_B, "search"), (CONV_A, "search")]


@pytest.mark.parametrize(
    ("module_key", "intent", "expected_module", "expected_intent"),
    [
        (None, "", {}, {}),
        ("", "", {}, {}),
        ("ruolo", "", {CONV_A: "ruolo"}, {}),
        (None, "count", {}, {CONV_A: "count"}),
        ("catasto", "lookup", {CONV_A: "catasto"}, {CONV_A: "lookup"}),
    ],
)
def test_w1257_module_and_intent_are_counted_independently(
    db: Session,
    module_key: str | None,
    intent: str,
    expected_module: dict[UUID, str],
    expected_intent: dict[UUID, str],
) -> None:
    db.add(_log(10, CONV_A, module_key=module_key, intent=intent))
    db.commit()

    stats = svc._build_conversation_audit_stats(db)

    assert stats.top_module == expected_module
    assert stats.top_intent == expected_intent
    assert stats.last_mode == {CONV_A: "docs_only"}


def _conversation(db: Session, minutes: int, **values: object) -> WikiConversation:
    conversation = WikiConversation(
        id=uuid4(),
        title=values.pop("title", "Titolo"),
        created_by=values.pop("created_by", "alice"),
        status=values.pop("status", "open"),
        priority=values.pop("priority", "medium"),
        created_at=T0,
        updated_at=T0 + timedelta(minutes=minutes),
        **values,
    )
    db.add(conversation)
    db.commit()
    return conversation


def test_w1257_summary_counters_skip_empty_keys_and_keep_first_seen_ties(db: Session) -> None:
    newest = _conversation(db, 40, review_reason="manual_flag")
    second = _conversation(db, 30)
    third = _conversation(db, 20)
    _conversation(db, 10)
    db.add_all(
        [
            _log(5, newest.id, mode="logic", tool_name="lookup"),
            _log(5, second.id, mode="hybrid", tool_name=""),
            _log(5, third.id, mode="hybrid", tool_name="search"),
        ]
    )
    db.commit()

    summary = svc.summarize_wiki_conversations(db, current_user=ADMIN)

    # "hybrid" wins on count; tools tie at 1 and the first seen ("lookup") wins;
    # the empty tool name and the conversation without audit rows count nothing.
    assert (summary.top_mode, summary.top_tool) == ("hybrid", "lookup")
    assert [(item.key, item.count) for item in summary.top_review_reasons] == [("manual_flag", 1)]
    assert summary.total == 4


def test_w1257_summary_counters_empty_without_keys(db: Session) -> None:
    _conversation(db, 10)
    _conversation(db, 20)

    summary = svc.summarize_wiki_conversations(db, current_user=ADMIN)

    assert (summary.top_mode, summary.top_tool) == (None, None)
    assert summary.top_review_reasons == []
    assert summary.total == 2


def _capture_conversation_selects(db: Session) -> list[tuple[str, tuple[object, ...]]]:
    captured: list[tuple[str, tuple[object, ...]]] = []

    def _listener(conn, cursor, statement, parameters, context, executemany) -> None:
        if statement.lstrip().startswith("SELECT wiki_conversations."):
            captured.append((statement.split("FROM wiki_conversations", 1)[1], tuple(parameters)))

    event.listen(db.get_bind(), "before_cursor_execute", _listener)
    return captured


FILTER_COLUMNS = ("context_article", "status", "assigned_to", "priority", "review_reason")
ORDER_TAIL = " ORDER BY wiki_conversations.updated_at DESC\n LIMIT ? OFFSET ?"
SEARCH_CLAUSE = (
    "(lower(wiki_conversations.title) LIKE lower(?)"
    " OR lower(wiki_conversations.context_article) LIKE lower(?)"
    " OR wiki_conversations.id IN (SELECT wiki_conversation_messages.conversation_id \n"
    "FROM wiki_conversation_messages \n"
    "WHERE lower(wiki_conversation_messages.content) LIKE lower(?)))"
)


def _where(*clauses: str) -> str:
    if not clauses:
        return ORDER_TAIL
    return " \nWHERE " + " AND ".join(clauses) + ORDER_TAIL


def _eq(column: str) -> str:
    return f"wiki_conversations.{column} = ?"


@pytest.mark.parametrize(
    ("user", "kwargs", "expected_sql", "expected_params"),
    [
        (ADMIN, {}, _where(), (30, 0)),
        (ADMIN, {name: "" for name in FILTER_COLUMNS}, _where(), (30, 0)),
        (ADMIN, {name: None for name in FILTER_COLUMNS}, _where(), (30, 0)),
        (
            ADMIN,
            {
                "review_reason": "manual_flag",
                "priority": "high",
                "assigned_to": "ops",
                "status": "open",
                "context_article": "ruolo.md",
            },
            _where(*(_eq(name) for name in FILTER_COLUMNS)),
            ("ruolo.md", "open", "ops", "high", "manual_flag", 30, 0),
        ),
        (
            ADMIN,
            {"status": "open", "priority": "low", "created_by": "bob"},
            _where(_eq("created_by"), _eq("status"), _eq("priority")),
            ("bob", "open", "low", 30, 0),
        ),
        (
            ALICE,
            {"assigned_to": "ops", "review_reason": "", "limit": 5},
            _where(_eq("created_by"), _eq("assigned_to")),
            ("alice", "ops", 5, 0),
        ),
        (
            ADMIN,
            {"review_reason": "fallback_heavy", "context_article": "catasto.md", "search": " c "},
            _where(_eq("context_article"), _eq("review_reason"), SEARCH_CLAUSE),
            ("catasto.md", "fallback_heavy", "%c%", "%c%", "%c%", 30, 0),
        ),
    ],
)
def test_w1257_list_optional_filters_sql_order_and_params(
    db: Session,
    user: SimpleNamespace,
    kwargs: dict[str, object],
    expected_sql: str,
    expected_params: tuple[object, ...],
) -> None:
    captured = _capture_conversation_selects(db)

    assert svc.list_wiki_conversations(db, current_user=user, **kwargs) == []

    assert captured == [(expected_sql, expected_params)]


def test_w1257_list_filters_still_select_matching_rows(db: Session) -> None:
    _conversation(db, 10, title="x1", context_article="ruolo.md", status="open", priority="high")
    _conversation(db, 20, title="x2", context_article="ruolo.md", status="resolved")
    _conversation(db, 30, title="x3", context_article="catasto.md", status="open")

    items = svc.list_wiki_conversations(
        db, current_user=ADMIN, context_article="ruolo.md", status="open", priority=""
    )

    assert [item.title for item in items] == ["x1"]
