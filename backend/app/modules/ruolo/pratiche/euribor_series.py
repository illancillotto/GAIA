"""Ricerca nella serie Euribor 3M e date di calcolo."""

import calendar
from collections.abc import Sequence
from datetime import date
from decimal import ROUND_HALF_UP, Decimal

from app.modules.ruolo.pratiche.engine_types import EuriborPoint

_CENT = Decimal("0.01")


def round2(value: Decimal) -> Decimal:
    """Arrotonda ai centesimi, metà lontano dallo zero come il foglio dell'ufficio."""
    return value.quantize(_CENT, rounding=ROUND_HALF_UP)


def it_date(day: date) -> str:
    return day.strftime("%d/%m/%Y")


def nearest(series: Sequence[EuriborPoint], day: date) -> tuple[EuriborPoint, int] | None:
    """Valore più vicino alla data, prima o dopo; a parità di distanza quello precedente."""
    best: tuple[EuriborPoint, int] | None = None
    for point in series:
        gap = abs((point.data - day).days)
        if best is None or (gap, point.data) < (best[1], best[0].data):
            best = (point, gap)
    return best


def nearest_value(series: Sequence[EuriborPoint], day: date) -> EuriborPoint | None:
    found = nearest(series, day)
    return found[0] if found else None


def add_months(start: date, months: int) -> date:
    """Stesso giorno del mese, limitato all'ultimo giorno del mese di arrivo."""
    index = start.month - 1 + months
    year, month = start.year + index // 12, index % 12 + 1
    return date(year, month, min(start.day, calendar.monthrange(year, month)[1]))
