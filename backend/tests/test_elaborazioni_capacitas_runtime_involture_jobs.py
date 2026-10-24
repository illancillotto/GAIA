"""Characterization of the four inVOLTURE job runners on a synthetic SQLite DB.

No Capacitas call is made: the session manager, the inVOLTURE client, the scraper
and the per-job sync functions are fakes. Credentials go through the real
``pick_credential`` / ``mark_credential_used`` / ``mark_credential_error``.
"""

from __future__ import annotations

import asyncio
import logging
from dataclasses import dataclass
from types import SimpleNamespace

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import app.models  # noqa: F401 - registers every mapped table referenced by the job foreign keys
from app.core.database import Base
from app.models.capacitas import (
    CapacitasAnagraficaHistoryImportJob,
    CapacitasCredential,
    CapacitasDomandeIrrigueSyncJob,
    CapacitasParticelleSyncJob,
    CapacitasTerreniSyncJob,
)
from app.services import elaborazioni_capacitas_runtime as runtime
from app.services.elaborazioni_capacitas import _encrypt


@dataclass(frozen=True)
class JobCase:
    name: str
    runner: str
    model: type
    sync_function: str
    payload: dict
    log_message: str
    validates_payload_before_credential: bool
    expected_sessions: int


CASES = [
    JobCase(
        name="terreni",
        runner="run_terreni_job_by_id",
        model=CapacitasTerreniSyncJob,
        sync_function="run_terreni_sync_job",
        payload={"items": [{"foglio": "1", "particella": "2"}], "parallel_workers": 2},
        log_message="Errore worker job terreni Capacitas: job_id=%d err=%s",
        validates_payload_before_credential=False,
        expected_sessions=1,
    ),
    JobCase(
        name="particelle",
        runner="run_particelle_job_by_id",
        model=CapacitasParticelleSyncJob,
        sync_function="run_particelle_sync_job",
        payload={"parallel_workers": 2},
        log_message="Errore worker job particelle Capacitas: job_id=%d err=%s",
        validates_payload_before_credential=False,
        expected_sessions=2,
    ),
    JobCase(
        name="anagrafica_history",
        runner="run_anagrafica_history_job_by_id",
        model=CapacitasAnagraficaHistoryImportJob,
        sync_function="run_anagrafica_history_job",
        payload={"items": [{"idxana": "IDX-001"}]},
        log_message="Errore worker job storico anagrafica Capacitas: job_id=%d err=%s",
        validates_payload_before_credential=True,
        expected_sessions=1,
    ),
    JobCase(
        name="domande_irrigue",
        runner="run_domande_irrigue_job_by_id",
        model=CapacitasDomandeIrrigueSyncJob,
        sync_function="run_domande_irrigue_sync_job",
        payload={"searches": [{"q": "Medda"}]},
        log_message="Errore worker job domande irrigue Capacitas: job_id=%d err=%s",
        validates_payload_before_credential=True,
        expected_sessions=1,
    ),
]
CASE_IDS = [case.name for case in CASES]
REQUEST_MODELS = {
    "terreni": "CapacitasTerreniJobCreateRequest",
    "particelle": "CapacitasParticelleSyncJobCreateRequest",
    "anagrafica_history": "CapacitasAnagraficaHistoryImportJobCreateRequest",
    "domande_irrigue": "CapacitasDomandeIrrigueSyncJobCreateRequest",
}


class _Manager:
    instances: list[_Manager] = []
    fail_login_at: int | None = None

    def __init__(self, username: str, password: str) -> None:
        self.username = username
        self.password = password
        self.calls: list[str] = []
        self.closed = False
        self.index = len(_Manager.instances)
        _Manager.instances.append(self)

    async def login(self) -> None:
        self.calls.append("login")
        if _Manager.fail_login_at == self.index:
            raise RuntimeError(f"login {self.index} failed")

    async def activate_app(self, app_name: str) -> None:
        self.calls.append(f"activate:{app_name}")

    async def start_keepalive(self, app_name: str) -> None:
        self.calls.append(f"keepalive:{app_name}")

    async def close(self) -> None:
        self.closed = True


@pytest.fixture
def harness(monkeypatch: pytest.MonkeyPatch):
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    tables = [CapacitasCredential.__table__] + [case.model.__table__ for case in CASES]
    Base.metadata.create_all(bind=engine, tables=tables)
    session_factory = sessionmaker(bind=engine, autocommit=False, autoflush=False)
    with session_factory() as seed:
        seed.add(
            CapacitasCredential(
                id=1, label="unica", username="cbo-user", password_encrypted=_encrypt("pw-1")
            )
        )
        seed.commit()

    _Manager.instances = []
    _Manager.fail_login_at = None
    sync_calls: list[tuple[str, tuple, dict]] = []
    behaviour: dict[str, object] = {"error": None, "status_before_error": None}

    def make_sync(name: str):
        async def fake_sync(db, *args, **kwargs) -> None:
            sync_calls.append((name, args, kwargs))
            job = next(arg for arg in args if isinstance(arg, tuple(case.model for case in CASES)))
            if behaviour["status_before_error"] is not None:
                job.status = behaviour["status_before_error"]
                db.commit()
            if behaviour["error"] is not None:
                raise behaviour["error"]
            job.status = "succeeded"
            db.commit()

        return fake_sync

    monkeypatch.setattr(runtime, "SessionLocal", session_factory)
    monkeypatch.setattr(runtime, "CapacitasSessionManager", _Manager)
    monkeypatch.setattr(
        runtime, "InVoltureClient", lambda manager: SimpleNamespace(kind="client", manager=manager)
    )
    monkeypatch.setattr(
        runtime,
        "DomandeIrrigueScraper",
        lambda manager: SimpleNamespace(kind="scraper", _manager=manager),
    )
    for case in CASES:
        monkeypatch.setattr(runtime, case.sync_function, make_sync(case.name))

    def add_job(
        case: JobCase, *, credential_id: int | None = 1, payload: dict | None = None
    ) -> int:
        with session_factory() as db:
            job = case.model(
                credential_id=credential_id, status="running", payload_json=payload or case.payload
            )
            db.add(job)
            db.commit()
            return job.id

    def load(model: type, row_id: int):
        with session_factory() as db:
            row = db.get(model, row_id)
            db.expunge(row)
            return row

    yield SimpleNamespace(add_job=add_job, load=load, sync_calls=sync_calls, behaviour=behaviour)
    engine.dispose()


def _run(case: JobCase, job_id: int) -> None:
    asyncio.run(getattr(runtime, case.runner)(job_id))


@pytest.mark.parametrize("case", CASES, ids=CASE_IDS)
def test_success_opens_involture_sessions_and_marks_credential_used(harness, case: JobCase) -> None:
    job_id = harness.add_job(case)

    _run(case, job_id)

    job = harness.load(case.model, job_id)
    credential = harness.load(CapacitasCredential, 1)
    assert job.status == "succeeded"
    assert job.error_detail is None
    assert credential.last_used_at is not None
    assert credential.consecutive_failures == 0
    assert len(_Manager.instances) == case.expected_sessions
    for manager in _Manager.instances:
        assert (manager.username, manager.password) == ("cbo-user", "pw-1")
        assert manager.calls == ["login", "activate:involture", "keepalive:involture"]
        assert manager.closed is True
    assert [call[0] for call in harness.sync_calls] == [case.name]


def test_sync_call_shapes_are_specific_to_each_job(harness) -> None:
    for case in CASES:
        _run(case, harness.add_job(case))

    by_name = {name: (args, kwargs) for name, args, kwargs in harness.sync_calls}
    terreni_args, terreni_kwargs = by_name["terreni"]
    assert terreni_args[0].manager is terreni_kwargs["clients"][0].manager
    assert len(terreni_kwargs["clients"]) == 1
    assert terreni_kwargs["session_factory"] is runtime.SessionLocal
    particelle_args, particelle_kwargs = by_name["particelle"]
    assert particelle_args[0] is particelle_kwargs["clients"][0]
    assert len(particelle_kwargs["clients"]) == 2
    assert particelle_kwargs["session_factory"] is runtime.SessionLocal
    history_args, history_kwargs = by_name["anagrafica_history"]
    assert history_args[0].kind == "client"
    assert len(history_args) == 2
    assert history_kwargs == {}
    domande_args, domande_kwargs = by_name["domande_irrigue"]
    assert domande_args[0].kind == "client"
    assert domande_args[1].kind == "scraper"
    assert domande_args[1]._manager is domande_args[0].manager
    assert domande_kwargs == {}


@pytest.mark.parametrize("case", CASES, ids=CASE_IDS)
def test_sync_error_marks_job_failed_credential_error_and_logs(
    harness, case: JobCase, caplog
) -> None:
    job_id = harness.add_job(case)
    harness.behaviour["error"] = RuntimeError(f"{case.name} boom")

    with caplog.at_level(logging.ERROR, logger=runtime.__name__):
        _run(case, job_id)

    job = harness.load(case.model, job_id)
    credential = harness.load(CapacitasCredential, 1)
    assert job.status == "failed"
    assert job.error_detail == f"{case.name} boom"
    assert job.completed_at is not None
    assert (credential.consecutive_failures, credential.last_error) == (1, f"{case.name} boom")
    assert credential.last_used_at is None
    assert all(manager.closed for manager in _Manager.instances)
    records = [record for record in caplog.records if record.name == runtime.__name__]
    assert len(records) == 1
    assert records[0].msg == case.log_message
    assert records[0].args == (job_id, harness.behaviour["error"])
    assert records[0].exc_info is not None


@pytest.mark.parametrize("case", CASES, ids=CASE_IDS)
def test_sync_error_keeps_committed_terminal_status(harness, case: JobCase) -> None:
    job_id = harness.add_job(case)
    harness.behaviour["status_before_error"] = "completed_with_errors"
    harness.behaviour["error"] = RuntimeError("late failure")

    _run(case, job_id)

    job = harness.load(case.model, job_id)
    assert job.status == "completed_with_errors"
    assert job.error_detail is None
    assert job.completed_at is None
    assert harness.load(CapacitasCredential, 1).consecutive_failures == 1


@pytest.mark.parametrize(
    ("credential_id", "active", "expected_error"),
    [
        (99, True, "Credenziale 99 non trovata"),
        (1, False, "Credenziale 1 non attiva"),
        (None, False, "Nessuna credenziale Capacitas disponibile"),
    ],
)
@pytest.mark.parametrize("case", CASES, ids=CASE_IDS)
def test_credential_failure_marks_job_failed_without_sessions(
    harness, case: JobCase, credential_id: int | None, active: bool, expected_error: str
) -> None:
    if not active:
        with runtime.SessionLocal() as db:
            db.get(CapacitasCredential, 1).active = False
            db.commit()
    job_id = harness.add_job(case, credential_id=credential_id)

    _run(case, job_id)

    job = harness.load(case.model, job_id)
    assert job.status == "failed"
    assert job.error_detail.startswith(expected_error)
    assert job.completed_at is not None
    assert harness.load(CapacitasCredential, 1).consecutive_failures == 0
    assert _Manager.instances == []
    assert harness.sync_calls == []


@pytest.mark.parametrize("case", CASES, ids=CASE_IDS)
def test_payload_credential_precedence(harness, case: JobCase) -> None:
    job_id = harness.add_job(
        case, credential_id=None, payload={**case.payload, "credential_id": 99}
    )

    _run(case, job_id)

    job = harness.load(case.model, job_id)
    if case.validates_payload_before_credential:
        assert job.status == "failed"
        assert job.error_detail == "Credenziale 99 non trovata"
    else:
        assert job.status == "succeeded"
        assert harness.load(CapacitasCredential, 1).last_used_at is not None


@pytest.mark.parametrize("case", CASES, ids=CASE_IDS)
def test_invalid_payload_order_against_credential_pick(harness, case: JobCase, monkeypatch) -> None:
    def reject(_payload):
        raise ValueError("bad payload")

    monkeypatch.setattr(runtime, REQUEST_MODELS[case.name], SimpleNamespace(model_validate=reject))
    job_id = harness.add_job(case)

    _run(case, job_id)

    job = harness.load(case.model, job_id)
    credential = harness.load(CapacitasCredential, 1)
    assert (job.status, job.error_detail) == ("failed", "bad payload")
    if case.validates_payload_before_credential:
        assert (credential.consecutive_failures, credential.last_error) == (0, None)
    else:
        assert (credential.consecutive_failures, credential.last_error) == (1, "bad payload")
    assert _Manager.instances == []


@pytest.mark.parametrize("case", CASES, ids=CASE_IDS)
def test_login_failure_closes_only_registered_managers(harness, case: JobCase) -> None:
    _Manager.fail_login_at = case.expected_sessions - 1
    job_id = harness.add_job(case)

    _run(case, job_id)

    job = harness.load(case.model, job_id)
    assert (job.status, job.error_detail) == (
        "failed",
        f"login {case.expected_sessions - 1} failed",
    )
    assert harness.load(CapacitasCredential, 1).consecutive_failures == 1
    closed = [manager.closed for manager in _Manager.instances]
    if case.validates_payload_before_credential:
        assert closed == [True]
    else:
        assert closed == [True] * (case.expected_sessions - 1) + [False]
    assert harness.sync_calls == []


def test_domande_refresh_bounds_error_happens_after_credential_pick(harness) -> None:
    case = CASES[3]
    job_id = harness.add_job(case, payload={**case.payload, "refresh_years": [2024]})

    _run(case, job_id)

    job = harness.load(case.model, job_id)
    assert (job.status, job.error_detail) == (
        "failed",
        "refresh_years deve contenere due anni consecutivi",
    )
    assert harness.load(CapacitasCredential, 1).consecutive_failures == 1
    assert [manager.closed for manager in _Manager.instances] == [True]


@pytest.mark.parametrize("case", CASES, ids=CASE_IDS)
def test_failure_path_event_order(case: JobCase, monkeypatch) -> None:
    events: list[str] = []
    job = SimpleNamespace(credential_id=1, payload_json=case.payload, status="running")

    class _Db:
        def commit(self) -> None:
            events.append("commit")

        def rollback(self) -> None:
            events.append("rollback")

        def close(self) -> None:
            events.append("db.close")

    class _OrderedManager(_Manager):
        async def close(self) -> None:
            events.append(f"manager.close:{self.index}")

    async def failing_sync(*_args, **_kwargs) -> None:
        events.append("sync")
        raise RuntimeError("boom")

    def get_job(_db, _job_id):
        events.append("get_job")
        return job

    getter = {
        "terreni": "get_terreni_sync_job",
        "particelle": "get_particelle_sync_job",
        "anagrafica_history": "get_anagrafica_history_job",
        "domande_irrigue": "get_domande_irrigue_sync_job",
    }[case.name]
    _Manager.instances = []
    _Manager.fail_login_at = None
    monkeypatch.setattr(runtime, "SessionLocal", _Db)
    monkeypatch.setattr(runtime, getter, get_job)
    monkeypatch.setattr(
        runtime,
        "pick_credential",
        lambda _db, credential_id: (
            events.append(f"pick:{credential_id}") or (SimpleNamespace(id=1, username="u"), "p")
        ),
    )
    monkeypatch.setattr(runtime, "CapacitasSessionManager", _OrderedManager)
    monkeypatch.setattr(
        runtime, "InVoltureClient", lambda manager: SimpleNamespace(manager=manager)
    )
    monkeypatch.setattr(
        runtime, "DomandeIrrigueScraper", lambda manager: SimpleNamespace(_manager=manager)
    )
    monkeypatch.setattr(runtime, case.sync_function, failing_sync)
    monkeypatch.setattr(
        runtime, "mark_credential_used", lambda _db, cid: events.append(f"used:{cid}")
    )
    monkeypatch.setattr(
        runtime, "mark_credential_error", lambda _db, cid, err: events.append(f"error:{cid}:{err}")
    )

    _run(case, 5)

    closes = [f"manager.close:{index}" for index in range(case.expected_sessions)]
    assert events == [
        "get_job",
        "pick:1",
        "sync",
        "rollback",
        "error:1:boom",
        "get_job",
        "commit",
        *closes,
        "db.close",
    ]
    assert (job.status, job.error_detail) == ("failed", "boom")
