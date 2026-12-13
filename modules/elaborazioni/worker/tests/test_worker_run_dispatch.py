"""Characterization of the ``CatastoWorker.run`` job dispatch loop.

Everything is mocked: no SISTER portal, no browser, no network, no database.
"""

from __future__ import annotations

import asyncio
import logging
from types import SimpleNamespace

import pytest
import test_worker as worker_test_support  # noqa: F401 - installs isolated worker stubs

import worker as worker_module

CatastoWorker = worker_module.CatastoWorker

# (family, next method, process method, log message) in dispatch priority order.
DISPATCH_ORDER = (
    (
        "connection_tests",
        "_next_connection_test_id",
        "_process_connection_test",
        "Elaborazione test connessione SISTER %s",
    ),
    (
        "capacitas",
        "_next_capacitas_job",
        "_process_capacitas_job",
        "Job Capacitas %s %s prelevato dalla coda",
    ),
    (
        "posta_online",
        "_next_posta_online_job_id",
        "_process_posta_online_job",
        "Job Poste Online %s prelevato dalla coda",
    ),
    (
        "registry",
        "_next_registry_import_job_id",
        "_process_registry_import_job",
        "Job REGISTRY utenze %s prelevato dalla coda",
    ),
    (
        "ade_sync",
        "_next_ade_sync_run_id",
        "_process_ade_sync_run",
        "Run AdE %s prelevato dalla coda",
    ),
    (
        "bulk_search",
        "_next_bulk_search_job_id",
        "_process_bulk_search_job",
        "Job catasto elaborazione massiva %s prelevato dalla coda",
    ),
    (
        "autodoc",
        "_next_autodoc_sync_job_id",
        "_process_autodoc_sync_job",
        "Job AUTODOC %s prelevato dalla coda",
    ),
    (
        "visure_batches",
        "_next_batch_id",
        "_process_batch",
        "Batch %s prelevato dalla coda di lavorazione",
    ),
)


class TracedWorker:
    """Builds a bare worker whose dispatch hooks record a shared event trace."""

    def __init__(self, families, queues, *, stop_after_events: int) -> None:
        self.events: list[tuple] = []
        self.queues = {name: list(values) for name, values in queues.items()}
        self.stop_after_events = stop_after_events
        worker = CatastoWorker.__new__(CatastoWorker)
        worker.state = SimpleNamespace(stop_requested=False)
        worker.job_families = set(families)
        worker._install_signal_handlers = lambda: self.events.append(("signals",))
        worker._recover_stuck_requests = lambda: self.events.append(("recover",))
        worker._handles_job_family = self._handles(worker.job_families)
        for _family, next_name, process_name, _message in DISPATCH_ORDER:
            setattr(worker, next_name, self._next(next_name))
            setattr(worker, process_name, self._process(process_name))
        self.worker = worker

    def _record(self, event: tuple) -> None:
        self.events.append(event)
        if len(self.events) >= self.stop_after_events:
            self.worker.state.stop_requested = True

    def _handles(self, families):
        def handles(family: str) -> bool:
            self._record(("handles", family))
            return family in families

        return handles

    def _next(self, name: str):
        def next_job():
            queue = self.queues.get(name, [])
            value = queue.pop(0) if queue else None
            self._record((name, value))
            return value

        return next_job

    def _process(self, name: str):
        async def process(*args):
            self._record((name, *args))

        return process


@pytest.fixture
def sleeps(monkeypatch: pytest.MonkeyPatch) -> list[float]:
    recorded: list[float] = []

    async def fake_sleep(seconds):
        recorded.append(seconds)

    monkeypatch.setattr(worker_module.asyncio, "sleep", fake_sleep)
    return recorded


def all_families() -> list[str]:
    return [family for family, *_rest in DISPATCH_ORDER]


def handles_and_next(families) -> list[tuple]:
    events: list[tuple] = []
    for family, next_name, _process_name, _message in DISPATCH_ORDER:
        events.append(("handles", family))
        if family in families:
            events.append((next_name, None))
    return events


def test_idle_cycle_checks_every_family_in_order_then_sleeps(sleeps: list[float]) -> None:
    traced = TracedWorker(all_families(), {}, stop_after_events=18)
    asyncio.run(traced.worker.run())

    assert traced.events == [("signals",), ("recover",), *handles_and_next(all_families())]
    assert sleeps == [worker_module.POLL_INTERVAL_SEC]


def test_unhandled_families_never_poll_their_queue(sleeps: list[float]) -> None:
    families = ["capacitas", "visure_batches"]
    traced = TracedWorker(families, {}, stop_after_events=12)
    asyncio.run(traced.worker.run())

    assert traced.events == [("signals",), ("recover",), *handles_and_next(families)]
    assert sleeps == [worker_module.POLL_INTERVAL_SEC]


def test_processed_job_restarts_from_highest_priority_without_sleeping(
    sleeps: list[float], caplog: pytest.LogCaptureFixture
) -> None:
    queues = {"_next_capacitas_job": [("incass", 7)], "_next_ade_sync_run_id": ["run-1"]}
    traced = TracedWorker(all_families(), queues, stop_after_events=18)
    with caplog.at_level(logging.INFO, logger=worker_module.logger.name):
        asyncio.run(traced.worker.run())

    assert traced.events == [
        ("signals",),
        ("recover",),
        ("handles", "connection_tests"),
        ("_next_connection_test_id", None),
        ("handles", "capacitas"),
        ("_next_capacitas_job", ("incass", 7)),
        ("_process_capacitas_job", "incass", 7),
        ("handles", "connection_tests"),
        ("_next_connection_test_id", None),
        ("handles", "capacitas"),
        ("_next_capacitas_job", None),
        ("handles", "posta_online"),
        ("_next_posta_online_job_id", None),
        ("handles", "registry"),
        ("_next_registry_import_job_id", None),
        ("handles", "ade_sync"),
        ("_next_ade_sync_run_id", "run-1"),
        ("_process_ade_sync_run", "run-1"),
    ]
    assert sleeps == []
    dispatch_logs = [
        (record.msg, record.args)
        for record in caplog.records
        if record.msg != "Worker Elaborazioni avviato con famiglie job: %s"
    ]
    assert dispatch_logs == [
        ("Job Capacitas %s %s prelevato dalla coda", ("incass", 7)),
        ("Run AdE %s prelevato dalla coda", ("run-1",)),
    ]


@pytest.mark.parametrize(("family", "next_name", "process_name", "message"), DISPATCH_ORDER)
def test_each_family_logs_and_processes_its_job(
    family: str,
    next_name: str,
    process_name: str,
    message: str,
    sleeps: list[float],
    caplog: pytest.LogCaptureFixture,
) -> None:
    job = ("kind", 0) if family == "capacitas" else 0
    traced = TracedWorker([family], {next_name: [job]}, stop_after_events=5)
    with caplog.at_level(logging.INFO, logger=worker_module.logger.name):
        asyncio.run(traced.worker.run())

    expected_args = job if family == "capacitas" else (job,)
    assert traced.events[-1] == (process_name, *expected_args)
    assert (message, expected_args) in [(record.msg, record.args) for record in caplog.records]
    assert sleeps == []


def test_startup_log_lists_sorted_families(
    sleeps: list[float], caplog: pytest.LogCaptureFixture
) -> None:
    traced = TracedWorker(["visure_batches", "autodoc"], {}, stop_after_events=12)
    with caplog.at_level(logging.INFO, logger=worker_module.logger.name):
        asyncio.run(traced.worker.run())

    assert (
        caplog.records[0].getMessage()
        == "Worker Elaborazioni avviato con famiglie job: autodoc, visure_batches"
    )


def test_process_failure_propagates_without_sleep(sleeps: list[float]) -> None:
    traced = TracedWorker(["registry"], {"_next_registry_import_job_id": [5]}, stop_after_events=99)

    async def explode(job_id):
        raise RuntimeError(f"boom {job_id}")

    traced.worker._process_registry_import_job = explode
    with pytest.raises(RuntimeError, match="boom 5"):
        asyncio.run(traced.worker.run())
    assert sleeps == []


def test_stop_requested_before_loop_skips_dispatch(sleeps: list[float]) -> None:
    traced = TracedWorker(all_families(), {}, stop_after_events=99)
    traced.worker._recover_stuck_requests = lambda: setattr(
        traced.worker.state, "stop_requested", True
    )
    asyncio.run(traced.worker.run())

    assert traced.events == [("signals",)]
    assert sleeps == []
