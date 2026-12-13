from collections.abc import Iterator
from datetime import date, datetime, timedelta
from uuid import uuid4

import pytest
from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import Session

from app.core.database import Base
from app.modules.wiki.models import (
    WikiTelemetryDailyMetric,
    WikiTelemetryPeriodMetric,
    WikiToolAuditLog,
)
from app.modules.wiki.services import telemetry

TODAY = date(2026, 10, 8)
YESTERDAY = TODAY - timedelta(days=1)


class FrozenDate(date):
    @classmethod
    def today(cls) -> date:
        return TODAY


@pytest.fixture
def telemetry_db(monkeypatch: pytest.MonkeyPatch) -> Iterator[tuple[Session, list[str]]]:
    monkeypatch.setattr(telemetry, "date", FrozenDate)
    engine = create_engine("sqlite://")
    Base.metadata.create_all(
        engine,
        tables=[
            WikiToolAuditLog.__table__,
            WikiTelemetryDailyMetric.__table__,
            WikiTelemetryPeriodMetric.__table__,
        ],
    )
    statements: list[str] = []

    @event.listens_for(engine, "before_cursor_execute")
    def _capture(conn, cursor, statement, parameters, context, executemany):
        statements.append(statement)

    with Session(engine) as session:
        yield session, statements
    engine.dispose()


def _log(created_at: datetime, **values: object) -> WikiToolAuditLog:
    return WikiToolAuditLog(
        id=uuid4(),
        username="r642",
        role="admin",
        question_hash="hash",
        question_preview="preview",
        created_at=created_at,
        intent=values.pop("intent", "lookup"),
        mode=values.pop("mode", "docs_only"),
        tool_name=values.pop("tool_name", "search"),
        **values,
    )


def _seed(db: Session) -> None:
    db.add_all(
        [
            _log(datetime(2026, 10, 7, 9), module_key="accessi", tool_name="search", latency_ms=2),
            _log(
                datetime(2026, 10, 7, 10),
                module_key=None,
                tool_name="search",
                mode="live_data",
                fallback_reason="no_docs",
                success=0,
                found=0,
                latency_ms=3,
            ),
            _log(
                datetime(2026, 10, 8, 9),
                module_key="accessi",
                tool_name="lookup",
                mode="hybrid",
                latency_ms=5,
            ),
            _log(
                datetime(2026, 10, 8, 10),
                module_key="catasto",
                tool_name="lookup",
                mode="logic",
                latency_ms=4,
            ),
            _log(
                datetime(2026, 10, 8, 11),
                module_key="catasto",
                tool_name="graph",
                mode="logic",
                latency_ms=4,
            ),
            _log(datetime(2026, 9, 1, 9), tool_name="old", latency_ms=99),
        ]
    )
    db.commit()


def _counts(items: list[telemetry.WikiTelemetryCountReadModel]) -> list[tuple[str, int]]:
    return [(item.key, item.count) for item in items]


def test_r642_summary_aggregates_global_counts_and_top_dimensions(telemetry_db):
    db, statements = telemetry_db
    _seed(db)
    statements.clear()

    summary = telemetry.get_wiki_telemetry_summary(db, days=2)

    assert (
        summary.total,
        summary.success_count,
        summary.denied_count,
        summary.no_match_count,
        summary.docs_only_count,
        summary.live_count,
        summary.logic_count,
        summary.hybrid_count,
        summary.avg_latency_ms,
    ) == (5, 4, 1, 1, 1, 1, 2, 1, 3)
    for value in (
        summary.total,
        summary.success_count,
        summary.hybrid_count,
        summary.avg_latency_ms,
    ):
        assert type(value) is int
    assert _counts(summary.top_tools) == [("lookup", 2), ("search", 2), ("graph", 1)]
    assert _counts(summary.top_modules) == [("accessi", 2), ("catasto", 2), ("n/d", 1)]
    assert _counts(summary.top_modes) == [
        ("logic", 2),
        ("docs_only", 1),
        ("hybrid", 1),
        ("live_data", 1),
    ]
    assert _counts(summary.top_fallback_reasons) == [("n/d", 4), ("no_docs", 1)]
    selects = [
        s for s in statements if s.startswith("SELECT") and "wiki_telemetry_daily_metrics" in s
    ]
    summary_selects = [
        s for s in selects if "avg(wiki_telemetry_daily_metrics.avg_latency_ms)" in s
    ]
    assert len(summary_selects) == 1
    top_selects = [s for s in selects if "LIMIT" in s]
    assert len(top_selects) == 4
    assert statements.index(summary_selects[0]) < statements.index(top_selects[0])


def test_r642_summary_on_empty_window_returns_zeroes(telemetry_db):
    db, _ = telemetry_db

    summary = telemetry.get_wiki_telemetry_summary(db, days=0)

    assert summary == telemetry.WikiTelemetrySummaryReadModel(
        total=0,
        success_count=0,
        denied_count=0,
        no_match_count=0,
        docs_only_count=0,
        live_count=0,
        logic_count=0,
        hybrid_count=0,
        avg_latency_ms=0,
        top_tools=[],
        top_modules=[],
        top_modes=[],
        top_fallback_reasons=[],
    )
    assert type(summary.avg_latency_ms) is int


def test_r642_summary_top_dimensions_limit_to_five(telemetry_db):
    db, _ = telemetry_db
    db.add_all(
        [
            _log(datetime(2026, 10, 8, 9), tool_name=f"tool-{index}", latency_ms=1)
            for index in range(7)
        ]
    )
    db.commit()

    summary = telemetry.get_wiki_telemetry_summary(db)

    assert _counts(summary.top_tools) == [(f"tool-{index}", 1) for index in range(5)]


def test_r642_recent_refresh_uses_today_window(telemetry_db, monkeypatch):
    db, _ = telemetry_db
    calls: list[tuple[date, date]] = []
    monkeypatch.setattr(
        telemetry,
        "refresh_wiki_daily_metrics",
        lambda _db, *, start_date, end_date: calls.append((start_date, end_date)),
    )

    telemetry.refresh_recent_wiki_daily_metrics(db, days=3)
    telemetry.refresh_recent_wiki_daily_metrics(db, days=0)

    assert calls == [(TODAY - timedelta(days=2), TODAY), (TODAY, TODAY)]


def test_r642_series_global_day_and_dimension_week(telemetry_db):
    db, _ = telemetry_db
    _seed(db)

    daily = telemetry.get_wiki_telemetry_series(db, days=2)
    weekly = telemetry.get_wiki_telemetry_series(
        db, dimension_type="module", dimension_key="catasto", days=2, granularity="week"
    )

    assert [(p.metric_date, p.period_label, p.total, p.avg_latency_ms) for p in daily] == [
        ("2026-10-07", "2026-10-07", 2, 2),
        ("2026-10-08", "2026-10-08", 3, 4),
    ]
    assert [(p.metric_date, p.period_label, p.total, p.logic_count) for p in weekly] == [
        ("2026-10-05", "Week 2026-10-05", 2, 2)
    ]


def test_r642_export_csv_rows_and_blank_dimension_key(telemetry_db):
    db, _ = telemetry_db
    _seed(db)

    global_csv = telemetry.export_wiki_telemetry_series_csv(db, days=2)
    module_csv = telemetry.export_wiki_telemetry_series_csv(
        db, dimension_type="module", dimension_key="accessi", days=1
    )

    assert global_csv.splitlines() == [
        "dimension_type,dimension_key,granularity,metric_date,period_label,total,denied_count,"
        "no_match_count,docs_only_count,live_count,logic_count,hybrid_count,avg_latency_ms",
        "global,,day,2026-10-07,2026-10-07,2,1,1,1,1,0,0,2",
        "global,,day,2026-10-08,2026-10-08,3,0,0,0,0,2,1,4",
    ]
    assert module_csv.splitlines()[1:] == [
        "module,accessi,day,2026-10-08,2026-10-08,1,0,0,0,0,0,1,5"
    ]


def test_r642_prune_uses_minimum_one_day_cutoffs_and_commits(telemetry_db):
    db, _ = telemetry_db
    _seed(db)
    db.add_all(
        [
            WikiTelemetryDailyMetric(metric_date=YESTERDAY, dimension_type="global", total=1),
            WikiTelemetryDailyMetric(
                metric_date=TODAY - timedelta(days=2), dimension_type="global", total=1
            ),
            WikiTelemetryPeriodMetric(
                period_type="week", period_start=YESTERDAY, dimension_type="global", total=1
            ),
            WikiTelemetryPeriodMetric(
                period_type="week",
                period_start=TODAY - timedelta(days=9),
                dimension_type="global",
                total=1,
            ),
        ]
    )
    db.commit()

    assert telemetry.prune_wiki_telemetry_data(
        db, audit_retention_days=0, daily_retention_days=1, period_retention_days=5
    ) == (1, 1, 1)
    assert telemetry.prune_wiki_telemetry_data(
        db, audit_retention_days=1, daily_retention_days=1, period_retention_days=5
    ) == (0, 0, 0)
    remaining = db.scalars(select(WikiTelemetryDailyMetric.metric_date)).all()
    assert remaining == [YESTERDAY]
