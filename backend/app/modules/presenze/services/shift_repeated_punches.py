"""A badge swiped twice in the same direction must not void a complete shift."""

REPEATED_PUNCH_MINUTES = 10


def without_repeated_punches(punches):
    """Drop half rows repeating, within minutes, a complete pair's exit or entry.

    The pair keeps its first exit and last entry, as INAZ does: no minute is added.
    """
    complete = [punch for punch in punches if _is_complete(punch)]
    return [punch for punch in punches if not any(_repeats(punch, pair) for pair in complete)]


def _is_complete(punch):
    return punch.entry_time is not None and punch.exit_time is not None


def _repeats(punch, pair):
    if _is_complete(punch):
        return False
    if punch.exit_time is not None:
        return _shortly_after(pair.exit_time, punch.exit_time)
    return punch.entry_time is not None and _shortly_after(punch.entry_time, pair.entry_time)


def _shortly_after(first, second):
    gap = (second.hour - first.hour) * 60 + second.minute - first.minute
    return gap % 1440 <= REPEATED_PUNCH_MINUTES
