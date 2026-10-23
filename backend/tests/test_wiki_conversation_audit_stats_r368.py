from collections.abc import Iterator
from datetime import datetime, timedelta
from uuid import UUID, uuid4

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.core.database import Base
from app.modules.wiki.models import WikiToolAuditLog
from app.modules.wiki.services.conversations import _build_conversation_audit_stats

T0 = datetime(2026, 10, 7, 8, 0, 0)
CONV_A = UUID("00000000-0000-0000-0000-00000000000a")
CONV_B = UUID("00000000-0000-0000-0000-00000000000b")
CONV_C = UUID("00000000-0000-0000-0000-00000000000c")

STATS_FIELDS = [
    "last_mode",
    "top_tool_name",
    "top_module",
    "top_intent",
    "latest_entity_key",
    "latest_context_article",
    "denied_count",
    "fallback_count",
    "no_match_count",
    "avg_latency_ms",
    "consecutive_no_match_count",
]


@pytest.fixture
def audit_db() -> Iterator[Session]:
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine, tables=[WikiToolAuditLog.__table__])
    with Session(engine) as session:
        yield session
    engine.dispose()


def _log(minutes: int, conversation_id: UUID | None, **values: object) -> WikiToolAuditLog:
    return WikiToolAuditLog(
        id=uuid4(),
        username="r368",
        role="admin",
        question_hash="hash",
        question_preview="preview",
        created_at=T0 + timedelta(minutes=minutes),
        conversation_id=conversation_id,
        intent=values.pop("intent", "lookup"),
        mode=values.pop("mode", "docs_only"),
        tool_name=values.pop("tool_name", "search"),
        success=values.pop("success", 1),
        found=values.pop("found", 1),
        latency_ms=values.pop("latency_ms", 0),
        **values,
    )


def _as_items(stats: object) -> dict[str, list[tuple[object, object]]]:
    return {name: list(getattr(stats, name).items()) for name in STATS_FIELDS}


def test_r368_empty_audit_log_yields_empty_maps(audit_db: Session) -> None:
    stats = _build_conversation_audit_stats(audit_db)

    assert _as_items(stats) == {name: [] for name in STATS_FIELDS}


def test_r368_audit_stats_aggregates_per_conversation_in_latest_first_order(
    audit_db: Session,
) -> None:
    audit_db.add_all(
        [
            # Conversation A: newest row is minute 50, so A is first in every map.
            _log(
                50,
                CONV_A,
                mode="live",
                tool_name="beta",
                module_key="",
                intent="",
                found=0,
                latency_ms=1,
            ),
            _log(
                40,
                CONV_A,
                mode="docs_only",
                tool_name="alpha",
                module_key="catasto",
                intent="lookup",
                entity_key="ent-new",
                found=0,
                success=0,
                fallback_reason="timeout",
                latency_ms=2,
            ),
            _log(
                30,
                CONV_A,
                tool_name="beta",
                module_key="ruolo",
                intent="explain",
                entity_key="ent-old",
                context_article="art-new",
                latency_ms=2,
            ),
            _log(
                20,
                CONV_A,
                tool_name="alpha",
                module_key="ruolo",
                intent="explain",
                context_article="art-old",
                found=0,
                latency_ms=3,
            ),
            # Row without conversation: excluded by the query.
            _log(
                45,
                None,
                mode="ignored",
                tool_name="ignored",
                module_key="ignored",
                intent="ignored",
                entity_key="ignored",
                success=0,
                found=0,
                latency_ms=999,
            ),
            # Conversation B: latest row found, so the no-match streak never starts.
            _log(35, CONV_B, mode="hybrid", tool_name="zeta", found=1, latency_ms=2),
            _log(
                25,
                CONV_B,
                mode="logic",
                tool_name="zeta",
                found=0,
                latency_ms=3,
                fallback_reason="",
            ),
            # Conversation C: a single row, all-zero latency.
            _log(
                10,
                CONV_C,
                mode="logic",
                tool_name="solo",
                module_key="network",
                intent="status",
                found=0,
                latency_ms=0,
            ),
        ]
    )
    audit_db.commit()

    stats = _build_conversation_audit_stats(audit_db)

    assert _as_items(stats) == {
        "last_mode": [(CONV_A, "live"), (CONV_B, "hybrid"), (CONV_C, "logic")],
        # A: alpha=2, beta=2 -> tie broken alphabetically; empty module/intent ignored.
        "top_tool_name": [(CONV_A, "alpha"), (CONV_B, "zeta"), (CONV_C, "solo")],
        "top_module": [(CONV_A, "ruolo"), (CONV_C, "network")],
        "top_intent": [(CONV_A, "explain"), (CONV_B, "lookup"), (CONV_C, "status")],
        "latest_entity_key": [(CONV_A, "ent-new")],
        "latest_context_article": [(CONV_A, "art-new")],
        "denied_count": [(CONV_A, 1)],
        "fallback_count": [(CONV_A, 1)],
        "no_match_count": [(CONV_A, 3), (CONV_B, 1), (CONV_C, 1)],
        # A: 8/4=2.0; B: 5/2=2.5 -> 2 (half to even); C: 0/1=0.
        "avg_latency_ms": [(CONV_A, 2), (CONV_B, 2), (CONV_C, 0)],
        # A: the two newest rows miss, the third matches and closes the streak.
        "consecutive_no_match_count": [(CONV_A, 2), (CONV_C, 1)],
    }
    assert all(type(value) is int for value in stats.avg_latency_ms.values())


def test_r368_average_latency_rounds_half_to_even_upwards(audit_db: Session) -> None:
    audit_db.add_all(
        [
            _log(4, CONV_A, latency_ms=3),
            _log(3, CONV_A, latency_ms=4),
            _log(2, CONV_B, latency_ms=1),
            _log(1, CONV_B, latency_ms=1),
            _log(0, CONV_B, latency_ms=2),
        ]
    )
    audit_db.commit()

    stats = _build_conversation_audit_stats(audit_db)

    # A: 7/2=3.5 -> 4; B: 4/3=1.33 -> 1.
    assert list(stats.avg_latency_ms.items()) == [(CONV_A, 4), (CONV_B, 1)]
    assert stats.consecutive_no_match_count == {}
    assert stats.top_module == {}
    assert stats.top_intent == {CONV_A: "lookup", CONV_B: "lookup"}
