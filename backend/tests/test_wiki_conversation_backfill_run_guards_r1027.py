"""Characterization of the reload guards of the Wiki backfill job runner (R1027).

The table deletes the job row for real (as a concurrent writer would) right after a
given commit and pins how ``run_wiki_conversation_metrics_backfill_job`` reacts: it
stops quietly where a reload follows the commit directly, and it re-raises
``ObjectDeletedError`` where an expired attribute of the job is read first.
"""

from __future__ import annotations

import uuid
from collections.abc import Generator
from datetime import date, datetime

import pytest
from sqlalchemy import create_engine, delete, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.orm.exc import ObjectDeletedError
from sqlalchemy.pool import StaticPool

from app.modules.wiki.models import WikiConversationMetricsBackfillJob as Job
from app.modules.wiki.services import conversation_backfill_jobs as svc

DAY_1 = date(2026, 5, 1)
DAY_2 = date(2026, 5, 2)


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


def _add_two_day_job(db: Session) -> uuid.UUID:
    job_id = uuid.uuid4()
    db.add(
        Job(
            id=job_id,
            status="pending",
            requested_by="admin",
            start_date=DAY_1,
            end_date=DAY_2,
            progress_total_days=2,
            progress_completed_days=0,
            progress_message="Backfill accodato.",
            created_at=datetime(2026, 5, 1, 8, 0),
        )
    )
    db.commit()
    return job_id


def _delete_row(db: Session, job_id: uuid.UUID) -> None:
    db.execute(
        delete(Job).where(Job.id == job_id),
        execution_options={"synchronize_session": False},
    )


@pytest.mark.parametrize(
    ("delete_after_commit", "expected_error", "expected_events", "expected_commits"),
    [
        (1, ObjectDeletedError, [], 1),
        (2, None, [("refresh", DAY_1)], 2),
        (3, ObjectDeletedError, [("refresh", DAY_1)], 3),
        (4, None, [("refresh", DAY_1), ("refresh", DAY_2)], 4),
        (5, None, [("refresh", DAY_1), ("refresh", DAY_2)], 5),
        (6, None, [("refresh", DAY_1), ("refresh", DAY_2), ("governance", DAY_1)], 6),
    ],
    ids=["prep", "day1-start", "day1-done", "day2-start", "day2-done", "completed"],
)
def test_run_reacts_to_row_deleted_after_each_commit(
    db: Session,
    monkeypatch: pytest.MonkeyPatch,
    delete_after_commit: int,
    expected_error: type[Exception] | None,
    expected_events: list[tuple],
    expected_commits: int,
) -> None:
    job_id = _add_two_day_job(db)
    events: list[tuple] = []
    monkeypatch.setattr(
        svc,
        "refresh_wiki_conversation_daily_metrics",
        lambda db, *, start_date, end_date: events.append(("refresh", start_date)),
    )
    monkeypatch.setattr(
        svc,
        "update_wiki_conversation_governance_config",
        lambda db, **kwargs: events.append(("governance", kwargs["data_complete_from"])),
    )
    original_commit = db.commit
    commits = {"n": 0}

    def commit() -> None:
        original_commit()
        commits["n"] += 1
        if commits["n"] == delete_after_commit:
            _delete_row(db, job_id)
            original_commit()

    monkeypatch.setattr(db, "commit", commit)

    if expected_error is None:
        svc.run_wiki_conversation_metrics_backfill_job(db, job_id=job_id)
    else:
        with pytest.raises(expected_error):
            svc.run_wiki_conversation_metrics_backfill_job(db, job_id=job_id)

    assert events == expected_events
    assert commits["n"] == expected_commits
    assert db.get(Job, job_id) is None


def test_run_reraises_when_row_vanishes_after_the_last_guard(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    job_id = _add_two_day_job(db)
    monkeypatch.setattr(
        svc, "refresh_wiki_conversation_daily_metrics", lambda db, *, start_date, end_date: None
    )

    def governance_deleting_row(db: Session, **kwargs: object) -> None:
        _delete_row(db, job_id)
        db.commit()

    monkeypatch.setattr(svc, "update_wiki_conversation_governance_config", governance_deleting_row)

    with pytest.raises(ObjectDeletedError):
        svc.run_wiki_conversation_metrics_backfill_job(db, job_id=job_id)

    assert db.get(Job, job_id) is None


def test_run_emits_one_job_select_per_commit_window(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    job_id = _add_two_day_job(db)
    trace: list[str] = []
    monkeypatch.setattr(
        svc,
        "refresh_wiki_conversation_daily_metrics",
        lambda db, *, start_date, end_date: trace.append("REFRESH"),
    )
    monkeypatch.setattr(
        svc,
        "update_wiki_conversation_governance_config",
        lambda db, **kwargs: trace.append("GOVERNANCE"),
    )
    engine = db.get_bind()

    def statement(conn, cursor, statement, parameters, context, executemany) -> None:
        trace.append(statement.split()[0])

    def commit(conn) -> None:
        trace.append("COMMIT")

    event.listen(engine, "before_cursor_execute", statement)
    event.listen(engine, "commit", commit)
    try:
        svc.run_wiki_conversation_metrics_backfill_job(db, job_id=job_id)
    finally:
        event.remove(engine, "before_cursor_execute", statement)
        event.remove(engine, "commit", commit)

    day = ["SELECT", "UPDATE", "COMMIT", "REFRESH", "SELECT", "UPDATE", "COMMIT"]
    assert trace == [
        "SELECT",
        "UPDATE",
        "COMMIT",
        *day,
        *day,
        "SELECT",
        "GOVERNANCE",
        "UPDATE",
        "COMMIT",
    ]
