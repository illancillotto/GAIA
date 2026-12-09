"""Which shift minutes decide the meal voucher, by work date."""

from datetime import date

from app.modules.presenze.services.shift_daily_policy import (
    shift_recognized_voucher_minutes,
    shift_voucher_worked_minutes,
)

# From 01/11/2026 the voucher follows the hours shown in the daily record: recognized from the
# shift start (no entry flexibility), no margin below 420, also on shifts shorter than seven
# hours (utente, 09/12/2026). Earlier days keep the punched span already delivered to HR.
SHIFT_RECOGNIZED_VOUCHER_FROM = date(2026, 11, 1)


def shift_dated_voucher_minutes(record):
    if record.work_date < SHIFT_RECOGNIZED_VOUCHER_FROM:
        return shift_voucher_worked_minutes(record)
    return shift_recognized_voucher_minutes(record)
