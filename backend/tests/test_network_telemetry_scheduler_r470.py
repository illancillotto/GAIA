"""Characterization of the network telemetry rollup scheduler (R470).

Fakes only: no PostgreSQL, no network, no devices. The fake engine records the
exact DB-API call sequence of the advisory lock so the order of acquisition,
job execution, session close, unlock and generator teardown stays pinned.
"""

from __future__ import annotations

import logging
from types import SimpleNamespace
from typing import Any

import pytest
from apscheduler.schedulers.asyncio import AsyncIOScheduler

from app.modules.network import telemetry_scheduler as scheduler_module

LOCK_SQL = "SELECT pg_try_advisory_lock(%s)"
UNLOCK_SQL = "SELECT pg_advisory_unlock(%s)"
KEY = (2200615,)


class FakeCursor:
    def __init__(self, conn: FakeLockConnection) -> None:
        self.conn = conn

    def execute(self, statement: str, params: tuple[int, ...]) -> None:
        self.conn.events.append(("execute", statement, params))
        if statement in self.conn.fail_on:
            raise RuntimeError(f"execute failed: {statement}")

    def fetchone(self) -> tuple[Any, ...]:
        self.conn.events.append(("fetchone",))
        return (self.conn.lock_result,)

    def close(self) -> None:
        self.conn.events.append(("cursor.close",))


class FakeLockConnection:
    def __init__(
        self,
        events: list[tuple[Any, ...]],
        *,
        lock_result: Any = True,
        fail_on: tuple[str, ...] = (),
        fail_cursor_on_unlock: bool = False,
        fail_close: bool = False,
    ) -> None:
        self.events = events
        self.lock_result = lock_result
        self.fail_on = fail_on
        self.fail_cursor_on_unlock = fail_cursor_on_unlock
        self.fail_close = fail_close
        self.cursor_calls = 0

    def cursor(self) -> FakeCursor:
        self.cursor_calls += 1
        self.events.append(("cursor",))
        if self.fail_cursor_on_unlock and self.cursor_calls == 2:
            raise RuntimeError("cursor failed")
        return FakeCursor(self)

    def close(self) -> None:
        self.events.append(("conn.close",))
        if self.fail_close:
            raise RuntimeError("close failed")


class FakeEngine:
    def __init__(self, dialect: str, connection: FakeLockConnection | None = None) -> None:
        self.dialect = SimpleNamespace(name=dialect)
        self.connection = connection

    def raw_connection(self) -> FakeLockConnection:
        assert self.connection is not None
        self.connection.events.append(("raw_connection",))
        return self.connection


class FakeDb:
    def __init__(self, events: list[tuple[Any, ...]]) -> None:
        self.events = events

    def close(self) -> None:
        self.events.append(("db.close",))


class AsyncCloseDb:
    def __init__(self, events: list[tuple[Any, ...]]) -> None:
        self.events = events

    async def _closed(self) -> None:
        self.events.append(("db.aclose.awaited",))

    def close(self) -> Any:
        self.events.append(("db.aclose",))
        return self._closed()


@pytest.fixture
def events(monkeypatch: pytest.MonkeyPatch) -> list[tuple[Any, ...]]:
    recorded: list[tuple[Any, ...]] = []
    monkeypatch.setattr(scheduler_module.settings, "network_telemetry_rollup_lookback_hours", 6)
    monkeypatch.setattr(scheduler_module.settings, "network_firewall_raw_retention_days", 30)
    monkeypatch.setattr(
        scheduler_module,
        "refresh_network_firewall_hourly_rollups",
        lambda db, *, lookback_hours: recorded.append(("refresh", db, lookback_hours)),
    )
    monkeypatch.setattr(
        scheduler_module,
        "prune_network_firewall_events",
        lambda db, *, retention_days: recorded.append(("prune", db, retention_days)),
    )
    return recorded


def _use_engine(monkeypatch: pytest.MonkeyPatch, engine: FakeEngine) -> None:
    monkeypatch.setattr(scheduler_module, "engine", engine)


@pytest.mark.anyio
async def test_consume_db_factory_plain_and_generator() -> None:
    marker = object()
    assert await scheduler_module._consume_db_factory(lambda: marker) == (marker, None)

    def gen():
        yield marker

    generator = gen()
    db, returned = await scheduler_module._consume_db_factory(lambda: generator)
    assert db is marker
    assert returned is generator


@pytest.mark.anyio
async def test_non_postgres_runs_job_without_lock_and_closes_db(
    monkeypatch: pytest.MonkeyPatch, events: list[tuple[Any, ...]]
) -> None:
    _use_engine(monkeypatch, FakeEngine("sqlite"))
    db = FakeDb(events)

    await scheduler_module._run_job_wrapper(lambda: db)

    assert events == [("refresh", db, 6), ("prune", db, 30), ("db.close",)]


@pytest.mark.anyio
async def test_postgres_acquired_lock_full_sequence_with_generator(
    monkeypatch: pytest.MonkeyPatch, events: list[tuple[Any, ...]]
) -> None:
    connection = FakeLockConnection(events, lock_result=1)
    _use_engine(monkeypatch, FakeEngine("postgresql", connection))
    db = FakeDb(events)

    def get_db():
        events.append(("gen.start",))
        yield db
        events.append(("gen.teardown",))

    await scheduler_module._run_job_wrapper(get_db)

    assert events == [
        ("gen.start",),
        ("raw_connection",),
        ("cursor",),
        ("execute", LOCK_SQL, KEY),
        ("fetchone",),
        ("cursor.close",),
        ("refresh", db, 6),
        ("prune", db, 30),
        ("db.close",),
        ("cursor",),
        ("execute", UNLOCK_SQL, KEY),
        ("cursor.close",),
        ("conn.close",),
        ("gen.teardown",),
    ]


@pytest.mark.anyio
async def test_postgres_lock_not_acquired_skips_job_and_logs(
    monkeypatch: pytest.MonkeyPatch,
    events: list[tuple[Any, ...]],
    caplog: pytest.LogCaptureFixture,
) -> None:
    connection = FakeLockConnection(events, lock_result=0)
    _use_engine(monkeypatch, FakeEngine("postgresql", connection))
    db = FakeDb(events)
    caplog.set_level(logging.INFO, logger=scheduler_module.__name__)

    await scheduler_module._run_job_wrapper(lambda: db)

    assert events == [
        ("raw_connection",),
        ("cursor",),
        ("execute", LOCK_SQL, KEY),
        ("fetchone",),
        ("cursor.close",),
        ("db.close",),
        ("cursor",),
        ("execute", UNLOCK_SQL, KEY),
        ("cursor.close",),
        ("conn.close",),
    ]
    assert [record.getMessage() for record in caplog.records] == [
        "Network telemetry rollup job skipped because another worker already holds the execution lock"
    ]


@pytest.mark.anyio
async def test_postgres_lock_query_error_propagates_after_cleanup(
    monkeypatch: pytest.MonkeyPatch, events: list[tuple[Any, ...]]
) -> None:
    connection = FakeLockConnection(events, fail_on=(LOCK_SQL,))
    _use_engine(monkeypatch, FakeEngine("postgresql", connection))
    db = FakeDb(events)

    with pytest.raises(RuntimeError, match="execute failed: SELECT pg_try_advisory_lock"):
        await scheduler_module._run_job_wrapper(lambda: db)

    assert events == [
        ("raw_connection",),
        ("cursor",),
        ("execute", LOCK_SQL, KEY),
        ("cursor.close",),
        ("db.close",),
        ("cursor",),
        ("execute", UNLOCK_SQL, KEY),
        ("cursor.close",),
        ("conn.close",),
    ]


@pytest.mark.anyio
async def test_job_error_propagates_and_unlock_errors_are_suppressed(
    monkeypatch: pytest.MonkeyPatch, events: list[tuple[Any, ...]]
) -> None:
    connection = FakeLockConnection(events, fail_on=(UNLOCK_SQL,), fail_close=True)
    _use_engine(monkeypatch, FakeEngine("postgresql", connection))
    db = FakeDb(events)

    def failing_prune(db_arg: Any, *, retention_days: int) -> None:
        events.append(("prune", db_arg, retention_days))
        raise ValueError("prune failed")

    monkeypatch.setattr(scheduler_module, "prune_network_firewall_events", failing_prune)

    with pytest.raises(ValueError, match="prune failed"):
        await scheduler_module._run_job_wrapper(lambda: db)

    assert events == [
        ("raw_connection",),
        ("cursor",),
        ("execute", LOCK_SQL, KEY),
        ("fetchone",),
        ("cursor.close",),
        ("refresh", db, 6),
        ("prune", db, 30),
        ("db.close",),
        ("cursor",),
        ("execute", UNLOCK_SQL, KEY),
        ("cursor.close",),
        ("conn.close",),
    ]


@pytest.mark.anyio
async def test_unlock_cursor_error_is_suppressed_and_connection_still_closed(
    monkeypatch: pytest.MonkeyPatch, events: list[tuple[Any, ...]]
) -> None:
    connection = FakeLockConnection(events, fail_cursor_on_unlock=True)
    _use_engine(monkeypatch, FakeEngine("postgresql", connection))
    db = AsyncCloseDb(events)

    await scheduler_module._run_job_wrapper(lambda: db)

    assert events == [
        ("raw_connection",),
        ("cursor",),
        ("execute", LOCK_SQL, KEY),
        ("fetchone",),
        ("cursor.close",),
        ("refresh", db, 6),
        ("prune", db, 30),
        ("db.aclose",),
        ("db.aclose.awaited",),
        ("cursor",),
        ("conn.close",),
    ]


@pytest.mark.anyio
async def test_db_without_callable_close_is_tolerated(
    monkeypatch: pytest.MonkeyPatch, events: list[tuple[Any, ...]]
) -> None:
    _use_engine(monkeypatch, FakeEngine("sqlite"))
    db = SimpleNamespace(close="not-callable")

    await scheduler_module._run_job_wrapper(lambda: db)

    assert events == [("refresh", db, 6), ("prune", db, 30)]


@pytest.mark.anyio
async def test_register_skips_when_disabled(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    scheduler = AsyncIOScheduler(timezone="UTC")
    monkeypatch.setattr(scheduler_module.settings, "network_telemetry_rollup_enabled", False)
    caplog.set_level(logging.INFO, logger=scheduler_module.__name__)

    await scheduler_module.register_network_telemetry_scheduler(scheduler, lambda: None)

    assert scheduler.get_job("network_telemetry_rollup_refresh") is None
    assert [record.getMessage() for record in caplog.records] == [
        "Network telemetry rollup scheduler disabled; skip registration"
    ]


@pytest.mark.anyio
async def test_register_adds_cron_job(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    scheduler = AsyncIOScheduler(timezone="UTC")
    settings = scheduler_module.settings
    monkeypatch.setattr(settings, "network_telemetry_rollup_enabled", True)
    monkeypatch.setattr(settings, "network_telemetry_rollup_cron", "15 * * * *")
    monkeypatch.setattr(settings, "network_telemetry_rollup_timezone", "Europe/Rome")
    monkeypatch.setattr(settings, "network_telemetry_rollup_lookback_hours", 6)
    monkeypatch.setattr(settings, "network_firewall_raw_retention_days", 30)
    caplog.set_level(logging.INFO, logger=scheduler_module.__name__)

    def get_db() -> None:
        return None

    await scheduler_module.register_network_telemetry_scheduler(scheduler, get_db)

    job = scheduler.get_job("network_telemetry_rollup_refresh")
    assert job is not None
    assert job.func is scheduler_module._run_job_wrapper
    assert job.kwargs == {"get_db": get_db}
    assert job.max_instances == 1
    assert job.coalesce is True
    assert job.misfire_grace_time == 3600
    assert str(job.trigger.timezone) == "Europe/Rome"
    assert str(job.trigger) == "cron[month='*', day='*', day_of_week='*', hour='*', minute='15']"
    assert [record.getMessage() for record in caplog.records] == [
        "Network telemetry rollup scheduler registered; cron=15 * * * * timezone=Europe/Rome "
        "lookback_hours=6 retention_days=30"
    ]
