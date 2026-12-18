"""Avventizi on an afternoon shift get the seven-hour voucher (user decision of 18/12/2026).

An avventizio working an INAZ shift code (ADD, IRR, TELEC) from 11:00 has the
voucher with seven punched hours even without a shift assignment, as an assigned
shift worker would. Mirrors GATE presenze-afternoon-shift-voucher.ts.
"""

from app.modules.presenze.services.employment_periods import employment_period_values
from app.modules.presenze.services.overnight_shift import record_voucher_punches
from app.modules.presenze.services.shift_worker_rules import shift_punch_intervals

SHIFT_CODE_PREFIXES = ("ADD", "IRR", "TELEC")
AFTERNOON_FROM = 11 * 60


def avventizio_shift_code(record):
    return (getattr(record, "schedule_code", None) or "").upper().startswith(
        SHIFT_CODE_PREFIXES
    ) and (employment_period_values(record).get("employment_relationship") == "avventizio")


def afternoon_avventizio_shift(record):
    if not avventizio_shift_code(record):
        return False
    intervals = shift_punch_intervals(record_voucher_punches(record))
    return bool(intervals) and intervals[0][0] >= AFTERNOON_FROM
