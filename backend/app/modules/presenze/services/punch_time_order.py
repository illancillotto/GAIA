"""Punches with the wrong direction still prove the hours worked.

When INAZ rows leave an entry or an exit open (U 06:39, U 13:55, or E E U), the
direction is ignored: the swipes, in the order INAZ recorded them, are paired
first with second, third with fourth; a swipe within two minutes of the previous
one is a repeat; with an odd number the last swipe is left out.
The hours then follow the ordinary rules of the schedule. A single swipe proves
no hours. Either way the day stays an anomaly to correct in INAZ.
"""

from dataclasses import replace
from types import SimpleNamespace

REPEAT_MINUTES = 2
TIME_ORDER_NOTE = (
    "Errore: timbrature con verso sbagliato, ore ricostruite in ordine di orario: "
    "correggere in INAZ"
)
SINGLE_SWIPE_NOTE = "Errore: una sola timbratura nel giorno, verificare"


def time_ordered_punches(punches):
    rows = list(punches)
    if all(row.entry_time is not None and row.exit_time is not None for row in rows):
        return rows
    swipes = _swipes(rows)
    if len(swipes) < 2:
        return rows
    # zip drops an odd last swipe: pairing it would count a leave or an assembly as work.
    pairs = list(zip(swipes[::2], swipes[1::2], strict=False))
    return [_pair(rows[0], index, entry, exit_) for index, (entry, exit_) in enumerate(pairs)]


def review_time_ordered(quality, punches):
    if any(getattr(row, "time_ordered", False) for row in punches):
        # The same-minute correction note does not describe a rebuilt day.
        notes = [
            note for note in quality.notes if not note.startswith("Timbratura con verso sbagliato")
        ]
        return replace(quality, status="blocking", notes=(*notes, TIME_ORDER_NOTE))
    if len(_swipes(punches)) == 1:
        return replace(quality, status="blocking", notes=(*quality.notes, SINGLE_SWIPE_NOTE))
    return quality


def _swipes(rows):
    swipes = []
    for value in (time for row in rows for time in (row.entry_time, row.exit_time)):
        if value is not None and not (swipes and _minutes(swipes[-1], value) <= REPEAT_MINUTES):
            swipes.append(value)
    return swipes


def _minutes(first, second):
    return ((second.hour - first.hour) * 60 + second.minute - first.minute) % 1440


def _pair(source, index, entry, exit_):
    return SimpleNamespace(
        id=None,
        daily_record_id=getattr(source, "daily_record_id", None),
        sequence=index + 1,
        terminal_label=getattr(source, "terminal_label", None),
        entry_time=entry,
        exit_time=exit_,
        time_ordered=True,
    )
