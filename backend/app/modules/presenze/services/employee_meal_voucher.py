"""Employee meal-voucher hours, the same rule GATE applies since 2026-12-14.

An employee needs two hours of overtime recognized on the INAZ card. On Mondays
from 31/10 to 31/05 the afternoon return also counts: two hours of extra
presence on the card, or the RIENTRO IMP schedule with two hours punched after
the lunch break (the first exit from 13:00). Without a punched lunch break the
card, which already removes the half hour, must show 6:25 plus two hours.
"""

from __future__ import annotations

from datetime import date, time
from typing import Any

from app.modules.presenze.models import PRESENZE_CONTRACT_KIND_IMPIEGATO, PresenzeDailyRecord
from app.modules.presenze.services.daily_details import normalized_daily_detail

RETURN_SCHEDULE_CODE = "RIENTRO IMP"
LUNCH_FROM = time(13, 0)
UNPUNCHED_LUNCH_ORDINARY_MINUTES = 6 * 60 + 25 + 120


def meal_voucher_extra_minutes(record: PresenzeDailyRecord, classification: Any) -> int:
    """Hours beyond the schedule that decide the voucher: card overtime for employees."""
    if getattr(classification, "contract_kind", None) != PRESENZE_CONTRACT_KIND_IMPIEGATO:
        return getattr(classification, "extra_minutes", None) or 0
    totals = normalized_daily_detail(record).get("day_totals") or {}
    overtime = card_minutes(totals, "Straordinario")
    afternoon = card_minutes(totals, "Maggior Presenza") >= 120 or afternoon_return(
        record, classification, totals
    )
    return max(overtime, 120) if return_monday(record.work_date) and afternoon else overtime


def return_monday(day: date) -> bool:
    month_day = day.strftime("%m-%d")
    return day.weekday() == 0 and (month_day >= "10-31" or month_day <= "05-31")


def afternoon_return(
    record: PresenzeDailyRecord, classification: Any, totals: dict[str, Any]
) -> bool:
    if record.schedule_code != RETURN_SCHEDULE_CODE:
        return False
    spans = list(getattr(classification, "punch_spans", None) or ())
    lunch = next(
        (
            index
            for index, (_, exit_time) in enumerate(spans[:-1])
            if exit_time is not None and exit_time >= LUNCH_FROM
        ),
        None,
    )
    if lunch is None:
        return card_minutes(totals, "Ordinarie") >= UNPUNCHED_LUNCH_ORDINARY_MINUTES
    after = spans[lunch + 1 :]
    if any(entry is None or exit_time is None for entry, exit_time in after):
        return False
    return sum(clock_minutes(exit_time) - clock_minutes(entry) for entry, exit_time in after) >= 120


def card_minutes(totals: dict[str, Any], label: str) -> int:
    hours, _, minutes = str(totals.get(f"CARTELLINO Gruppo Ore {label}") or "").partition(":")
    return int(hours) * 60 + int(minutes) if hours.isdigit() and minutes.isdigit() else 0


def clock_minutes(value: time) -> int:
    return value.hour * 60 + value.minute
