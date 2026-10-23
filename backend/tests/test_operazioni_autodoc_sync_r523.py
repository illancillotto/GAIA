"""Characterization tests for the AUTODOC sync job service (R523)."""

import uuid
from collections.abc import Generator
from datetime import UTC, datetime, timedelta, timezone

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

import app.main  # noqa: F401 - registers every model on Base.metadata
from app.core.database import Base
from app.models.application_user import ApplicationUser, ApplicationUserRole
from app.models.wc_sync_job import WCSyncJob
from app.modules.operazioni.models.vehicles import Vehicle
from app.modules.operazioni.services import autodoc_sync

FIXED_NOW = datetime(2026, 10, 23, 12, 0, 0, tzinfo=UTC)
CUTOFF = FIXED_NOW - timedelta(minutes=90)
TIMEOUT_MESSAGE = "Job AUTODOC marcato come failed: timeout oltre 90 minuti."

engine = create_engine(
    "sqlite://",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)


class FixedDatetime(datetime):
    @classmethod
    def now(cls, tz=None):  # type: ignore[override]
        assert tz is UTC
        return FIXED_NOW


@pytest.fixture
def db(monkeypatch: pytest.MonkeyPatch) -> Generator[Session, None, None]:
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    monkeypatch.setattr(autodoc_sync, "datetime", FixedDatetime)
    session = TestingSessionLocal()
    commits: list[int] = []
    original_commit = session.commit

    def counting_commit() -> None:
        commits.append(1)
        original_commit()

    monkeypatch.setattr(session, "commit", counting_commit)
    session.info["commits"] = commits
    yield session
    session.close()
    Base.metadata.drop_all(bind=engine)


def _add_job(db: Session, **overrides: object) -> WCSyncJob:
    values: dict[str, object] = {
        "id": uuid.uuid4(),
        "entity": autodoc_sync.AUTODOC_SYNC_ENTITY,
        "status": "running",
        "started_at": CUTOFF - timedelta(minutes=1),
        "finished_at": None,
    }
    values.update(overrides)
    job = WCSyncJob(**values)
    db.add(job)
    db.flush()
    return job


def _commits(db: Session) -> int:
    return len(db.info["commits"])


def test_expire_marks_stale_running_job_without_counters_or_detail(db: Session) -> None:
    job = _add_job(db)

    autodoc_sync.expire_stale_autodoc_jobs(db)

    assert _commits(db) == 1
    assert job.status == "failed"
    # SQLite drops the tzinfo when the committed row is reloaded.
    assert job.finished_at == FIXED_NOW.replace(tzinfo=None)
    assert job.records_synced == 0
    assert job.records_skipped == 0
    assert job.records_errors == 1
    assert job.error_detail == TIMEOUT_MESSAGE


def test_expire_appends_message_and_keeps_existing_counters(db: Session) -> None:
    job = _add_job(
        db,
        records_synced=5,
        records_skipped=2,
        records_errors=3,
        error_detail="errore precedente",
    )
    zero_errors = _add_job(db, records_errors=0, error_detail="")

    autodoc_sync.expire_stale_autodoc_jobs(db)

    assert _commits(db) == 1
    assert job.status == "failed"
    assert (job.records_synced, job.records_skipped, job.records_errors) == (5, 2, 3)
    assert job.error_detail == f"errore precedente\n{TIMEOUT_MESSAGE}"
    assert zero_errors.records_errors == 1
    assert zero_errors.error_detail == TIMEOUT_MESSAGE


def test_expire_leaves_fresh_and_unselected_jobs_untouched_without_commit(db: Session) -> None:
    boundary = _add_job(db, started_at=CUTOFF)
    fresh = _add_job(db, started_at=FIXED_NOW)
    queued = _add_job(db, status="queued")
    other_entity = _add_job(db, entity="other_entity")
    finished = _add_job(db, finished_at=CUTOFF)

    autodoc_sync.expire_stale_autodoc_jobs(db)

    assert _commits(db) == 0
    for job in (boundary, fresh, other_entity, finished):
        assert job.status == "running"
        assert job.error_detail is None
        assert job.records_errors is None
    assert queued.status == "queued"
    assert boundary.finished_at is None
    assert finished.finished_at is not None


def test_expire_updates_only_stale_jobs_with_single_commit(db: Session) -> None:
    stale_a = _add_job(db, started_at=CUTOFF - timedelta(microseconds=1))
    fresh = _add_job(db, started_at=CUTOFF + timedelta(seconds=1))
    stale_b = _add_job(db, started_at=CUTOFF - timedelta(days=2))

    autodoc_sync.expire_stale_autodoc_jobs(db)

    assert _commits(db) == 1
    assert stale_a.status == "failed"
    assert stale_b.status == "failed"
    assert fresh.status == "running"
    assert fresh.finished_at is None


def test_normalize_started_at_handles_naive_and_aware_values() -> None:
    naive = datetime(2026, 1, 1, 10, 0, 0)
    aware = datetime(2026, 1, 1, 12, 0, 0, tzinfo=timezone(timedelta(hours=2)))

    assert autodoc_sync._normalize_started_at(naive) == datetime(2026, 1, 1, 10, 0, 0, tzinfo=UTC)
    normalized = autodoc_sync._normalize_started_at(aware)
    assert normalized.tzinfo is UTC
    assert normalized.hour == 10


def test_get_latest_job_expires_stale_and_returns_most_recent(db: Session) -> None:
    older = _add_job(db, started_at=CUTOFF - timedelta(hours=3))
    newest = _add_job(db, status="completed", started_at=FIXED_NOW, finished_at=FIXED_NOW)
    _add_job(db, entity="other_entity", started_at=FIXED_NOW + timedelta(hours=1))

    latest = autodoc_sync.get_latest_autodoc_sync_job(db)

    assert latest is newest
    assert older.status == "failed"
    serialized = autodoc_sync.serialize_autodoc_sync_job(newest)
    assert serialized.job_id == str(newest.id)
    assert serialized.entity == autodoc_sync.AUTODOC_SYNC_ENTITY
    assert serialized.status == "completed"


def _seed_user(db: Session) -> ApplicationUser:
    user = ApplicationUser(
        username="autodoc-r523",
        email="autodoc-r523@example.local",
        password_hash="x",
        role=ApplicationUserRole.ADMIN.value,
        is_active=True,
    )
    db.add(user)
    db.flush()
    return user


def _add_vehicle(db: Session, code: str, name: str, **overrides: object) -> Vehicle:
    vehicle = Vehicle(code=code, name=name, vehicle_type="auto", **overrides)
    db.add(vehicle)
    db.flush()
    return vehicle


def test_queue_returns_existing_active_job(db: Session) -> None:
    user = _seed_user(db)
    existing = _add_job(db, status="queued", started_at=FIXED_NOW)

    assert autodoc_sync.queue_autodoc_sync_job(db, current_user=user) is existing


def test_queue_creates_batch_job_for_active_vehicles_sorted_by_name(db: Session) -> None:
    user = _seed_user(db)
    zeta = _add_vehicle(db, "VH-Z", "Zeta")
    alfa = _add_vehicle(db, "VH-A", "Alfa")
    _add_vehicle(db, "VH-X", "Inattivo", is_active=False)

    job = autodoc_sync.queue_autodoc_sync_job(db, current_user=user)

    assert job.status == "queued"
    assert job.triggered_by == user.id
    assert (job.records_synced, job.records_skipped, job.records_errors) == (0, 0, 0)
    assert job.params_json == {
        "vehicle_ids": [str(alfa.id), str(zeta.id)],
        "only_with_autodoc_url": False,
        "force_refresh": False,
        "scope": "batch",
        "selected_total": 2,
    }


def test_queue_creates_single_job_with_filters(db: Session) -> None:
    user = _seed_user(db)
    with_url = _add_vehicle(db, "VH-U", "Con url", autodoc_url="https://example.local/a")
    without_url = _add_vehicle(db, "VH-N", "Senza url")
    _add_vehicle(db, "VH-O", "Fuori filtro", autodoc_url="https://example.local/b")

    job = autodoc_sync.queue_autodoc_sync_job(
        db,
        current_user=user,
        vehicle_ids=[with_url.id, without_url.id],
        only_with_autodoc_url=True,
        force_refresh=True,
    )

    assert job.params_json == {
        "vehicle_ids": [str(with_url.id)],
        "only_with_autodoc_url": True,
        "force_refresh": True,
        "scope": "single",
        "selected_total": 1,
    }
