"""Characterization of the Operazioni parsing helpers (R508)."""

from datetime import datetime, time

import pytest

from app.modules.operazioni.services.parsing import (
    parse_completion_time,
    parse_date_filter,
    parse_italian_datetime,
)


@pytest.mark.parametrize("text", [None, "", "   ", "\t\n"])
@pytest.mark.parametrize("end_of_day", [False, True])
def test_parse_date_filter_returns_none_for_empty_input(text: str | None, end_of_day: bool) -> None:
    assert parse_date_filter(text, end_of_day=end_of_day) is None


def test_parse_date_filter_date_only_uses_day_bounds() -> None:
    assert parse_date_filter("2026-03-05") == datetime(2026, 3, 5, 0, 0)
    assert parse_date_filter(" 2026-03-05 ", end_of_day=True) == datetime.combine(
        datetime(2026, 3, 5).date(), time.max
    )


def test_parse_date_filter_ten_chars_not_strptime_falls_back_to_isoformat() -> None:
    # ISO week date: rejected by strptime, accepted by fromisoformat, no day bounds.
    assert parse_date_filter("2026-W10-4", end_of_day=True) == datetime(2026, 3, 5, 0, 0)
    assert parse_date_filter("2026-02-30") is None
    assert parse_date_filter("not-a-date") is None


def test_parse_date_filter_iso_datetime_and_invalid_values() -> None:
    assert parse_date_filter("2026-03-05T10:15:30", end_of_day=True) == datetime(
        2026, 3, 5, 10, 15, 30
    )
    assert parse_date_filter("20260305") == datetime(2026, 3, 5)
    assert parse_date_filter("05/03/2026") is None
    assert parse_date_filter("garbage") is None


def test_parse_date_filter_non_string_input_errors_are_unchanged() -> None:
    with pytest.raises(AttributeError, match="'int' object has no attribute 'strip'"):
        parse_date_filter(5)  # type: ignore[arg-type]
    assert parse_date_filter(0) is None  # type: ignore[arg-type]


def test_parse_italian_datetime() -> None:
    assert parse_italian_datetime(None) is None
    assert parse_italian_datetime("  ") is None
    assert parse_italian_datetime(" 05/03/2026 10:15 ") == datetime(2026, 3, 5, 10, 15)
    assert parse_italian_datetime("2026-03-05") is None


def test_parse_completion_time() -> None:
    assert parse_completion_time(None) is None
    assert parse_completion_time("12 ore 46 minuti e 37 secondi") == 12 * 60 + 46 + 1
    assert parse_completion_time("1 ora") == 60
    assert parse_completion_time("niente") is None
