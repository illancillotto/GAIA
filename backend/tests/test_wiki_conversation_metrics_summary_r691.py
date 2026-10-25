"""R691: characterization of the wiki conversation metrics summary payload."""

from collections.abc import Iterator
from dataclasses import asdict
from datetime import date, datetime, time, timedelta
from uuid import uuid4

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.core.database import Base
from app.core.datetime_compat import UTC
from app.modules.wiki.models import (
    WikiConversation,
    WikiConversationDailyMetric,
    WikiConversationEvent,
    WikiConversationGovernanceConfig,
)
from app.modules.wiki.services import conversation_metrics as metrics

SNAPSHOT_FIELDS = (
    "open_count",
    "in_review_count",
    "waiting_user_count",
    "resolved_count",
    "high_priority_count",
    "needs_review_count",
    "avg_time_to_review_hours",
    "avg_time_to_resolve_hours",
    "avg_open_to_review_hours",
    "avg_review_to_resolve_hours",
    "avg_waiting_user_hours",
)
SUMMED_FIELDS = (
    "created_count",
    "closed_count",
    "review_entered_count",
    "reassigned_count",
    "reopened_count",
)
PAYLOAD_KEYS = [
    "total_threads",
    "created_count",
    "closed_count",
    "open_count",
    "in_review_count",
    "waiting_user_count",
    "resolved_count",
    "high_priority_count",
    "needs_review_count",
    "review_entered_count",
    "reassigned_count",
    "reopened_count",
    "avg_time_to_review_hours",
    "avg_time_to_resolve_hours",
    "avg_open_to_review_hours",
    "avg_review_to_resolve_hours",
    "avg_waiting_user_hours",
    "data_complete_from",
    "last_backfill_at",
    "top_statuses",
    "top_priorities",
    "top_owners",
    "top_review_reasons",
    "top_event_types",
]
BACKFILL_AT = datetime(2026, 1, 2, 3, 4, 5)


@pytest.fixture
def summary_db(monkeypatch: pytest.MonkeyPatch) -> Iterator[tuple[Session, list[tuple]]]:
    engine = create_engine("sqlite://")
    Base.metadata.create_all(
        engine,
        tables=[
            WikiConversation.__table__,
            WikiConversationDailyMetric.__table__,
            WikiConversationEvent.__table__,
            WikiConversationGovernanceConfig.__table__,
        ],
    )
    refresh_calls: list[tuple] = []
    monkeypatch.setattr(
        metrics,
        "refresh_recent_wiki_conversation_daily_metrics",
        lambda db, *, days: refresh_calls.append((db, days)),
    )
    with Session(engine) as session:
        session.add(WikiConversationGovernanceConfig(id=1))
        session.commit()
        yield session, refresh_calls
    engine.dispose()


def _metric(day: date, dimension_type: str = "global", key: str | None = None, **values: int):
    return WikiConversationDailyMetric(
        id=uuid4(),
        metric_date=day,
        dimension_type=dimension_type,
        dimension_key=key,
        **{field: values.get(field, 0) for field in (*SNAPSHOT_FIELDS, *SUMMED_FIELDS)},
    )


def _global(day: date, base: int) -> WikiConversationDailyMetric:
    fields = (*SNAPSHOT_FIELDS, *SUMMED_FIELDS)
    return _metric(day, **{field: base + index for index, field in enumerate(fields)})


def _seed_full(db: Session, today: date) -> None:
    conversation_id = uuid4()
    db.add(WikiConversation(id=conversation_id, title="R691", created_by="r691"))
    db.add(WikiConversation(id=uuid4(), title="R691 bis", created_by="r691"))
    # Inserted out of date order: the latest snapshot must follow metric_date.
    db.add_all([_global(today - timedelta(days=1), 200), _global(today, 300)])
    db.add_all([_global(today - timedelta(days=2), 100), _global(today - timedelta(days=3), 900)])
    db.add(_metric(today, "status", "ignored-global-filter", open_count=1))
    statuses = {"open": 4, "in_review": 2, "waiting_user": 2, "resolved": 1, "zzz": 1, "aaa": 1}
    db.add_all(
        _metric(today, "status", key, open_count=count, resolved_count=count)
        for key, count in statuses.items()
    )
    db.add(_metric(today - timedelta(days=1), "status", "stale", open_count=99))
    db.add(_metric(today, "priority", "high", in_review_count=2, waiting_user_count=3))
    db.add(_metric(today, "assigned_to", None, open_count=5, needs_review_count=9))
    db.add(_metric(today, "review_reason", "fallback_heavy", open_count=50, needs_review_count=3))
    db.add(_metric(today, "review_reason", "denied_present", needs_review_count=3))
    events = {"status_changed": 3, "assignment_changed": 3, "a": 1, "b": 1, "c": 1, "d": 1}
    stamp = datetime.combine(today - timedelta(days=2), time(0, 0), UTC)
    for event_type, count in events.items():
        for _ in range(count):
            db.add(_event(conversation_id, event_type, stamp))
    db.add(_event(conversation_id, "status_changed", stamp - timedelta(seconds=1)))
    governance = db.get(WikiConversationGovernanceConfig, 1)
    governance.data_complete_from = today - timedelta(days=10)
    governance.last_backfill_at = BACKFILL_AT
    db.commit()


def _event(conversation_id: object, event_type: str, created_at: datetime):
    return WikiConversationEvent(
        id=uuid4(), conversation_id=conversation_id, event_type=event_type, created_at=created_at
    )


def _expected_full(today: date) -> dict[str, object]:
    snapshot = {field: 300 + index for index, field in enumerate(SNAPSHOT_FIELDS)}
    offset = len(SNAPSHOT_FIELDS)
    sums = {field: 600 + 3 * (offset + index) for index, field in enumerate(SUMMED_FIELDS)}
    return {
        "total_threads": 2,
        **sums,
        **snapshot,
        "data_complete_from": (today - timedelta(days=10)).isoformat(),
        "last_backfill_at": BACKFILL_AT,
        "top_statuses": [
            {"key": "open", "count": 8},
            {"key": "in_review", "count": 4},
            {"key": "waiting_user", "count": 4},
            {"key": "aaa", "count": 2},
            {"key": "resolved", "count": 2},
        ],
        "top_priorities": [{"key": "high", "count": 5}],
        "top_owners": [{"key": "global", "count": 5}],
        "top_review_reasons": [
            {"key": "denied_present", "count": 3},
            {"key": "fallback_heavy", "count": 3},
        ],
        "top_event_types": [
            {"key": "assignment_changed", "count": 3},
            {"key": "status_changed", "count": 3},
            {"key": "a", "count": 1},
            {"key": "b", "count": 1},
            {"key": "c", "count": 1},
        ],
    }


def _expected_empty(_today: date) -> dict[str, object]:
    payload: dict[str, object] = dict.fromkeys(PAYLOAD_KEYS, 0)
    payload.update(data_complete_from=None, last_backfill_at=None)
    payload.update({key: [] for key in PAYLOAD_KEYS if key.startswith("top_")})
    return payload


@pytest.mark.parametrize(
    ("seed", "expected"),
    [
        pytest.param(lambda db, today: None, _expected_empty, id="empty"),
        pytest.param(_seed_full, _expected_full, id="latest-snapshot-and-sums"),
    ],
)
def test_summary_payload_keys_values_and_order(summary_db, seed, expected) -> None:
    db, refresh_calls = summary_db
    today = date.today()
    seed(db, today)

    summary = metrics.get_wiki_conversation_metrics_summary(db, days=3)

    payload = asdict(summary)
    assert list(payload) == PAYLOAD_KEYS
    assert payload == expected(today)
    assert refresh_calls == [(db, 3)]
