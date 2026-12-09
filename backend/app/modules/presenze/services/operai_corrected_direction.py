"""A badge swiped in the wrong direction and corrected at once must not void the day.

The wrong swipe and its correction form a pair of almost no length next to a half row
(06:44 E, 13:58 E, 13:58 U or 06:45 E, 06:45 U, 12:30 U). Folding that pair into the half
row it completes restores the day; the day stays under review because the swipes were wrong.
"""

from dataclasses import replace
from types import SimpleNamespace

from app.modules.presenze.services.punch_time_order import time_ordered_punches
from app.modules.presenze.services.shift_repeated_punches import without_repeated_punches

CORRECTION_MINUTES = 2
CORRECTION_NOTE = "Timbratura con verso sbagliato corretta subito: ore calcolate sulla timbratura giusta, da verificare"


def with_corrected_direction(punches):
    """Fold the correction pair; the swipes repeated around it go as on shift days."""
    rows = _folded(list(punches))
    return time_ordered_punches(without_repeated_punches(rows) if len(rows) != len(punches) else rows)


def _folded(rows):
    for index, punch in enumerate(rows):
        if not _is_correction(punch):
            continue
        if index and _open_entry(rows[index - 1]):
            return _folded([*rows[: index - 1], _pair(rows[index - 1], punch.exit_time), *rows[index + 1 :]])
        if index + 1 < len(rows) and _open_exit(rows[index + 1]):
            return _folded([*rows[:index], _pair(punch, rows[index + 1].exit_time), *rows[index + 2 :]])
    return rows


def review_corrected_direction(quality, original, corrected):
    if len(corrected) == len(original):
        return quality
    status = "in_analysis" if quality.status == "ok" else quality.status
    return replace(quality, status=status, notes=(*quality.notes, CORRECTION_NOTE))


def _is_correction(punch):
    if punch.entry_time is None or punch.exit_time is None:
        return False
    gap = (punch.exit_time.hour - punch.entry_time.hour) * 60 + punch.exit_time.minute - punch.entry_time.minute
    return gap % 1440 <= CORRECTION_MINUTES


def _open_entry(punch):
    return punch.entry_time is not None and punch.exit_time is None


def _open_exit(punch):
    return punch.entry_time is None and punch.exit_time is not None


def _pair(source, exit_time):
    fields = ("id", "daily_record_id", "sequence", "terminal_label")
    return SimpleNamespace(**{field: getattr(source, field, None) for field in fields}, entry_time=source.entry_time, exit_time=exit_time)
