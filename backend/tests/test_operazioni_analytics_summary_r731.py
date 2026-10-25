"""Characterization of /analytics/summary counters and query plan (R731)."""

import re
from collections.abc import Generator
from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest
import test_operazioni_analytics as existing
from sqlalchemy import event
from sqlalchemy.orm import Session

from app.core.database import Base
from app.modules.operazioni.models.vehicles import WCRefuelEvent
from app.modules.operazioni.routes import analytics

SUMMARY_QUERY_PLAN = [
    ("vehicle_usage_session", False),
    ("vehicle_fuel_log", False),
    ("operator_activity", False),
    ("vehicle_usage_session", True),
    ("wc_refuel_event", True),
    ("vehicle_usage_session", True),
]


@pytest.fixture
def database() -> Generator[Session, None, None]:
    Base.metadata.drop_all(bind=existing.engine)
    Base.metadata.create_all(bind=existing.engine)
    with existing.TestingSessionLocal() as session:
        yield session
    Base.metadata.drop_all(bind=existing.engine)


def _summary_with_query_plan(database: Session):
    plan: list[tuple[str, bool]] = []

    def record(connection, cursor, statement, parameters, context, executemany) -> None:
        if statement.lstrip().startswith("SELECT"):
            table = re.search(r"\bFROM (\w+)", statement).group(1)
            plan.append((table, statement.lstrip().startswith("SELECT count(")))

    event.listen(existing.engine, "before_cursor_execute", record)
    try:
        result = analytics.analytics_summary(None, database, "2026-03-01", "2026-03-31")
    finally:
        event.remove(existing.engine, "before_cursor_execute", record)
    return result, plan


def test_summary_counters_are_plain_zero_integers_on_empty_database(database: Session) -> None:
    result, plan = _summary_with_query_plan(database)

    assert plan == SUMMARY_QUERY_PLAN
    assert (result.active_sessions, result.anomaly_count) == (0, 0)
    assert type(result.active_sessions) is int
    assert type(result.anomaly_count) is int
    assert (result.total_km, result.total_work_hours, result.work_hours_source) == (
        0.0,
        0.0,
        "session",
    )
    assert result.avg_consumption_l_per_100km is None


def test_summary_counts_open_unmatched_and_orphan_rows_with_session_fallback(
    database: Session,
) -> None:
    driver = existing._make_user(database, "r731-driver")
    vehicle = existing._make_vehicle(database, "RS731AA")
    started = datetime(2026, 3, 15, 8)
    existing._make_session(database, vehicle, driver.id, started, 0, 40)
    routed = existing._make_session(database, vehicle, driver.id, started, 100, 100)
    routed.route_distance_km = Decimal("12.5")
    zero_start = existing._make_session(database, vehicle, driver.id, started, 0, 0)
    zero_start.end_odometer_km = None
    zero_start.ended_at = None
    existing._make_session(database, vehicle, driver.id, started, 50, 50, status="open")
    recent_open = existing._make_session(
        database,
        vehicle,
        driver.id,
        datetime.now(tz=UTC).replace(tzinfo=None) - timedelta(hours=1),
        60,
        60,
        status="open",
    )
    recent_open.ended_at = None
    existing._make_fuel_log(database, vehicle, driver.id, started, 26.25, 40.0)
    for wc_id, fueled_at, matched_log_id in (
        (7311, started, None),
        (
            7312,
            started,
            existing._make_fuel_log(database, vehicle, driver.id, datetime(2026, 1, 2), 1, 1).id,
        ),
        (7313, datetime(2026, 4, 2), None),
    ):
        database.add(
            WCRefuelEvent(wc_id=wc_id, fueled_at=fueled_at, matched_fuel_log_id=matched_log_id)
        )
    database.flush()

    result, plan = _summary_with_query_plan(database)

    assert plan == SUMMARY_QUERY_PLAN
    assert result.period_label == "01/03/2026 \u2013 31/03/2026"
    assert result.total_km == 52.5
    assert (result.total_liters, result.total_fuel_cost) == (26.25, 40.0)
    assert (result.total_work_hours, result.work_hours_source) == (4.0, "session")
    assert (result.active_sessions, result.anomaly_count) == (2, 2)
    assert result.avg_consumption_l_per_100km == 50.0
