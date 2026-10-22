"""R184: pure fuel-log group aggregates extracted from ``fuel_analytics``."""

from decimal import Decimal
from types import SimpleNamespace

import pytest

from app.modules.operazioni.routes import _fuel_log_aggregates as aggregates
from app.modules.operazioni.routes._fuel_log_aggregates import (
    _avg,
    _metrics_for_logs,
    _safe_float,
    _top_stations_for_logs,
)
from app.schemas.operazioni_analytics import FuelStationUsageItem


def _log(liters=None, total_cost=None, station_name=None):
    return SimpleNamespace(liters=liters, total_cost=total_cost, station_name=station_name)


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        (None, 0.0),
        (0, 0.0),
        ("", 0.0),
        (Decimal("12.5"), 12.5),
        ("3.25", 3.25),
        (-4, -4.0),
        ("not-a-number", 0.0),
        (object(), 0.0),
    ],
)
def test_safe_float_coerces_or_defaults_to_zero(value, expected) -> None:
    result = _safe_float(value)
    assert result == expected
    assert type(result) is float


def test_avg_empty_and_arithmetic_mean() -> None:
    assert _avg([]) is None
    assert _avg([1.0, 2.0, 4.5]) == pytest.approx(7.5 / 3)


def test_metrics_for_logs_ignores_non_positive_liters_and_missing_costs() -> None:
    logs = [
        _log(liters=Decimal("40"), total_cost=Decimal("70")),
        _log(liters=Decimal("10"), total_cost=None),
        _log(liters=Decimal("-5"), total_cost=Decimal("-9")),
        _log(liters=0, total_cost=Decimal("3")),
        _log(liters=None, total_cost=Decimal("4")),
        _log(liters=Decimal("20"), total_cost=0),
    ]

    avg_price, avg_refuel_cost, avg_liters = _metrics_for_logs(logs)

    # price = (70 + 0) / (40 + 10 + 20); cost average keeps the zero cost but drops None
    assert avg_price == pytest.approx(70 / 70)
    assert avg_refuel_cost == pytest.approx(35.0)
    assert avg_liters == pytest.approx(70 / 3)


def test_metrics_for_logs_without_positive_liters_returns_all_none() -> None:
    assert _metrics_for_logs([]) == (None, None, None)
    assert _metrics_for_logs([_log(liters=-3, total_cost=5), _log(liters=None)]) == (
        None,
        None,
        None,
    )


def test_metrics_for_logs_positive_liters_without_costs() -> None:
    assert _metrics_for_logs([_log(liters=8, total_cost=None)]) == (0.0, None, 8.0)


def test_top_stations_groups_names_ranks_by_liters_then_count_and_limits() -> None:
    logs = [
        _log(liters=10, total_cost=Decimal("15.555"), station_name="  Alfa "),
        _log(liters=5, total_cost=None, station_name="Alfa"),
        _log(liters=15, total_cost=20, station_name="Beta"),
        _log(liters=7, total_cost=1, station_name=None),
        _log(liters=8, total_cost=2, station_name="   "),
        _log(liters=1, total_cost=1, station_name="Gamma"),
        _log(liters=0.5, total_cost=1, station_name="Gamma"),
        _log(liters=1.5, total_cost=1, station_name="Delta"),
        _log(liters=1, total_cost=1, station_name="Epsilon"),
    ]

    result = _top_stations_for_logs(logs, limit=4)

    assert all(isinstance(item, FuelStationUsageItem) for item in result)
    assert [item.model_dump() for item in result] == [
        {"station_name": "Alfa", "refuel_count": 2, "total_liters": 15.0, "total_cost": 15.55},
        {
            "station_name": "Non specificata",
            "refuel_count": 2,
            "total_liters": 15.0,
            "total_cost": 3.0,
        },
        {"station_name": "Beta", "refuel_count": 1, "total_liters": 15.0, "total_cost": 20.0},
        {"station_name": "Gamma", "refuel_count": 2, "total_liters": 1.5, "total_cost": 2.0},
    ]


def test_top_stations_default_limit_is_five_and_empty_input() -> None:
    assert _top_stations_for_logs([]) == []
    logs = [_log(liters=index + 1, total_cost=1, station_name=f"S{index}") for index in range(7)]
    assert [item.station_name for item in _top_stations_for_logs(logs)] == [
        "S6",
        "S5",
        "S4",
        "S3",
        "S2",
    ]


def test_analytics_route_uses_extracted_aggregates() -> None:
    from app.modules.operazioni.routes import analytics

    assert analytics._safe_float is aggregates._safe_float
    assert analytics._metrics_for_logs is aggregates._metrics_for_logs
    assert analytics._top_stations_for_logs is aggregates._top_stations_for_logs
