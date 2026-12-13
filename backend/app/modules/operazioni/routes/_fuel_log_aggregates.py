"""Pure aggregates over a group of fuel logs for the fuel analytics response."""

from collections import defaultdict

from app.modules.operazioni.models.vehicles import VehicleFuelLog
from app.schemas.operazioni_analytics import FuelStationUsageItem


def _safe_float(x) -> float:
    try:
        return float(x or 0)
    except Exception:
        return 0.0


def _liters_sum(items: list[VehicleFuelLog]) -> float:
    return sum(_safe_float(log.liters) for log in items)


def _avg(values: list[float]) -> float | None:
    if not values:
        return None
    return sum(values) / len(values)


def _metrics_for_logs(
    items: list[VehicleFuelLog],
) -> tuple[float | None, float | None, float | None]:
    positive = [log for log in items if _safe_float(log.liters) > 0]
    pos_liters = [_safe_float(log.liters) for log in positive if _safe_float(log.liters) > 0]
    pos_costs = [_safe_float(log.total_cost) for log in positive if log.total_cost is not None]

    total_l = sum(pos_liters)
    total_c = sum(pos_costs)

    avg_price = (total_c / total_l) if total_l > 0 else None
    avg_refuel_cost = _avg(pos_costs)
    avg_liters = _avg(pos_liters)
    return avg_price, avg_refuel_cost, avg_liters


def _top_stations_for_logs(
    items: list[VehicleFuelLog], limit: int = 5
) -> list[FuelStationUsageItem]:
    grouped: dict[str, list[VehicleFuelLog]] = defaultdict(list)
    for log in items:
        name = (log.station_name or "").strip() or "Non specificata"
        grouped[name].append(log)

    def _score(st: str) -> tuple[float, int]:
        ls = grouped[st]
        return sum(_safe_float(x.liters) for x in ls), len(ls)

    stations = sorted(grouped.keys(), key=_score, reverse=True)[:limit]
    out: list[FuelStationUsageItem] = []
    for st in stations:
        ls = grouped[st]
        out.append(
            FuelStationUsageItem(
                station_name=st,
                refuel_count=len(ls),
                total_liters=round(sum(_safe_float(x.liters) for x in ls), 2),
                total_cost=round(sum(_safe_float(x.total_cost) for x in ls), 2),
            )
        )
    return out
