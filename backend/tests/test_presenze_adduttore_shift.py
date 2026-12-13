"""Adduttore shifts rebuilt from the first entry on fixed ADD_ schedules (HR, 10/12/2026)."""

from datetime import date, time
from types import SimpleNamespace

import pytest

from app.modules.presenze.services.adduttore_shift import adduttore_slots
from app.modules.presenze.services.shift_worker_rules import shift_classification, shift_quality


def day(code, slots, entry, exit_, theory=420):
    punches = [SimpleNamespace(entry_time=time.fromisoformat(entry), exit_time=time.fromisoformat(exit_))]
    record = SimpleNamespace(
        shift_worker_type="adduttore", shift_punches=punches, schedule_code=code, teo_minutes=theory,
        justified_minutes=0, absence_minutes=0, work_date=date(2026, 11, 5), meal_voucher_manual=False,
        raw_payload_json={"detail_time_slots": slots}, request_description=None, request_status=None,
        resolved_absence_cause=None,
    )
    quality = shift_quality(record, punches)
    result = shift_classification(
        record, punches, special_day=False, holiday_kind=None, grants_recovery_day=False
    )
    return quality, result


@pytest.mark.parametrize(
    "code,slots,entry,exit_,theory,ordinary,extra,missing,status,rebuilt",
    [
        # Ortu 5/11: ADD_7 is 03:30-10:30, the shift ran 02:45-09:45; 15 minutes after it do not count.
        ("ADD_7", "03:30 - 10:30", "02:45", "10:00", 420, 420, 0, 0, "in_analysis", "02:45-09:45"),
        # Ortu 3/11: in at 02:32 and out at 09:47.
        ("ADD_7", "03:30-10:30", "02:32", "09:47", 420, 420, 0, 0, "in_analysis", "02:32-09:32"),
        # Serra 6/11: ADD_8 is 10:30-17:30, 07:44-14:45 is seven hours and one minute.
        ("ADD_8", "10:30-17:30", "07:44", "14:45", 420, 420, 0, 0, "in_analysis", "07:44-14:44"),
        # Overtime to authorize starts at 30 minutes after the rebuilt shift (HR, 10/12/2026).
        ("ADD_7", "03:30-10:30", "02:30", "09:59", 420, 420, 0, 0, "in_analysis", "02:30-09:30"),
        ("ADD_7", "03:30-10:30", "02:30", "10:00", 420, 420, 30, 0, "in_analysis", "02:30-09:30"),
        # Out before seven hours from the first entry: the minutes are really missing.
        ("ADD_8", "10:30-17:30", "09:30", "16:00", 420, 390, 0, 30, "blocking", "09:30-16:30"),
        # ADD_10 crosses midnight with an eight-hour theory.
        ("ADD_10", "17:30" + chr(0x2013) + "01:30", "17:20", "01:20", 480, 480, 0, 0, "in_analysis", "17:20-01:20"),
        ("ADD_7", "03:30-10:30", "03:30", "10:30", 420, 420, 0, 0, "ok", None),
    ],
)
def test_fixed_add_schedule_starts_at_the_first_entry(
    code, slots, entry, exit_, theory, ordinary, extra, missing, status, rebuilt
):
    quality, result = day(code, slots, entry, exit_, theory)
    assert result.ordinary_minutes == ordinary
    assert result.extra_minutes == extra
    assert quality.missing_minutes == missing
    assert quality.status == status
    note = f"Turno adduttore ricostruito dalle timbrature {rebuilt}: registrare l'orario in INAZ"
    assert (note in quality.notes) is (rebuilt is not None)


@pytest.mark.parametrize("code", ["OPE0714", "ADD_4", "ADD_5", "ADD_SM"])
def test_other_schedules_keep_the_inaz_slots(code):
    quality, result = day(code, "07:00-14:00", "02:43", "10:00")
    assert result.ordinary_minutes == 180
    assert not any("ricostruito" in note for note in quality.notes)


def test_without_punches_or_theory_the_slots_are_unchanged():
    record = SimpleNamespace(schedule_code="ADD_7")
    assert adduttore_slots(record, None, "03:30-10:30", 420) == "03:30-10:30"
    assert adduttore_slots(record, [(163, 600)], "03:30-10:30", None) == "03:30-10:30"
    assert adduttore_slots(SimpleNamespace(), [(163, 600)], None, 420) is None


def test_technicians_on_add_codes_keep_the_inaz_slots():
    record = SimpleNamespace(
        schedule_code="ADD_7", shift_worker_type="acquaiolo", work_date=date(2026, 11, 5)
    )
    assert adduttore_slots(record, [(163, 600)], "03:30-10:30", 420) == "03:30-10:30"
