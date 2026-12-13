"""Individual Saturday calendars override the generic operaio monthly calendar."""

from dataclasses import dataclass, replace
from types import SimpleNamespace

from app.modules.presenze.services.inaz_assigned_calendar import (
    assigned_saturday_minutes,
    is_inaz_monthly_calendar,
)
from app.modules.presenze.services.operai_daily_policy import (
    AssignedDaySchedule,
    _complete_day_pairs,
    recognized_record_minutes,
)
from app.modules.presenze.services.operai_recognized_minutes import RecognizedOperaiMinutes
from app.modules.presenze.services.operai_rules import (
    SUMMER_SATURDAY_MINUTES,
    ResolvedOperaiRule,
    resolve_operai_rule,
    resolve_operai_schedule_code,
)
from app.modules.presenze.services.technician_operai_rules import individual_saturday_eligible


@dataclass(frozen=True)
class OperaiDayPolicy:
    rule: ResolvedOperaiRule | None
    recognized_minutes: RecognizedOperaiMinutes | None = None
    individual_saturday: bool = False
    saturday_swap: object = None


def has_individual_saturday(record, template, rules):
    return individual_saturday_eligible(record, template) and (
        is_inaz_monthly_calendar(template) or any(_is_biweekly_saturday(rule) for rule in rules)
    )


def _is_biweekly_saturday(rule):
    return (
        rule.weekday == 5
        and rule.recurrence_kind == "alternating_weeks"
        and (rule.interval_weeks or 2) == 2
        and rule.anchor_date is not None
        and rule.anchor_date.weekday() == 5
    )


def resolve_individual_operai_rule(collaborator, record, configs, individual_saturday):
    rule = resolve_operai_rule(collaborator, record, configs)
    if rule is not None or not individual_saturday:
        return rule
    if resolve_operai_schedule_code(record) not in {"SAB", "RIPTURN"}:
        return None
    # A rest-day code does not override the explicitly assigned Saturday calendar.
    scheduled_record = SimpleNamespace(work_date=record.work_date, schedule_code="OPESAB")
    return resolve_operai_rule(collaborator, scheduled_record, configs)


def build_operai_day_policy(rule, record, punches, schedule: AssignedDaySchedule, individual_saturday):
    if rule is None:
        return OperaiDayPolicy(None)
    if individual_saturday:
        scheduled = bool(schedule.matched_rules)
        minutes = SUMMER_SATURDAY_MINUTES.get(
            rule.formula_code, assigned_saturday_minutes(rule, schedule.matched_rules)
        )
        rule = replace(
            rule, expected_minutes=minutes if scheduled else 0, saturday_is_scheduled=scheduled
        )
    if individual_saturday and rule.expected_minutes == 0:
        return OperaiDayPolicy(rule, _recognize_unscheduled_saturday(punches), True)
    start = schedule.start_for(record, rule)
    return OperaiDayPolicy(
        rule,
        recognized_record_minutes(record, punches, rule, scheduled_start=start),
        individual_saturday,
    )


def _recognize_unscheduled_saturday(punches):
    pairs = _complete_day_pairs(punches)
    if not pairs:
        return None
    worked = {minute for pair in pairs for minute in pair.minutes()}
    return RecognizedOperaiMinutes(
        ordinary_minutes=0,
        overtime_minutes=len(worked),
        ordinary_night_minutes=0,
        missing_minutes=0,
        excluded_early_minutes=0,
        excluded_break_minutes=0,
        excluded_overtime_minutes=0,
    )
