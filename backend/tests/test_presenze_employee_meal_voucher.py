"""Employee meal voucher aligned with GATE: card overtime and the Monday afternoon return."""

from datetime import date, time
from types import SimpleNamespace

import pytest

from app.modules.presenze.models import (
    PresenzeCollaborator,
    PresenzeDailyPunch,
    PresenzeDailyRecord,
)
from app.modules.presenze.services.employee_meal_voucher import (
    afternoon_return,
    card_minutes,
    meal_voucher_extra_minutes,
    return_monday,
)
from app.modules.presenze.services.meal_vouchers import (
    apply_manual_meal_voucher,
    meal_voucher_values,
)
from app.modules.presenze.services.voucher_day import classify_voucher_day

MONDAY = date(2026, 11, 2)


def _clock(value: str) -> time | None:
    return time.fromisoformat(value) if value else None


def _spans(*rows: str) -> tuple[tuple[time | None, time | None], ...]:
    return tuple((_clock(row.split("-")[0]), _clock(row.split("-")[1])) for row in rows)


def _record(
    work_date: date = MONDAY, schedule_code: str = "RIENTRO IMP", **totals: str
) -> PresenzeDailyRecord:
    card = {
        f"CARTELLINO Gruppo Ore {label.replace('_', ' ')}": value for label, value in totals.items()
    }
    return PresenzeDailyRecord(
        work_date=work_date,
        schedule_code=schedule_code,
        raw_payload_json={"detail_day_totals": card},
    )


def _employee(*rows: str, ordinary: int = 580, extra: int = 0) -> SimpleNamespace:
    return SimpleNamespace(
        contract_kind="impiegato",
        punch_spans=_spans(*rows),
        ordinary_minutes=ordinary,
        extra_minutes=extra,
    )


def _vouchers(record: PresenzeDailyRecord, classification: SimpleNamespace) -> int:
    return meal_voucher_values(record, classification)["meal_voucher_count"]


@pytest.mark.parametrize(
    ("rows", "ordinary_card", "expected"),
    [
        (("07:30-13:55", "14:25-16:25"), None, 1),
        (("07:30-13:55", "14:25-16:24"), None, 0),
        (("07:21-13:52", "14:22-15:08", "16:16-17:37"), None, 1),
        (("07:30-10:00", "10:15-13:55", "14:30-16:00"), None, 0),
        (("11:20-12:02", "13:00-13:55", "14:39-15:08"), None, 0),
        (("07:30-13:55", "14:25-"), None, 0),
        (("07:30-13:55", "-16:30"), None, 0),
        (("07:30-17:30",), "08:25", 1),
        (("07:30-16:50",), "08:24", 0),
        (("07:30-13:56",), "06:26", 0),
        ((), "09:40", 1),
        ((), None, 0),
    ],
)
def test_rientro_monday_needs_two_hours_after_lunch_or_card_ordinary(rows, ordinary_card, expected):
    totals = {"Straordinario": "00:00"} | ({"Ordinarie": ordinary_card} if ordinary_card else {})
    assert _vouchers(_record(**totals), _employee(*rows)) == expected


def test_employee_voucher_follows_card_overtime_not_gaia_extra_hours():
    weekday = date(2026, 11, 3)
    assert _vouchers(_record(weekday, "IMP1", Straordinario="02:00"), _employee(extra=0)) == 1
    assert _vouchers(_record(weekday, "IMP1", Straordinario="01:59"), _employee(extra=300)) == 0
    assert _vouchers(_record(weekday, "IMP1", Straordinario="03:10"), _employee(ordinary=0)) == 0
    assert _vouchers(_record(date(2026, 8, 25), "IMP1", Straordinario="03:10"), _employee()) == 0


def test_monday_extra_presence_counts_only_in_the_return_season():
    assert _vouchers(_record(schedule_code="IMP1", Maggior_Presenza="02:00"), _employee()) == 1
    assert _vouchers(_record(schedule_code="IMP1", Maggior_Presenza="01:59"), _employee()) == 0
    assert _vouchers(_record(date(2026, 10, 26), Maggior_Presenza="03:00"), _employee()) == 0
    assert (
        _vouchers(
            _record(date(2027, 5, 31), schedule_code="IMP1", Maggior_Presenza="02:00"), _employee()
        )
        == 1
    )
    assert (
        _vouchers(
            _record(date(2027, 6, 7), schedule_code="IMP1", Maggior_Presenza="02:00"), _employee()
        )
        == 0
    )
    assert (
        _vouchers(
            _record(date(2026, 11, 3), Maggior_Presenza="03:00"),
            _employee("07:30-13:55", "14:25-17:40"),
        )
        == 0
    )


def test_operai_and_unknown_contracts_keep_gaia_extra_hours():
    record = _record(Straordinario="00:00")
    assert (
        meal_voucher_extra_minutes(
            record, SimpleNamespace(contract_kind="operaio", extra_minutes=130)
        )
        == 130
    )
    assert meal_voucher_extra_minutes(record, SimpleNamespace(extra_minutes=None)) == 0


def test_card_and_season_helpers():
    assert card_minutes({"CARTELLINO Gruppo Ore Straordinario": "10:05"}, "Straordinario") == 605
    assert card_minutes({"CARTELLINO Gruppo Ore Straordinario": "n/d"}, "Straordinario") == 0
    assert card_minutes({}, "Straordinario") == 0
    assert return_monday(date(2026, 10, 26)) is False
    assert return_monday(date(2026, 11, 3)) is False
    assert (
        afternoon_return(_record(schedule_code="IMP1"), _employee("07:30-13:55", "14:25-17:40"), {})
        is False
    )
    assert (
        afternoon_return(_record(), SimpleNamespace(), {"CARTELLINO Gruppo Ore Ordinarie": "08:25"})
        is True
    )


def test_classification_carries_contract_and_punches_in_time_order():
    collaborator = PresenzeCollaborator(employee_code="1", name="Prova", contract_kind="impiegato")
    record = PresenzeDailyRecord(work_date=MONDAY, schedule_code="RIENTRO IMP", raw_payload_json={})
    punches = [
        PresenzeDailyPunch(sequence=1, entry_time=time(14, 25), exit_time=time(16, 30)),
        PresenzeDailyPunch(sequence=2, entry_time=None, exit_time=None),
        PresenzeDailyPunch(sequence=3, entry_time=None, exit_time=time(13, 55)),
        PresenzeDailyPunch(sequence=4, entry_time=time(7, 30), exit_time=None),
    ]
    classification = classify_voucher_day(collaborator, record, punches, None)
    assert classification.contract_kind == "impiegato"
    assert classification.punch_spans == (
        (time(7, 30), None),
        (None, time(13, 55)),
        (time(14, 25), time(16, 30)),
        (None, None),
    )


def test_gaia_web_manual_voucher_without_a_choice_changes_nothing():
    record = _record()
    apply_manual_meal_voucher(None, record, None, 1)
    assert record.meal_voucher_audit is None
