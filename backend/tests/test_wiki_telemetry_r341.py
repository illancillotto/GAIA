from collections.abc import Iterator
from datetime import date, datetime, timedelta
from types import SimpleNamespace
from unittest.mock import Mock
from uuid import uuid4

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from app.core.database import Base
from app.modules.wiki.models import (
    WikiTelemetryDailyMetric,
    WikiTelemetryPeriodMetric,
    WikiToolAuditLog,
)
from app.modules.wiki.services import telemetry

DAY = date(2026, 10, 7)
NEXT_DAY = DAY + timedelta(days=1)


@pytest.fixture
def telemetry_db() -> Iterator[Session]:
    engine = create_engine("sqlite://")
    Base.metadata.create_all(
        engine,
        tables=[
            WikiToolAuditLog.__table__,
            WikiTelemetryDailyMetric.__table__,
            WikiTelemetryPeriodMetric.__table__,
        ],
    )
    with Session(engine) as session:
        yield session
    engine.dispose()


def _log(created_at: datetime, **values: object) -> WikiToolAuditLog:
    return WikiToolAuditLog(
        id=uuid4(),
        username="r341",
        role="admin",
        question_hash="hash",
        question_preview="preview",
        created_at=created_at,
        intent=values.pop("intent", "lookup"),
        mode=values.pop("mode", "docs_only"),
        tool_name=values.pop("tool_name", "search"),
        **values,
    )


def _daily(db: Session, dimension_type: str) -> list[tuple[object, ...]]:
    rows = db.scalars(
        select(WikiTelemetryDailyMetric)
        .where(WikiTelemetryDailyMetric.dimension_type == dimension_type)
        .order_by(
            WikiTelemetryDailyMetric.metric_date,
            WikiTelemetryDailyMetric.dimension_key,
        )
    ).all()
    return [
        (
            row.metric_date,
            row.dimension_key,
            row.total,
            row.success_count,
            row.denied_count,
            row.no_match_count,
            row.docs_only_count,
            row.live_count,
            row.logic_count,
            row.hybrid_count,
            row.avg_latency_ms,
        )
        for row in rows
    ]


def _seed(db: Session) -> None:
    db.add_all(
        [
            _log(
                datetime(2026, 10, 7, 0, 0, 0),
                module_key="accessi",
                tool_name="search",
                mode="docs_only",
                latency_ms=2,
            ),
            _log(
                datetime(2026, 10, 7, 23, 59, 59),
                module_key=None,
                tool_name="search",
                mode="live_data",
                intent="data",
                fallback_reason="no_docs",
                success=0,
                found=0,
                latency_ms=3,
            ),
            _log(
                datetime(2026, 10, 8, 0, 0, 0),
                module_key="accessi",
                tool_name="lookup",
                mode="hybrid",
                latency_ms=3,
            ),
            _log(
                datetime(2026, 10, 8, 12, 0, 0),
                module_key="accessi",
                tool_name="lookup",
                mode="logic",
                latency_ms=4,
            ),
            _log(datetime(2026, 10, 6, 23, 59, 59), latency_ms=99),
            _log(datetime(2026, 10, 9, 0, 0, 0), latency_ms=99),
        ]
    )
    db.add_all(
        [
            WikiTelemetryDailyMetric(
                metric_date=DAY, dimension_type="global", dimension_key=None, total=77
            ),
            WikiTelemetryDailyMetric(
                metric_date=DAY - timedelta(days=10),
                dimension_type="global",
                dimension_key=None,
                total=5,
            ),
        ]
    )
    db.commit()


def test_r341_daily_refresh_windows_aggregates_rounding_and_dimensions(telemetry_db):
    _seed(telemetry_db)

    telemetry.refresh_wiki_daily_metrics(telemetry_db, start_date=DAY, end_date=NEXT_DAY)

    old = DAY - timedelta(days=10)
    assert _daily(telemetry_db, "global") == [
        (old, None, 5, 0, 0, 0, 0, 0, 0, 0, 0),
        # 2.5 -> 2 and 3.5 -> 4: round() half-to-even after the SQL average.
        (DAY, None, 2, 1, 1, 1, 1, 1, 0, 0, 2),
        (NEXT_DAY, None, 2, 2, 0, 0, 0, 0, 1, 1, 4),
    ]
    assert _daily(telemetry_db, "module") == [
        (DAY, "accessi", 1, 1, 0, 0, 1, 0, 0, 0, 2),
        (DAY, "n/d", 1, 0, 1, 1, 0, 1, 0, 0, 3),
        (NEXT_DAY, "accessi", 2, 2, 0, 0, 0, 0, 1, 1, 4),
    ]
    assert [row[:3] for row in _daily(telemetry_db, "tool")] == [
        (DAY, "search", 2),
        (NEXT_DAY, "lookup", 2),
    ]
    assert [row[:3] for row in _daily(telemetry_db, "mode")] == [
        (DAY, "docs_only", 1),
        (DAY, "live_data", 1),
        (NEXT_DAY, "hybrid", 1),
        (NEXT_DAY, "logic", 1),
    ]
    assert [row[:3] for row in _daily(telemetry_db, "intent")] == [
        (DAY, "data", 1),
        (DAY, "lookup", 1),
        (NEXT_DAY, "lookup", 2),
    ]
    assert [row[:3] for row in _daily(telemetry_db, "fallback_reason")] == [
        (DAY, "n/d", 1),
        (DAY, "no_docs", 1),
        (NEXT_DAY, "n/d", 2),
    ]
    for row in telemetry_db.scalars(select(WikiTelemetryDailyMetric)).all():
        assert type(row.total) is int
        assert type(row.logic_count) is int
        assert type(row.avg_latency_ms) is int

    periods = telemetry_db.scalars(
        select(WikiTelemetryPeriodMetric)
        .where(WikiTelemetryPeriodMetric.dimension_type == "global")
        .order_by(WikiTelemetryPeriodMetric.period_type)
    ).all()
    assert [(p.period_type, p.period_start, p.total, p.avg_latency_ms) for p in periods] == [
        ("month", date(2026, 10, 1), 4, 3),
        ("week", date(2026, 10, 5), 4, 3),
    ]


def test_r341_daily_refresh_commits_before_week_then_month_periods(telemetry_db, monkeypatch):
    _seed(telemetry_db)
    calls: list[tuple[str, date, date, int, int]] = []

    def spy(db: Session, *, start_date: date, end_date: date, period_type: str) -> None:
        stored = db.scalars(select(WikiTelemetryDailyMetric)).all()
        calls.append((period_type, start_date, end_date, len(db.new), len(stored)))

    monkeypatch.setattr(telemetry, "refresh_wiki_period_metrics", spy)

    telemetry.refresh_wiki_daily_metrics(telemetry_db, start_date=DAY, end_date=NEXT_DAY)

    assert calls == [
        ("week", DAY, NEXT_DAY, 0, 18),
        ("month", DAY, NEXT_DAY, 0, 18),
    ]


def test_r341_daily_refresh_empty_window_only_deletes(telemetry_db):
    _seed(telemetry_db)

    telemetry.refresh_wiki_daily_metrics(
        telemetry_db, start_date=date(2026, 1, 1), end_date=date(2026, 1, 2)
    )

    assert [row[0] for row in _daily(telemetry_db, "global")] == [
        DAY - timedelta(days=10),
        DAY,
    ]
    assert telemetry_db.scalars(select(WikiTelemetryPeriodMetric)).all() == []


def test_r341_postgresql_lock_is_acquired_before_delete():
    db = Mock()
    db.get_bind.return_value = SimpleNamespace(dialect=SimpleNamespace(name="postgresql"))
    db.execute.return_value.all.return_value = []
    db.scalars.return_value.all.return_value = []

    telemetry.refresh_wiki_daily_metrics(db, start_date=DAY, end_date=DAY)

    first_statement = str(db.execute.call_args_list[0].args[0])
    second_statement = str(db.execute.call_args_list[1].args[0])
    assert "pg_advisory_xact_lock" in first_statement
    assert second_statement.startswith("DELETE FROM wiki_telemetry_daily_metrics")
    assert db.commit.call_count == 3


def test_r341_helpers_and_period_type_guard(telemetry_db):
    assert telemetry._format_period_label("week", DAY) == "Week 2026-10-07"
    assert telemetry._format_period_label("month", DAY) == "2026-10"
    assert telemetry._format_period_label("day", DAY) == "2026-10-07"
    assert telemetry._coerce_day(DAY) is DAY
    assert telemetry._coerce_day("2026-10-07") == DAY
    with pytest.raises(TypeError, match="Unsupported day value: 7"):
        telemetry._coerce_day(7)
    with pytest.raises(ValueError, match="Unsupported period type: day"):
        telemetry.refresh_wiki_period_metrics(
            telemetry_db, start_date=DAY, end_date=DAY, period_type="day"
        )


def test_r341_series_filters_dimension_and_global_periods(telemetry_db, monkeypatch):
    class FrozenDate(date):
        @classmethod
        def today(cls) -> date:
            return NEXT_DAY

    monkeypatch.setattr(telemetry, "date", FrozenDate)
    _seed(telemetry_db)

    daily = telemetry.get_wiki_telemetry_series(
        telemetry_db, dimension_type="module", dimension_key=None, days=2
    )
    monthly = telemetry.get_wiki_telemetry_series(telemetry_db, days=2, granularity="month")

    assert [(p.metric_date, p.total, p.avg_latency_ms) for p in daily] == [("2026-10-07", 1, 3)]
    assert [(p.metric_date, p.period_label, p.total) for p in monthly] == [
        ("2026-10-01", "2026-10", 4)
    ]
