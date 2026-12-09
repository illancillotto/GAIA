"""Repeated badge swipes on shift days."""

from datetime import date, time
from types import SimpleNamespace

import pytest

from app.modules.presenze.services.shift_worker_rules import (
    shift_classification,
    shift_meal_voucher,
    shift_punch_intervals,
    shift_quality,
)


def rows(*pairs):
    return [
        SimpleNamespace(
            entry_time=time.fromisoformat(entry) if entry else None,
            exit_time=time.fromisoformat(exit_) if exit_ else None,
        )
        for entry, exit_ in pairs
    ]


# Open rows are rebuilt in time order (punch_time_order.py).
@pytest.mark.parametrize(
    "pairs,expected",
    [
        ([("06:52", "14:01"), (None, "14:02")], [(412, 841)]),
        ([("06:52", "14:01"), (None, "14:02"), (None, "14:11")], [(412, 841)]),
        ([("06:53", None), ("06:55", "14:00")], [(415, 840)]),
        ([(None, "00:02"), ("17:00", "23:58")], [(1020, 1438)]),
        ([("06:52", "14:01"), (None, "14:12")], [(412, 841)]),
        ([("06:55", "12:07"), (None, "14:01")], [(415, 727)]),
        ([("06:52", "14:01"), (None, "13:59")], [(412, 841)]),
        ([("06:52", "14:01"), ("14:02", None)], [(412, 841)]),
        ([("06:52", "14:01"), (None, None)], [(412, 841)]),
        ([(None, "14:01"), (None, "14:02")], None),
        ([("06:52", "14:01"), ("14:02", "14:02")], None),
    ],
)
def test_only_a_close_repetition_of_a_complete_pair_is_ignored(pairs, expected):
    assert shift_punch_intervals(rows(*pairs)) == expected


def test_second_exit_keeps_hours_and_voucher():
    punches = rows(("06:52", "14:01"), (None, "14:02"))
    record = SimpleNamespace(
        shift_worker_type="acquaiolo",
        shift_punches=punches,
        schedule_code="OPE0714",
        justified_minutes=0,
        absence_minutes=420,
        work_date=date(2026, 11, 24),
        raw_payload_json={
            "detail_time_slots": "07:00 - 14:00",
            "detail_schedule_type": "Flessibile",
        },
        request_description="Inserimento - 06:52 E",
        request_status="ACC",
        resolved_absence_cause=None,
    )
    quality = shift_quality(record, punches)
    assert (quality.status, quality.worked_minutes, quality.missing_minutes) == ("ok", 429, 0)
    result = shift_classification(
        record, punches, special_day=False, holiday_kind=None, grants_recovery_day=False
    )
    assert (result.ordinary_minutes, result.extra_minutes) == (420, 0)
    assert shift_meal_voucher(record)
