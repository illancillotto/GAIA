"""Characterization of ``list_wiki_conversations`` (slice R903).

Real in-memory SQLite session, no network, no LLM. Pins visibility per role/owner,
SQL filters, post-filters on derived review fields, ordering, limit and message counts.
"""

from collections.abc import Iterator
from datetime import datetime, timedelta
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
from app.modules.wiki.services import conversations as svc

ADMIN = SimpleNamespace(username="admin", role="admin")
SUPER = SimpleNamespace(username="root", role="super_admin")
ALICE = SimpleNamespace(username="alice", role="viewer")
BOB = SimpleNamespace(username="bob", role="operator")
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


# title, created_by, context_article, status, assigned_to, priority, review_reason, minutes, messages
ROWS = [
    ("a1", "alice", "ruolo.md", "open", "ops", "high", None, 1, ["canone"]),
    ("a2", "alice", "catasto.md", "in_review", None, "medium", "manual_flag", 2, []),
    ("a3", "alice", None, "resolved", "ops", "low", "manual_flag", 3, ["x", "y", "z"]),
    ("b1", "bob", "ruolo.md", "waiting_user", "ops", "medium", None, 4, ["Canone irriguo"]),
    ("b2", "bob", None, "open", None, "low", None, 5, []),
]


def _seed(db: Session) -> None:
    for title, owner, context, status, assigned, priority, reason, minutes, messages in ROWS:
        conversation = WikiConversation(
            id=uuid4(),
            title=title,
            created_by=owner,
            context_article=context,
            status=status,
            assigned_to=assigned,
            priority=priority,
            review_reason=reason,
            created_at=T0,
            updated_at=T0 + timedelta(minutes=minutes),
        )
        db.add(conversation)
        for index, content in enumerate(messages):
            db.add(
                WikiConversationMessage(
                    id=uuid4(),
                    conversation_id=conversation.id,
                    role="user",
                    content=content,
                    created_at=T0 + timedelta(seconds=index),
                )
            )
    db.commit()


@pytest.mark.parametrize(
    ("user", "kwargs", "expected"),
    [
        (ADMIN, {}, ["a2", "a1", "b1", "b2", "a3"]),
        (SUPER, {}, ["a2", "a1", "b1", "b2", "a3"]),
        (ALICE, {}, ["a2", "a1", "a3"]),
        (BOB, {}, ["b1", "b2"]),
        (ALICE, {"created_by": "bob"}, ["a2", "a1", "a3"]),
        (ADMIN, {"created_by": "bob"}, ["b1", "b2"]),
        (ADMIN, {"created_by": ""}, ["a2", "a1", "b1", "b2", "a3"]),
        (ADMIN, {"context_article": "ruolo.md"}, ["a1", "b1"]),
        (ADMIN, {"status": "open"}, ["a1", "b2"]),
        (ADMIN, {"assigned_to": "ops"}, ["a1", "b1", "a3"]),
        (ADMIN, {"priority": "low"}, ["b2", "a3"]),
        (ADMIN, {"review_reason": "manual_flag"}, ["a2"]),
        (ADMIN, {"needs_review": True}, ["a2"]),
        (ADMIN, {"needs_review": False}, ["a1", "b1", "b2", "a3"]),
        (ADMIN, {"needs_review": False, "review_reason": "manual_flag"}, []),
        (ADMIN, {"search": " canone "}, ["a1", "b1"]),
        (ADMIN, {"search": "CATASTO"}, ["a2"]),
        (ADMIN, {"search": "b2"}, ["b2"]),
        (BOB, {"search": "canone"}, ["b1"]),
        (ADMIN, {"status": "open", "assigned_to": "ops", "priority": "high"}, ["a1"]),
        (ADMIN, {"limit": 2}, ["b1", "b2"]),
        (ADMIN, {"limit": 3, "created_by": "alice"}, ["a2", "a1", "a3"]),
    ],
)
def test_r903_list_filters_visibility_and_order(
    db: Session, user: SimpleNamespace, kwargs: dict[str, object], expected: list[str]
) -> None:
    _seed(db)

    items = svc.list_wiki_conversations(db, current_user=user, **kwargs)

    assert [item.title for item in items] == expected


def test_r903_list_summary_fields(db: Session) -> None:
    _seed(db)

    items = svc.list_wiki_conversations(db, current_user=ADMIN)

    assert [
        (item.title, item.message_count, item.needs_review, item.review_reason, item.review_score)
        for item in items
    ] == [
        ("a2", 0, True, "manual_flag", 290),
        ("a1", 1, False, None, 0),
        ("b1", 1, False, None, 0),
        ("b2", 0, False, None, 0),
        ("a3", 3, False, None, 0),
    ]
