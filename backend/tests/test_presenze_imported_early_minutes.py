from datetime import date
from types import SimpleNamespace

import pytest

from app.modules.presenze.services.impiegati_pending_overtime import effective_inaz_mpe_minutes
from app.modules.presenze.services.shift_worker_rules import shift_classification, shift_quality


def _record(code="OPESAC", mpe=6, slots="07:00 - 13:00", punches=(("06:47", "13:01"),)):
    rows = [{"entry": entry, "exit": exit_} for entry, exit_ in punches]
    return SimpleNamespace(
        schedule_code=code,
        mpe_minutes=mpe,
        stato="Giornata regolare",
        raw_payload_json={"detail_time_slots": slots, "punches": rows},
    )


@pytest.mark.parametrize(
    "values,expected",
    [
        ({}, 1),
        ({"mpe": 11, "punches": (("06:49", "13:00"),)}, 0),
        ({"mpe": 9, "punches": (("07:44", "13:09"),)}, 9),
        ({"mpe": 40, "punches": (("06:50", "13:00"), ("14:00", "14:30"))}, 30),
        (
            {
                "code": "IRRSEA",
                "mpe": 22,
                "slots": "13:00 - 20:00",
                "punches": (("12:39", "20:01"),),
            },
            1,
        ),
        ({"mpe": None}, None),
        # A service trip is not proven by punches and keeps the INAZ amount.
        ({"mpe": 665, "punches": (("06:53", "12:14"),)}, 665),
        # Employees keep the flexible INAZ band.
        ({"code": "IMP1"}, 6),
        ({"slots": None}, 6),
        ({"slots": "07:00 - 10:00 / 11:00 - 14:00"}, 6),
        ({"punches": ()}, 6),
        ({"punches": (("06:47", None),)}, 6),
    ],
)
def test_imported_operaio_extra_excludes_early_minutes(values, expected):
    assert effective_inaz_mpe_minutes(_record(**values)) == expected


def test_imported_extra_without_detail_is_unchanged():
    record = _record()
    record.raw_payload_json = None
    assert effective_inaz_mpe_minutes(record) == 6


@pytest.mark.parametrize(
    "code,detail",
    [
        ("DOM", {}),
        (
            "ADD_5",
            {
                "detail_schedule_type": "Libero",
                "detail_time_slots": "06:00 - 12:00 / 16:00 - 20:00",
            },
        ),
    ],
)
def test_shift_work_without_a_scheduled_start_keeps_its_extra(code, detail):
    record = SimpleNamespace(
        schedule_code=code,
        shift_worker_type="acquaiolo",
        raw_payload_json=detail,
        request_description=None,
        resolved_absence_cause=None,
        work_date=date(2026, 9, 13),
    )
    punches = [SimpleNamespace(entry_time=_clock(6, 55), exit_time=_clock(19, 0))]
    result = shift_classification(
        record, punches, special_day=True, holiday_kind=None, grants_recovery_day=False
    )
    assert (result.ordinary_minutes, result.extra_minutes) == (420, 305)
    assert result.shift_overtime_attested is False
    assert shift_quality(record, punches).mpe_minutes == 305


def _clock(hour, minute):
    return SimpleNamespace(hour=hour, minute=minute)
