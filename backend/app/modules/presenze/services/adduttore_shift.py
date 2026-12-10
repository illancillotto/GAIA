"""Adduttore shifts start when the worker clocks in, not at the INAZ ADD_ grid time.

Decided with HR on 9/12/2026 and revised on 10/12/2026: Adduttore workers follow their punches,
not the INAZ ADD_ grid, which INAZ would count as absence before its start. For fixed ADD_
schedules the shift starts at the first entry and lasts the INAZ theory; every punched minute
after it is excess to authorize, with no minimum. When the rebuilt shift differs from the INAZ
grid the day stays under review until HR records the real schedule in INAZ. ADD_4 and ADD_5 are free shifts
and ADD_SM is a rest day, so they keep the existing rule. Only workers assigned as Adduttore:
technicians on ADD_ codes keep their own rule.
"""

from dataclasses import replace

FREE_CODES = frozenset({"ADD_4", "ADD_5", "ADD_SM"})
NOTE = "Turno adduttore ricostruito dalle timbrature {slot}: registrare l'orario in INAZ"


def _clock(minutes):
    return f"{minutes // 60 % 24:02d}:{minutes % 60:02d}"


def adduttore_slots(record, intervals, slots, limit):
    """The INAZ slots, or the shift rebuilt from the first entry on ADD_ days."""
    from app.modules.presenze.services.shift_worker_rules import shift_worker_type

    code = (getattr(record, "schedule_code", None) or "").strip().upper()
    if not intervals or not limit or not code.startswith("ADD_") or code in FREE_CODES:
        return slots
    if shift_worker_type(record) != "adduttore":  # Technicians on ADD_ codes keep their rule.
        return slots
    return f"{_clock(intervals[0][0])}-{_clock(intervals[0][0] + limit)}"


def adduttore_intervals(record, intervals, slots, limit):
    """Rebuilt Adduttore days count every punched minute; others keep the INAZ slots."""
    from app.modules.presenze.services.shift_recognized_time import shift_recognized_intervals

    rebuilt = adduttore_slots(record, intervals, slots, limit)
    return (intervals, True) if rebuilt != slots else shift_recognized_intervals(intervals, slots, limit)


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
