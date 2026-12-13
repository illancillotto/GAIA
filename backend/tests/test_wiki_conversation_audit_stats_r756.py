from collections.abc import Iterator
from datetime import datetime, timedelta
from uuid import UUID, uuid4

import pytest
from sqlalchemy import create_engine, insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.database import Base
from app.modules.wiki.models import WikiToolAuditLog
from app.modules.wiki.services.conversations import _build_conversation_audit_stats

T0 = datetime(2026, 10, 25, 8, 0, 0)
CONV_A = UUID("00000000-0000-0000-0000-0000000000a1")
CONV_B = UUID("00000000-0000-0000-0000-0000000000b1")
CONV_C = UUID("00000000-0000-0000-0000-0000000000c1")


@pytest.fixture
def audit_db() -> Iterator[Session]:
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine, tables=[WikiToolAuditLog.__table__])
    with Session(engine) as session:
        yield session
    engine.dispose()


def _log(minutes: int, conversation_id: UUID, **values: object) -> WikiToolAuditLog:
    return WikiToolAuditLog(
        id=uuid4(),
        username="r756",
        role="admin",
        question_hash="hash",
        question_preview="preview",
        created_at=T0 + timedelta(minutes=minutes),
        conversation_id=conversation_id,
        intent=values.pop("intent", ""),
        mode=values.pop("mode", "docs_only"),
        tool_name=values.pop("tool_name", "search"),
        success=values.pop("success", 1),
        found=values.pop("found", 1),
        latency_ms=values.pop("latency_ms", 0),
        **values,
    )


# (minutes, conversation, found): rows are read newest first and interleaved.
STREAK_ROWS = [
    (90, CONV_B, 1),
    (80, CONV_C, 0),
    (70, CONV_A, 0),
    (60, CONV_C, 0),
    (50, CONV_A, 0),
    (40, CONV_B, 0),
    (30, CONV_A, 1),
    (20, CONV_C, 0),
    (15, CONV_B, 0),
    (10, CONV_A, 0),
]


def test_r756_no_match_streak_counts_only_the_newest_misses(audit_db: Session) -> None:
    audit_db.add_all(
        [
            _log(minutes, conversation_id, found=found)
            for minutes, conversation_id, found in STREAK_ROWS
        ]
    )
    audit_db.commit()

    stats = _build_conversation_audit_stats(audit_db)

    assert list(stats.no_match_count.items()) == [(CONV_C, 3), (CONV_A, 3), (CONV_B, 2)]
    # C misses on every row; A misses twice before the match at minute 30;
    # B starts with a match, so its older misses never open a streak.
    assert list(stats.consecutive_no_match_count.items()) == [(CONV_C, 3), (CONV_A, 2)]
    assert list(stats.last_mode.items()) == [
        (CONV_B, "docs_only"),
        (CONV_C, "docs_only"),
        (CONV_A, "docs_only"),
    ]


def test_r756_streak_closes_on_the_first_match_even_if_misses_follow(audit_db: Session) -> None:
    audit_db.add_all(
        [
            _log(5, CONV_A, found=0),
            _log(4, CONV_A, found=1),
            _log(3, CONV_A, found=0),
            _log(2, CONV_A, found=0),
            _log(1, CONV_A, found=0),
        ]
    )
    audit_db.commit()

    stats = _build_conversation_audit_stats(audit_db)

    assert stats.no_match_count == {CONV_A: 4}
    assert stats.consecutive_no_match_count == {CONV_A: 1}


@pytest.mark.parametrize(
    ("field", "values", "expected"),
    [
        (
            "module_key",
            [(30, CONV_A, ""), (20, CONV_B, "ruolo"), (10, CONV_A, "catasto")],
            [(CONV_B, "ruolo"), (CONV_A, "catasto")],
        ),
        (
            "intent",
            [(30, CONV_A, ""), (20, CONV_B, "explain"), (10, CONV_A, "lookup")],
            [(CONV_B, "explain"), (CONV_A, "lookup")],
        ),
        (
            "tool_name",
            [(30, CONV_A, "beta"), (20, CONV_B, "zeta"), (10, CONV_A, "alpha")],
            [(CONV_A, "alpha"), (CONV_B, "zeta")],
        ),
    ],
)
def test_r756_top_keys_follow_first_counted_row_order(
    audit_db: Session,
    field: str,
    values: list[tuple[int, UUID, str]],
    expected: list[tuple[UUID, str]],
) -> None:
    audit_db.add_all(
        [
            _log(minutes, conversation_id, **{field: value})
            for minutes, conversation_id, value in values
        ]
    )
    audit_db.commit()

    stats = _build_conversation_audit_stats(audit_db)
    result_field = {
        "module_key": "top_module",
        "intent": "top_intent",
        "tool_name": "top_tool_name",
    }[field]

    assert list(getattr(stats, result_field).items()) == expected


def test_r756_latency_column_is_not_nullable(audit_db: Session) -> None:
    assert WikiToolAuditLog.__table__.c.latency_ms.nullable is False

    row = _log(1, CONV_A)
    with pytest.raises(IntegrityError):
        audit_db.execute(
            insert(WikiToolAuditLog.__table__).values(
                id=row.id,
                username=row.username,
                role=row.role,
                question_hash=row.question_hash,
                question_preview=row.question_preview,
                created_at=row.created_at,
                conversation_id=row.conversation_id,
                intent=row.intent,
                mode=row.mode,
                tool_name=row.tool_name,
                success=row.success,
                found=row.found,
                latency_ms=None,
            )
        )
