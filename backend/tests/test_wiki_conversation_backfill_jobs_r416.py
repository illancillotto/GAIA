"""Characterization of the Wiki conversation metrics backfill job service (R416)."""

from __future__ import annotations

import uuid
from collections.abc import Generator
from datetime import date, datetime, timedelta
from types import SimpleNamespace

import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.modules.wiki.models import WikiConversationMetricsBackfillJob as Job
from app.modules.wiki.services import conversation_backfill_jobs as svc

PREPARATION = "Preparazione backfill metriche conversazioni."


@pytest.fixture
def db() -> Generator[Session, None, None]:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Job.__table__.create(engine)
    session = sessionmaker(bind=engine, autocommit=False, autoflush=False)()
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


@pytest.fixture
def calls(monkeypatch: pytest.MonkeyPatch) -> list[tuple]:
    recorded: list[tuple] = []

    def fake_refresh(db: Session, *, start_date: date, end_date: date) -> None:
        recorded.append(("refresh", start_date, end_date))

    def fake_governance(db: Session, **kwargs: object) -> None:
        recorded.append(
            (
                "governance",
                kwargs["data_complete_from"],
                kwargs["updated_by"],
                kwargs["current_user"],
            )
        )

    monkeypatch.setattr(svc, "refresh_wiki_conversation_daily_metrics", fake_refresh)
    monkeypatch.setattr(svc, "update_wiki_conversation_governance_config", fake_governance)
    return recorded


def _add_job(db: Session, **fields: object) -> Job:
    values: dict[str, object] = {
        "id": uuid.uuid4(),
        "status": "pending",
        "requested_by": "admin",
        "start_date": date(2026, 5, 1),
        "end_date": date(2026, 5, 2),
        "progress_total_days": 2,
        "progress_completed_days": 0,
        "progress_message": "Backfill accodato.",
        "created_at": datetime(2026, 5, 1, 8, 0),
    }
    values.update(fields)
    job = Job(**values)
    db.add(job)
    db.commit()
    return job


def _spy_commits(db: Session, monkeypatch: pytest.MonkeyPatch, job_id: uuid.UUID) -> list[tuple]:
    snapshots: list[tuple] = []
    original_commit = db.commit

    def commit() -> None:
        job = next(
            (
                obj
                for obj in list(db.identity_map.values())
                if isinstance(obj, Job) and obj.id == job_id
            ),
            None,
        )
        snapshots.append(
            None
            if job is None
            else (job.status, job.progress_completed_days, job.progress_message, job.error_detail)
        )
        original_commit()

    monkeypatch.setattr(db, "commit", commit)
    return snapshots


def _get_returning_none_on(db: Session, monkeypatch: pytest.MonkeyPatch, call_number: int) -> None:
    original_get = db.get
    counter = {"n": 0}

    def get(entity: object, ident: object) -> object:
        counter["n"] += 1
        if counter["n"] == call_number:
            return None
        return original_get(entity, ident)

    monkeypatch.setattr(db, "get", get)


def test_run_pending_job_commits_progress_in_order(
    db: Session, calls: list[tuple], monkeypatch
) -> None:
    job = _add_job(db, data_complete_from=None)
    snapshots = _spy_commits(db, monkeypatch, job.id)

    svc.run_wiki_conversation_metrics_backfill_job(db, job_id=job.id)

    assert snapshots == [
        ("running", 0, PREPARATION, None),
        ("running", 0, "Ricalcolo snapshot del 2026-05-01.", None),
        ("running", 1, "Completati 1/2 giorni.", None),
        ("running", 1, "Ricalcolo snapshot del 2026-05-02.", None),
        ("running", 2, "Completati 2/2 giorni.", None),
        ("completed", 2, "Backfill completato.", None),
    ]
    assert calls == [
        ("refresh", date(2026, 5, 1), date(2026, 5, 1)),
        ("refresh", date(2026, 5, 2), date(2026, 5, 2)),
        ("governance", date(2026, 5, 1), "admin", None),
    ]
    stored = db.get(Job, job.id)
    assert stored.started_at is not None
    assert stored.finished_at is not None


def test_run_running_job_keeps_status_started_at_and_uses_data_complete_from(
    db: Session, calls: list[tuple], monkeypatch
) -> None:
    started = datetime(2026, 5, 1, 9, 0)
    job = _add_job(
        db,
        status="running",
        started_at=started,
        error_detail="old",
        data_complete_from=date(2026, 4, 1),
        end_date=date(2026, 5, 1),
        progress_total_days=1,
    )
    snapshots = _spy_commits(db, monkeypatch, job.id)

    svc.run_wiki_conversation_metrics_backfill_job(db, job_id=job.id)

    assert snapshots[0] == ("running", 0, PREPARATION, None)
    assert snapshots[-1] == ("completed", 1, "Backfill completato.", None)
    assert calls[-1] == ("governance", date(2026, 4, 1), "admin", None)
    assert db.get(Job, job.id).started_at == started


def test_run_running_job_already_prepared_emits_no_update_on_preparation(
    db: Session, calls, monkeypatch
) -> None:
    job = _add_job(
        db,
        status="running",
        started_at=datetime(2026, 5, 1, 9, 0),
        progress_message=PREPARATION,
        error_detail=None,
        end_date=date(2026, 5, 1),
    )
    statements: list[str] = []
    original_commit = db.commit
    commit_count = {"n": 0}

    def capture(conn, cursor, statement, parameters, context, executemany) -> None:
        if commit_count["n"] == 0:
            statements.append(statement)

    def commit() -> None:
        original_commit()
        commit_count["n"] += 1

    monkeypatch.setattr(db, "commit", commit)
    event.listen(db.get_bind(), "before_cursor_execute", capture)
    try:
        svc.run_wiki_conversation_metrics_backfill_job(db, job_id=job.id)
    finally:
        event.remove(db.get_bind(), "before_cursor_execute", capture)

    assert not [
        statement for statement in statements if statement.lstrip().upper().startswith("UPDATE")
    ]
    assert db.get(Job, job.id).status == "completed"


@pytest.mark.parametrize("status", ["completed", "failed"])
def test_run_ignores_inactive_or_missing_jobs(db: Session, calls: list[tuple], status: str) -> None:
    job = _add_job(db, status=status, progress_message="fermo")

    svc.run_wiki_conversation_metrics_backfill_job(db, job_id=job.id)
    svc.run_wiki_conversation_metrics_backfill_job(db, job_id=uuid.uuid4())

    assert calls == []
    assert db.get(Job, job.id).progress_message == "fermo"


@pytest.mark.parametrize(
    ("call_number", "expected_refreshes", "expected_commits"), [(2, 0, 1), (3, 1, 2), (6, 2, 5)]
)
def test_run_stops_when_job_disappears(
    db: Session,
    calls: list[tuple],
    monkeypatch,
    call_number: int,
    expected_refreshes: int,
    expected_commits: int,
) -> None:
    job = _add_job(db)
    snapshots = _spy_commits(db, monkeypatch, job.id)
    _get_returning_none_on(db, monkeypatch, call_number)

    svc.run_wiki_conversation_metrics_backfill_job(db, job_id=job.id)

    assert len([call for call in calls if call[0] == "refresh"]) == expected_refreshes
    assert not [call for call in calls if call[0] == "governance"]
    assert len(snapshots) == expected_commits
    assert db.get(Job, job.id).status == "running"


def test_run_marks_job_failed_and_reraises(db: Session, calls: list[tuple], monkeypatch) -> None:
    job = _add_job(db)

    def boom(db: Session, *, start_date: date, end_date: date) -> None:
        raise RuntimeError("boom")

    monkeypatch.setattr(svc, "refresh_wiki_conversation_daily_metrics", boom)
    snapshots = _spy_commits(db, monkeypatch, job.id)

    with pytest.raises(RuntimeError, match="boom"):
        svc.run_wiki_conversation_metrics_backfill_job(db, job_id=job.id)

    assert snapshots[-1] == ("failed", 0, "Backfill fallito.", "boom")
    assert db.get(Job, job.id).finished_at is not None


def test_run_reraises_validation_error_without_commit_when_job_vanishes(
    db: Session, calls, monkeypatch
) -> None:
    job = _add_job(db, start_date=date(2026, 5, 3))
    _get_returning_none_on(db, monkeypatch, 2)
    snapshots = _spy_commits(db, monkeypatch, job.id)

    with pytest.raises(ValueError, match=r"Intervallo date non valido\."):
        svc.run_wiki_conversation_metrics_backfill_job(db, job_id=job.id)

    assert snapshots == []
    assert db.get(Job, job.id).status == "pending"


def test_validate_job_chain_state_detects_loop_and_missing_parent(db: Session) -> None:
    first_id, second_id = uuid.uuid4(), uuid.uuid4()
    _add_job(db, id=first_id, parent_job_id=second_id, status="failed")
    looped = _add_job(db, id=second_id, parent_job_id=first_id)
    orphan = _add_job(db, parent_job_id=uuid.uuid4())
    root = _add_job(db, status="failed")
    child = _add_job(db, parent_job_id=root.id)

    with pytest.raises(ValueError, match="Loop rilevato"):
        svc._validate_job_chain_state(db, job=looped)
    with pytest.raises(ValueError, match=r"Parent job non trovato\."):
        svc._validate_job_chain_state(db, job=orphan)
    svc._validate_job_chain_state(db, job=child)

    assert svc._resolve_root_job_id(db, job=child) == root.id
    assert svc._resolve_root_job_id(db, job=orphan) == orphan.id
    assert svc._resolve_root_job_id(db, job=looped) == first_id


def test_active_job_queries_and_inconsistent_jobs(db: Session) -> None:
    assert svc.get_active_wiki_conversation_metrics_backfill_job(db) is None
    assert svc.get_next_wiki_conversation_metrics_backfill_job(db) is None
    assert svc.get_latest_wiki_conversation_metrics_backfill_job(db) is None

    keeper = _add_job(db, created_at=datetime(2026, 5, 1, 8, 0))
    extra = _add_job(db, status="running", created_at=datetime(2026, 5, 1, 9, 0))
    assert svc.get_next_wiki_conversation_metrics_backfill_job(db).id == keeper.id
    stored_extra = db.get(Job, extra.id)
    assert stored_extra.status == "failed"
    assert (
        stored_extra.error_detail
        == f"Job attivo inconsistente: esiste già un altro job attivo ({keeper.id})."
    )
    assert svc.get_active_wiki_conversation_metrics_backfill_job(db).id == keeper.id

    keeper.status = "running"
    db.commit()
    assert svc.get_next_wiki_conversation_metrics_backfill_job(db).id == keeper.id
    assert svc.get_latest_wiki_conversation_metrics_backfill_job(db).id == extra.id


def test_read_models_chains_filters_and_summary(db: Session) -> None:
    assert (
        svc.summarize_wiki_conversation_metrics_backfill_job_chains(db).avg_retries_per_chain == 0
    )
    root = _add_job(
        db,
        status="failed",
        created_at=datetime(2026, 5, 1, 8, 0),
        data_complete_from=date(2026, 4, 1),
    )
    retry = _add_job(
        db,
        parent_job_id=root.id,
        retry_count=1,
        created_at=datetime(2026, 5, 2, 8, 0),
        requested_by="bob",
    )
    done = _add_job(
        db, status="completed", created_at=datetime(2026, 5, 3, 8, 0), progress_total_days=0
    )
    first_id, second_id = uuid.uuid4(), uuid.uuid4()
    _add_job(
        db,
        id=first_id,
        parent_job_id=second_id,
        status="failed",
        created_at=datetime(2026, 4, 1, 8, 0),
    )
    _add_job(
        db,
        id=second_id,
        parent_job_id=first_id,
        status="failed",
        created_at=datetime(2026, 4, 2, 8, 0),
    )

    jobs = svc.list_wiki_conversation_metrics_backfill_jobs(db, limit=10)
    by_id = {item.id: item for item in jobs}
    assert by_id[retry.id].queue_position == 1
    assert by_id[root.id].data_complete_from == "2026-04-01"
    assert by_id[done.id].progress_percent == 0
    assert by_id[root.id].progress_percent == 0

    chain = svc.get_wiki_conversation_metrics_backfill_job_chain(db, root_job_id=root.id)
    assert chain.chain_status == "pending"
    assert chain.retry_count_total == 1
    assert [item.is_latest_attempt for item in chain.items] == [False, True]
    assert (
        svc.get_wiki_conversation_metrics_backfill_job_chain(db, root_job_id=uuid.uuid4()) is None
    )

    for sort_by in (
        "retry_count_desc",
        "oldest_active_first",
        "failed_first",
        "latest_created_desc",
    ):
        chains = svc.list_wiki_conversation_metrics_backfill_job_chains(db, sort_by=sort_by)
        assert len(chains) == 4
    filtered = svc.list_wiki_conversation_metrics_backfill_job_chains(
        db, latest_status="pending", requested_by="bob", has_active_retry=True
    )
    assert [item.root_job_id for item in filtered] == [root.id]

    summary = svc.summarize_wiki_conversation_metrics_backfill_job_chains(db)
    assert (summary.total_chains, summary.failed_chains, summary.completed_chains) == (4, 2, 1)
    assert summary.chains_with_active_retry == 1
    assert summary.oldest_active_chain_created_at == datetime(2026, 5, 1, 8, 0)

    assert svc.get_wiki_conversation_metrics_backfill_job(db, job_id=done.id).status == "completed"
    assert svc.get_wiki_conversation_metrics_backfill_job(db, job_id=uuid.uuid4()) is None


def test_create_and_retry_jobs(db: Session) -> None:
    user = SimpleNamespace(username="admin")
    assert (
        svc.retry_wiki_conversation_metrics_backfill_job(db, current_user=user, job_id=uuid.uuid4())
        is None
    )

    created = svc.create_wiki_conversation_metrics_backfill_job(
        db,
        current_user=user,
        start_date=date(2026, 5, 1),
        end_date=date(2026, 5, 3),
        data_complete_from=None,
    )
    assert (created.status, created.progress_total_days, created.progress_message) == (
        "pending",
        3,
        "Backfill accodato.",
    )
    with pytest.raises(ValueError, match="Esiste già un backfill"):
        svc.create_wiki_conversation_metrics_backfill_job(
            db,
            current_user=user,
            start_date=date(2026, 5, 1),
            end_date=date(2026, 5, 1),
            data_complete_from=None,
        )
    with pytest.raises(ValueError, match="Solo i job falliti"):
        svc.retry_wiki_conversation_metrics_backfill_job(db, current_user=user, job_id=created.id)

    stored = db.get(Job, created.id)
    stored.status = "failed"
    stored.created_at = datetime(2026, 5, 1, 8, 0)
    db.commit()
    retried = svc.retry_wiki_conversation_metrics_backfill_job(
        db, current_user=user, job_id=created.id
    )
    assert (retried.parent_job_id, retried.retry_count) == (created.id, 1)

    db.get(Job, retried.id).status = "failed"
    db.commit()
    with pytest.raises(ValueError, match="più recente della chain"):
        svc.retry_wiki_conversation_metrics_backfill_job(db, current_user=user, job_id=created.id)


def test_process_next_job(db: Session, calls: list[tuple], monkeypatch) -> None:
    assert svc.process_next_wiki_conversation_metrics_backfill_job(db) is None
    job = _add_job(db, end_date=date(2026, 5, 1))
    assert svc.process_next_wiki_conversation_metrics_backfill_job(db).status == "completed"

    other = _add_job(db)

    def delete_job(db: Session, *, job_id: uuid.UUID) -> None:
        db.delete(db.get(Job, job_id))
        db.commit()

    monkeypatch.setattr(svc, "run_wiki_conversation_metrics_backfill_job", delete_job)
    assert svc.process_next_wiki_conversation_metrics_backfill_job(db) is None
    assert job.id != other.id


def test_prune_and_clear_history(db: Session) -> None:
    old = datetime.now() - timedelta(days=30)
    _add_job(db, status="completed", finished_at=old)
    _add_job(db, status="failed", finished_at=datetime.now())
    _add_job(db, status="pending")

    assert svc.prune_wiki_conversation_metrics_backfill_jobs(db, retention_days=0) == 1
    assert svc.clear_wiki_conversation_metrics_backfill_job_history(db) == 1
    assert db.query(Job).count() == 1


@pytest.mark.parametrize(
    ("completed", "total", "expected"), [(2, 3, 67), (1, 8, 12), (3, 8, 38), (5, 3, 100)]
)
def test_serialize_job_rounds_progress_percent_to_int(
    completed: int, total: int, expected: int
) -> None:
    job = Job(
        id=uuid.uuid4(),
        status="running",
        requested_by="admin",
        start_date=date(2026, 5, 1),
        end_date=date(2026, 5, 3),
        progress_total_days=total,
        progress_completed_days=completed,
        created_at=datetime(2026, 5, 1, 8, 0),
    )

    percent = svc._serialize_job(job).progress_percent

    assert percent == expected
    assert type(percent) is int
