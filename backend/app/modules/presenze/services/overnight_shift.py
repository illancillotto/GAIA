"""A night shift gives the voucher on the day it starts (user decision of 18/12/2026).

INAZ keeps a night on its start day: the evening entry stays open and the morning
exit appears, without an entry, at the start of the next day (SMONTO after the last
night). For the voucher the open entry is closed with the next day's leading exit,
and a leading exit that closes the previous day's entry is left to that day.
GATE receives both facts with the day and applies the same pairing
(presenze-overnight-shift.ts).
"""

from datetime import timedelta
from types import SimpleNamespace

from sqlalchemy import select
from sqlalchemy.orm import object_session

from app.modules.presenze.models import PresenzeDailyPunch, PresenzeDailyRecord


def _leading_exit(punches):
    first = punches[0] if punches else None
    return first.exit_time if first is not None and first.entry_time is None else None


def _trailing_entry(punches):
    last = punches[-1] if punches else None
    return last.entry_time if last is not None and last.exit_time is None else None


def _adjacent_punches(record, days):
    """Punches of the same person on the day before (-1) or after (+1)."""
    db = object_session(record) if isinstance(record, PresenzeDailyRecord) else None
    if db is None:
        return list(getattr(record, "previous_day_punches" if days < 0 else "next_day_punches", ()))
    return db.scalars(
        select(PresenzeDailyPunch)
        .join(PresenzeDailyRecord, PresenzeDailyRecord.id == PresenzeDailyPunch.daily_record_id)
        .where(
            PresenzeDailyRecord.collaborator_id == record.collaborator_id,
            PresenzeDailyRecord.work_date == record.work_date + timedelta(days=days),
        )
        .order_by(PresenzeDailyPunch.sequence)
    ).all()


def _overnight(record, punches):
    next_exit = (
        _leading_exit(_adjacent_punches(record, 1))
        if _trailing_entry(punches) is not None
        else None
    )
    previous_exit = _leading_exit(punches) is not None and (
        _trailing_entry(_adjacent_punches(record, -1)) is not None
    )
    return previous_exit, next_exit


def overnight_shift_values(record, punches):
    """Next day's exit closing tonight's entry, and whether this day opens with last night's exit."""
    previous_exit, next_exit = _overnight(record, list(punches))
    return {
        "shift_overnight_exit_time": next_exit.strftime("%H:%M") if next_exit else None,
        "shift_previous_night_exit": previous_exit,
    }


def overnight_shift_punches(record, punches):
    """The day's punches with last night's exit left out and tonight's entry closed."""
    rows = list(punches)
    previous_exit, next_exit = _overnight(record, rows)
    if next_exit is not None:
        rows[-1] = SimpleNamespace(entry_time=rows[-1].entry_time, exit_time=next_exit)
    return rows[1:] if previous_exit else rows


def record_voucher_punches(record):
    """Punches that count for the shift voucher of a stored or test day."""
    from app.modules.presenze.services.shift_worker_rules import record_shift_punches

    return overnight_shift_punches(record, record_shift_punches(record))


def overnight_payload_values(record, relevant):
    """Pairing facts for GATE, read only for the days whose voucher depends on punches."""
    if not relevant:
        return {"shift_overnight_exit_time": None, "shift_previous_night_exit": False}
    from app.modules.presenze.services.shift_worker_rules import record_shift_punches

    return overnight_shift_values(record, record_shift_punches(record))
