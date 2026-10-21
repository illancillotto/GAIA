"""Mutual exclusion for network scans across processes.

``run_network_scan`` can be started by the APScheduler job
(``scheduler.execute_scheduled_scan``, also reached through
``run_network_scan_subprocess`` -> ``app.scripts.network_scanner``) and by the
manual ``POST /network/scans`` route. Two concurrent scans would produce
duplicated or inconsistent device upserts, alerts and snapshot deltas, so every
caller runs the scan through :func:`run_exclusive_network_scan`.

The lock is a non-blocking PostgreSQL *session-level* advisory lock
(``pg_try_advisory_lock``). A transaction-level lock is not usable because
``run_network_scan`` commits while it runs and would release it early. The lock
lives on a dedicated engine connection, separate from the caller's ORM session:
the session returns its connection to the pool on every commit, so a lock taken
through it could not be reliably released and could leak on a pooled
connection. The lock transaction is committed right after acquisition so the
dedicated connection does not stay ``idle in transaction`` during the scan. A
failed unlock is logged and invalidates the dedicated connection (never pooled
with the lock held) without replacing the scan result or its exception.

On non-PostgreSQL dialects (SQLite in tests) the lock is an explicit no-op.
"""

from __future__ import annotations

import logging
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from typing import Any, TypeVar

from sqlalchemy import Connection, text
from sqlalchemy.orm import Session

logger = logging.getLogger(__name__)

# Constant bigint key of the network scan advisory lock. It sits next to
# NETWORK_TELEMETRY_ROLLUP_LOCK_KEY (2200615) and must stay unique across GAIA.
NETWORK_SCAN_LOCK_KEY = 2200614

_ScanResult = TypeVar("_ScanResult")


class NetworkScanAlreadyRunningError(RuntimeError):
    """Raised when another network scan already holds the advisory lock."""


@contextmanager
def network_scan_lock(db: Session) -> Iterator[None]:
    """Hold the network scan lock for the duration of the block.

    Raises :class:`NetworkScanAlreadyRunningError` without running the block
    when another scan already owns the lock.
    """
    engine = db.get_bind().engine
    if engine.dialect.name != "postgresql":
        yield
        return
    connection = engine.connect()
    try:
        acquired = bool(
            connection.scalar(
                text("SELECT pg_try_advisory_lock(:key)"), {"key": NETWORK_SCAN_LOCK_KEY}
            )
        )
        connection.commit()
        if not acquired:
            raise NetworkScanAlreadyRunningError("Network scan already running")
        try:
            yield
        finally:
            _release_network_scan_lock(connection)
    finally:
        connection.close()


def _release_network_scan_lock(connection: Connection) -> None:
    """Release the lock without masking the scan outcome.

    A failed unlock is logged and the dedicated connection is invalidated, so it
    is discarded instead of going back to the pool with the session lock still
    held (a pool reset only rolls back, which does not release session locks).
    """
    try:
        connection.execute(text("SELECT pg_advisory_unlock(:key)"), {"key": NETWORK_SCAN_LOCK_KEY})
        connection.commit()
    except Exception:  # an unlock failure must not replace the scan result or its error
        logger.exception(
            "Network scan advisory lock release failed; invalidating the lock connection"
        )
        connection.invalidate()


def run_exclusive_network_scan(
    scan: Callable[..., _ScanResult], db: Session, **kwargs: Any
) -> _ScanResult:
    """Run ``scan(db, **kwargs)`` while holding the network scan lock.

    Raises :class:`NetworkScanAlreadyRunningError` if another scan is running.
    """
    with network_scan_lock(db):
        return scan(db, **kwargs)


def run_scheduled_network_scan(scan: Callable[..., object], db: Session, **kwargs: Any) -> None:
    """Scheduler semantics: skip with a log when another scan is running."""
    try:
        run_exclusive_network_scan(scan, db, **kwargs)
    except NetworkScanAlreadyRunningError:
        logger.info(
            "Scheduled network scan skipped because another network scan is already running"
        )
