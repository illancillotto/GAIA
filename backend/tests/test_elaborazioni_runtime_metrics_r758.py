from __future__ import annotations

from datetime import timedelta

import pytest

from app.models.elaborazioni import ElaborazioneRichiestaStatus
from tests.test_elaborazioni_runtime_metrics_r742 import NOW, _metrics, _request


def test_runtime_metrics_count_enum_and_string_statuses_alike(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    requests = [
        _request(
            ElaborazioneRichiestaStatus.COMPLETED,
            NOW - timedelta(hours=2),
            NOW - timedelta(hours=1),
        ),
        _request("completed", NOW - timedelta(hours=3), NOW - timedelta(hours=2)),
        _request(
            ElaborazioneRichiestaStatus.NOT_FOUND,
            NOW - timedelta(hours=4),
            NOW - timedelta(hours=3),
        ),
        _request("awaiting_captcha", NOW - timedelta(hours=1), None),
    ]

    metrics = _metrics(monkeypatch, requests, [])

    assert metrics["totals"] == {
        "batches_total": 0,
        "requests_total": 4,
        "requests_completed": 2,
        "requests_failed": 0,
        "requests_skipped": 0,
        "requests_not_found": 1,
        "processed_requests": 3,
        "success_rate": 66.67,
        "throughput_per_hour": None,
        "average_batch_duration_minutes": None,
        "average_request_duration_seconds": 3600.0,
        "latest_processed_at": NOW - timedelta(hours=1),
    }
    assert metrics["recent_daily"] == [
        {
            "date": "2026-05-21",
            "processed_requests": 3,
            "completed": 2,
            "failed": 0,
            "skipped": 0,
            "not_found": 1,
        }
    ]


def test_runtime_metrics_seven_day_boundary_is_inclusive(monkeypatch: pytest.MonkeyPatch) -> None:
    requests = [
        # exactly 7 days old: inside last_7_days and recent_daily (>=)
        _request("failed", NOW - timedelta(days=7, seconds=10), NOW - timedelta(days=7)),
        # one second older: only in totals
        _request(
            "skipped", NOW - timedelta(days=7, seconds=20), NOW - timedelta(days=7, seconds=1)
        ),
    ]

    metrics = _metrics(monkeypatch, requests, [])

    assert metrics["last_7_days"]["requests_total"] == 1
    assert metrics["last_7_days"]["requests_failed"] == 1
    assert metrics["last_7_days"]["requests_skipped"] == 0
    assert metrics["totals"]["processed_requests"] == 2
    assert metrics["totals"]["success_rate"] == 0.0
    assert metrics["recent_daily"] == [
        {
            "date": "2026-05-14",
            "processed_requests": 1,
            "completed": 0,
            "failed": 1,
            "skipped": 0,
            "not_found": 0,
        }
    ]
    assert metrics["last_24_hours"]["latest_processed_at"] is None
