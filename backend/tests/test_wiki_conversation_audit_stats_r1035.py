from collections.abc import Iterator
from datetime import datetime, timedelta
from uuid import UUID, uuid4

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.core.database import Base
from app.modules.wiki.models import WikiToolAuditLog
from app.modules.wiki.services.conversations import _build_conversation_audit_stats

T0 = datetime(2026, 10, 30, 8, 0, 0)
CONV_A = UUID("00000000-0000-0000-0000-0000000010a1")
CONV_B = UUID("00000000-0000-0000-0000-0000000010b1")
CONV_C = UUID("00000000-0000-0000-0000-0000000010c1")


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
        username="r1035",
        role="admin",
        question_hash="hash",
        question_preview="preview",
        created_at=T0 + timedelta(minutes=minutes),
        conversation_id=conversation_id,
        intent="lookup",
        mode="docs_only",
        tool_name="search",
        success=1,
        found=1,
        latency_ms=10,
        **values,
    )


# Rows are read newest first: the first non-empty value per conversation wins,
# None and "" never claim the slot, and the map keeps first-claim order.
LATEST_VALUE_ROWS = [
    (90, CONV_A, None),
    (80, CONV_B, ""),
    (70, CONV_C, "c-new"),
    (60, CONV_A, ""),
    (50, CONV_B, "b-new"),
    (40, CONV_A, "a-new"),
    (30, CONV_C, "c-old"),
    (20, CONV_B, "b-old"),
    (10, CONV_A, "a-old"),
]


@pytest.mark.parametrize(
    ("field", "result_field", "other_field"),
    [
        ("entity_key", "latest_entity_key", "latest_context_article"),
        ("context_article", "latest_context_article", "latest_entity_key"),
    ],
)
def test_r1035_latest_value_is_the_newest_non_empty_one(
    audit_db: Session,
    field: str,
    result_field: str,
    other_field: str,
) -> None:
    audit_db.add_all(
        [
            _log(minutes, conversation_id, **{field: value})
            for minutes, conversation_id, value in LATEST_VALUE_ROWS
        ]
    )
    audit_db.commit()

    stats = _build_conversation_audit_stats(audit_db)

    assert list(getattr(stats, result_field).items()) == [
        (CONV_C, "c-new"),
        (CONV_B, "b-new"),
        (CONV_A, "a-new"),
    ]
    assert getattr(stats, other_field) == {}
    assert list(stats.last_mode) == [CONV_A, CONV_B, CONV_C]


@pytest.mark.parametrize(
    ("values", "expected_entity", "expected_article"),
    [
        ([(None, None)], {}, {}),
        ([("", "")], {}, {}),
        ([("ent", None)], {CONV_A: "ent"}, {}),
        ([(None, "art")], {}, {CONV_A: "art"}),
        ([("ent-new", ""), ("", "art-old")], {CONV_A: "ent-new"}, {CONV_A: "art-old"}),
        (
            [("ent-new", "art-new"), ("ent-old", "art-old")],
            {CONV_A: "ent-new"},
            {CONV_A: "art-new"},
        ),
    ],
)
def test_r1035_entity_and_article_are_tracked_independently(
    audit_db: Session,
    values: list[tuple[str | None, str | None]],
    expected_entity: dict[UUID, str],
    expected_article: dict[UUID, str],
) -> None:
    audit_db.add_all(
        [
            _log(
                len(values) - index, CONV_A, entity_key=entity_key, context_article=context_article
            )
            for index, (entity_key, context_article) in enumerate(values)
        ]
    )
    audit_db.commit()

    stats = _build_conversation_audit_stats(audit_db)

    assert stats.latest_entity_key == expected_entity
    assert stats.latest_context_article == expected_article
    assert stats.avg_latency_ms == {CONV_A: 10}
    assert stats.no_match_count == {}
    assert stats.consecutive_no_match_count == {}
