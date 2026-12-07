"""Remove early minutes from INAZ extra on operaio codes without a GAIA formula."""

from app.modules.presenze.services.parser import parse_clock
from app.modules.presenze.services.shift_recognized_time import SLOT

# These imported days use the raw INAZ extra, which also counts early entries.
IMPORTED_OPERAIO_CODES = {"OPESAC", "IRRSE", "IRRSE_2", "IRRSEA"}


def without_early_minutes(record, mpe):
    """Cap the imported extra at the minutes worked after the scheduled end."""
    raw = getattr(record, "raw_payload_json", None)
    code = (getattr(record, "schedule_code", None) or "").strip().upper()
    if not mpe or code not in IMPORTED_OPERAIO_CODES or not isinstance(raw, dict):
        return mpe
    early, after_shift = _minutes_outside_shift(raw)
    # A larger extra comes from work without punches, such as a service trip.
    return min(mpe, after_shift) if mpe <= early + after_shift else mpe


def _minutes_outside_shift(raw):
    slot = _interval(*_slot_bounds(raw.get("detail_time_slots")))
    punches = [_interval(row.get("entry"), row.get("exit")) for row in raw.get("punches") or []]
    if slot is None or not punches or None in punches:
        return 0, 0
    early = sum(max(0, min(end, slot[0]) - start) for start, end in punches)
    return early, sum(max(0, end - max(start, slot[1])) for start, end in punches)


def _slot_bounds(slots):
    match = SLOT.fullmatch(str(slots or "").strip())
    return (f"{match[1]}:{match[2]}", f"{match[3]}:{match[4]}") if match else (None, None)


def _interval(entry, exit_):
    start, end = parse_clock(entry), parse_clock(exit_)
    if start is None or end is None or end <= start:
        return None
    return start.hour * 60 + start.minute, end.hour * 60 + end.minute
