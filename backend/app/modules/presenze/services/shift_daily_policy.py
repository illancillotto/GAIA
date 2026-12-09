"""Technician and Adduttore shifts use the daily INAZ theory."""

from app.modules.presenze.services.adduttore_shift import adduttore_slots
from app.modules.presenze.services.parser import extract_detail_payload
from app.modules.presenze.services.personnel_profiles import (
    TECHNICIAN_PROFILE,
    technician_profile,
)
from app.modules.presenze.services.shift_assignments import shift_assignment_values
from app.modules.presenze.services.shift_ccnl import shift_ccnl_breakdown
from app.modules.presenze.services.shift_recognized_time import (
    shift_recognized_intervals,
    shift_without_scheduled_start,
)
from app.modules.presenze.services.union_assembly import union_shift_minutes

INAZ_SHIFT_TYPES = {TECHNICIAN_PROFILE, "adduttore"}


def shift_ordinary_limit(record):
    if technician_profile(record) is not None or shift_assignment_values(record)["shift_worker_type"] == "adduttore":
        return _valid_inaz_minutes(getattr(record, "teo_minutes", None))
    return 420


def _valid_inaz_minutes(minutes):
    return minutes if type(minutes) is int and 0 < minutes <= 1440 else None


def shift_countable_limit(record):
    limit = shift_ordinary_limit(record)
    return limit if limit is not None else 0


def _shift_counted_intervals(record, intervals, limit):
    raw = getattr(record, "raw_payload_json", None)
    detail = extract_detail_payload(raw) if isinstance(raw, dict) else {}
    if shift_without_scheduled_start(getattr(record, "schedule_code", None), detail.get("schedule_type")):
        return intervals, False
    return shift_recognized_intervals(intervals, adduttore_slots(record, intervals, detail.get("time_slots"), limit), limit)


def shift_classification_minutes(record, punches, calendar):
    from app.modules.presenze.services.shift_worker_rules import (
        shift_expected_minutes,
        shift_punch_intervals,
    )

    limit = shift_expected_minutes(record, punches)
    intervals = shift_punch_intervals(punches) if limit else None
    eligible, attested = _shift_counted_intervals(record, intervals, limit)
    counts = shift_ccnl_breakdown(eligible or [], calendar, limit or 0)
    if eligible is None and limit != 0:
        return counts, None, None, attested
    return counts, sum(counts[:4]), sum(counts[4:]), attested


def shift_accounted_classification(record, punches, calendar):
    """Union leave closing a flexible daytime schedule follows the INAZ minutes."""
    accounted = None if calendar[0] else union_shift_minutes(record)
    if accounted is None:
        return shift_classification_minutes(record, punches, calendar)
    return [accounted, *[0] * 7], accounted, 0, False


def _shift_accounted_worked(record, punches, expected):
    accounted = union_shift_minutes(record)
    if accounted is None:
        return _shift_worked_minutes(record, punches, expected)
    return accounted, accounted


def _shift_worked_minutes(record, punches, expected):
    from app.modules.presenze.services.shift_worker_rules import shift_punch_intervals

    intervals = shift_punch_intervals(punches)
    worked = sum(end - start for start, end in intervals) if intervals is not None else None
    eligible, _ = _shift_counted_intervals(record, intervals, expected)
    return worked, sum(end - start for start, end in eligible or [])


def shift_voucher_worked_minutes(record):
    from app.modules.presenze.services.shift_worker_rules import (
        record_shift_punches,
        shift_punch_minutes,
    )

    worked = shift_punch_minutes(record_shift_punches(record)) or 0
    return worked


def shift_recognized_voucher_minutes(record):
    """Minutes recognized from the shift start, as shown in the daily record; no theory: zero."""
    from app.modules.presenze.services.shift_worker_rules import (
        record_shift_punches,
        shift_expected_minutes,
    )

    punches = record_shift_punches(record)
    expected = shift_expected_minutes(record, punches)
    return 0 if expected is None else _shift_accounted_worked(record, punches, expected)[1]


def shift_quality_values(record, punches):
    from app.modules.presenze.services.shift_worker_rules import (
        shift_covered_absence_minutes,
        shift_expected_minutes,
        shift_status,
        shift_worker_type,
    )

    kind = shift_worker_type(record)
    expected = shift_expected_minutes(record, punches)
    worked, recognized = _shift_accounted_worked(record, punches, expected)
    covered = min(expected or 0, shift_covered_absence_minutes(record))
    missing = max(0, (expected or 0) - recognized - covered)
    status = shift_status(punches, worked, missing) if expected is not None else "blocking"
    formula = "TURNISTA_INAZ" if kind in INAZ_SHIFT_TYPES else "TURNISTA_7H"
    notes = shift_operational_notes(record, kind, worked, expected)
    return dict(
        status=status,
        formula_code=formula,
        expected_minutes=expected,
        worked_minutes=worked,
        missing_minutes=missing,
        mpe_minutes=max(0, recognized - (expected or 0)),
        notes=tuple(notes),
    )


def shift_operational_notes(record, kind, worked, expected):
    from app.modules.presenze.services.shift_worker_rules import (
        shift_punch_notes,
        shift_voucher_travel_review,
    )

    notes = [_shift_theory_note(kind, expected), *shift_punch_notes(worked, expected == 0)]
    if record.work_date.isoformat() >= "2026-09-07":
        notes.append("Nessuna flessibilita in ingresso per i turnisti (accordo art. 7)")
    if shift_voucher_travel_review(record):
        notes.append("Buono da verificare: accertare rimborso vitto in trasferta (accordo art. 5)")
    return notes


def _shift_theory_note(kind, expected):
    if expected is None:
        return "Teorico INAZ mancante: calcolo turno da verificare"
    if kind in INAZ_SHIFT_TYPES:
        return f"Turnista {kind}: teorico INAZ {expected} minuti"
    return f"Turnista {kind}: 7 ore per turno, orari da timbrature INAZ"
