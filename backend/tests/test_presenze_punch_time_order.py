"""Punches with the wrong direction still prove the hours worked."""

from datetime import date, time
from types import SimpleNamespace
from uuid import uuid4

import pytest

from app.modules.presenze.models import (
    PresenzeCollaborator,
    PresenzeDailyPunch,
    PresenzeDailyRecord,
)
from app.modules.presenze.services.operational_quality import (
    OperaiOperationalQuality,
    build_daily_operational_quality,
)
from app.modules.presenze.services.punch_time_order import (
    SINGLE_SWIPE_NOTE,
    TIME_ORDER_NOTE,
    review_time_ordered,
    time_ordered_punches,
)
from app.modules.presenze.services.schedule_engine import classify_daily_record
from app.modules.presenze.services.shift_worker_rules import shift_punch_intervals


def _time(value):
    return time.fromisoformat(value) if value else None


def _punches(*pairs):
    return [
        PresenzeDailyPunch(
            entry_time=_time(entry), exit_time=_time(exit_), sequence=index, terminal_label="T"
        )
        for index, (entry, exit_) in enumerate(pairs)
    ]


def _pairs(punches):
    return [
        (
            row.entry_time and row.entry_time.strftime("%H:%M"),
            row.exit_time and row.exit_time.strftime("%H:%M"),
        )
        for row in punches
    ]


@pytest.mark.parametrize(
    ("pairs", "expected"),
    [
        # Cannea 1706, 18/11/2026: U 06:39, U 13:55.
        ([(None, "06:39"), (None, "13:55")], [("06:39", "13:55")]),
        # E E U U with a lunch break: first with second, third with fourth.
        (
            [("07:00", None), ("12:00", None), (None, "12:30"), (None, "14:00")],
            [("07:00", "12:00"), ("12:30", "14:00")],
        ),
        # E U U: odd, the last swipe is left out.
        ([("07:00", "13:00"), (None, "14:05")], [("07:00", "13:00")]),
        # A swipe two minutes after the previous one is a repeat.
        ([(None, "06:39"), (None, "06:41"), (None, "13:55")], [("06:39", "13:55")]),
        # Night shift in INAZ order across midnight.
        ([("22:00", None), ("06:00", None)], [("22:00", "06:00")]),
        # A single swipe proves no hours.
        ([("06:50", None)], [("06:50", None)]),
        ([(None, "06:50"), ("06:51", None)], [(None, "06:50"), ("06:51", None)]),
        ([("07:00", "14:00")], [("07:00", "14:00")]),
        ([], []),
    ],
)
def test_swipes_are_paired_in_time_order(pairs, expected):
    assert _pairs(time_ordered_punches(_punches(*pairs))) == expected


def test_rebuilt_rows_are_marked_and_keep_the_record():
    (row,) = time_ordered_punches(_punches((None, "06:39"), (None, "13:55")))
    assert (row.time_ordered, row.sequence, row.terminal_label, row.id) == (True, 1, "T", None)


def _quality(status, notes):
    return OperaiOperationalQuality(status, "OPE0714", 420, 420, 0, 0, notes)


def test_review_marks_rebuilt_and_single_swipe_days_as_errors():
    rebuilt = time_ordered_punches(_punches((None, "06:39"), (None, "13:55")))
    stale = "Timbratura con verso sbagliato corretta subito: ore calcolate sulla timbratura giusta, da verificare"
    reviewed = review_time_ordered(_quality("in_analysis", ("prima", stale)), rebuilt)
    assert (reviewed.status, reviewed.notes) == ("blocking", ("prima", TIME_ORDER_NOTE))
    single = review_time_ordered(_quality("unknown", ()), _punches(("06:50", None)))
    assert (single.status, single.notes) == ("blocking", (SINGLE_SWIPE_NOTE,))
    quality = _quality("ok", ())
    assert review_time_ordered(quality, _punches(("07:00", "14:00"))) is quality


def test_operaio_day_with_two_exits_gets_its_hours_and_stays_an_error():
    collaborator = PresenzeCollaborator(
        id=uuid4(), contract_kind="operaio", operai_group="catasto_magazzino"
    )
    record = PresenzeDailyRecord(
        id=uuid4(),
        collaborator_id=collaborator.id,
        work_date=date(2026, 11, 18),
        schedule_code="OPE0714",
        ordinary_minutes=None,
    )
    punches = _punches((None, "06:39"), (None, "13:55"))
    classification = classify_daily_record(collaborator, record, punches, None)
    quality = build_daily_operational_quality(
        collaborator, record, punches, classification=classification
    )
    assert classification.ordinary_minutes == 415
    assert quality.status == "blocking"
    assert quality.notes[-1] == TIME_ORDER_NOTE


def test_shift_day_with_two_entries_gets_its_interval():
    punches = [
        SimpleNamespace(entry_time=_time("22:00"), exit_time=None),
        SimpleNamespace(entry_time=_time("06:00"), exit_time=None),
    ]
    assert shift_punch_intervals(punches) == [(1320, 1800)]
