"""Morning shifts need two extra hours for the voucher, as the other operai.

User decision of 17/12/2026, for every shift worker since the automatic voucher
started (26/08/2026). Entries before 05:00, central shifts (from 09:00),
afternoons and nights keep the seven-hour rule. Mirrors GATE
presenze-morning-shift-voucher.ts.
"""

from app.modules.presenze.services.overnight_shift import record_voucher_punches
from app.modules.presenze.services.shift_worker_rules import (
    shift_meal_voucher,
    shift_punch_intervals,
)

MORNING_FROM = 5 * 60
MORNING_UNTIL = 9 * 60


def morning_shift(record) -> bool:
    intervals = shift_punch_intervals(record_voucher_punches(record))
    return bool(intervals) and MORNING_FROM <= intervals[0][0] < MORNING_UNTIL


def shift_voucher_entitled(record, two_extra_hours: bool) -> bool:
    return shift_meal_voucher(record) and (two_extra_hours or not morning_shift(record))
