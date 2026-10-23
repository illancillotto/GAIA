from datetime import UTC, datetime

import pytest
from pydantic import ValidationError

from app.core.capacitas_autosync_settings import CapacitasAutoSyncSettings
from app.modules.elaborazioni import domande_irrigue_autosync_scheduler as scheduler
from app.modules.elaborazioni.autosync_windows import window_context


@pytest.mark.parametrize(
    ("timestamp", "expected"),
    [
        ("2026-10-07T02:59:59", False),
        ("2026-10-07T03:00:00", True),
        ("2026-10-07T05:29:59", True),
        ("2026-10-07T05:30:00", False),
        ("2026-10-07T14:59:59", False),
        ("2026-10-07T15:00:00", True),
        ("2026-10-07T16:59:59", True),
        ("2026-10-07T17:00:00", False),
        ("2026-11-07T04:00:00", True),
        ("2026-11-07T06:30:00", False),
    ],
)
def test_split_windows_in_rome(monkeypatch, timestamp, expected):
    monkeypatch.setattr(
        scheduler.settings, "capacitas_domande_irrigue_autosync_windows", "05:00-07:30,17:00-19:00"
    )
    monkeypatch.setattr(
        scheduler.settings, "capacitas_domande_irrigue_autosync_window_enabled", True
    )
    monkeypatch.setattr(
        scheduler.settings, "capacitas_domande_irrigue_autosync_timezone", "Europe/Rome"
    )
    assert scheduler._window_context(datetime.fromisoformat(timestamp).replace(tzinfo=UTC)) == (
        expected,
        timestamp[:10],
    )


@pytest.mark.parametrize(
    ("windows", "hour", "expected"),
    [
        ("18:00-07:00", 20, (True, "2026-10-07")),
        ("18:00-07:00", 3, (True, "2026-10-06")),
        ("18:00-07:00", 12, (False, "2026-10-07")),
        ("00:00-00:00", 12, (True, "2026-10-07")),
    ],
)
def test_legacy_overnight_and_all_day(windows, hour, expected):
    assert window_context(datetime(2026, 10, 7, hour), windows) == expected


@pytest.mark.parametrize("windows", ["", "05:00-07:30,17:00-19:00", "18:00-07:00"])
def test_settings_accept_valid_windows(windows):
    config = CapacitasAutoSyncSettings(CAPACITAS_DOMANDE_IRRIGUE_AUTOSYNC_WINDOWS=windows)
    assert config.capacitas_domande_irrigue_autosync_windows == windows


@pytest.mark.parametrize(
    "windows", ["25:00-07:30", "05:60-07:30", "05:00", "5:00-7:30", "05:00-07:30,"]
)
def test_settings_reject_invalid_windows(windows):
    with pytest.raises(ValidationError):
        CapacitasAutoSyncSettings(CAPACITAS_DOMANDE_IRRIGUE_AUTOSYNC_WINDOWS=windows)


@pytest.mark.parametrize(
    ("windows", "local_now", "expected"),
    [
        ("18:00-07:00", datetime(2026, 10, 7, 17, 59, 59, 999999), (False, "2026-10-07")),
        ("18:00-07:00", datetime(2026, 10, 7, 18), (True, "2026-10-07")),
        ("18:00-07:00", datetime(2026, 10, 7, 23, 59, 59, 999999), (True, "2026-10-07")),
        ("18:00-07:00", datetime(2026, 10, 7), (True, "2026-10-06")),
        ("18:00-07:00", datetime(2026, 10, 7, 6, 59, 59, 999999), (True, "2026-10-06")),
        ("18:00-07:00", datetime(2026, 10, 7, 7), (False, "2026-10-07")),
        ("18:00-07:00", datetime(2026, 3, 1, 2), (True, "2026-02-28")),
        ("18:00-07:00", datetime(2028, 3, 1, 2), (True, "2028-02-29")),
        ("18:00-07:00", datetime(2027, 1, 1, 2), (True, "2026-12-31")),
        ("22:00-00:00", datetime(2026, 10, 7, 23), (True, "2026-10-07")),
        ("22:00-00:00", datetime(2026, 10, 7), (False, "2026-10-07")),
        ("00:00-02:00", datetime(2026, 10, 7), (True, "2026-10-07")),
        ("00:00-02:00", datetime(2026, 10, 7, 2), (False, "2026-10-07")),
        ("08:00-08:00", datetime(2026, 10, 7, 3), (True, "2026-10-07")),
        ("22:00-02:00,01:00-03:00", datetime(2026, 10, 7, 1, 30), (True, "2026-10-06")),
        ("01:00-03:00,22:00-02:00", datetime(2026, 10, 7, 1, 30), (True, "2026-10-07")),
        ("05:00-07:30,22:00-02:00", datetime(2026, 10, 7, 1), (True, "2026-10-06")),
        ("05:00-07:30,22:00-02:00", datetime(2026, 10, 7, 12), (False, "2026-10-07")),
        ("18:00-07:00", datetime(2026, 10, 25, 2, 30, tzinfo=UTC), (True, "2026-10-24")),
    ],
)
def test_window_context_boundaries(windows, local_now, expected):
    assert window_context(local_now, windows) == expected
