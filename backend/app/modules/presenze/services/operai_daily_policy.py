"""Daily operaio payroll policy, separate from imported INAZ punch data."""

from __future__ import annotations

import re
from dataclasses import dataclass, replace
from datetime import date, time

from app.modules.presenze.models import (
    PresenzeDailyPunch,
    PresenzeDailyRecord,
    PresenzeScheduleRule,
    PresenzeScheduleTemplate,
)
from app.modules.presenze.services.impiegati_pending_overtime import effective_inaz_mpe_minutes
from app.modules.presenze.services.operai_recognized_minutes import (
    DayMinuteInterval,
    RecognizedOperaiMinutes,
    recognize_operai_day,
)
from app.modules.presenze.services.operai_rules import ResolvedOperaiRule
from app.modules.presenze.services.parser import (
    extract_detail_payload,
    parse_schedule_code_from_detail,
)

# Nominal starts from the effective INAZ schedule. An unambiguous assignment
# is used when the imported day does not attest its own effective schedule.
SCHEDULE_STARTS = {
    "OPE0714": 420,
    "OPE0613": 360,
    "OPEF0613": 360,
    "OPE0736": 380,
    "OP_5.3_12.3": 330,
    "OPESAB": 420,
    "OSAB5.3_12.3": 330,
    "OPESACE": 360,
    "OPSABE": 360,
    "OSAB5.3_11.3": 330,
}
SCHEDULE_FORMULA = re.compile(
    "^(" + "|".join(re.escape(code) for code in SCHEDULE_STARTS) + r")(?:_|$)"
)


@dataclass(frozen=True)
class AssignedDaySchedule:
    """Template and rules that actually matched the imported work day."""

    template: PresenzeScheduleTemplate | None
    matched_rules: list[PresenzeScheduleRule]

    def start_for(self, record: PresenzeDailyRecord, rule: ResolvedOperaiRule) -> time | None:
        if _effective_schedule_matches(record.raw_payload_json, rule.formula_code):
            return None
        if self._weekday_formula_conflicts(record, rule.formula_code):
            return None
        starts = {item.start_time for item in self.matched_rules}
        return next(iter(starts)) if len(starts) == 1 else None

    def _weekday_formula_conflicts(self, record: PresenzeDailyRecord, formula: str) -> bool:
        # Saturday assignments and custom templates retain their own start.
        if record.work_date.weekday() >= 5 or formula not in SCHEDULE_STARTS:
            return False
        code = getattr(self.template, "code", None)
        match = SCHEDULE_FORMULA.match(code or "")
        return match is not None and match[1] != formula


def _effective_schedule_matches(payload: object, formula: str) -> bool:
    if not isinstance(payload, dict):
        return False
    detail = extract_detail_payload(payload)
    return parse_schedule_code_from_detail(detail.get("effective_schedule")) == formula


def recognized_daily_minutes(
    punches: list[PresenzeDailyPunch],
    rule: ResolvedOperaiRule,
    *,
    scheduled_start: time | None = None,
) -> RecognizedOperaiMinutes | None:
    return recognized_record_minutes(None, punches, rule, scheduled_start=scheduled_start)


def recognized_record_minutes(record, punches, rule, *, scheduled_start=None):
    start = (
        _minute(scheduled_start)
        if scheduled_start is not None
        else SCHEDULE_STARTS.get(rule.formula_code)
    )
    if start is None or rule.expected_minutes <= 0:
        return None
    pairs = _complete_day_pairs(punches)
    start = _effective_summer_start(start, rule.formula_code, pairs)
    end = start + rule.expected_minutes
    if not pairs or end > 1440:
        return None
    unpaid = _lunch_intervals(pairs, start, rule.expected_minutes)
    shift = DayMinuteInterval(start, end)
    result = recognize_operai_day(
        pairs,
        shift=shift,
        overtime_step_minutes=1,
        unpaid_intervals=unpaid,
    )
    return _credit_early_exit(result, pairs, shift, _ordinary_entry_flex(record, start, end))


def _ordinary_entry_flex(record, start, end):
    if record is None or record.work_date < date(2026, 9, 7):
        return 0
    raw = record.raw_payload_json
    if not isinstance(raw, dict):
        return 0
    kind = raw.get("detail_schedule_type")
    slots = raw.get("detail_time_slots")
    if not kind and not slots:
        return _effective_code_flex(raw.get("detail_effective_schedule"), record.schedule_code, start)
    slot = f"{start // 60:02}:{start % 60:02}-{end // 60:02}:{end % 60:02}"
    return 5 if kind == "Flessibile" and "".join(str(slots).split()) == slot else 0


def _effective_code_flex(description, daily_code, start):
    # Some regular INAZ days only carry the effective FLEX schedule description.
    code = parse_schedule_code_from_detail(description)
    if not code or code != daily_code or SCHEDULE_STARTS.get(code) != start:
        return 0
    return 5 if re.search(r"\bFLEX\b", description, flags=re.IGNORECASE) else 0


def _credit_early_exit(result, punches, shift, flex):
    if not flex or not result.missing_minutes:
        return result
    early_band = range(shift.start - flex, shift.start)
    worked_in_band = {minute for minute in early_band if any(p.start <= minute < p.end for p in punches)}
    early_exit = max(0, shift.end - max(p.end for p in punches))
    credit = min(len(worked_in_band), early_exit, result.missing_minutes)
    return replace(
        result,
        ordinary_minutes=result.ordinary_minutes + credit,
        missing_minutes=result.missing_minutes - credit,
        excluded_early_minutes=result.excluded_early_minutes - credit,
    )


def _effective_summer_start(start, code, pairs):
    # Operationally confirmed 07-14 -> 06-13 switch: the nominal INAZ code
    # can remain unchanged, as in the summer cases confirmed by the operator.
    if not pairs or code != "OPE0714" or start != 420:
        return start
    first = min(pair.start for pair in pairs)
    last = max(pair.end for pair in pairs)
    return 360 if 330 < first <= 360 and 780 <= last <= 1320 else start


def _minute(value: time) -> int:
    return value.hour * 60 + value.minute


def _complete_day_pairs(punches: list[PresenzeDailyPunch]) -> tuple[DayMinuteInterval, ...]:
    pairs = []
    for punch in punches:
        if punch.entry_time is None or punch.exit_time is None:
            return ()
        start, end = _minute(punch.entry_time), _minute(punch.exit_time)
        if end <= start:
            return ()
        pairs.append(DayMinuteInterval(start, end))
    return tuple(pairs)


def _lunch_intervals(
    punches: tuple[DayMinuteInterval, ...], shift_start: int, expected: int
) -> tuple[DayMinuteInterval, ...]:
    worked = sorted(
        {minute for pair in punches for minute in pair.minutes() if minute >= shift_start}
    )
    if len(worked) <= expected:
        return ()
    standard_end = worked[expected - 1] + 1
    # The agreed trigger is the fixed local exit time 16:00, inclusive,
    # regardless of the shift end. The unpaid interval still follows the
    # completion of standard hours and is excluded exactly once.
    if max(pair.end for pair in punches) < 16 * 60:
        return ()
    return (DayMinuteInterval(standard_end, min(standard_end + 30, 1440)),)


def recognized_extra_minutes(record: PresenzeDailyRecord, minutes: RecognizedOperaiMinutes) -> int:
    # Explicit adjustments are the existing administrative authorization path.
    # Imported STR/MPE values cannot restore excluded early/unpaid minutes.
    mpe = record.override_mpe_minutes
    return max(0, minutes.overtime_minutes if mpe is None else mpe) + max(
        0, record.override_straordinario_minutes or 0
    )


# INAZ leaves a day unaccounted while a punch insertion awaits approval (RIC):
# the complete punches then carry the worked minutes shown and exported.
PENDING_PUNCH_REQUEST_SOURCE = "pending_punch_request"


def effective_imported_extra_minutes(record: PresenzeDailyRecord) -> int | None:
    """Manual overtime/MPE values override INAZ independently, including zero."""
    return effective_extra_values(record, None)["effective_extra_minutes"]


def gate_values(record: PresenzeDailyRecord, classification: object) -> dict:
    """effective_extra_values with the extra minutes pushed to GaTe Mobile."""
    values = effective_extra_values(record, classification)
    imported = values["effective_extra_minutes"] or 0
    return {**values, "effective_extra_minutes": classified_extra_minutes(imported, classification)}


def effective_extra_values(record: PresenzeDailyRecord, classification: object) -> dict:
    if _uses_recognized_extra(classification):
        return _recognized_extra_values(record, classification)
    straordinario = _adjusted(record.straordinario_minutes, record.override_straordinario_minutes)
    if getattr(classification, "source", None) == PENDING_PUNCH_REQUEST_SOURCE:
        return _classified_extra_values(classification, straordinario or 0, recognized=False)
    mpe = _adjusted(effective_inaz_mpe_minutes(record), record.override_mpe_minutes)
    return {
        "effective_straordinario_minutes": straordinario,
        "effective_mpe_minutes": mpe,
        "effective_extra_minutes": (straordinario or 0) + (mpe or 0) or None,
    }


def _adjusted(imported: int | None, override: int | None) -> int | None:
    return imported if override is None else override


def _classified_extra_values(classification: object, straordinario: int, *, recognized: bool) -> dict:
    extra = classification.extra_minutes
    values = {
        "effective_straordinario_minutes": straordinario,
        "effective_mpe_minutes": extra - straordinario,
        "effective_extra_minutes": extra,
        "ordinary_minutes": classification.ordinary_minutes,
    }
    if recognized:
        values["operational_mpe_minutes"] = extra - straordinario
    return values


def classified_extra_minutes(imported: int, classification: object) -> int:
    if getattr(classification, "shift_overtime_attested", False):
        return imported
    return _classified_nonshift_extra_minutes(imported, classification)


def _classified_nonshift_extra_minutes(imported: int, classification: object) -> int:
    if getattr(classification, "recognized_minutes", None) is not None:
        return classification.extra_minutes or 0
    return max(imported, classification.extra_minutes or 0)


def _uses_recognized_extra(classification: object) -> bool:
    return getattr(classification, "recognized_minutes", None) is not None or getattr(classification, "shift_overtime_attested", False)


def _recognized_extra_values(record: PresenzeDailyRecord, classification: object) -> dict:
    straordinario = max(0, record.override_straordinario_minutes or 0)
    values = _classified_extra_values(classification, straordinario, recognized=True)
    if getattr(classification, "shift_overtime_attested", False):
        mpe = max(0, _adjusted(classification.extra_minutes, record.override_mpe_minutes) or 0)
        values.update(effective_mpe_minutes=mpe, operational_mpe_minutes=mpe, effective_extra_minutes=mpe + straordinario)
    return values
