"""Network scan advisory lock: acquisition, release and caller semantics."""

from __future__ import annotations

import logging
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.modules.network import scan_lock, scheduler
from app.modules.network.scan_lock import (
    NETWORK_SCAN_LOCK_KEY,
    NetworkScanAlreadyRunningError,
    network_scan_lock,
)


class FakeConnection:
    def __init__(
        self, *, acquired: bool, fail_on_try: bool = False, fail_on_unlock: bool = False
    ) -> None:
        self.acquired = acquired
        self.fail_on_try = fail_on_try
        self.fail_on_unlock = fail_on_unlock
        self.calls: list[tuple[str, object]] = []

    def scalar(self, statement, params):
        self.calls.append(("scalar", (str(statement), params)))
        if self.fail_on_try:
            raise RuntimeError("database unavailable")
        return self.acquired

    def execute(self, statement, params):
        self.calls.append(("execute", (str(statement), params)))
        if self.fail_on_unlock:
            raise RuntimeError("unlock failed")

    def invalidate(self) -> None:
        self.calls.append(("invalidate", None))

    def commit(self) -> None:
        self.calls.append(("commit", None))

    def close(self) -> None:
        self.calls.append(("close", None))


def _postgres_session(connection: FakeConnection) -> MagicMock:
    engine = SimpleNamespace(dialect=SimpleNamespace(name="postgresql"), connect=lambda: connection)
    session = MagicMock(spec=Session)
    session.get_bind.return_value = SimpleNamespace(engine=engine)
    return session


_TRY = ("SELECT pg_try_advisory_lock(:key)", {"key": NETWORK_SCAN_LOCK_KEY})
_UNLOCK = ("SELECT pg_advisory_unlock(:key)", {"key": NETWORK_SCAN_LOCK_KEY})


def test_lock_key_is_documented_constant() -> None:
    assert NETWORK_SCAN_LOCK_KEY == 2200614


def test_postgres_lock_is_acquired_and_released_around_block() -> None:
    connection = FakeConnection(acquired=True)
    body: list[list[tuple[str, object]]] = []

    with network_scan_lock(_postgres_session(connection)):
        body.append(list(connection.calls))

    assert body == [[("scalar", _TRY), ("commit", None)]]
    assert connection.calls == [
        ("scalar", _TRY),
        ("commit", None),
        ("execute", _UNLOCK),
        ("commit", None),
        ("close", None),
    ]


def test_postgres_lock_is_released_when_block_raises() -> None:
    connection = FakeConnection(acquired=True)

    with (
        pytest.raises(ValueError, match="scan failed"),
        network_scan_lock(_postgres_session(connection)),
    ):
        raise ValueError("scan failed")

    assert connection.calls[-3:] == [("execute", _UNLOCK), ("commit", None), ("close", None)]


def test_postgres_lock_busy_raises_without_running_block_or_unlocking() -> None:
    connection = FakeConnection(acquired=False)
    body: list[str] = []

    with pytest.raises(NetworkScanAlreadyRunningError, match="Network scan already running"):
        with network_scan_lock(_postgres_session(connection)):
            body.append("ran")

    assert body == []
    assert connection.calls == [("scalar", _TRY), ("commit", None), ("close", None)]


def test_postgres_lock_closes_connection_when_acquisition_fails() -> None:
    connection = FakeConnection(acquired=True, fail_on_try=True)

    with (
        pytest.raises(RuntimeError, match="database unavailable"),
        network_scan_lock(_postgres_session(connection)),
    ):
        pass

    assert connection.calls == [("scalar", _TRY), ("close", None)]


def test_failed_unlock_is_logged_invalidates_connection_and_keeps_scan_result(
    caplog: pytest.LogCaptureFixture,
) -> None:
    connection = FakeConnection(acquired=True, fail_on_unlock=True)
    session = _postgres_session(connection)

    with caplog.at_level(logging.ERROR, logger=scan_lock.__name__):
        result = scan_lock.run_exclusive_network_scan(lambda db: "scan-result", session)

    assert result == "scan-result"
    assert connection.calls == [
        ("scalar", _TRY),
        ("commit", None),
        ("execute", _UNLOCK),
        ("invalidate", None),
        ("close", None),
    ]
    assert "Network scan advisory lock release failed" in caplog.text


def test_failed_unlock_preserves_original_scan_exception() -> None:
    connection = FakeConnection(acquired=True, fail_on_unlock=True)

    def failing_scan(db):
        raise ValueError("scan failed")

    with pytest.raises(ValueError, match="scan failed"):
        scan_lock.run_exclusive_network_scan(failing_scan, _postgres_session(connection))

    assert connection.calls[-3:] == [("execute", _UNLOCK), ("invalidate", None), ("close", None)]


def test_sqlite_lock_is_noop_without_extra_connection() -> None:
    engine = create_engine("sqlite://")
    connect = MagicMock(side_effect=AssertionError("no dedicated connection on sqlite"))
    body: list[str] = []
    with Session(engine) as db:
        original_connect = engine.connect
        engine.connect = connect  # type: ignore[method-assign]
        try:
            with network_scan_lock(db):
                body.append("ran")
        finally:
            engine.connect = original_connect  # type: ignore[method-assign]
    assert body == ["ran"]
    connect.assert_not_called()


def test_run_exclusive_network_scan_returns_scan_result_under_lock(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    events: list[str] = []
    db = MagicMock()

    class RecordingLock:
        def __init__(self, session) -> None:
            assert session is db

        def __enter__(self) -> None:
            events.append("lock")

        def __exit__(self, *exc_info) -> None:
            events.append("unlock")

    def scan(session, **kwargs):
        events.append(f"scan:{kwargs}")
        return "result"

    monkeypatch.setattr(scan_lock, "network_scan_lock", RecordingLock)

    assert scan_lock.run_exclusive_network_scan(scan, db, initiated_by="me") == "result"
    assert events == ["lock", "scan:{'initiated_by': 'me'}", "unlock"]


def test_scheduled_scan_runs_under_lock_and_closes_session(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    db = MagicMock()
    events: list[str] = []

    class RecordingLock:
        def __init__(self, session) -> None:
            assert session is db

        def __enter__(self) -> None:
            events.append("lock")

        def __exit__(self, *exc_info) -> None:
            events.append("unlock")

    monkeypatch.setattr(scheduler, "SessionLocal", lambda: db)
    monkeypatch.setattr(scan_lock, "network_scan_lock", RecordingLock)
    monkeypatch.setattr(
        scheduler,
        "run_network_scan",
        lambda session, initiated_by: events.append(f"scan:{initiated_by}"),
    )

    scheduler.execute_scheduled_scan()

    assert events == ["lock", "scan:scheduler", "unlock"]
    db.close.assert_called_once_with()


def test_scheduled_scan_is_skipped_with_log_when_scan_already_running(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    db = MagicMock()
    scan = MagicMock()

    def busy_lock(session):
        raise NetworkScanAlreadyRunningError("Network scan already running")

    monkeypatch.setattr(scheduler, "SessionLocal", lambda: db)
    monkeypatch.setattr(scan_lock, "network_scan_lock", busy_lock)
    monkeypatch.setattr(scheduler, "run_network_scan", scan)

    with caplog.at_level(logging.INFO, logger=scan_lock.__name__):
        scheduler.execute_scheduled_scan()

    scan.assert_not_called()
    db.close.assert_called_once_with()
    assert (
        "Scheduled network scan skipped because another network scan is already running"
        in caplog.text
    )


def test_scheduled_scan_propagates_scan_errors_and_closes_session(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    db = MagicMock()
    db.get_bind.return_value = SimpleNamespace(
        engine=SimpleNamespace(dialect=SimpleNamespace(name="sqlite"))
    )
    monkeypatch.setattr(scheduler, "SessionLocal", lambda: db)
    monkeypatch.setattr(scheduler, "run_network_scan", MagicMock(side_effect=RuntimeError("boom")))

    with pytest.raises(RuntimeError, match="boom"):
        scheduler.execute_scheduled_scan()

    db.close.assert_called_once_with()


def test_run_scheduler_registers_interval_job(monkeypatch: pytest.MonkeyPatch) -> None:
    instance = MagicMock()
    factory = MagicMock(return_value=instance)
    monkeypatch.setattr(scheduler, "BlockingScheduler", factory)
    monkeypatch.setattr(scheduler.settings, "network_scan_interval_seconds", 123)

    scheduler.run_scheduler()

    factory.assert_called_once_with(timezone="UTC")
    instance.add_job.assert_called_once_with(
        scheduler.execute_scheduled_scan,
        "interval",
        seconds=123,
        id="network-scan",
        replace_existing=True,
    )
    instance.start.assert_called_once_with()
