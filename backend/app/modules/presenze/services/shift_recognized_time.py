"""Recognize a turnista's working time from the first attested INAZ slot."""

import re

FIRST_SLOT = re.compile(
    r"^\s*([01]\d|2[0-3]):([0-5]\d)\s*[-\u2013]\s*(?:[01]\d|2[0-3]):[0-5]\d(?=\s|/|$)"
)


def shift_recognized_intervals(intervals, slots, limit):
    if not intervals or limit is None:
        return intervals, False
    slot = FIRST_SLOT.match(str(slots or ""))
    if slot is None:
        return intervals, False
    clock = int(slot[1]) * 60 + int(slot[2])
    first = intervals[0][0]
    start = first + (clock - first + 2160) % 1440 - 720
    eligible = [(max(entry, start), exit_) for entry, exit_ in intervals if exit_ > start]
    minutes = sum(exit_ - entry for entry, exit_ in eligible)
    return (eligible if minutes - limit >= 15 else _ordinary_intervals(eligible, limit)), True


def _ordinary_intervals(intervals, limit):
    ordinary = []
    for start, end in intervals:
        if not limit:
            break
        minutes = min(end - start, limit)
        ordinary.append((start, start + minutes))
        limit -= minutes
    return ordinary
