from __future__ import annotations

from datetime import UTC, datetime

import pytest

from app.services import elaborazioni_batches as batches


def _configure(
    monkeypatch: pytest.MonkeyPatch,
    *,
    timezone_name: str = "UTC",
    start_hour: int = 8,
    end_hour: int = 18,
    enabled: bool = True,
) -> None:
    monkeypatch.setattr(batches.settings, "elaborazioni_operation_timezone", timezone_name)
    monkeypatch.setattr(batches.settings, "elaborazioni_operation_start_hour", start_hour)
    monkeypatch.setattr(batches.settings, "elaborazioni_operation_end_hour", end_hour)
    monkeypatch.setattr(batches.settings, "elaborazioni_operation_window_enabled", enabled)


PAUSED_CASES = [
    # after the end of a same-day window: resume tomorrow at start_hour
    ("UTC", 8, 18, datetime(2026, 1, 1, 20, 0, tzinfo=UTC), datetime(2026, 1, 2, 8, 0, tzinfo=UTC)),
    # before the start of a same-day window: resume today at start_hour
    ("UTC", 8, 18, datetime(2026, 1, 1, 6, 30, tzinfo=UTC), datetime(2026, 1, 1, 8, 0, tzinfo=UTC)),
    # month rollover
    (
        "UTC",
        8,
        18,
        datetime(2026, 1, 31, 23, 15, tzinfo=UTC),
        datetime(2026, 2, 1, 8, 0, tzinfo=UTC),
    ),
    # overnight window, daytime gap: current behaviour resumes on the next day
    (
        "UTC",
        22,
        5,
        datetime(2026, 1, 1, 10, 0, tzinfo=UTC),
        datetime(2026, 1, 2, 22, 0, tzinfo=UTC),
    ),
    # DST start in Europe/Rome: 05:00 UTC is 07:00 CEST, resume at 08:00 CEST
    (
        "Europe/Rome",
        8,
        18,
        datetime(2026, 3, 29, 5, 0, tzinfo=UTC),
        datetime(2026, 3, 29, 6, 0, tzinfo=UTC),
    ),
    # DST end in Europe/Rome: 19:00 UTC is 20:00 CET, resume tomorrow 08:00 CET
    (
        "Europe/Rome",
        8,
        18,
        datetime(2026, 10, 25, 19, 0, tzinfo=UTC),
        datetime(2026, 10, 26, 7, 0, tzinfo=UTC),
    ),
    # out-of-range hours are clamped to 0..23
    (
        "UTC",
        30,
        -4,
        datetime(2026, 1, 1, 12, 0, tzinfo=UTC),
        datetime(2026, 1, 2, 23, 0, tzinfo=UTC),
    ),
]


@pytest.mark.parametrize(
    ("timezone_name", "start_hour", "end_hour", "now_utc", "expected_resume"), PAUSED_CASES
)
def test_paused_snapshot_next_resume(
    monkeypatch: pytest.MonkeyPatch,
    timezone_name: str,
    start_hour: int,
    end_hour: int,
    now_utc: datetime,
    expected_resume: datetime,
) -> None:
    _configure(monkeypatch, timezone_name=timezone_name, start_hour=start_hour, end_hour=end_hour)
    snapshot = batches._get_operation_window_snapshot(now_utc)
    assert snapshot == {
        "enabled": True,
        "timezone": timezone_name,
        "start_hour": min(max(start_hour, 0), 23),
        "end_hour": min(max(end_hour, 0), 23),
        "is_within_window": False,
        "state_label": "In pausa",
        "next_resume_at": expected_resume,
    }
    assert snapshot["next_resume_at"].tzinfo is UTC


WITHIN_CASES = [
    (8, 18, datetime(2026, 1, 1, 8, 0, tzinfo=UTC)),
    (8, 18, datetime(2026, 1, 1, 18, 59, tzinfo=UTC)),
    (22, 5, datetime(2026, 1, 1, 23, 0, tzinfo=UTC)),
    (22, 5, datetime(2026, 1, 1, 5, 30, tzinfo=UTC)),
    (-3, 40, datetime(2026, 1, 1, 0, 0, tzinfo=UTC)),
]


@pytest.mark.parametrize(("start_hour", "end_hour", "now_utc"), WITHIN_CASES)
def test_within_window_snapshot(
    monkeypatch: pytest.MonkeyPatch, start_hour: int, end_hour: int, now_utc: datetime
) -> None:
    _configure(monkeypatch, start_hour=start_hour, end_hour=end_hour)
    assert batches._get_operation_window_snapshot(now_utc) == {
        "enabled": True,
        "timezone": "UTC",
        "start_hour": min(max(start_hour, 0), 23),
        "end_hour": min(max(end_hour, 0), 23),
        "is_within_window": True,
        "state_label": "Operativa",
        "next_resume_at": None,
    }


def test_disabled_window_with_invalid_timezone(monkeypatch: pytest.MonkeyPatch) -> None:
    _configure(monkeypatch, timezone_name="Not/AZone", start_hour=25, end_hour=-1, enabled=False)
    assert batches._get_operation_window_snapshot(datetime(2026, 1, 1, 3, 0, tzinfo=UTC)) == {
        "enabled": False,
        "timezone": "Europe/Rome",
        "start_hour": 23,
        "end_hour": 0,
        "is_within_window": True,
        "state_label": "Sempre attiva",
        "next_resume_at": None,
    }


def test_default_now_uses_current_utc_time(monkeypatch: pytest.MonkeyPatch) -> None:
    class FrozenDatetime(datetime):
        @classmethod
        def now(cls, tz=None):
            return datetime(2026, 1, 1, 19, 0, tzinfo=tz)

    monkeypatch.setattr(batches, "datetime", FrozenDatetime)
    _configure(monkeypatch)
    snapshot = batches._get_operation_window_snapshot()
    assert snapshot["state_label"] == "In pausa"
    assert snapshot["next_resume_at"] == datetime(2026, 1, 2, 8, 0, tzinfo=UTC)
