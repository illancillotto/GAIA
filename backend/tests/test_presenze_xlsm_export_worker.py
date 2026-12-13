from __future__ import annotations

import json
import runpy
import sys
import uuid
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

import app.core.database as core_database
from app.core.datetime_compat import UTC
from app.core.security import hash_password
from app.db.base import Base
from app.models.application_user import ApplicationUser
from app.modules.presenze.models import PresenzeSyncJob
from app.modules.presenze.services import xlsm_export_worker as worker

BASE_TIME = datetime(2026, 7, 1, 8, 0, tzinfo=UTC)


def _iso(offset_seconds: int) -> str:
    return (BASE_TIME + timedelta(seconds=offset_seconds)).isoformat()


@pytest.fixture()
def session_factory() -> sessionmaker:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(bind=engine)
    factory = sessionmaker(bind=engine, autocommit=False, autoflush=False)
    try:
        yield factory
    finally:
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


@pytest.fixture()
def harness(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, session_factory: sessionmaker
) -> dict[str, Any]:
    state: dict[str, Any] = {"sessions": [], "commits": [], "signals": [], "calls": []}

    def _session() -> Session:
        session = session_factory()
        index = len(state["sessions"])
        state["sessions"].append(session)
        event.listen(session, "after_commit", lambda _s: state["commits"].append(index))
        return session

    class _FrozenDatetime(datetime):
        ticks = 0

        @classmethod
        def now(cls, tz: Any = None) -> datetime:
            assert tz is UTC
            current = BASE_TIME + timedelta(seconds=cls.ticks)
            cls.ticks += 1
            return current

    def _generate(db: Session, **kwargs: Any) -> str:
        state["calls"].append({"db": db, **kwargs})
        return state.get("resolved_kind", "dipendenti")

    monkeypatch.setattr(worker, "SessionLocal", _session)
    monkeypatch.setattr(worker, "datetime", _FrozenDatetime)
    monkeypatch.setattr(worker, "get_sync_artifact_dir", lambda job_id: tmp_path / job_id)
    monkeypatch.setattr(worker, "generate_xlsm_export", _generate)
    monkeypatch.setattr(
        worker.signal, "signal", lambda signum, handler: state["signals"].append((signum, handler))
    )
    monkeypatch.setattr(worker.os, "getpid", lambda: 4242)
    monkeypatch.setattr(worker, "CURRENT_JOB_ID", None)
    state["factory"] = session_factory
    state["tmp_path"] = tmp_path
    return state


def _create_job(
    factory: sessionmaker,
    *,
    params_json: dict | None,
    status: str = "pending",
    attempt_count: int = 0,
) -> str:
    db = factory()
    try:
        user = ApplicationUser(
            username=f"xlsm_worker_{uuid.uuid4().hex[:8]}",
            email=f"xlsm_{uuid.uuid4().hex[:8]}@example.local",
            password_hash=hash_password("secret123"),
            role="admin",
            is_active=True,
            module_accessi=True,
            module_presenze=True,
        )
        db.add(user)
        db.flush()
        job = PresenzeSyncJob(
            status=status,
            requested_by_user_id=user.id,
            period_start=date(2026, 7, 1),
            period_end=date(2026, 7, 31),
            max_attempts=1,
            attempt_count=attempt_count,
            params_json=params_json,
        )
        db.add(job)
        db.commit()
        return str(job.id)
    finally:
        db.close()


def _load_job(factory: sessionmaker, job_id: str) -> PresenzeSyncJob:
    db = factory()
    try:
        job = db.get(PresenzeSyncJob, uuid.UUID(job_id))
        assert job is not None
        db.expunge(job)
        return job
    finally:
        db.close()


def _read_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def _run(monkeypatch: pytest.MonkeyPatch, job_id: str) -> int:
    # SQLite's UUID column needs uuid.UUID keys; the CLI passes strings that PostgreSQL coerces.
    monkeypatch.setattr(
        worker, "parse_args", lambda: worker.argparse.Namespace(job_id=uuid.UUID(job_id))
    )
    return worker.main()


def _assert_sessions_closed(harness: dict[str, Any]) -> None:
    for session in harness["sessions"]:
        assert not session.in_transaction()


def test_main_completes_job_with_collaborators(
    monkeypatch: pytest.MonkeyPatch, harness: dict[str, Any], capsys: pytest.CaptureFixture[str]
) -> None:
    collaborator_ids = [str(uuid.uuid4()), str(uuid.uuid4())]
    params = {
        "mode": "export_xlsm",
        "period_start": "2026-07-01",
        "collaborator_ids": collaborator_ids,
        "employee_kind": "auto",
        "template_path": "/templates/giornaliere.xlsm",
        "progress": {"queued_at": "q", "state": "queued"},
    }
    job_id = _create_job(harness["factory"], params_json=params, attempt_count=2)
    harness["resolved_kind"] = "operai"

    assert _run(monkeypatch, job_id) == 0

    artifact_dir = harness["tmp_path"] / job_id
    output_path = artifact_dir / "giornaliere_export.xlsm"
    assert worker.CURRENT_JOB_ID == uuid.UUID(job_id)
    assert harness["signals"] == [
        (worker.signal.SIGTERM, worker._handle_termination),
        (worker.signal.SIGINT, worker._handle_termination),
    ]
    assert len(harness["sessions"]) == 1
    assert harness["commits"] == [0, 0]
    _assert_sessions_closed(harness)
    [call] = harness["calls"]
    assert call["db"] is harness["sessions"][0]
    assert call == {
        "db": harness["sessions"][0],
        "period_start": date(2026, 7, 1),
        "collaborator_ids": [uuid.UUID(item) for item in collaborator_ids],
        "employee_kind": "auto",
        "template_path": "/templates/giornaliere.xlsm",
        "output_path": output_path,
    }

    job = _load_job(harness["factory"], job_id)
    assert job.status == "completed"
    assert job.error_detail is None
    assert job.worker_pid == 4242
    assert job.worker_log_path == str(artifact_dir / "worker.log")
    assert job.json_artifact_path == str(output_path)
    assert job.attempt_count == 3
    expected_progress = {
        "state": "completed",
        "job_id": job_id,
        "attempt_count": 3,
        "started_at": _iso(0),
        "last_event": "job_completed",
        "last_event_at": _iso(2),
        "finished_at": _iso(2),
    }
    expected_progress_order = [
        "state",
        "job_id",
        "attempt_count",
        "started_at",
        "last_event",
        "last_event_at",
    ]
    assert list(job.params_json) == [
        "mode",
        "period_start",
        "collaborator_ids",
        "employee_kind",
        "template_path",
        "progress",
        "resolved_employee_kind",
    ]
    assert job.params_json["resolved_employee_kind"] == "operai"
    assert job.params_json["progress"] == expected_progress
    assert list(job.params_json["progress"]) == [*expected_progress_order, "finished_at"]

    progress_file = _read_json(artifact_dir / "progress.json")
    assert progress_file == expected_progress
    assert list(progress_file) == [*expected_progress_order, "finished_at"]
    summary = _read_json(artifact_dir / "summary.json")
    assert summary == {
        "job_id": job_id,
        "status": "completed",
        "period_start": "2026-07-01",
        "resolved_employee_kind": "operai",
        "output_path": str(output_path),
    }
    assert list(summary) == [
        "job_id",
        "status",
        "period_start",
        "resolved_employee_kind",
        "output_path",
    ]
    assert (artifact_dir / "progress.json").read_text(encoding="utf-8") == json.dumps(
        expected_progress, ensure_ascii=False, indent=2
    )
    assert capsys.readouterr().err == ""


def test_main_passes_none_for_empty_collaborators(
    monkeypatch: pytest.MonkeyPatch, harness: dict[str, Any]
) -> None:
    job_id = _create_job(
        harness["factory"],
        params_json={"mode": "export_xlsm", "period_start": "2026-07-01", "collaborator_ids": []},
    )

    assert _run(monkeypatch, job_id) == 0

    [call] = harness["calls"]
    assert call["collaborator_ids"] is None
    assert call["employee_kind"] is None
    assert call["template_path"] is None
    job = _load_job(harness["factory"], job_id)
    assert job.attempt_count == 1
    assert job.params_json["progress"] == {
        "state": "completed",
        "job_id": job_id,
        "attempt_count": 1,
        "started_at": _iso(0),
        "last_event": "job_completed",
        "last_event_at": _iso(2),
        "finished_at": _iso(2),
    }


def test_main_returns_2_when_job_missing(
    monkeypatch: pytest.MonkeyPatch, harness: dict[str, Any], capsys: pytest.CaptureFixture[str]
) -> None:
    missing_id = str(uuid.uuid4())

    assert _run(monkeypatch, missing_id) == 2

    assert capsys.readouterr().err == f"Presenze export job {missing_id} not found\n"
    assert harness["commits"] == []
    assert len(harness["sessions"]) == 1
    assert harness["calls"] == []
    assert not (harness["tmp_path"] / missing_id).exists()


def test_main_marks_unsupported_mode_failed(
    monkeypatch: pytest.MonkeyPatch, harness: dict[str, Any], capsys: pytest.CaptureFixture[str]
) -> None:
    job_id = _create_job(harness["factory"], params_json=None, status="pending")

    assert _run(monkeypatch, job_id) == 1

    message = "Unsupported job mode for xlsm export worker"
    err = capsys.readouterr().err
    assert err.startswith("Traceback (most recent call last):")
    assert f"RuntimeError: {message}" in err
    assert len(harness["sessions"]) == 2
    assert harness["commits"] == [1]
    _assert_sessions_closed(harness)
    job = _load_job(harness["factory"], job_id)
    assert job.status == "failed"
    assert job.error_detail == message
    assert job.attempt_count == 0
    expected_progress = {
        "state": "failed",
        "finished_at": _iso(0),
        "last_event": "job_failed",
        "last_event_at": _iso(1),
        "error": message,
    }
    assert job.params_json == {"progress": expected_progress}
    artifact_dir = harness["tmp_path"] / job_id
    progress_file = _read_json(artifact_dir / "progress.json")
    assert progress_file == expected_progress
    assert list(progress_file) == ["state", "finished_at", "last_event", "last_event_at", "error"]
    summary = _read_json(artifact_dir / "summary.json")
    assert summary == {"job_id": job_id, "status": "failed", "error": message}
    assert list(summary) == ["job_id", "status", "error"]
    assert sorted(path.name for path in artifact_dir.iterdir()) == ["progress.json", "summary.json"]


def test_main_marks_running_job_failed_on_missing_period(
    monkeypatch: pytest.MonkeyPatch, harness: dict[str, Any], capsys: pytest.CaptureFixture[str]
) -> None:
    job_id = _create_job(harness["factory"], params_json={"mode": "export_xlsm", "extra": 1})

    assert _run(monkeypatch, job_id) == 1

    message = "Missing period_start in export XLSM job params"
    assert f"RuntimeError: {message}" in capsys.readouterr().err
    assert harness["calls"] == []
    assert harness["commits"] == [0, 1]
    _assert_sessions_closed(harness)
    job = _load_job(harness["factory"], job_id)
    assert job.status == "failed"
    assert job.error_detail == message
    assert job.attempt_count == 1
    expected_progress = {
        "state": "failed",
        "job_id": job_id,
        "attempt_count": 1,
        "started_at": _iso(0),
        "last_event": "job_failed",
        "last_event_at": _iso(3),
        "finished_at": _iso(2),
        "error": message,
    }
    assert job.params_json == {"mode": "export_xlsm", "extra": 1, "progress": expected_progress}
    assert list(job.params_json["progress"]) == [
        "state",
        "job_id",
        "attempt_count",
        "started_at",
        "last_event",
        "last_event_at",
        "finished_at",
        "error",
    ]
    artifact_dir = harness["tmp_path"] / job_id
    assert _read_json(artifact_dir / "progress.json") == expected_progress
    assert _read_json(artifact_dir / "summary.json") == {
        "job_id": job_id,
        "status": "failed",
        "error": message,
    }


def test_main_keeps_cancelled_job_on_failure(
    monkeypatch: pytest.MonkeyPatch, harness: dict[str, Any], capsys: pytest.CaptureFixture[str]
) -> None:
    job_id = _create_job(harness["factory"], params_json={"mode": "other"}, status="cancelled")

    assert _run(monkeypatch, job_id) == 1

    assert "RuntimeError: Unsupported job mode for xlsm export worker" in capsys.readouterr().err
    assert harness["commits"] == []
    assert len(harness["sessions"]) == 2
    job = _load_job(harness["factory"], job_id)
    assert job.status == "cancelled"
    assert job.error_detail is None
    assert job.params_json == {"mode": "other"}
    assert not (harness["tmp_path"] / job_id).exists()


def test_main_ignores_failure_when_job_disappears(
    monkeypatch: pytest.MonkeyPatch, harness: dict[str, Any], capsys: pytest.CaptureFixture[str]
) -> None:
    job_id = _create_job(
        harness["factory"], params_json={"mode": "export_xlsm", "period_start": "2026-07-01"}
    )

    def _delete_and_fail(db: Session, **_kwargs: Any) -> str:
        job = db.get(PresenzeSyncJob, uuid.UUID(job_id))
        db.delete(job)
        db.commit()
        raise ValueError("generation boom")

    monkeypatch.setattr(worker, "generate_xlsm_export", _delete_and_fail)

    assert _run(monkeypatch, job_id) == 1

    assert "ValueError: generation boom" in capsys.readouterr().err
    assert harness["commits"] == [0, 0]
    assert len(harness["sessions"]) == 2
    artifact_dir = harness["tmp_path"] / job_id
    assert _read_json(artifact_dir / "progress.json")["state"] == "running"
    assert not (artifact_dir / "summary.json").exists()


def test_handle_termination_and_mark_cancelled(harness: dict[str, Any]) -> None:
    job_id = _create_job(harness["factory"], params_json={"mode": "export_xlsm"}, status="running")

    with pytest.raises(SystemExit) as no_job_exit:
        worker._handle_termination(worker.signal.SIGINT, None)
    assert no_job_exit.value.code == 130
    assert harness["sessions"] == []

    worker.CURRENT_JOB_ID = uuid.UUID(job_id)
    with pytest.raises(SystemExit) as exc_info:
        worker._handle_termination(worker.signal.SIGTERM, None)
    assert exc_info.value.code == 143
    job = _load_job(harness["factory"], job_id)
    assert job.status == "cancelled"
    assert job.error_detail == "Export XLSM job cancelled by user"
    assert job.finished_at is not None

    worker._mark_job_cancelled(uuid.UUID(job_id))
    worker._mark_job_cancelled(uuid.uuid4())
    assert harness["commits"] == [0]
    _assert_sessions_closed(harness)


def test_parse_args_and_period_start(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(worker.sys, "argv", ["xlsm-worker", "--job-id", "job-123"])

    assert worker.parse_args().job_id == "job-123"
    assert worker._parse_period_start("2026-07-01") == date(2026, 7, 1)
    with pytest.raises(RuntimeError, match="Missing period_start"):
        worker._parse_period_start("")


def test_module_main_guard_exits_with_main_code(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    closed: list[bool] = []

    class _MissingJobDb:
        def get(self, _model: type, _job_id: str) -> None:
            return None

        def close(self) -> None:
            closed.append(True)

    monkeypatch.setattr(core_database, "SessionLocal", _MissingJobDb)
    monkeypatch.setattr(worker.signal, "signal", lambda *_args: None)
    monkeypatch.setattr(sys, "argv", ["xlsm_export_worker.py", "--job-id", "job-404"])
    monkeypatch.delitem(sys.modules, worker.__name__)

    with pytest.raises(SystemExit) as exc_info:
        runpy.run_module(worker.__name__, run_name="__main__")

    assert exc_info.value.code == 2
    assert closed == [True]
    assert capsys.readouterr().err == "Presenze export job job-404 not found\n"
