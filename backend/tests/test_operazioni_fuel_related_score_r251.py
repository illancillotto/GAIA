"""Related fuel ranking score contracts against persisted records."""

from datetime import datetime
from decimal import Decimal

import pytest
import test_operazioni_analytics as existing
from test_operazioni_analytics_characterization import database as database
from test_operazioni_analytics_characterization import driver as driver

from app.modules.operazioni.models.vehicles import VehicleFuelLog
from app.modules.operazioni.routes import analytics
from app.modules.operazioni.routes._fuel_log_aggregates import _liters_sum


def _fuel(database):
    return analytics.fuel_analytics(None, database, "2026-01-01", "2026-12-31", "month")


def _log(database, driver, vehicle, liters, name, hour):
    log = existing._make_fuel_log(
        database, vehicle, driver.id, datetime(2026, 7, 2, hour), Decimal(liters), 1
    )
    log.operator_name = name
    log.wc_operator_id = None
    database.flush()
    return log


@pytest.mark.parametrize("direction", ["vehicles", "operators"])
def test_related_ranking_scores_with_float_accumulation_in_log_order(database, driver, direction):
    shared = existing._make_vehicle(database, plate="R251-SHARED")
    if direction == "vehicles":
        early = existing._make_vehicle(database, plate="R251-EARLY")
        late = existing._make_vehicle(database, plate="R251-LATE")
        early_id, late_id = str(early.id), str(late.id)
        _log(database, driver, early, "0.3", "R251 operator", 7)
        _log(database, driver, late, "0.1", "R251 operator", 8)
        _log(database, driver, late, "0.2", "R251 operator", 9)
    else:
        early_id, late_id = "name:R251 early", "name:R251 late"
        _log(database, driver, shared, "0.3", "R251 early", 7)
        _log(database, driver, shared, "0.1", "R251 late", 8)
        _log(database, driver, shared, "0.2", "R251 late", 9)

    result = _fuel(database)

    related = (
        result.top_operators[0].related
        if direction == "vehicles"
        else next(item for item in result.top_vehicles if item.id == str(shared.id)).related
    )
    # 0.1 + 0.2 accumulated as float exceeds 0.3, so the later entity ranks first.
    assert [item.id for item in related] == [late_id, early_id]
    assert [(item.total_liters, item.refuel_count) for item in related] == [(0.3, 2), (0.3, 1)]


def test_related_total_liters_rounds_the_float_sum_of_net_liters(database, driver):
    vehicle = existing._make_vehicle(database, plate="R251-ROUND")
    for hour, liters in enumerate(["1.005", "1.004", "-0.004"], start=7):
        _log(database, driver, vehicle, liters, "R251 round", hour)

    result = _fuel(database)

    expected = round(float(Decimal("1.005")) + float(Decimal("1.004")) - 0.004, 2)
    assert result.top_vehicles[0].related[0].total_liters == expected
    assert result.top_operators[0].related[0].total_liters == expected
    assert result.top_operators[0].related[0].refuel_count == 3


def test_liters_sum_is_the_shared_float_sum_of_group_liters() -> None:
    logs = [
        VehicleFuelLog(liters=Decimal("0.1")),
        VehicleFuelLog(liters=Decimal("0.2")),
        VehicleFuelLog(liters=None),
        VehicleFuelLog(liters=Decimal("-0.05")),
    ]

    # Built-in sum() over the coerced floats, None counted as 0.0.
    assert _liters_sum(logs) == sum([0.1, 0.2, 0.0, -0.05]) == 0.25
    assert _liters_sum([]) == 0
    assert analytics._liters_sum is _liters_sum
