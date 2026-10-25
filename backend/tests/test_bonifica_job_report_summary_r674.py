from __future__ import annotations

from datetime import UTC, datetime, timedelta, timezone

import pytest

from app.models.wc_sync_job import WCSyncJob
from app.services import elaborazioni_bonifica_sync as sync_service

ROME_SUMMER = timezone(timedelta(hours=2))
FIXED_NOW = datetime(2026, 7, 28, 10, 0, 0, tzinfo=UTC)


class _FrozenDatetime(datetime):
    @classmethod
    def now(cls, tz=None):
        assert tz is UTC
        return FIXED_NOW


def _job(**overrides: object) -> WCSyncJob:
    values: dict[str, object] = {
        "entity": "reports",
        "status": "completed",
        "started_at": datetime(2026, 7, 28, 9, 0, 0, tzinfo=UTC),
        "finished_at": datetime(2026, 7, 28, 9, 0, 30, tzinfo=UTC),
        "params_json": None,
        "records_synced": None,
        "records_skipped": None,
        "records_errors": None,
        "error_detail": None,
    }
    values.update(overrides)
    return WCSyncJob(**values)


SUMMARY_CASES = [
    pytest.param(
        {},
        {},
        [
            ("entity", "reports"),
            ("outcome", "completed"),
            ("generated_at", "2026-07-28T09:00:30+00:00"),
            ("duration_seconds", 30.0),
            ("records_synced", 0),
            ("records_skipped", 0),
            ("records_errors", 0),
            ("range_used", {"date_from": None, "date_to": None}),
            ("source_total", None),
            ("error_preview", None),
        ],
        id="aware-defaults-null-params",
    ),
    pytest.param(
        {
            "entity": "vehicles",
            "status": "failed",
            "started_at": datetime(2026, 7, 28, 9, 0, 0),
            "finished_at": datetime(2026, 7, 28, 9, 2, 3, 456789),
            "params_json": {
                "date_from": "2026-07-01",
                "date_to": "2026-07-28",
                "source_total": "12",
            },
            "records_synced": 4,
            "records_skipped": 2,
            "records_errors": 1,
            "error_detail": "a\nb\nc\nd\ne\nf\ng",
        },
        {},
        [
            ("entity", "vehicles"),
            ("outcome", "failed"),
            ("generated_at", "2026-07-28T09:02:03.456789+00:00"),
            ("duration_seconds", 123.457),
            ("records_synced", 4),
            ("records_skipped", 2),
            ("records_errors", 1),
            ("range_used", {"date_from": "2026-07-01", "date_to": "2026-07-28"}),
            ("source_total", 12),
            ("error_preview", ["a", "b", "c", "d", "e"]),
        ],
        id="naive-both-string-total-job-error",
    ),
    pytest.param(
        {
            "started_at": datetime(2026, 7, 28, 11, 0, 0, tzinfo=ROME_SUMMER),
            "finished_at": datetime(2026, 7, 28, 9, 0, 10),
            "params_json": {"source_total": "12a"},
            "error_detail": "job detail",
        },
        {"error_detail": "explicit\nsecond"},
        [
            ("entity", "reports"),
            ("outcome", "completed"),
            ("generated_at", "2026-07-28T09:00:10+00:00"),
            ("duration_seconds", 10.0),
            ("records_synced", 0),
            ("records_skipped", 0),
            ("records_errors", 0),
            ("range_used", {"date_from": None, "date_to": None}),
            ("source_total", None),
            ("error_preview", ["explicit", "second"]),
        ],
        id="aware-non-utc-start-naive-finish-non-digit-total-explicit-error",
    ),
    pytest.param(
        {
            "started_at": datetime(2026, 7, 28, 9, 0, 0),
            "finished_at": datetime(2026, 7, 28, 11, 0, 5, tzinfo=ROME_SUMMER),
            "params_json": {"source_total": 9.9},
        },
        {"source_total": 3, "error_detail": ""},
        [
            ("entity", "reports"),
            ("outcome", "completed"),
            ("generated_at", "2026-07-28T11:00:05+02:00"),
            ("duration_seconds", 5.0),
            ("records_synced", 0),
            ("records_skipped", 0),
            ("records_errors", 0),
            ("range_used", {"date_from": None, "date_to": None}),
            ("source_total", 3),
            ("error_preview", None),
        ],
        id="naive-start-aware-non-utc-finish-explicit-total-wins",
    ),
    pytest.param(
        {
            "started_at": datetime(2026, 7, 28, 9, 0, 10, tzinfo=UTC),
            "finished_at": datetime(2026, 7, 28, 9, 0, 0, tzinfo=UTC),
            "params_json": {"source_total": 9.9},
        },
        {},
        [
            ("entity", "reports"),
            ("outcome", "completed"),
            ("generated_at", "2026-07-28T09:00:00+00:00"),
            ("duration_seconds", 0.0),
            ("records_synced", 0),
            ("records_skipped", 0),
            ("records_errors", 0),
            ("range_used", {"date_from": None, "date_to": None}),
            ("source_total", 9),
            ("error_preview", None),
        ],
        id="negative-duration-clamped-float-total-truncated",
    ),
    pytest.param(
        {
            "started_at": datetime(2026, 7, 28, 9, 59, 0),
            "finished_at": None,
            "params_json": {"source_total": [1]},
        },
        {},
        [
            ("entity", "reports"),
            ("outcome", "completed"),
            ("generated_at", "2026-07-28T10:00:00+00:00"),
            ("duration_seconds", 60.0),
            ("records_synced", 0),
            ("records_skipped", 0),
            ("records_errors", 0),
            ("range_used", {"date_from": None, "date_to": None}),
            ("source_total", None),
            ("error_preview", None),
        ],
        id="missing-finish-uses-utc-now-unsupported-total",
    ),
    pytest.param(
        {"records_synced": 5, "records_skipped": None, "records_errors": 0},
        {},
        [
            ("entity", "reports"),
            ("outcome", "completed"),
            ("generated_at", "2026-07-28T09:00:30+00:00"),
            ("duration_seconds", 30.0),
            ("records_synced", 5),
            ("records_skipped", 0),
            ("records_errors", 0),
            ("range_used", {"date_from": None, "date_to": None}),
            ("source_total", None),
            ("error_preview", None),
        ],
        id="r716-mixed-record-counters-defaulted-per-field",
    ),
]


@pytest.mark.parametrize(("job_fields", "kwargs", "expected_items"), SUMMARY_CASES)
def test_build_job_report_summary_keys_order_and_values(
    monkeypatch: pytest.MonkeyPatch,
    job_fields: dict[str, object],
    kwargs: dict[str, object],
    expected_items: list[tuple[str, object]],
) -> None:
    monkeypatch.setattr(sync_service, "datetime", _FrozenDatetime)
    job = _job(**job_fields)
    started_before = job.started_at
    finished_before = job.finished_at

    summary = sync_service._build_job_report_summary(job, **kwargs)

    assert list(summary.items()) == expected_items
    assert job.started_at is started_before
    assert job.finished_at is finished_before


def test_build_job_report_summary_rejects_missing_started_at() -> None:
    with pytest.raises(AttributeError, match="tzinfo"):
        sync_service._build_job_report_summary(_job(started_at=None))


class _StaleJobsDb:
    def __init__(self, jobs: list[WCSyncJob]) -> None:
        self.jobs = jobs
        self.commits = 0

    def scalars(self, _statement: object) -> _StaleJobsDb:
        return self

    def all(self) -> list[WCSyncJob]:
        return self.jobs

    def commit(self) -> None:
        self.commits += 1


@pytest.mark.parametrize(
    ("started_at", "expected_status"),
    [
        pytest.param(datetime(2026, 7, 28, 9, 59, 0), "running", id="naive-recent-start-kept"),
        pytest.param(datetime(2026, 7, 28, 8, 0, 0), "failed", id="naive-old-start-expired"),
        pytest.param(
            datetime(2026, 7, 28, 11, 59, 0, tzinfo=ROME_SUMMER),
            "running",
            id="aware-recent-start-kept",
        ),
    ],
)
def test_expire_stale_running_jobs_reads_naive_started_at_as_utc(
    monkeypatch: pytest.MonkeyPatch,
    started_at: datetime,
    expected_status: str,
) -> None:
    monkeypatch.setattr(sync_service, "datetime", _FrozenDatetime)
    monkeypatch.setattr(
        sync_service, "_BACKEND_PROCESS_STARTED_AT", datetime(2026, 7, 28, 7, 0, 0, tzinfo=UTC)
    )
    monkeypatch.setattr(sync_service, "_stale_job_minutes_for_entity", lambda entity: 30)
    job = _job(status="running", started_at=started_at, finished_at=None)
    db = _StaleJobsDb([job])

    sync_service._expire_stale_running_jobs(db)

    assert job.status == expected_status
    assert job.started_at is started_at
    assert db.commits == 1
