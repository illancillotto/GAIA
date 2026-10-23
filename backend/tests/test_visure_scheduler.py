from __future__ import annotations

import pytest
from apscheduler.schedulers.asyncio import AsyncIOScheduler

from app.modules.utenze.visure_scheduler import (
    _run_visure_router_job,
    register_visure_router_scheduler,
)


@pytest.mark.anyio
async def test_register_visure_scheduler_registers_job_even_when_env_default_disabled(monkeypatch: pytest.MonkeyPatch) -> None:
    scheduler = AsyncIOScheduler(timezone="UTC")
    monkeypatch.setattr("app.core.config.settings.visure_nas_router_enabled", False)
    monkeypatch.setattr("app.core.config.settings.visure_nas_router_cron", "15 */2 * * *")
    monkeypatch.setattr("app.core.config.settings.visure_nas_router_timezone", "Europe/Rome")

    await register_visure_router_scheduler(scheduler, lambda: None)

    job = scheduler.get_job("utenze_visure_nas_router")
    assert job is not None
    assert job.id == "utenze_visure_nas_router"


@pytest.mark.anyio
async def test_run_visure_scheduler_job_skips_when_toggle_disabled(monkeypatch: pytest.MonkeyPatch) -> None:
    class FakeDb:
        closed = False

        def close(self) -> None:
            self.closed = True

    fake_db = FakeDb()

    def fake_get_db():
        yield fake_db

    monkeypatch.setattr("app.modules.utenze.visure_scheduler.is_visure_nas_router_enabled", lambda db: False)

    get_nas_client_called = False
    route_called = False

    def fake_get_nas_client():
        nonlocal get_nas_client_called
        get_nas_client_called = True
        return object()

    def fake_route_public_visure_files(*args, **kwargs):
        nonlocal route_called
        route_called = True
        return None

    monkeypatch.setattr("app.modules.utenze.visure_scheduler.get_nas_client", fake_get_nas_client)
    monkeypatch.setattr("app.modules.utenze.visure_scheduler.route_public_visure_files", fake_route_public_visure_files)

    await _run_visure_router_job(fake_get_db)

    assert fake_db.closed is True
    assert get_nas_client_called is False
    assert route_called is False


_MODULE = "app.modules.utenze.visure_scheduler"


class _RouteResult:
    scanned_files = 5
    ignored_files = 1
    moved_files = 3
    created_documents = 2
    updated_documents = 1
    created_anomalies = 4
    updated_anomalies = 0


def _tracking_db_factory(events: list[str], *, async_close: bool = False, generator: bool = True):
    class SyncDb:
        def close(self) -> None:
            events.append("db.close")

    class AsyncDb:
        async def close(self) -> None:
            events.append("db.aclose")

    db = AsyncDb() if async_close else SyncDb()

    def gen_factory():
        events.append("gen.start")
        yield db
        events.append("gen.finally")

    if generator:
        return db, gen_factory
    return db, lambda: db


def _patch_job(monkeypatch: pytest.MonkeyPatch, events: list[str], *, enabled: bool = True, inbox: str = "/inbox", connector=None, route=None):
    def fake_enabled(db):
        events.append("enabled")
        return enabled

    def fake_get_nas_client():
        events.append("nas")
        return connector

    def default_route(db, conn, *, source_path):
        events.append(f"route:{source_path}")
        return _RouteResult()

    monkeypatch.setattr(f"{_MODULE}.is_visure_nas_router_enabled", fake_enabled)
    monkeypatch.setattr(f"{_MODULE}.settings.visure_nas_inbox_path", inbox)
    monkeypatch.setattr(f"{_MODULE}.get_nas_client", fake_get_nas_client)
    monkeypatch.setattr(f"{_MODULE}.route_public_visure_files", route or default_route)


class _Connector:
    def __init__(self, events: list[str]) -> None:
        self.events = events

    def close(self) -> None:
        self.events.append("connector.close")


@pytest.mark.anyio
@pytest.mark.parametrize("async_close", [False, True])
async def test_run_visure_job_disabled_closes_db_and_drains_generator(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture, async_close: bool
) -> None:
    events: list[str] = []
    _db, factory = _tracking_db_factory(events, async_close=async_close)
    _patch_job(monkeypatch, events, enabled=False)

    with caplog.at_level("INFO", logger=_MODULE):
        await _run_visure_router_job(factory)

    close_event = "db.aclose" if async_close else "db.close"
    assert events == ["gen.start", "enabled", close_event, "gen.finally"]
    assert [(r.levelname, r.getMessage()) for r in caplog.records if r.name == _MODULE] == [
        ("INFO", "Visure NAS router skipped: toggle disabled")
    ]


@pytest.mark.anyio
@pytest.mark.parametrize("async_close", [False, True])
async def test_run_visure_job_missing_inbox_closes_db_and_drains_generator(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture, async_close: bool
) -> None:
    events: list[str] = []
    _db, factory = _tracking_db_factory(events, async_close=async_close)
    _patch_job(monkeypatch, events, inbox="")

    with caplog.at_level("INFO", logger=_MODULE):
        await _run_visure_router_job(factory)

    close_event = "db.aclose" if async_close else "db.close"
    assert events == ["gen.start", "enabled", close_event, "gen.finally"]
    assert [(r.levelname, r.getMessage()) for r in caplog.records if r.name == _MODULE] == [
        ("WARNING", "Visure NAS router skipped: VISURE_NAS_INBOX_PATH not configured")
    ]


@pytest.mark.anyio
@pytest.mark.parametrize("async_close", [False, True])
async def test_run_visure_job_routes_then_closes_connector_db_and_generator_in_order(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture, tmp_path, async_close: bool
) -> None:
    events: list[str] = []
    inbox = str(tmp_path / "inbox")
    _db, factory = _tracking_db_factory(events, async_close=async_close)
    _patch_job(monkeypatch, events, inbox=inbox, connector=_Connector(events))

    with caplog.at_level("INFO", logger=_MODULE):
        await _run_visure_router_job(factory)

    close_event = "db.aclose" if async_close else "db.close"
    assert events == ["gen.start", "enabled", "nas", f"route:{inbox}", "connector.close", close_event, "gen.finally"]
    assert [(r.levelname, r.getMessage()) for r in caplog.records if r.name == _MODULE] == [
        (
            "INFO",
            "Visure NAS router completed: scanned=5 ignored=1 moved=3 created_documents=2 updated_documents=1 "
            "anomalies_created=4 anomalies_updated=0",
        )
    ]


@pytest.mark.anyio
async def test_run_visure_job_route_error_still_closes_everything_and_propagates(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    events: list[str] = []
    _db, factory = _tracking_db_factory(events)

    def failing_route(db, conn, *, source_path):
        events.append("route")
        raise RuntimeError("nas down")

    _patch_job(monkeypatch, events, connector=_Connector(events), route=failing_route)

    with caplog.at_level("INFO", logger=_MODULE), pytest.raises(RuntimeError, match="nas down"):
        await _run_visure_router_job(factory)

    assert events == ["gen.start", "enabled", "nas", "route", "connector.close", "db.close", "gen.finally"]
    assert [r for r in caplog.records if r.name == _MODULE] == []


@pytest.mark.anyio
async def test_run_visure_job_plain_resource_without_close_methods(monkeypatch: pytest.MonkeyPatch) -> None:
    events: list[str] = []

    class NoCloseDb:
        close = None

    db = NoCloseDb()
    routed_with: list[object] = []

    def route(received_db, conn, *, source_path):
        routed_with.append(received_db)
        return _RouteResult()

    _patch_job(monkeypatch, events, connector=object(), route=route)

    await _run_visure_router_job(lambda: db)

    assert routed_with == [db]
    assert events == ["enabled", "nas"]


@pytest.mark.anyio
@pytest.mark.parametrize("enabled,inbox", [(False, "/inbox"), (True, "")])
async def test_run_visure_job_skip_paths_with_plain_resource_without_close(
    monkeypatch: pytest.MonkeyPatch, enabled: bool, inbox: str
) -> None:
    events: list[str] = []
    _patch_job(monkeypatch, events, enabled=enabled, inbox=inbox)

    await _run_visure_router_job(lambda: object())

    assert events == ["enabled"]


@pytest.mark.anyio
async def test_run_visure_job_db_close_error_skips_generator_drain(monkeypatch: pytest.MonkeyPatch) -> None:
    events: list[str] = []

    class FailingDb:
        def close(self) -> None:
            events.append("db.close")
            raise RuntimeError("close failed")

    def factory():
        events.append("gen.start")
        yield FailingDb()
        events.append("gen.finally")

    _patch_job(monkeypatch, events, enabled=False)

    with pytest.raises(RuntimeError, match="close failed"):
        await _run_visure_router_job(factory)

    assert events == ["gen.start", "enabled", "db.close"]


@pytest.mark.anyio
async def test_run_visure_job_enabled_check_error_leaves_db_open(monkeypatch: pytest.MonkeyPatch) -> None:
    events: list[str] = []
    _db, factory = _tracking_db_factory(events)

    def failing_enabled(db):
        events.append("enabled")
        raise RuntimeError("toggle lookup failed")

    _patch_job(monkeypatch, events)
    monkeypatch.setattr(f"{_MODULE}.is_visure_nas_router_enabled", failing_enabled)

    with pytest.raises(RuntimeError, match="toggle lookup failed"):
        await _run_visure_router_job(factory)

    assert events == ["gen.start", "enabled"]


@pytest.mark.anyio
async def test_run_visure_job_nas_client_error_leaves_db_open(monkeypatch: pytest.MonkeyPatch) -> None:
    events: list[str] = []
    _db, factory = _tracking_db_factory(events)

    def failing_nas():
        events.append("nas")
        raise RuntimeError("nas unavailable")

    _patch_job(monkeypatch, events)
    monkeypatch.setattr(f"{_MODULE}.get_nas_client", failing_nas)

    with pytest.raises(RuntimeError, match="nas unavailable"):
        await _run_visure_router_job(factory)

    assert events == ["gen.start", "enabled", "nas"]
