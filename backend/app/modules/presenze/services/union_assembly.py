"""Union leave on days whose punches alone cannot give the ordinary minutes."""

from dataclasses import replace

from app.modules.presenze.services.inaz_absences import (
    union_leave_code,
    union_leave_covers_day,
    union_leave_minutes,
)
from app.modules.presenze.services.parser import extract_detail_payload

ASSEMBLY_CODE = "ASS.SIN"
ASSEMBLY_REVIEW_MINUTES = 240
# Same threshold below which extra minutes are never recognized.
MIN_EXTRA_MINUTES = 15


def union_accounted_minutes(record):
    """Ordinary minutes accounted by INAZ when, with the union leave, they close the day.

    Days with real extra time are left to the punches: INAZ ordinary minutes
    alone would drop the work done after the leave.
    """
    if not getattr(record, "ordinary_minutes", None) or not union_leave_covers_day(record):
        return None
    extra = (record.mpe_minutes or 0) + (record.straordinario_minutes or 0)
    return record.ordinary_minutes if extra < MIN_EXTRA_MINUTES else None


def union_worked_minutes(record, punches, worked):
    """An unpaired punch must not turn early minutes into ordinary time."""
    if all(_proves_worked(punch) for punch in punches):
        return worked
    accounted = union_accounted_minutes(record)
    return worked if accounted is None else accounted


def _proves_worked(punch):
    # Rows rebuilt from wrong-direction swipes do not prove the time around a union leave.
    complete = punch.entry_time is not None and punch.exit_time is not None
    return complete and not getattr(punch, "time_ordered", False)


def union_shift_minutes(record):
    """A shift worker on a flexible daytime schedule follows the INAZ accounting."""
    raw = getattr(record, "raw_payload_json", None)
    if not isinstance(raw, dict) or extract_detail_payload(raw)["schedule_type"] != "Flessibile":
        return None
    return union_accounted_minutes(record)


def review_union_assembly(record, quality):
    """An assembly longer than four hours is usually a wrong punch direction."""
    minutes = union_leave_minutes(record) or 0
    if union_leave_code(record) != ASSEMBLY_CODE or minutes <= ASSEMBLY_REVIEW_MINUTES:
        return quality
    note = f"Assemblea sindacale di {minutes} minuti: verificare richiesta e verso timbrature"
    status = "blocking" if quality.status == "blocking" else "in_analysis"
    return replace(quality, status=status, notes=(*quality.notes, note))
