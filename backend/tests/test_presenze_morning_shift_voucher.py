"""Morning shifts and the two extra hours (user decision of 17/12/2026)."""

from datetime import date, time
from types import SimpleNamespace

import pytest

from app.modules.presenze.services.meal_vouchers import meal_voucher_values


def shift_day(entry, exit, **extra):
    punches = [
        SimpleNamespace(entry_time=time.fromisoformat(entry), exit_time=time.fromisoformat(exit))
    ]
    return SimpleNamespace(
        **{
            "shift_worker_type": "acquaiolo",
            "shift_punches": punches,
            "schedule_code": "OPE0714",
            "work_date": date(2026, 10, 1),
            "meal_voucher_manual": False,
            "raw_payload_json": {},
            **extra,
        }
    )


def hours(extra, ordinary=420):
    return SimpleNamespace(ordinary_minutes=ordinary, extra_minutes=extra)


@pytest.mark.parametrize(
    "entry,exit,extra,entitled",
    [
        ("04:59", "12:00", 0, True),
        ("05:00", "12:00", 0, False),
        ("07:00", "14:00", 0, False),
        ("06:52", "15:00", 60, False),
        ("07:00", "16:00", 119, False),
        ("07:00", "16:00", 120, True),
        ("08:59", "15:59", 0, False),
        ("09:00", "16:00", 0, True),
        ("14:00", "21:00", 0, True),
        ("22:00", "05:00", 0, True),
    ],
)
def test_morning_needs_two_extra_hours(entry, exit, extra, entitled):
    values = meal_voucher_values(shift_day(entry, exit), hours(extra))
    assert values["meal_voucher_shift"] is entitled
    assert values["meal_voucher_count"] == int(entitled)


def test_manual_voucher_ordinary_work_and_missing_punches():
    manual = meal_voucher_values(shift_day("07:00", "14:00", meal_voucher_manual=True), hours(0))
    assert (manual["meal_voucher_count"], manual["meal_voucher_sources"]) == (1, ["manual"])
    assert (
        meal_voucher_values(shift_day("07:00", "15:00"), hours(480, 0))["meal_voucher_count"] == 0
    )
    assert (
        meal_voucher_values(shift_day("07:00", "14:00", shift_punches=[]), hours(0))[
            "meal_voucher_count"
        ]
        == 0
    )
