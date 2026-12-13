"""Characterization of the wiki conversation summary metrics (slice R751).

Real in-memory SQLite session, no network, no LLM, no API key.
"""

from collections.abc import Iterator
from datetime import datetime, timedelta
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


def _conversation(db: Session, minutes: int, **values: object) -> WikiConversation:
    conversation = WikiConversation(
        id=uuid4(),
        title="Titolo",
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


def _audit(db: Session, conversation: WikiConversation, **values: object) -> None:
    db.add(
        WikiToolAuditLog(
            id=uuid4(),
            username=conversation.created_by,
            role="viewer",
            question_hash="h",
            question_preview="p",
            intent="lookup",
            created_at=T0,
            conversation_id=conversation.id,
            **values,
        )
    )
    db.commit()


def _seed(db: Session) -> dict[str, WikiConversation]:
    db.add(
        WikiConversationGovernanceConfig(
            id=1,
            fallback_heavy_threshold=1,
            no_match_repeated_threshold=5,
            high_latency_ms_threshold=100000,
        )
    )
    db.commit()
    items = {
        "flagged": _conversation(
            db,
            50,
            priority="high",
            review_reason="manual_flag",
            last_reviewed_at=T0 + timedelta(hours=2),
        ),
        "fallback": _conversation(db, 40, created_by="bob", status="in_review", assigned_to="ops"),
        "waiting": _conversation(db, 30, created_by="carol", status="waiting_user", priority="low"),
        "resolved": _conversation(
            db,
            20,
            created_by="dave",
            status="resolved",
            last_reviewed_at=T0 + timedelta(hours=1),
            resolved_at=T0 + timedelta(hours=5),
        ),
        "quiet": _conversation(db, 10, created_by="erin", priority="low"),
    }
    _audit(
        db,
        items["flagged"],
        mode="hybrid",
        tool_name="search",
        success=0,
        fallback_reason="x",
        found=1,
    )
    _audit(
        db,
        items["fallback"],
        mode="logic",
        tool_name="lookup",
        success=1,
        fallback_reason="y",
        found=1,
    )
    _audit(db, items["waiting"], mode="logic", tool_name="lookup", success=1, found=1)
    return items


def _pairs(rows: list[object]) -> list[tuple[str, int]]:
    return [(row.key, row.count) for row in rows]


def test_r751_summary_metrics_for_admin(db: Session) -> None:
    items = _seed(db)

    summary = svc.summarize_wiki_conversations(db, current_user=ADMIN)

    assert summary.total == 5
    assert (
        summary.open_count,
        summary.in_review_count,
        summary.waiting_user_count,
        summary.resolved_count,
    ) == (
        2,
        1,
        1,
        1,
    )
    assert (
        summary.needs_review_count,
        summary.high_priority_count,
        summary.unassigned_review_count,
    ) == (2, 1, 1)
    assert (summary.open_denied_count, summary.open_fallback_count) == (1, 1)
    assert (summary.avg_time_to_review_hours, summary.avg_time_to_resolve_hours) == (1.5, 5.0)
    assert (summary.top_mode, summary.top_tool) == ("logic", "lookup")
    assert _pairs(summary.top_review_reasons) == [("fallback_heavy", 1), ("manual_flag", 1)]
    assert _pairs(summary.backlog_by_status) == [
        ("open", 2),
        ("in_review", 1),
        ("resolved", 1),
        ("waiting_user", 1),
    ]
    assert _pairs(summary.backlog_by_priority) == [("low", 2), ("medium", 2), ("high", 1)]
    assert _pairs(summary.backlog_by_owner) == [("unassigned", 4), ("ops", 1)]
    assert _pairs(summary.aging_buckets) == [("gt_7d", 5)]
    assert [
        (item.id, item.review_reason, item.review_score) for item in summary.items_needing_review
    ] == [
        (items["flagged"].id, "manual_flag", 405),
        (items["fallback"].id, "fallback_heavy", 265),
    ]


def test_r751_summary_metrics_empty(db: Session) -> None:
    summary = svc.summarize_wiki_conversations(db, current_user=ALICE)

    assert summary.total == 0
    assert (
        summary.open_count,
        summary.in_review_count,
        summary.waiting_user_count,
        summary.resolved_count,
    ) == (
        0,
        0,
        0,
        0,
    )
    assert (summary.high_priority_count, summary.needs_review_count) == (0, 0)
    assert (summary.avg_time_to_review_hours, summary.avg_time_to_resolve_hours) == (0, 0)
    assert (summary.top_mode, summary.top_tool) == (None, None)
    assert summary.backlog_by_status == []
    assert db.get(WikiConversationGovernanceConfig, 1) is not None


def test_r751_persisted_governance_config_drives_every_reader(db: Session) -> None:
    items = _seed(db)
    target = items["fallback"]

    listed = svc.list_wiki_conversations(db, current_user=ADMIN, needs_review=True)
    detail = svc.get_wiki_conversation(db, conversation_id=target.id, current_user=ADMIN)
    svc.sync_conversation_review_state(db, conversation=target)

    assert [item.id for item in listed] == [items["flagged"].id, target.id]
    assert detail is not None
    assert (detail.needs_review, detail.review_reason) == (True, "fallback_heavy")
    assert target.review_reason == "fallback_heavy"
    assert db.scalars(select(WikiConversationGovernanceConfig)).one().fallback_heavy_threshold == 1
