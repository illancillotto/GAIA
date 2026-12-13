from dataclasses import replace
from datetime import date, time
from types import SimpleNamespace
from uuid import uuid4

import pytest

from app.modules.presenze.models import (
    PresenzeCollaborator,
    PresenzeCollaboratorScheduleAssignment,
    PresenzeDailyPunch,
    PresenzeDailyRecord,
    PresenzeScheduleRule,
    PresenzeScheduleTemplate,
)
from app.modules.presenze.services.gate_mobile_payloads import presenze_extra_minutes
from app.modules.presenze.services.operai_daily_policy import (
    AssignedDaySchedule,
    effective_extra_values,
    recognized_daily_minutes,
    recognized_record_minutes,
)
from app.modules.presenze.services.operai_rules import resolve_operai_rule
from app.modules.presenze.services.operational_quality import build_daily_operational_quality
from app.modules.presenze.services.schedule_engine import ScheduleContext, classify_daily_record


def _day(code="OPE0714", pairs=((time(6, 40), time(14, 20)),)):
    collaborator = PresenzeCollaborator(
        id=uuid4(), contract_kind="operaio", operai_group="catasto_magazzino"
    )
    record = PresenzeDailyRecord(
        id=uuid4(),
        collaborator_id=collaborator.id,
        work_date=date(2026, 9, 10),
        schedule_code=code,
        ordinary_minutes=420,
        straordinario_minutes=13,
        mpe_minutes=99,
    )
    punches = [
        PresenzeDailyPunch(entry_time=entry, exit_time=exit_time, sequence=index)
        for index, (entry, exit_time) in enumerate(pairs)
    ]
    return collaborator, record, punches


@pytest.mark.parametrize(
    ("exit_minute", "extra"),
    [(10, 0), (14, 0), (15, 15), (20, 20), (30, 30), (31, 31), (44, 44), (45, 45), (59, 59)],
)
def test_exit_policy_is_consistent_in_classification_quality_and_gate(exit_minute, extra):
    collaborator, record, punches = _day(pairs=((time(6, 40), time(14, exit_minute)),))
    result = classify_daily_record(collaborator, record, punches, None)
    quality = build_daily_operational_quality(collaborator, record, punches, classification=result)
    serialized = SimpleNamespace(**effective_extra_values(record, result))
    assert result.ordinary_minutes == 420
    assert result.extra_minutes == result.overtime_day_minutes == extra
    assert quality.mpe_minutes == extra
    assert result.recognized_minutes.excluded_early_minutes == 20
    assert presenze_extra_minutes(serialized, result) == extra
    assert presenze_extra_minutes(serialized) == extra
    assert record.straordinario_minutes == 13
    assert record.mpe_minutes == 99


@pytest.mark.parametrize("split", [False, True])
def test_lunch_is_relative_to_standard_hours_and_is_not_deducted_twice(split):
    pairs = (
        ((time(5, 15), time(12, 30)), (time(13), time(16))) if split else ((time(5, 15), time(16)),)
    )
    collaborator, record, punches = _day("OP_5.3_12.3", pairs)
    result = classify_daily_record(collaborator, record, punches, None)
    assert result.ordinary_minutes == 420
    assert result.extra_minutes == 180
    assert result.ordinary_night_minutes == 30
    assert result.night_minutes == 30
    assert result.overtime_night_minutes == 0
    assert result.recognized_minutes.excluded_break_minutes == (0 if split else 30)


def test_shift_start_is_attested_by_assignment_not_inferred_from_punches():
    collaborator, record, punches = _day(pairs=((time(5, 15), time(12, 50)),))
    template = PresenzeScheduleTemplate(id=1, is_active=True)
    assignment = PresenzeCollaboratorScheduleAssignment(
        collaborator_id=collaborator.id, template_id=1
    )
    rule = PresenzeScheduleRule(
        start_time=time(5, 30),
        end_time=time(12, 30),
        weekday=3,
        recurrence_kind="weekly",
        applies_on_holiday=False,
    )
    context = ScheduleContext({}, {str(collaborator.id): [assignment]}, {1: template}, {1: [rule]})
    result = classify_daily_record(collaborator, record, punches, context)
    quality = build_daily_operational_quality(collaborator, record, punches, classification=result)
    assert result.ordinary_minutes == 420
    assert result.ordinary_night_minutes == 30
    assert result.extra_minutes == quality.mpe_minutes == 20
    assert quality.missing_minutes == 0


@pytest.mark.parametrize("exit_time,ordinary,missing", [(time(13, 3), 420, 0), (time(12), 360, 60)])
def test_imported_six_to_thirteen_day_overrides_different_generic_calendar(exit_time, ordinary, missing):
    collaborator, record, punches = _day("OPE0613", ((time(5, 51), exit_time),))
    record.work_date = date(2026, 10, 14)
    record.raw_payload_json = {"detail_effective_schedule": None, "detail_error": "timeout"}
    template = PresenzeScheduleTemplate(id=1, code="OPE0714_1E3SAB", is_active=True)
    assignment = PresenzeCollaboratorScheduleAssignment(collaborator_id=collaborator.id, template_id=1)
    rule = PresenzeScheduleRule(start_time=time(7), end_time=time(14), weekday=2,
                               recurrence_kind="weekly", applies_on_holiday=False)
    context = ScheduleContext({}, {str(collaborator.id): [assignment]}, {1: template}, {1: [rule]})
    result = classify_daily_record(collaborator, record, punches, context)
    assert result.ordinary_minutes == ordinary
    assert result.recognized_minutes.missing_minutes == missing
    assert result.recognized_minutes.excluded_early_minutes == 9
    assert result.extra_minutes == 0


@pytest.mark.parametrize("template", [None, "CUSTOM", "OPE0613", "OPE0613_CUSTOM"])
def test_same_or_unrecognized_template_preserves_attested_assignment(template):
    collaborator, record, _ = _day("OPE0613")
    rule = resolve_operai_rule(collaborator, record)
    calendar = PresenzeScheduleTemplate(code=template)
    matched = PresenzeScheduleRule(start_time=time(5, 30))
    assert AssignedDaySchedule(calendar, [matched]).start_for(record, rule) == time(5, 30)
    assert AssignedDaySchedule(calendar, []).start_for(record, rule) is None


def test_different_weekday_code_does_not_rewrite_an_individual_saturday_calendar():
    collaborator, record, _ = _day("OPE0613")
    record.work_date = date(2026, 10, 17)
    rule = resolve_operai_rule(collaborator, record)
    schedule = AssignedDaySchedule(
        PresenzeScheduleTemplate(code="OPE0714_1E3SAB"), [PresenzeScheduleRule(start_time=time(5, 30))]
    )
    assert schedule.start_for(record, rule) == time(5, 30)


@pytest.mark.parametrize(
    ("mpe", "straordinario", "extra"), [(0, None, 0), (5, None, 5), (None, 30, 50)]
)
def test_explicit_authorized_adjustments_remain_distinct_from_imported_minutes(
    mpe, straordinario, extra
):
    collaborator, record, punches = _day()
    record.override_mpe_minutes = mpe
    record.override_straordinario_minutes = straordinario
    result = classify_daily_record(collaborator, record, punches, None)
    serialized = SimpleNamespace(**effective_extra_values(record, result))
    assert result.extra_minutes == extra
    assert presenze_extra_minutes(serialized) == extra
    assert presenze_extra_minutes(serialized, result) == extra


def test_imported_larger_extra_does_not_override_canonical_zero():
    collaborator, record, punches = _day(pairs=((time(6, 40), time(14, 10)),))
    result = classify_daily_record(collaborator, record, punches, None)
    assert presenze_extra_minutes(SimpleNamespace(effective_extra_minutes=99), result) == 0


@pytest.mark.parametrize(
    "pairs", [(), ((None, time(14)),), ((time(7), None),), ((time(22), time(6)),)]
)
def test_missing_or_overnight_pairs_do_not_invent_a_daytime_recognition(pairs):
    collaborator, record, punches = _day(pairs=pairs)
    rule = resolve_operai_rule(collaborator, record)
    assert recognized_daily_minutes(punches, rule) is None


def test_unknown_schedule_and_zero_standard_are_not_guessed():
    collaborator, record, punches = _day()
    rule = resolve_operai_rule(collaborator, record)
    assert recognized_daily_minutes(punches, replace(rule, formula_code="UNKNOWN")) is None
    assert recognized_daily_minutes(punches, replace(rule, expected_minutes=0)) is None
    assert recognized_daily_minutes(punches, rule, scheduled_start=time(23)) is None


def test_unrecognized_classification_preserves_legacy_effective_values():
    _, record, _ = _day()
    assert effective_extra_values(record, SimpleNamespace()) == {
        "effective_straordinario_minutes": 13,
        "effective_mpe_minutes": 99,
        "effective_extra_minutes": 112,
    }
    record.override_straordinario_minutes = 0
    record.override_mpe_minutes = 0
    assert effective_extra_values(record, SimpleNamespace())["effective_extra_minutes"] is None


@pytest.mark.parametrize(
    ("imported", "override", "mpe", "mpe_override", "expected"),
    [
        (None, None, None, None, (None, None, None)),
        (None, None, 7, None, (None, 7, 7)),
        (13, None, None, None, (13, None, 13)),
        (13, -13, 99, None, (-13, 99, 86)),
        (13, 5, 99, -5, (5, -5, None)),
        (0, None, 0, None, (0, 0, None)),
    ],
)
def test_legacy_effective_values_keep_none_and_zero_totals(
    imported, override, mpe, mpe_override, expected
):
    record = PresenzeDailyRecord(
        straordinario_minutes=imported,
        override_straordinario_minutes=override,
        mpe_minutes=mpe,
        override_mpe_minutes=mpe_override,
    )
    keys = ("effective_straordinario_minutes", "effective_mpe_minutes", "effective_extra_minutes")
    assert effective_extra_values(record, SimpleNamespace(source="inaz")) == dict(
        zip(keys, expected, strict=True)
    )


@pytest.mark.parametrize(
    ("imported", "override", "straordinario"), [(None, None, 0), (20, None, 20), (20, -4, -4)]
)
def test_pending_request_values_default_missing_straordinario_to_zero(
    imported, override, straordinario
):
    record = PresenzeDailyRecord(
        straordinario_minutes=imported, override_straordinario_minutes=override, mpe_minutes=99
    )
    classification = SimpleNamespace(
        source="pending_punch_request", extra_minutes=30, ordinary_minutes=None
    )
    assert effective_extra_values(record, classification) == {
        "effective_straordinario_minutes": straordinario,
        "effective_mpe_minutes": 30 - straordinario,
        "effective_extra_minutes": 30,
        "ordinary_minutes": None,
    }


@pytest.mark.parametrize(("override", "straordinario"), [(None, 0), (-6, 0), (6, 6)])
def test_recognized_values_clamp_override_straordinario(override, straordinario):
    record = PresenzeDailyRecord(straordinario_minutes=50, override_straordinario_minutes=override)
    classification = SimpleNamespace(
        recognized_minutes=1, source="pending_punch_request", extra_minutes=10, ordinary_minutes=420
    )
    assert effective_extra_values(record, classification) == {
        "effective_straordinario_minutes": straordinario,
        "effective_mpe_minutes": 10 - straordinario,
        "effective_extra_minutes": 10,
        "ordinary_minutes": 420,
        "operational_mpe_minutes": 10 - straordinario,
    }


def test_impiegato_keeps_imported_extra_and_early_punches():
    collaborator, record, punches = _day()
    collaborator.contract_kind = "impiegato"
    result = classify_daily_record(collaborator, record, punches, None)
    assert result.recognized_minutes is None
    assert result.extra_minutes == 112
    assert presenze_extra_minutes(SimpleNamespace(effective_extra_minutes=150), result) == 150


def test_lunch_starts_after_standard_hours_are_completed_when_arriving_late():
    collaborator, record, punches = _day(pairs=((time(7, 20), time(16)),))
    result = classify_daily_record(collaborator, record, punches, None)
    assert result.ordinary_minutes == 420
    assert result.extra_minutes == 70
    assert result.recognized_minutes.excluded_break_minutes == 30


@pytest.mark.parametrize(
    ("code", "entry", "exit_time", "extra", "excluded_break"),
    [
        ("OPE0613", time(6), time(14, 30), 90, 0),
        ("OPE0613", time(6), time(15), 120, 0),
        ("OPE0613", time(6), time(15, 59), 179, 0),
        ("OPE0613", time(6), time(16), 150, 30),
        ("OPE0613", time(6), time(16, 1), 151, 30),
        ("OPE0714", time(7), time(15), 60, 0),
        ("OPE0714", time(7), time(15, 59), 119, 0),
        ("OPE0714", time(7), time(16), 90, 30),
        ("OPE0714", time(7), time(16, 1), 91, 30),
        ("OPE0714", time(7), time(17), 150, 30),
        ("OP_5.3_12.3", time(5, 30), time(15, 59), 209, 0),
        ("OP_5.3_12.3", time(5, 30), time(16), 180, 30),
    ],
)
def test_lunch_starts_at_fixed_1600_inclusive_for_all_daytime_shifts(
    code, entry, exit_time, extra, excluded_break
):
    collaborator, record, punches = _day(code, ((entry, exit_time),))
    result = classify_daily_record(collaborator, record, punches, None)
    quality = build_daily_operational_quality(collaborator, record, punches, classification=result)
    assert result.ordinary_minutes == 420
    assert result.extra_minutes == result.overtime_day_minutes == quality.mpe_minutes == extra
    assert result.recognized_minutes.excluded_break_minutes == excluded_break
    serialized = SimpleNamespace(**effective_extra_values(record, result))
    assert presenze_extra_minutes(serialized, result) == extra


def test_punched_lunch_before_1600_is_still_excluded_from_worked_time():
    collaborator, record, punches = _day("OPE0613", ((time(6), time(13)), (time(13, 30), time(15))))
    result = classify_daily_record(collaborator, record, punches, None)
    assert result.ordinary_minutes == 420
    assert result.extra_minutes == 90
    assert result.recognized_minutes.excluded_break_minutes == 0


def test_exit_at_1600_without_completed_standard_hours_does_not_deduct_lunch():
    collaborator, record, punches = _day(pairs=((time(10), time(16)),))
    result = classify_daily_record(collaborator, record, punches, None)
    assert result.ordinary_minutes == 360
    assert result.extra_minutes == 0
    assert result.recognized_minutes.missing_minutes == 60
    assert result.recognized_minutes.excluded_break_minutes == 0


def test_lunch_interval_is_clipped_at_day_end_for_late_standard_completion():
    collaborator, record, punches = _day(pairs=((time(16, 50), time(23, 59)),))
    result = classify_daily_record(collaborator, record, punches, None)
    assert result.ordinary_minutes == 420
    assert result.extra_minutes == 0
    assert result.recognized_minutes.excluded_break_minutes == 9


def test_early_exit_preserves_missing_hours_without_lunch_deduction():
    collaborator, record, punches = _day(pairs=((time(6, 40), time(13)),))
    result = classify_daily_record(collaborator, record, punches, None)
    assert result.ordinary_minutes == 360
    assert result.extra_minutes == 0
    assert result.recognized_minutes.missing_minutes == 60
    assert result.recognized_minutes.excluded_break_minutes == 0


def test_overnight_work_keeps_existing_classification_without_a_daytime_lunch():
    collaborator, record, punches = _day("OP_5.3_12.3", ((time(22), time(5, 30)),))
    result = classify_daily_record(collaborator, record, punches, None)
    assert result.recognized_minutes is None
    assert result.source == "operai_formula"
    assert result.ordinary_minutes == 420
    assert result.extra_minutes == 30


@pytest.mark.parametrize(
    ("entry", "exit_time", "extra"),
    [(time(5, 50), time(13, 10), 0), (time(5, 44), time(13), 0),
     (time(5, 40), time(13, 14), 0), (time(5, 40), time(13, 15), 15),
     (time(5, 40), time(13, 26), 26)],
)
def test_alternative_template_starts_do_not_authorize_early_overtime(entry, exit_time, extra):
    collaborator, record, punches = _day("OPE0613", ((entry, exit_time),))
    template = PresenzeScheduleTemplate(id=1, is_active=True)
    assignment = PresenzeCollaboratorScheduleAssignment(
        collaborator_id=collaborator.id, template_id=1
    )
    rules = [PresenzeScheduleRule(
        start_time=start, end_time=end, weekday=3,
        recurrence_kind="weekly", applies_on_holiday=False,
    ) for start, end in [(time(5, 30), time(12, 30)), (time(7), time(14))]]
    context = ScheduleContext({}, {str(collaborator.id): [assignment]}, {1: template}, {1: rules})
    result = classify_daily_record(collaborator, record, punches, context)
    quality = build_daily_operational_quality(collaborator, record, punches, classification=result)
    assert result.ordinary_minutes == 420
    assert result.ordinary_night_minutes == 0
    assert result.extra_minutes == result.overtime_day_minutes == quality.mpe_minutes == extra
    assert presenze_extra_minutes(SimpleNamespace(effective_extra_minutes=99), result) == extra


@pytest.mark.parametrize("group", [None, "agrario", "catasto_magazzino"])
@pytest.mark.parametrize(
    ("code", "entry", "exit_time", "day", "ordinary", "extra", "night"),
    [("OPEF0613", time(6, 4), time(13, 6), 6, 420, 0, 0),
     ("OPEF0613", time(5, 45), time(13, 15), 6, 420, 15, 0),
     ("OPESACE", time(5, 49), time(12), 29, 360, 0, 0),
     ("OPESACE", time(5, 49), time(12, 15), 29, 360, 15, 0),
     ("OPSABE", time(5, 45), time(12, 44), 29, 390, 0, 0),
     ("OPSABE", time(5, 45), time(12, 45), 29, 390, 15, 0),
     ("OSAB5.3_11.3", time(5, 15), time(11, 44), 8, 360, 0, 30),
     ("OSAB5.3_11.3", time(5, 15), time(11, 45), 8, 360, 15, 30)],
)
def test_effective_summer_variants_use_daily_duration_and_same_overtime_policy(
    group, code, entry, exit_time, day, ordinary, extra, night
):
    collaborator, record, punches = _day(code, ((entry, exit_time),))
    collaborator.operai_group = group
    record.work_date = date(2026, 8, day)
    result = classify_daily_record(collaborator, record, punches, None)
    assert result.ordinary_minutes == ordinary
    assert result.extra_minutes == result.overtime_day_minutes == extra
    assert result.ordinary_night_minutes == night
    assert presenze_extra_minutes(SimpleNamespace(effective_extra_minutes=99), result) == extra


@pytest.mark.parametrize(
    ("entry", "exit_time", "ordinary", "extra"),
    [(time(5, 35), time(17, 30), 420, 240),
     (time(5, 59), time(13, 14), 420, 0),
     (time(6), time(13, 15), 420, 15),
     (time(5, 30), time(13), 360, 0),
     (time(6, 1), time(14, 15), 420, 15),
     (time(5, 45), time(12, 59), 359, 0),
     (time(5, 45), time(22, 1), 420, 451)],
)
def test_confirmed_summer_switch_excludes_early_minutes(entry, exit_time, ordinary, extra):
    collaborator, record, punches = _day("OPE0714", ((entry, exit_time),))
    result = classify_daily_record(collaborator, record, punches, None)
    assert result.ordinary_minutes == ordinary
    assert result.ordinary_night_minutes == 0
    assert result.extra_minutes == result.overtime_day_minutes == extra


@pytest.mark.parametrize("effective", ["OPE0613 - NOFLEX", "OPE0714 - NOFLEX", "", None])
def test_daily_effective_schedule_supersedes_generic_seasonal_template(effective):
    collaborator, record, punches = _day("OPE0613", ((time(5, 50), time(13, 10)),))
    record.raw_payload_json = {"detail_effective_schedule": effective}
    template = PresenzeScheduleTemplate(id=1, is_active=True)
    assignment = PresenzeCollaboratorScheduleAssignment(
        collaborator_id=collaborator.id, template_id=1
    )
    rule = PresenzeScheduleRule(
        start_time=time(5, 30), end_time=time(12, 30), weekday=3,
        recurrence_kind="weekly", applies_on_holiday=False,
    )
    context = ScheduleContext({}, {str(collaborator.id): [assignment]}, {1: template}, {1: [rule]})
    result = classify_daily_record(collaborator, record, punches, context)
    assert result.extra_minutes == (0 if effective == "OPE0613 - NOFLEX" else 20)
    assert result.ordinary_night_minutes == (0 if effective == "OPE0613 - NOFLEX" else 10)


@pytest.mark.parametrize("code", ["OPE0613", "OPEF0613", "OP_5.3_12.3"])
def test_explicit_seven_hour_shift_on_saturday_excludes_early_minutes(code):
    entry, exit_time = (time(5, 10), time(12, 40)) if code == "OP_5.3_12.3" else (time(5, 40), time(13, 10))
    collaborator, record, punches = _day(code, ((entry, exit_time),))
    record.work_date = date(2026, 8, 8)
    result = classify_daily_record(collaborator, record, punches, None)
    assert result.ordinary_minutes == 420
    assert result.extra_minutes == 0
    assert result.recognized_minutes.excluded_early_minutes == 20


@pytest.mark.parametrize(
    ("entry", "exit_time", "ordinary", "extra"),
    [
        (time(6, 46), time(13, 55), 420, 0),
        (time(6, 46), time(13, 54), 419, 0),
        (time(6, 58), time(13, 55), 417, 0),
        (time(7), time(13, 55), 415, 0),
        (time(6, 46), time(14, 15), 420, 15),
    ],
)
def test_flexible_operaio_compensates_early_departure_only(entry, exit_time, ordinary, extra):
    collaborator, record, punches = _day(pairs=((entry, exit_time),))
    record.work_date = date(2026, 11, 9)
    record.raw_payload_json = {"detail_schedule_type": "Flessibile", "detail_time_slots": "07:00 - 14:00"}
    classification = classify_daily_record(collaborator, record, punches, None)
    assert classification.ordinary_minutes == ordinary
    assert classification.extra_minutes == extra
    quality = build_daily_operational_quality(collaborator, record, punches)
    assert quality.worked_minutes == ordinary + extra
    assert quality.missing_minutes == 420 - ordinary


@pytest.mark.parametrize("when,slots,kind", [
    (date(2026, 9, 6), "07:00 - 14:00", "Flessibile"),
    (date(2026, 11, 9), "06:00 - 13:00", "Flessibile"),
    (date(2026, 11, 9), "07:00 - 14:00", "Rigido"),
])
def test_flex_requires_matching_attested_slot_and_effective_date(when, slots, kind):
    collaborator, record, punches = _day(pairs=((time(6, 46), time(13, 55)),))
    record.work_date = when
    record.raw_payload_json = {"detail_schedule_type": kind, "detail_time_slots": slots}
    rule = resolve_operai_rule(collaborator, record)
    if when.weekday() == 6:
        rule = replace(rule, expected_minutes=420)
    assert recognized_record_minutes(record, punches, rule).ordinary_minutes == 415


@pytest.mark.parametrize("description,ordinary", [
    ("OPE0714 - (EXNO)FLEX OPE 7 ore x 5 gg", 420),
    ("OPE0714 - ORDINARIO", 415),
    ("OPE0613 - FLEX OPE", 415),
    (None, 415),
])
def test_operaio_effective_flex_code_when_slot_is_absent(description, ordinary):
    collaborator, record, punches = _day(pairs=((time(6, 46), time(13, 55)),))
    record.raw_payload_json = {"detail_effective_schedule": description}
    classification = classify_daily_record(collaborator, record, punches, None)
    assert classification.ordinary_minutes == ordinary
    assert classification.extra_minutes == 0
