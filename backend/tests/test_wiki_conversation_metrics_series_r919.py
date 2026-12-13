"""R919: table-driven characterization of the wiki conversation metrics series."""

from collections.abc import Iterator
from dataclasses import asdict
from datetime import date
from uuid import uuid4

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.core.database import Base
from app.modules.wiki.models import WikiConversationDailyMetric
from app.modules.wiki.services import conversation_metrics as metrics

TODAY = date(2026, 3, 4)
SUMMED_FIELDS = (
    "created_count",
    "closed_count",
    "review_entered_count",
    "reassigned_count",
    "reopened_count",
)
SNAPSHOT_FIELDS = (
    "open_count",
    "in_review_count",
    "waiting_user_count",
    "resolved_count",
    "high_priority_count",
    "needs_review_count",
    "denied_threads_count",
    "fallback_threads_count",
    "no_match_threads_count",
)
AVERAGE_FIELDS = (
    "avg_time_to_review_hours",
    "avg_time_to_resolve_hours",
    "avg_open_to_review_hours",
    "avg_review_to_resolve_hours",
    "avg_waiting_user_hours",
)
COUNT_FIELDS = (*SUMMED_FIELDS, *SNAPSHOT_FIELDS)

# (metric_date, seed, averages): every count field is seed * (field position + 1).
GLOBAL_ROWS = [
    (date(2026, 1, 23), 9, (9, 9, 9, 9, 9)),  # before the 40-day window
    (date(2026, 1, 24), 1, (1, 0, 3, 0, 5)),
    (date(2026, 1, 31), 2, (2, 0, 0, 0, 6)),
    (date(2026, 2, 1), 3, (0, 7, 4, 0, 0)),
    (date(2026, 2, 2), 4, (1, 2, 5, 0, 3)),
    (date(2026, 2, 3), 5, (2, 3, 0, 9, 4)),
    (date(2026, 3, 4), 6, (0, 0, 0, 0, 0)),
    (date(2026, 3, 5), 8, (8, 8, 8, 8, 8)),  # after today
]
DIMENSION_ROWS = [
    ("status", "open", date(2026, 3, 3), 11, (1, 2, 3, 4, 5)),
    ("status", "open", date(2026, 3, 4), 12, (3, 0, 0, 0, 0)),
    ("status", "closed", date(2026, 3, 4), 13, (7, 7, 7, 7, 7)),
    ("status", None, date(2026, 3, 4), 14, (0, 1, 0, 1, 0)),
    ("global", "stray", date(2026, 3, 4), 15, (2, 2, 2, 2, 2)),
]


class _FrozenDate(date):
    @classmethod
    def today(cls) -> date:
        return TODAY


def _metric(dimension_type: str, key: str | None, day: date, seed: int, averages: tuple[int, ...]):
    counts = {field: seed * (index + 1) for index, field in enumerate(COUNT_FIELDS)}
    return WikiConversationDailyMetric(
        id=uuid4(),
        metric_date=day,
        dimension_type=dimension_type,
        dimension_key=key,
        **counts,
        **dict(zip(AVERAGE_FIELDS, averages, strict=True)),
    )


@pytest.fixture
def series_db(monkeypatch: pytest.MonkeyPatch) -> Iterator[tuple[Session, list[tuple]]]:
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine, tables=[WikiConversationDailyMetric.__table__])
    refresh_calls: list[tuple] = []
    monkeypatch.setattr(metrics, "date", _FrozenDate)
    monkeypatch.setattr(
        metrics,
        "refresh_recent_wiki_conversation_daily_metrics",
        lambda db, *, days: refresh_calls.append((db, days)),
    )
    with Session(engine) as session:
        # Inserted in reverse order: the series must follow metric_date.
        session.add_all(_metric("global", None, *row) for row in reversed(GLOBAL_ROWS))
        session.add_all(_metric(*row) for row in DIMENSION_ROWS)
        session.commit()
        yield session, refresh_calls
    engine.dispose()


def _point(day: str, label: str, summed: int, snapshot: int, averages: tuple[int, ...]) -> dict:
    values = {field: summed * (COUNT_FIELDS.index(field) + 1) for field in SUMMED_FIELDS}
    values |= {field: snapshot * (COUNT_FIELDS.index(field) + 1) for field in SNAPSHOT_FIELDS}
    values |= dict(zip(AVERAGE_FIELDS, averages, strict=True))
    return {"metric_date": day, "period_label": label, **values}


def _day(day: str, seed: int, averages: tuple[int, ...]) -> dict:
    return _point(day, day, seed, seed, averages)


DAY_SERIES = [
    _day("2026-01-24", 1, (1, 0, 3, 0, 5)),
    _day("2026-01-31", 2, (2, 0, 0, 0, 6)),
    _day("2026-02-01", 3, (0, 7, 4, 0, 0)),
    _day("2026-02-02", 4, (1, 2, 5, 0, 3)),
    _day("2026-02-03", 5, (2, 3, 0, 9, 4)),
    _day("2026-03-04", 6, (0, 0, 0, 0, 0)),
]
# Sums over the period, snapshot of the latest day, bankers-rounded mean of the non-zero samples.
WEEK_SERIES = [
    _point("2026-01-19", "Week 2026-01-19", 1, 1, (1, 0, 3, 0, 5)),
    _point("2026-01-26", "Week 2026-01-26", 5, 3, (2, 7, 4, 0, 6)),
    _point("2026-02-02", "Week 2026-02-02", 9, 5, (2, 2, 5, 9, 4)),
    _point("2026-03-02", "Week 2026-03-02", 6, 6, (0, 0, 0, 0, 0)),
]
MONTH_SERIES = [
    _point("2026-01-01", "2026-01", 3, 2, (2, 0, 3, 0, 6)),
    _point("2026-02-01", "2026-02", 12, 5, (2, 4, 4, 9, 4)),
    _point("2026-03-01", "2026-03", 6, 6, (0, 0, 0, 0, 0)),
]


@pytest.mark.parametrize(
    ("kwargs", "expected_days", "expected"),
    [
        ({"days": 40}, 40, DAY_SERIES),
        ({"days": 40, "granularity": "day"}, 40, DAY_SERIES),
        ({"days": 40, "granularity": "week"}, 40, WEEK_SERIES),
        ({"days": 40, "granularity": "month"}, 40, MONTH_SERIES),
        ({"days": 40, "granularity": "quarter"}, 40, MONTH_SERIES),
        ({"days": 40, "dimension_key": "stray"}, 40, DAY_SERIES),
        ({}, 30, DAY_SERIES[4:]),
        ({"days": 1}, 1, DAY_SERIES[-1:]),
        ({"days": 0}, 0, DAY_SERIES[-1:]),
        ({"days": -5, "granularity": "week"}, -5, WEEK_SERIES[-1:]),
        (
            {"days": 2, "dimension_type": "status", "dimension_key": "open"},
            2,
            [_day("2026-03-03", 11, (1, 2, 3, 4, 5)), _day("2026-03-04", 12, (3, 0, 0, 0, 0))],
        ),
        (
            {"days": 2, "dimension_type": "status", "dimension_key": "open", "granularity": "week"},
            2,
            [_point("2026-03-02", "Week 2026-03-02", 23, 12, (2, 2, 3, 4, 5))],
        ),
        (
            {
                "days": 2,
                "dimension_type": "status",
                "dimension_key": "closed",
                "granularity": "month",
            },
            2,
            [_point("2026-03-01", "2026-03", 13, 13, (7, 7, 7, 7, 7))],
        ),
        ({"days": 2, "dimension_type": "status"}, 2, [_day("2026-03-04", 14, (0, 1, 0, 1, 0))]),
        (
            {
                "days": 2,
                "dimension_type": "status",
                "dimension_key": "missing",
                "granularity": "week",
            },
            2,
            [],
        ),
    ],
)
def test_series_points_by_granularity_window_and_dimension(
    series_db: tuple[Session, list[tuple]], kwargs: dict, expected_days: int, expected: list[dict]
) -> None:
    db, refresh_calls = series_db

    points = metrics.get_wiki_conversation_metrics_series(db, **kwargs)

    assert [asdict(point) for point in points] == expected
    assert all(
        type(point) is metrics.WikiConversationMetricsSeriesPointReadModel for point in points
    )
    assert refresh_calls == [(db, expected_days)]


def test_series_averages_are_ints_and_exclude_zero_samples(
    series_db: tuple[Session, list[tuple]],
) -> None:
    db, _ = series_db

    points = metrics.get_wiki_conversation_metrics_series(db, days=40, granularity="month")

    february = asdict(points[1])
    assert [february[field] for field in AVERAGE_FIELDS] == [2, 4, 4, 9, 4]
    assert all(type(february[field]) is int for field in AVERAGE_FIELDS)
