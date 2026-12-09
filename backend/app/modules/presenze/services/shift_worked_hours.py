"""Shift workers are paid the hours they punched, not the INAZ time slot.

Shifts change for technical reasons, so from November 2026 the scheduled slot no
longer clips the day: punched minutes count in order up to the shift theory, the
hours the shift requires, and nothing beyond it, because shift workers do no
overtime. Night and festive minutes keep their CCNL buckets. Earlier days keep
the slot rule they were published with.
"""

from datetime import date

from app.modules.presenze.services.parser import extract_detail_payload
from app.modules.presenze.services.shift_recognized_time import (
    shift_recognized_intervals,
    shift_without_scheduled_start,
)

WORKED_HOURS_FROM = date(2026, 11, 1)


def shift_counted_intervals(record, intervals, limit):
    """Return the payable intervals and whether they settle the day's overtime."""
    if (getattr(record, "work_date", None) or date.min) >= WORKED_HOURS_FROM:
        return shift_worked_intervals(intervals, limit)
    raw = getattr(record, "raw_payload_json", None)
    detail = extract_detail_payload(raw) if isinstance(raw, dict) else {}
    if shift_without_scheduled_start(
        getattr(record, "schedule_code", None), detail.get("schedule_type")
    ):
        return intervals, False
    return shift_recognized_intervals(intervals, detail.get("time_slots"), limit)


def shift_worked_intervals(intervals, limit):
    if not intervals or limit is None:
        return intervals, False
    counted = []
    for start, end in intervals:
        minutes = min(limit, end - start)
        if minutes:
            counted.append((start, start + minutes))
        limit -= minutes
    return counted, True
