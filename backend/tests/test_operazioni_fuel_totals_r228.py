"""Fuel analytics period totals and storno contracts against persisted records."""

from datetime import datetime
from decimal import Decimal

import pytest
import test_operazioni_analytics as existing
from test_operazioni_analytics_characterization import database as database
from test_operazioni_analytics_characterization import driver as driver

from app.modules.operazioni.routes import analytics


def _fuel(database):
    return analytics.fuel_analytics(None, database, "2026-01-01", "2026-12-31", "month")


def _totals(result):
    return (
        result.total_liters,
        result.total_cost,
        result.avg_liters_per_refuel,
        result.storno_count,
        result.storno_liters,
        result.storno_cost,
    )


@pytest.mark.parametrize(
    ("records", "expected"),
    [
        ([], (0, 0, 0, 0, 0, 0)),
        (
            [
                ("10.125", "20.555"),
                ("20.333", None),
                ("0", "7"),
                ("-5.004", "-10.01"),
                ("-1.5", None),
            ],
            (23.95, 17.54, 15.23, 2, -6.5, -10.01),
        ),
        ([("-2.5", "-4"), ("0", None)], (-2.5, -4, 0, 1, -2.5, -4)),
        ([("0", "3.333")], (0, 3.33, 0, 0, 0, 0)),
        ([("1.005", "1.005"), ("1.004", None)], (2.01, 1.0, 1.0, 0, 0, 0)),
    ],
)
def test_period_totals_treat_missing_cost_as_zero_and_split_storno(
    database, driver, records, expected
):
    vehicle = existing._make_vehicle(database)
    for liters, cost in records:
        log = existing._make_fuel_log(
            database, vehicle, driver.id, datetime(2026, 5, 3, 9), Decimal(liters), 0
        )
        log.total_cost = Decimal(cost) if cost is not None else None
    database.flush()

    result = _fuel(database)

    assert _totals(result) == expected
    assert result.storno_count == sum(1 for liters, _ in records if Decimal(liters) < 0)


def test_period_totals_include_every_log_outside_vehicle_and_operator_groups(database, driver):
    first = existing._make_vehicle(database, "AA228AA")
    second = existing._make_vehicle(database, "BB228BB")
    started = datetime(2026, 6, 1, 7)
    for vehicle, liters, cost in [(first, 12.4, 30.1), (second, 7.6, 18.9), (second, -3.2, -8.05)]:
        existing._make_fuel_log(database, vehicle, driver.id, started, liters, cost)
    database.flush()

    result = _fuel(database)

    assert _totals(result) == (16.8, 40.95, 10.0, 1, -3.2, -8.05)
    assert sum(item.total_liters for item in result.top_vehicles) == pytest.approx(
        result.total_liters
    )
