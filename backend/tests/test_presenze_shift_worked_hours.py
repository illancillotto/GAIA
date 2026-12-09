"""From November 2026 shift workers are paid the punched hours up to the shift theory."""

from datetime import date, time
from types import SimpleNamespace

import pytest

from app.modules.presenze.services.operai_daily_policy import effective_extra_values
from app.modules.presenze.services.shift_worked_hours import (
    shift_counted_intervals,
    shift_worked_intervals,
)
from app.modules.presenze.services.shift_worker_rules import (
    shift_classification,
    shift_quality_values,
)


def punch(start, end):
    return SimpleNamespace(
        entry_time=time(start // 60, start % 60), exit_time=time(end // 60, end % 60)
    )


def record(work_date, schedule_code="ADD_8", slots="10:30 - 17:30"):
    return SimpleNamespace(
        schedule_code=schedule_code,
        work_date=work_date,
        shift_worker_type="acquaiolo",
        raw_payload_json={"detail_time_slots": slots, "detail_schedule_type": "Rigido"},
        request_description=None,
        resolved_absence_cause=None,
        override_straordinario_minutes=None,
        override_mpe_minutes=None,
        mpe_minutes=0,
        absence_minutes=0,
        justified_minutes=0,
    )


def classify(day, punches):
    return shift_classification(
        day, punches, special_day=False, holiday_kind=None, grants_recovery_day=False
    )


@pytest.mark.parametrize(
    "start,end,ordinary,night,missing",
    [
        # Serra 03/11/2026: ADD_8 10:30-17:30, present 09:33-17:00 (7:27).
        (573, 1020, 420, 0, 0),
        # 13/11/2026: OPE0714 07-14, present 02:43-10:00; the night hours are ordinary night.
        (163, 600, 420, 197, 0),
        # A short day still misses the shift theory.
        (573, 900, 327, 0, 93),
    ],
)
def test_punched_hours_count_up_to_the_theory_without_overtime(
    start, end, ordinary, night, missing
):
    day = record(date(2026, 11, 3))
    result = classify(day, [punch(start, end)])
    assert result.ordinary_minutes == ordinary
    assert result.ordinary_night_minutes == night
    assert result.extra_minutes == result.overtime_day_minutes == result.overtime_night_minutes == 0
    assert result.source == "shift-ccnl-v4"
    assert effective_extra_values(day, result)["effective_extra_minutes"] == 0
    assert shift_quality_values(day, [punch(start, end)])["missing_minutes"] == missing
    day.override_straordinario_minutes = 30
    assert effective_extra_values(day, result)["effective_extra_minutes"] == 30


def test_october_keeps_the_time_slot_rule():
    result = classify(record(date(2026, 10, 27)), [punch(573, 1020)])
    assert result.ordinary_minutes == 390


def test_worked_intervals_stop_at_the_theory():
    assert shift_worked_intervals([(360, 600), (660, 900)], 420) == ([(360, 600), (660, 840)], True)
    assert shift_worked_intervals([(360, 780), (840, 900)], 420) == ([(360, 780)], True)
    assert shift_worked_intervals(None, 420) == (None, False)
    assert shift_worked_intervals([(360, 780)], None) == ([(360, 780)], False)
    assert shift_counted_intervals(SimpleNamespace(), [(360, 780)], 420) == ([(360, 780)], True)
