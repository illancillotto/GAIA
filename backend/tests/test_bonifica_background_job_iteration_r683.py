"""Characterization of the per-entity job iteration in the Bonifica background run (R683).

Pins that jobs are loaded lazily, one entity at a time and interleaved with the
commits of the previous entity, and that a failure outside the per-entity guard
restarts the failure pass from the first entity, re-marking completed jobs.
"""

from __future__ import annotations

import pytest
from sqlalchemy.orm import Session

from app.models.wc_sync_job import WCSyncJob
from tests.test_bonifica_entity_dispatch_r113 import Harness, dispatch_db, ids

__all__ = ["dispatch_db"]


def record_job_loads(harness: Harness) -> None:
    original_get = harness.session.get

    def get(model, ident, *args, **kwargs):
        if model is WCSyncJob:
            harness.events.append(("load", str(ident)))
        return original_get(model, ident, *args, **kwargs)

    harness.monkeypatch.setattr(harness.session, "get", get)


def test_jobs_are_loaded_one_entity_at_a_time_between_commits(
    dispatch_db: Session, monkeypatch: pytest.MonkeyPatch
):
    harness = Harness(monkeypatch, dispatch_db)
    jobs = harness.add_jobs(["report_types", "areas"])
    record_job_loads(harness)
    job_ids = {**ids(jobs), "users": "", "vehicles": "00000000-0000-0000-0000-000000000003"}
    harness.run(["report_types", "users", "areas", "vehicles"], job_ids)

    rt, ar = str(jobs["report_types"].id), str(jobs["areas"].id)
    trace = [
        item[:2] if item[0] in {"load", "fetch"} else (item[0], dict((e, s) for e, s, _ in item[1]))
        for item in harness.events
        if isinstance(item, tuple) and item[0] in {"load", "fetch", "commit"}
    ]
    assert trace == [
        ("commit", {"areas": "queued", "report_types": "queued"}),
        ("load", rt),
        ("commit", {"areas": "queued", "report_types": "running"}),
        ("fetch", "BonificaReportTypesClient"),
        ("commit", {"areas": "queued", "report_types": "running"}),
        ("commit", {"areas": "queued", "report_types": "completed"}),
        ("load", "00000000-0000-0000-0000-000000000003"),
        ("load", ar),
        ("commit", {"areas": "running", "report_types": "completed"}),
        ("fetch", "BonificaAreasClient"),
        ("commit", {"areas": "running", "report_types": "completed"}),
        ("commit", {"areas": "completed", "report_types": "completed"}),
    ]


def test_failure_outside_entity_guard_restarts_failure_pass_from_first_entity(
    dispatch_db: Session, monkeypatch: pytest.MonkeyPatch
):
    harness = Harness(monkeypatch, dispatch_db)
    jobs = harness.add_jobs(["report_types", "areas", "users"])
    record_job_loads(harness)
    original_commit = dispatch_db.commit

    def commit():
        if jobs["areas"].status == "running" and "commit boom" not in harness.events:
            harness.events.append("commit boom")
            raise RuntimeError("commit boom")
        original_commit()

    monkeypatch.setattr(dispatch_db, "commit", commit)
    harness.run(["report_types", "areas", "users"], ids(jobs))

    rt, ar, us = (str(jobs[name].id) for name in ("report_types", "areas", "users"))
    loads = [item[1] for item in harness.events if isinstance(item, tuple) and item[0] == "load"]
    assert loads == [rt, us, ar, rt, us, ar]
    assert [item[1] for item in harness.calls("fetch")] == [
        "BonificaReportTypesClient",
        "BonificaUsersClient",
    ]
    assert harness.events.count("commit boom") == 1
    stored = harness.stored_jobs()
    assert {name: job.status for name, job in stored.items()} == {
        "report_types": "failed",
        "areas": "failed",
        "users": "failed",
    }
    assert {job.error_detail for job in stored.values()} == {"commit boom"}
    for completed_first in ("report_types", "users"):
        assert stored[completed_first].params_json["source_total"] == 7
        assert stored[completed_first].params_json["report_summary"]["outcome"] == "failed"
    assert "source_total" not in stored["areas"].params_json
    credential = harness.stored_credential()
    assert (credential.consecutive_failures, credential.last_error) == (1, "commit boom")
    assert harness.events[-2:] == ["manager.close", "db.close"]
