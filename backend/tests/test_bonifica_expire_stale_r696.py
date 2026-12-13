from __future__ import annotations

from collections.abc import Generator
from datetime import UTC, datetime

import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session

from app.db.base import Base
from app.models.wc_sync_job import WCSyncJob
from app.services import elaborazioni_bonifica_sync as sync_service

FIXED_NOW = datetime(2026, 7, 28, 12, 0, 0, tzinfo=UTC)
PROCESS_STARTED_AT = datetime(2026, 7, 28, 10, 0, 0, tzinfo=UTC)
STALE_MINUTES = 30
USER_STALE_MINUTES = 90

ORPHANED_RUNNING = (
    "Job marcato come failed: backend riavviato mentre il job era in stato running; "
    "il task runtime originale non e piu attivo. Rilanciare dal frontend."
)
ORPHANED_QUEUED = (
    "Job marcato come failed: backend riavviato mentre il job era in stato queued; "
    "il task runtime originale non e piu attivo. Rilanciare dal frontend."
)
STALE_RUNNING_30 = "Job marcato come failed: rimasto in stato running oltre la soglia di 30 minuti."
STALE_QUEUED_90 = "Job marcato come failed: rimasto in stato queued oltre la soglia di 90 minuti."


class _FrozenDatetime(datetime):
    @classmethod
    def now(cls, tz=None):
        assert tz is UTC
        return FIXED_NOW


@pytest.fixture
def expire_db(monkeypatch: pytest.MonkeyPatch) -> Generator[Session, None, None]:
    monkeypatch.setattr(sync_service, "datetime", _FrozenDatetime)
    monkeypatch.setattr(sync_service, "_BACKEND_PROCESS_STARTED_AT", PROCESS_STARTED_AT)
    monkeypatch.setattr(sync_service.settings, "wc_sync_stale_job_minutes", STALE_MINUTES)
    monkeypatch.setattr(sync_service.settings, "wc_sync_user_stale_job_minutes", USER_STALE_MINUTES)
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine, tables=[WCSyncJob.__table__])
    try:
        with Session(engine, expire_on_commit=False) as session:
            commits: list[str] = []
            session.info["commits"] = commits
            event.listen(session, "after_commit", lambda _session: commits.append("commit"))
            yield session
    finally:
        engine.dispose()


def _add_job(db: Session, **values: object) -> WCSyncJob:
    job = WCSyncJob(**values)
    db.add(job)
    return job


def _state(job: WCSyncJob) -> tuple[object, ...]:
    return (
        job.status,
        job.finished_at,
        job.records_synced,
        job.records_skipped,
        job.records_errors,
        job.error_detail,
        job.params_json,
    )


def _summary(
    entity: str,
    *,
    started_at: datetime,
    synced: int,
    skipped: int,
    errors: int,
    params: dict | None,
    error_preview: list[str],
) -> dict[str, object]:
    params = params or {}
    return {
        "entity": entity,
        "outcome": "failed",
        "generated_at": FIXED_NOW.isoformat(),
        "duration_seconds": (FIXED_NOW - started_at).total_seconds(),
        "records_synced": synced,
        "records_skipped": skipped,
        "records_errors": errors,
        "range_used": {"date_from": params.get("date_from"), "date_to": params.get("date_to")},
        "source_total": params.get("source_total"),
        "error_preview": error_preview,
    }


EXPIRE_CASES = [
    pytest.param(
        {
            "entity": "reports",
            "status": "running",
            "started_at": datetime(2026, 7, 28, 9, 0, 0, tzinfo=UTC),
        },
        (
            "failed",
            FIXED_NOW,
            0,
            0,
            1,
            ORPHANED_RUNNING,
            {
                "report_summary": _summary(
                    "reports",
                    started_at=datetime(2026, 7, 28, 9, 0, 0, tzinfo=UTC),
                    synced=0,
                    skipped=0,
                    errors=1,
                    params=None,
                    error_preview=[ORPHANED_RUNNING],
                )
            },
        ),
        id="orphaned-running-defaults",
    ),
    pytest.param(
        {
            "entity": "vehicles",
            "status": "queued",
            "started_at": datetime(2026, 7, 28, 9, 30, 0),
            "records_synced": 5,
            "records_skipped": 2,
            "records_errors": 3,
            "error_detail": "  old  ",
            "params_json": {"date_from": "2026-07-01", "date_to": "2026-07-28", "source_total": 9},
        },
        (
            "failed",
            FIXED_NOW,
            5,
            2,
            3,
            f"old  \n{ORPHANED_QUEUED}",
            {
                "date_from": "2026-07-01",
                "date_to": "2026-07-28",
                "source_total": 9,
                "report_summary": _summary(
                    "vehicles",
                    started_at=datetime(2026, 7, 28, 9, 30, 0, tzinfo=UTC),
                    synced=5,
                    skipped=2,
                    errors=3,
                    params={"date_from": "2026-07-01", "date_to": "2026-07-28", "source_total": 9},
                    error_preview=["old  ", ORPHANED_QUEUED],
                ),
            },
        ),
        id="orphaned-queued-existing-values",
    ),
    pytest.param(
        {
            "entity": "reports",
            "status": "running",
            "started_at": datetime(2026, 7, 28, 11, 0, 0, tzinfo=UTC),
            "records_errors": 0,
        },
        (
            "failed",
            FIXED_NOW,
            0,
            0,
            1,
            STALE_RUNNING_30,
            {
                "report_summary": _summary(
                    "reports",
                    started_at=datetime(2026, 7, 28, 11, 0, 0, tzinfo=UTC),
                    synced=0,
                    skipped=0,
                    errors=1,
                    params=None,
                    error_preview=[STALE_RUNNING_30],
                )
            },
        ),
        id="stale-running-default-threshold",
    ),
    pytest.param(
        {
            "entity": "users",
            "status": "queued",
            "started_at": datetime(2026, 7, 28, 10, 15, 0, tzinfo=UTC),
            "records_synced": 7,
            "records_errors": 4,
            "error_detail": "previous",
            "params_json": {"source_total": "11"},
        },
        (
            "failed",
            FIXED_NOW,
            7,
            0,
            4,
            f"previous\n{STALE_QUEUED_90}",
            {
                "source_total": "11",
                "report_summary": _summary(
                    "users",
                    started_at=datetime(2026, 7, 28, 10, 15, 0, tzinfo=UTC),
                    synced=7,
                    skipped=0,
                    errors=4,
                    params={"source_total": 11},
                    error_preview=["previous", STALE_QUEUED_90],
                ),
            },
        ),
        id="stale-queued-user-threshold-existing-values",
    ),
]


@pytest.mark.parametrize(("values", "expected"), EXPIRE_CASES)
def test_expired_job_state_is_written_once_with_single_commit(
    expire_db: Session, values: dict[str, object], expected: tuple[object, ...]
) -> None:
    job = _add_job(expire_db, **values)
    expire_db.flush()

    sync_service._expire_stale_running_jobs(expire_db)

    assert _state(job) == expected
    assert expire_db.info["commits"] == ["commit"]


KEPT_CASES = [
    pytest.param(
        "reports", "running", datetime(2026, 7, 28, 11, 30, 0, tzinfo=UTC), id="at-cutoff"
    ),
    pytest.param("reports", "queued", datetime(2026, 7, 28, 11, 45, 0), id="recent-naive"),
    pytest.param(
        "consorziati", "running", datetime(2026, 7, 28, 10, 45, 0, tzinfo=UTC), id="user-threshold"
    ),
    pytest.param(
        "users", "running", datetime(2026, 7, 28, 10, 30, 0, tzinfo=UTC), id="user-cutoff"
    ),
]


@pytest.mark.parametrize(("entity", "status", "started_at"), KEPT_CASES)
def test_recent_active_job_is_untouched_but_commit_still_happens(
    expire_db: Session, entity: str, status: str, started_at: datetime
) -> None:
    job = _add_job(
        expire_db, entity=entity, status=status, started_at=started_at, error_detail="kept"
    )
    expire_db.flush()

    sync_service._expire_stale_running_jobs(expire_db)

    assert _state(job) == (status, None, None, None, None, "kept", None)
    assert expire_db.info["commits"] == ["commit"]


def test_mixed_batch_expires_in_query_order_and_commits_once(expire_db: Session) -> None:
    orphaned = _add_job(
        expire_db,
        entity="reports",
        status="running",
        started_at=datetime(2026, 7, 28, 9, 0, 0, tzinfo=UTC),
    )
    fresh = _add_job(
        expire_db,
        entity="reports",
        status="running",
        started_at=datetime(2026, 7, 28, 11, 50, 0, tzinfo=UTC),
    )
    stale = _add_job(
        expire_db,
        entity="reports",
        status="running",
        started_at=datetime(2026, 7, 28, 11, 0, 0, tzinfo=UTC),
    )
    done = _add_job(
        expire_db,
        entity="reports",
        status="completed",
        started_at=datetime(2026, 7, 28, 8, 0, 0, tzinfo=UTC),
        finished_at=datetime(2026, 7, 28, 8, 5, 0, tzinfo=UTC),
    )
    finished_running = _add_job(
        expire_db,
        entity="reports",
        status="running",
        started_at=datetime(2026, 7, 28, 8, 0, 0, tzinfo=UTC),
        finished_at=datetime(2026, 7, 28, 8, 5, 0, tzinfo=UTC),
    )
    expire_db.flush()

    sync_service._expire_stale_running_jobs(expire_db)

    assert [job.status for job in (orphaned, fresh, stale, done, finished_running)] == [
        "failed",
        "running",
        "failed",
        "completed",
        "running",
    ]
    assert orphaned.error_detail == ORPHANED_RUNNING
    assert stale.error_detail == STALE_RUNNING_30
    assert orphaned.finished_at is stale.finished_at is FIXED_NOW
    assert expire_db.info["commits"] == ["commit"]


def test_no_active_jobs_returns_without_commit(expire_db: Session) -> None:
    _add_job(
        expire_db,
        entity="reports",
        status="failed",
        started_at=datetime(2026, 7, 28, 8, 0, 0, tzinfo=UTC),
    )
    expire_db.flush()

    sync_service._expire_stale_running_jobs(expire_db)

    assert expire_db.info["commits"] == []
