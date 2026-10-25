"""Characterization of /analytics/km top lists and query plan (R719)."""

import re
from collections.abc import Generator
from datetime import datetime

import pytest
import test_operazioni_analytics as existing
from sqlalchemy import delete, event
from sqlalchemy.orm import Session

from app.core.database import Base
from app.modules.operazioni.models.vehicles import Vehicle
from app.modules.operazioni.routes import analytics


@pytest.fixture
def database() -> Generator[Session, None, None]:
    Base.metadata.drop_all(bind=existing.engine)
    Base.metadata.create_all(bind=existing.engine)
    with existing.TestingSessionLocal() as session:
        yield session
    Base.metadata.drop_all(bind=existing.engine)


def _km_with_selected_tables(database: Session):
    tables: list[str] = []

    def record(connection, cursor, statement, parameters, context, executemany) -> None:
        if statement.lstrip().startswith("SELECT"):
            tables.append(re.search(r"\bFROM (\w+)", statement).group(1))

    event.listen(existing.engine, "before_cursor_execute", record)
    try:
        result = analytics.km_analytics(None, database, "2026-01-01", "2026-12-31", "month")
    finally:
        event.remove(existing.engine, "before_cursor_execute", record)
    return result, tables


def test_km_top_lists_report_counts_and_averages_with_one_vehicle_query(database: Session) -> None:
    driver = existing._make_user(database, "r719-driver")
    first = existing._make_vehicle(database, "AA111AA")
    second = existing._make_vehicle(database, "BB222BB")
    started = datetime(2026, 3, 15, 8)
    existing._make_session(database, first, driver.id, started, 0, 100)
    existing._make_session(database, first, driver.id, started, 100, 150)
    named = existing._make_session(database, second, driver.id, started, 0, 30)
    named.actual_driver_user_id = None
    named.operator_name = "wc.r719"
    anonymous = existing._make_session(database, second, driver.id, started, 30, 40)
    anonymous.actual_driver_user_id = None
    database.flush()

    result, tables = _km_with_selected_tables(database)

    assert tables == ["vehicle_usage_session", "vehicle", "application_users", "wc_operator"]
    assert [
        (item.id, item.label, item.total_km, item.session_count, item.avg_km_per_session)
        for item in result.top_vehicles
    ] == [
        (str(first.id), "AA111AA", 150.0, 2, 75.0),
        (str(second.id), "BB222BB", 40.0, 2, 20.0),
    ]
    assert [
        (item.id, item.label, item.total_km, item.session_count, item.avg_km_per_session)
        for item in result.top_operators
    ] == [
        (str(driver.id), "r719-driver", 150.0, 2, 75.0),
        ("wc:wc.r719", "wc.r719", 30.0, 1, 30.0),
    ]
    assert result.longest_session.vehicle_label in {"AA111AA", "BB222BB"}


def test_km_without_sessions_issues_no_lookup_queries(database: Session) -> None:
    result, tables = _km_with_selected_tables(database)

    assert tables == ["vehicle_usage_session"]
    assert result.top_vehicles == []
    assert result.top_operators == []
    assert result.total_km == 0
    assert result.avg_km_per_session == 0


def test_km_vehicle_label_falls_back_to_id_when_vehicle_row_is_missing(database: Session) -> None:
    driver = existing._make_user(database, "r719-missing")
    vehicle = existing._make_vehicle(database, "CC333CC")
    started = datetime(2026, 3, 15, 8)
    existing._make_session(database, vehicle, driver.id, started, 0, 10)
    database.flush()
    database.execute(delete(Vehicle).where(Vehicle.id == vehicle.id))
    database.expunge(vehicle)

    result, tables = _km_with_selected_tables(database)

    assert tables == ["vehicle_usage_session", "vehicle", "application_users"]
    assert [(item.label, item.avg_km_per_session) for item in result.top_vehicles] == [
        (str(vehicle.id), 10.0)
    ]
    assert result.longest_session.vehicle_label == str(vehicle.id)
