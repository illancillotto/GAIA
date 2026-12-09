"""Badge swiped in the wrong direction and corrected at once by an operaio."""

from datetime import date, time
from uuid import uuid4

import pytest

from app.modules.presenze.models import (
    PresenzeCollaborator,
    PresenzeDailyPunch,
    PresenzeDailyRecord,
)
from app.modules.presenze.services.operai_corrected_direction import (
    CORRECTION_NOTE,
    review_corrected_direction,
    with_corrected_direction,
)
from app.modules.presenze.services.operational_quality import (
    OperaiOperationalQuality,
    build_daily_operational_quality,
)
from app.modules.presenze.services.schedule_engine import classify_daily_record


def _time(value):
    return time.fromisoformat(value) if value else None


def _punches(*pairs):
    return [
        PresenzeDailyPunch(entry_time=_time(entry), exit_time=_time(exit_), sequence=index, terminal_label=f"T{index}")
        for index, (entry, exit_) in enumerate(pairs)
    ]


def _pairs(punches):
    return [
        (punch.entry_time and punch.entry_time.strftime("%H:%M"), punch.exit_time and punch.exit_time.strftime("%H:%M"))
        for punch in punches
    ]


@pytest.mark.parametrize(
    ("pairs", "expected"),
    [
        # 06:44 E, 13:58 E, 13:58 U: the second entry was an exit.
        ([("06:44", None), ("13:58", "13:58")], [("06:44", "13:58")]),
        # 06:45 E, 06:45 U, 12:30 U: the first exit was a repeated entry.
        ([("06:45", "06:45"), (None, "12:30")], [("06:45", "12:30")]),
        # 06:44 E, 14:01 E, 14:01 U, 14:02 U: the repeated exit goes with the correction.
        ([("06:44", None), ("14:01", "14:01"), (None, "14:02")], [("06:44", "14:01")]),
        # Open rows left after the fold are rebuilt in time order (punch_time_order.py).
        ([("06:44", None), ("14:01", "14:01"), (None, "14:20")], [("06:44", "14:01")]),
        ([("06:44", "14:01"), (None, "14:02")], [("06:44", "14:01")]),
        ([("06:44", None), ("13:58", "14:00")], [("06:44", "14:00")]),
        ([("23:59", "00:01"), (None, "06:00")], [("23:59", "06:00")]),
        ([("06:44", None), ("13:58", "13:58"), ("14:30", None), ("18:00", "18:00")], [("06:44", "13:58"), ("14:30", "18:00")]),
        ([("06:44", None), ("13:57", "14:00")], [("06:44", "13:57")]),
        ([("06:44", "13:58"), ("13:58", "13:58")], [("06:44", "13:58"), ("13:58", "13:58")]),
        ([("13:58", "13:58"), ("14:30", None)], [("13:58", "14:30")]),
        ([(None, "06:45"), ("06:45", "06:45")], [(None, "06:45"), ("06:45", "06:45")]),
        ([("06:44", None), ("14:00", None)], [("06:44", "14:00")]),
        ([], []),
    ],
)
def test_wrong_direction_pair_is_folded_into_the_half_row_it_completes(pairs, expected):
    assert _pairs(with_corrected_direction(_punches(*pairs))) == expected


def test_folded_pair_keeps_the_source_row_identity():
    punches = _punches(("06:45", "06:45"), (None, "12:30"))
    (folded,) = with_corrected_direction(punches)
    assert (folded.sequence, folded.terminal_label, folded.daily_record_id) == (0, "T0", None)


@pytest.mark.parametrize(("status", "expected"), [("ok", "in_analysis"), ("blocking", "blocking"), ("in_analysis", "in_analysis")])
def test_corrected_day_stays_under_review(status, expected):
    original = _punches(("06:44", None), ("13:58", "13:58"))
    reviewed = review_corrected_direction(_quality(status, ("prima",)), original, with_corrected_direction(original))
    assert (reviewed.status, reviewed.notes) == (expected, ("prima", CORRECTION_NOTE))


def test_uncorrected_day_is_left_as_it_is():
    quality = _quality("ok", ())
    punches = _punches(("06:44", "13:58"))
    assert review_corrected_direction(quality, punches, with_corrected_direction(punches)) is quality


def _day(*pairs, code="OPE0714"):
    collaborator = PresenzeCollaborator(id=uuid4(), contract_kind="operaio", operai_group="catasto_magazzino")
    record = PresenzeDailyRecord(
        id=uuid4(), collaborator_id=collaborator.id, work_date=date(2026, 11, 10), schedule_code=code, ordinary_minutes=420
    )
    return collaborator, record, _punches(*pairs)


@pytest.mark.parametrize(
    ("pairs", "clean"),
    [
        ([("06:44", None), ("14:01", "14:01"), (None, "14:02")], [("06:44", "14:01")]),
        ([("06:53", None), ("14:01", "14:01")], [("06:53", "14:01")]),
        ([("06:52", "06:52"), (None, "14:00")], [("06:52", "14:00")]),
    ],
)
def test_operaio_day_counts_like_the_clean_day_and_keeps_the_warning(pairs, clean):
    collaborator, record, punches = _day(*pairs)
    _, _, clean_punches = _day(*clean)
    classification = classify_daily_record(collaborator, record, punches, None)
    expected = classify_daily_record(collaborator, record, clean_punches, None)
    quality = build_daily_operational_quality(collaborator, record, punches, classification=classification)
    clean_quality = build_daily_operational_quality(collaborator, record, clean_punches, classification=expected)
    assert classification == expected
    assert classification.ordinary_minutes == 420
    assert clean_quality.status == "ok"
    assert quality.status == "in_analysis"
    assert (quality.worked_minutes, quality.missing_minutes, quality.mpe_minutes) == (
        clean_quality.worked_minutes, clean_quality.missing_minutes, clean_quality.mpe_minutes
    )
    assert quality.notes == (*clean_quality.notes, CORRECTION_NOTE)


def test_operaio_short_day_after_correction_stays_blocking():
    collaborator, record, punches = _day(("06:44", None), ("11:00", "11:00"))
    quality = build_daily_operational_quality(collaborator, record, punches)
    assert quality.status == "blocking"
    assert quality.missing_minutes > 0
    assert CORRECTION_NOTE in quality.notes


def test_regular_operaio_day_gets_no_correction_note():
    collaborator, record, punches = _day(("06:52", "14:00"))
    quality = build_daily_operational_quality(collaborator, record, punches)
    assert quality.status == "ok"
    assert CORRECTION_NOTE not in quality.notes


def _quality(status, notes):
    return OperaiOperationalQuality(status, "OPE0714", 420, 420, 0, 0, notes)
