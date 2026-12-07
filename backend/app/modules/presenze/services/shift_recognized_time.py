"""Payable shift intervals measured against the scheduled service day."""

import re

SLOT = re.compile(r"([01]\d|2[0-3]):([0-5]\d)\s*[-\u2013]\s*([01]\d|2[0-3]):([0-5]\d)")


def shift_without_scheduled_start(schedule_code, schedule_type):
    """Work on a rest day or a free schedule has no start to be early for."""
    rest = str(schedule_code or "").strip().upper() in {"SAB", "DOM", "RIPTURN", "SMONTO"}
    return rest or str(schedule_type or "").strip().casefold() == "libero"


def _schedule_window(slots, first_entry):
    first_start = None
    previous_end = first_entry - 720
    for part in str(slots or "").split("/"):
        match = SLOT.fullmatch(part.strip())
        if not match:
            return None
        h1, m1, h2, m2 = map(int, match.groups())
        start_clock, end_clock = h1 * 60 + m1, h2 * 60 + m2
        if start_clock == end_clock:
            return None
        start = previous_end + (start_clock - previous_end) % 1440
        if first_start is None:
            first_start = start
        previous_end = start + (end_clock - start_clock) % 1440
        if previous_end - first_start > 1440:
            return None
    return first_start, previous_end


def shift_recognized_intervals(intervals, slots, limit):
    if not intervals or limit is None:
        return intervals, False
    window = _schedule_window(slots, intervals[0][0])
    return _payable_intervals(intervals, window, limit), True


def _payable_intervals(intervals, window, limit):
    ordinary, after_shift = [], []
    for entry, exit_ in intervals:
        start = max(entry, window[0]) if window else entry
        minutes = min(limit, max(0, exit_ - start))
        if minutes:
            ordinary.append((start, start + minutes))
        limit -= minutes
        extra_start = max(start + minutes, window[1]) if window else exit_
        if extra_start < exit_:
            after_shift.append((extra_start, exit_))
    if sum(end - start for start, end in after_shift) >= 30:
        ordinary.extend(after_shift)
    return ordinary
