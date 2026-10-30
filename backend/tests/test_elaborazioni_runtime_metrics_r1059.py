from __future__ import annotations

from datetime import datetime, timedelta

import pytest

from app.core.config import settings
from app.models.elaborazioni import ElaborazioneRichiestaStatus
from app.services import elaborazioni_batches as batches
from tests.test_elaborazioni_runtime_metrics_r742 import (
    NOW,
    _Db,
    _FrozenDateTime,
    _metrics,
    _request,
)

LATE_EVENING_UTC = datetime(2026, 5, 20, 23, 30, tzinfo=NOW.tzinfo)
EARLY_MORNING_UTC = datetime(2026, 5, 21, 2, 30, tzinfo=NOW.tzinfo)


def _daily(date: str, processed: int) -> dict[str, object]:
    return {
        "date": date,
        "processed_requests": processed,
        "completed": processed,
        "failed": 0,
        "skipped": 0,
        "not_found": 0,
    }


@pytest.mark.parametrize(
    ("configured_timezone", "expected_timezone", "expected_daily"),
    [
        ("UTC", "UTC", [_daily("2026-05-21", 1), _daily("2026-05-20", 1)]),
        ("Europe/Rome", "Europe/Rome", [_daily("2026-05-21", 2)]),
        ("America/New_York", "America/New_York", [_daily("2026-05-20", 2)]),
        ("Invalid/Timezone", "Europe/Rome", [_daily("2026-05-21", 2)]),
        ("", "Europe/Rome", [_daily("2026-05-21", 2)]),
    ],
)
def test_runtime_metrics_daily_rows_use_the_validated_window_timezone(
    monkeypatch: pytest.MonkeyPatch,
    configured_timezone: str,
    expected_timezone: str,
    expected_daily: list[dict[str, object]],
) -> None:
    monkeypatch.setattr(batches, "datetime", _FrozenDateTime)
    monkeypatch.setattr(batches, "list_batches_for_user", lambda *_args: [])
    monkeypatch.setattr(settings, "elaborazioni_operation_timezone", configured_timezone)
    monkeypatch.setattr(settings, "elaborazioni_operation_window_enabled", False)
    requests = [
        _request("completed", LATE_EVENING_UTC - timedelta(minutes=5), LATE_EVENING_UTC),
        _request("completed", EARLY_MORNING_UTC - timedelta(minutes=5), EARLY_MORNING_UTC),
    ]

    metrics = batches.get_runtime_metrics_for_user(_Db(requests), 7)

    assert metrics["operating_window"]["timezone"] == expected_timezone
    assert metrics["recent_daily"] == expected_daily


@pytest.mark.parametrize(
    ("statuses", "expected"),
    [
        ([], (0, 0, 0, 0, 0, None)),
        (["pending", "processing", "awaiting_captcha", "unknown"], (0, 0, 0, 0, 0, None)),
        (["completed", "failed", "skipped", "not_found"], (1, 1, 1, 1, 4, 25.0)),
        (
            [
                ElaborazioneRichiestaStatus.COMPLETED,
                ElaborazioneRichiestaStatus.COMPLETED,
                "completed",
                ElaborazioneRichiestaStatus.FAILED,
                "skipped",
                ElaborazioneRichiestaStatus.SKIPPED,
                "pending",
            ],
            (3, 1, 2, 0, 6, 50.0),
        ),
        (["not_found", "not_found", "failed"], (0, 1, 0, 2, 3, 0.0)),
    ],
)
def test_runtime_metrics_status_counts_per_block(
    monkeypatch: pytest.MonkeyPatch,
    statuses: list[str],
    expected: tuple[int, int, int, int, int, float | None],
) -> None:
    processed_at = NOW - timedelta(hours=1)
    requests = [
        _request(status, processed_at - timedelta(seconds=30), processed_at) for status in statuses
    ]

    metrics = _metrics(monkeypatch, requests, [])

    completed, failed, skipped, not_found, processed, success_rate = expected
    for block_name, throughput_hours in (
        ("totals", None),
        ("last_24_hours", 24),
        ("last_7_days", 168),
    ):
        block = metrics[block_name]
        assert block["requests_total"] == len(statuses)
        assert block["requests_completed"] == completed
        assert block["requests_failed"] == failed
        assert block["requests_skipped"] == skipped
        assert block["requests_not_found"] == not_found
        assert block["processed_requests"] == processed
        assert block["success_rate"] == success_rate
        expected_throughput = (
            None if throughput_hours is None else round(processed / throughput_hours, 2)
        )
        assert block["throughput_per_hour"] == expected_throughput
