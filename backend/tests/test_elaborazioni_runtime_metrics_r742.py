from __future__ import annotations

from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

import pytest

from app.services import elaborazioni_batches as batches

NOW = datetime(2026, 5, 21, 12, 0, tzinfo=UTC)


class _FrozenDateTime(datetime):
    @classmethod
    def now(cls, tz=None):
        return NOW.astimezone(tz) if tz is not None else NOW.replace(tzinfo=None)


class _Rows:
    def __init__(self, values: list[object]) -> None:
        self._values = values

    def all(self) -> list[object]:
        return self._values


class _Db:
    def __init__(self, requests: list[object]) -> None:
        self._requests = requests

    def scalars(self, _statement) -> _Rows:
        return _Rows(self._requests)


def _request(
    status: str, created_at: datetime | None, processed_at: datetime | None
) -> SimpleNamespace:
    return SimpleNamespace(status=status, created_at=created_at, processed_at=processed_at)


def _batch(started_at: datetime | None, completed_at: datetime | None) -> SimpleNamespace:
    return SimpleNamespace(started_at=started_at, completed_at=completed_at)


def _metrics(
    monkeypatch: pytest.MonkeyPatch, requests: list[object], batch_rows: list[object]
) -> dict:
    synced: list[object] = []
    monkeypatch.setattr(batches, "datetime", _FrozenDateTime)
    monkeypatch.setattr(batches, "list_batches_for_user", lambda *_args: batch_rows)
    monkeypatch.setattr(batches, "sync_batch_counters", lambda _db, batch: synced.append(batch))
    monkeypatch.setattr(batches, "_get_operation_window_snapshot", lambda _now: {"timezone": "UTC"})
    metrics = batches.get_runtime_metrics_for_user(_Db(requests), 7)
    assert synced == batch_rows
    return metrics


def test_runtime_metrics_blocks_are_fully_characterized(monkeypatch: pytest.MonkeyPatch) -> None:
    requests = [
        # naive datetimes are read as UTC; 30 s duration, inside every window
        _request("completed", datetime(2026, 5, 21, 11, 0, 0), datetime(2026, 5, 21, 11, 0, 30)),
        # processed before created: duration clamped to 0.0
        _request("failed", NOW - timedelta(hours=1), NOW - timedelta(hours=2)),
        # exactly on the 24 h cutoff: included (>=)
        _request("skipped", NOW - timedelta(hours=24, seconds=60), NOW - timedelta(hours=24)),
        # 3 days old: only in totals and 7 days
        _request("not_found", NOW - timedelta(days=3, seconds=90), NOW - timedelta(days=3)),
        # processed but missing created_at: counted, no duration
        _request("completed", None, NOW - timedelta(days=10)),
        # non terminal, never processed
        _request("pending", NOW - timedelta(minutes=5), None),
    ]
    batch_rows = [
        _batch(NOW - timedelta(hours=3), NOW - timedelta(hours=1)),
        _batch(NOW - timedelta(days=2), NOW - timedelta(days=2, minutes=30)),
        _batch(None, NOW - timedelta(days=8)),
        _batch(NOW - timedelta(minutes=1), None),
    ]

    metrics = _metrics(monkeypatch, requests, batch_rows)

    assert metrics["operating_window"] == {"timezone": "UTC"}
    assert metrics["totals"] == {
        "batches_total": 4,
        "requests_total": 6,
        "requests_completed": 2,
        "requests_failed": 1,
        "requests_skipped": 1,
        "requests_not_found": 1,
        "processed_requests": 5,
        "success_rate": 40.0,
        "throughput_per_hour": None,
        "average_batch_duration_minutes": 60.0,
        "average_request_duration_seconds": 45.0,
        "latest_processed_at": datetime(2026, 5, 21, 11, 0, 30, tzinfo=UTC),
    }
    assert metrics["last_24_hours"] == {
        "batches_total": 1,
        "requests_total": 3,
        "requests_completed": 1,
        "requests_failed": 1,
        "requests_skipped": 1,
        "requests_not_found": 0,
        "processed_requests": 3,
        "success_rate": 33.33,
        "throughput_per_hour": 0.12,
        "average_batch_duration_minutes": 120.0,
        "average_request_duration_seconds": 30.0,
        "latest_processed_at": datetime(2026, 5, 21, 11, 0, 30, tzinfo=UTC),
    }
    assert metrics["last_7_days"] == {
        "batches_total": 2,
        "requests_total": 4,
        "requests_completed": 1,
        "requests_failed": 1,
        "requests_skipped": 1,
        "requests_not_found": 1,
        "processed_requests": 4,
        "success_rate": 25.0,
        "throughput_per_hour": 0.02,
        "average_batch_duration_minutes": 60.0,
        "average_request_duration_seconds": 45.0,
        "latest_processed_at": datetime(2026, 5, 21, 11, 0, 30, tzinfo=UTC),
    }
    assert metrics["recent_daily"] == [
        {
            "date": "2026-05-21",
            "processed_requests": 2,
            "completed": 1,
            "failed": 1,
            "skipped": 0,
            "not_found": 0,
        },
        {
            "date": "2026-05-20",
            "processed_requests": 1,
            "completed": 0,
            "failed": 0,
            "skipped": 1,
            "not_found": 0,
        },
        {
            "date": "2026-05-18",
            "processed_requests": 1,
            "completed": 0,
            "failed": 0,
            "skipped": 0,
            "not_found": 1,
        },
    ]


def test_runtime_metrics_window_without_terminal_requests(monkeypatch: pytest.MonkeyPatch) -> None:
    requests = [_request("processing", NOW - timedelta(minutes=10), NOW - timedelta(minutes=5))]

    metrics = _metrics(monkeypatch, requests, [])

    assert metrics["last_24_hours"] == {
        "batches_total": 0,
        "requests_total": 1,
        "requests_completed": 0,
        "requests_failed": 0,
        "requests_skipped": 0,
        "requests_not_found": 0,
        "processed_requests": 0,
        "success_rate": None,
        "throughput_per_hour": 0.0,
        "average_batch_duration_minutes": None,
        "average_request_duration_seconds": 300.0,
        "latest_processed_at": NOW - timedelta(minutes=5),
    }
