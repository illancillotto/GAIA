"""Adduttore shifts start when the worker clocks in, not at the INAZ ADD_ grid time.

Decided on 9/12/2026 with HR: Adduttore workers run shifts that move by half hours
(for example 03:00-10:00 on an ADD_7 03:30-10:30 day) and INAZ counts the minutes before the
grid start as absence. For fixed ADD_ schedules the shift starts at the first entry rounded
up to the next half hour and lasts the INAZ theory; minutes before that start are not paid,
as for every other shift. When the rebuilt shift differs from the INAZ grid the day stays
under review until HR records the real schedule in INAZ. ADD_4 and ADD_5 are free shifts
and ADD_SM is a rest day, so they keep the existing rule. Only workers assigned as Adduttore:
technicians on ADD_ codes keep their own rule.
"""

from dataclasses import replace

FREE_CODES = frozenset({"ADD_4", "ADD_5", "ADD_SM"})
NOTE = "Turno adduttore ricostruito dalle timbrature {slot}: registrare l'orario in INAZ"


def _clock(minutes):
    return f"{minutes // 60 % 24:02d}:{minutes % 60:02d}"


def adduttore_slots(record, intervals, slots, limit):
    """The INAZ slots, or the half-hour shift rebuilt from the first entry on ADD_ days."""
    from app.modules.presenze.services.shift_worker_rules import shift_worker_type

    code = (getattr(record, "schedule_code", None) or "").strip().upper()
    if not intervals or not limit or not code.startswith("ADD_") or code in FREE_CODES:
        return slots
    if shift_worker_type(record) != "adduttore":  # Technicians on ADD_ codes keep their rule.
        return slots
    start = -(-intervals[0][0] // 30) * 30
    return f"{_clock(start)}-{_clock(start + limit)}"


def adduttore_shift_quality(values, record, punches):
    from app.modules.presenze.services.operational_quality import OperaiOperationalQuality
    from app.modules.presenze.services.parser import extract_detail_payload
    from app.modules.presenze.services.shift_worker_rules import shift_punch_intervals

    quality = OperaiOperationalQuality(**values)
    raw = getattr(record, "raw_payload_json", None)
    slots = (extract_detail_payload(raw) if isinstance(raw, dict) else {}).get("time_slots")
    rebuilt = adduttore_slots(record, shift_punch_intervals(punches), slots, quality.expected_minutes)
    if rebuilt == slots or rebuilt == "".join(str(slots).split()).replace("\u2013", "-"):
        return quality
    status = "in_analysis" if quality.status == "ok" else quality.status
    return replace(quality, status=status, notes=(*quality.notes, NOTE.format(slot=rebuilt)))
