from __future__ import annotations

import uuid

import pytest
from test_worker import worker_db  # noqa: F401 - fixture del database del worker

import worker as worker_module
from app.models.capacitas import CapacitasDomandeIrrigueSyncJob, CapacitasInCassSyncJob

PAUSED_INCASS = "Portale Capacitas in pausa: inCASS (CAPACITAS_PAUSED_APPS)"


def _inside_window(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        worker_module.CatastoWorker,
        "_is_within_incass_autosync_window",
        staticmethod(lambda _now=None: True),
    )
    # Regola reale testata in backend: qui solo inCASS e in pausa.
    monkeypatch.setattr(
        worker_module,
        "capacitas_job_wait_reason",
        lambda kind, _available: PAUSED_INCASS if kind == "incass" else None,
    )


def test_paused_incass_job_keeps_waiting_with_clear_reason(
    worker_db,  # noqa: F811
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    worker, SessionLocal, _ = worker_db
    _inside_window(monkeypatch)
    monkeypatch.setattr(worker_module, "has_available_credential", lambda _db, _id=None: True)
    with SessionLocal() as db:
        job = CapacitasInCassSyncJob(
            requested_by_user_id=None,
            credential_id=1,
            status="queued_resume",
            mode="subjects_sync",
            payload_json={"subject_ids": [str(uuid.uuid4())]},
        )
        db.add(job)
        db.commit()
        job_id = job.id

    assert worker._next_capacitas_job() is None
    assert worker._next_capacitas_job() is None

    with SessionLocal() as db:
        refreshed = db.get(CapacitasInCassSyncJob, job_id)
        assert refreshed.status == "queued_resume"
        assert refreshed.started_at is None
        assert refreshed.error_detail == PAUSED_INCASS


def test_domande_job_starts_while_only_incass_is_paused(
    worker_db,  # noqa: F811
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    worker, SessionLocal, _ = worker_db
    _inside_window(monkeypatch)
    monkeypatch.setattr(worker_module, "has_available_credential", lambda _db, _id=None: True)
    with SessionLocal() as db:
        job = CapacitasDomandeIrrigueSyncJob(
            requested_by_user_id=7,
            credential_id=1,
            status="pending",
            payload_json={"searches": [{"q": "RSSMRA80A01H501U"}]},
        )
        db.add(job)
        db.commit()
        job_id = job.id

    assert worker._next_capacitas_job() == ("domande_irrigue", job_id)
