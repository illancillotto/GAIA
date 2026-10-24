from __future__ import annotations

import asyncio
import logging
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime
from functools import partial
from typing import Protocol, TypeVar

import httpx
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.database import SessionLocal
from app.models.capacitas import (
    CapacitasAnagraficaHistoryImportJob,
    CapacitasCredential,
    CapacitasDomandeIrrigueSyncJob,
    CapacitasParticelleSyncJob,
    CapacitasTerreniSyncJob,
)
from app.modules.elaborazioni.capacitas.apps.incass.client import (
    CapacitasInCassSessionExpiredError,
    InCassClient,
)
from app.modules.elaborazioni.capacitas.apps.involture.client import InVoltureClient
from app.modules.elaborazioni.capacitas.apps.involture.domande_irrigue import DomandeIrrigueScraper
from app.modules.elaborazioni.capacitas.models import (
    CapacitasAnagraficaHistoryImportJobCreateRequest,
    CapacitasDomandeIrrigueSyncJobCreateRequest,
    CapacitasInCassSyncJobCreateRequest,
    CapacitasParticelleSyncJobCreateRequest,
    CapacitasTerreniJobCreateRequest,
)
from app.modules.elaborazioni.capacitas.session import CapacitasSessionManager
from app.modules.elaborazioni.domande_irrigue_refresh import limit_scraper
from app.services.elaborazioni_capacitas import (
    mark_credential_error,
    mark_credential_used,
    pick_credential,
)
from app.services.elaborazioni_capacitas_anagrafica_history import (
    get_anagrafica_history_job,
    run_anagrafica_history_job,
)
from app.services.elaborazioni_capacitas_domande_irrigue import (
    get_domande_irrigue_sync_job,
    run_domande_irrigue_sync_job,
)
from app.services.elaborazioni_capacitas_incass import get_incass_sync_job, run_incass_sync_job
from app.services.elaborazioni_capacitas_particelle_sync import (
    get_particelle_sync_job,
    run_particelle_sync_job,
)
from app.services.elaborazioni_capacitas_terreni import get_terreni_sync_job, run_terreni_sync_job

logger = logging.getLogger(__name__)

TERMINAL_JOB_STATUSES = {"succeeded", "completed_with_errors", "failed"}
INCASS_JOB_RETRY_DELAYS_SEC = (2, 5)


async def run_incass_job_by_id(job_id: int) -> None:
    attempt = 0
    while True:
        attempt += 1
        db = SessionLocal()
        manager: CapacitasSessionManager | None = None
        credential_id: int | None = None
        try:
            job = get_incass_sync_job(db, job_id)
            if job is None:
                return

            payload = CapacitasInCassSyncJobCreateRequest.model_validate(job.payload_json or {})
            try:
                credential, password = pick_credential(db, payload.credential_id or job.credential_id)
            except RuntimeError as exc:
                if _is_deferred_credential_exception(exc):
                    _defer_incass_job_for_credentials(job, exc)
                else:
                    job.status = "failed"
                    job.error_detail = str(exc)
                    job.completed_at = datetime.now(UTC)
                db.commit()
                return

            credential_id = credential.id
            manager = CapacitasSessionManager(credential.username, password)
            await manager.login()
            await manager.activate_app("incass")
            await manager.start_keepalive("incass")
            client = InCassClient(manager)
            await run_incass_sync_job(db, client, job)
            mark_credential_used(db, credential.id)
            return
        except Exception as exc:
            logger.exception("Errore worker job avvisi inCASS Capacitas: job_id=%d attempt=%d err=%s", job_id, attempt, exc)
            db.rollback()
            if credential_id is not None:
                mark_credential_error(db, credential_id, str(exc))
            if _is_retryable_incass_runtime_exception(exc) and attempt <= len(INCASS_JOB_RETRY_DELAYS_SEC):
                await asyncio.sleep(INCASS_JOB_RETRY_DELAYS_SEC[attempt - 1])
                continue
            job = get_incass_sync_job(db, job_id)
            if job is not None and job.status not in TERMINAL_JOB_STATUSES:
                job.status = "failed"
                job.error_detail = str(exc)
                job.completed_at = datetime.now(UTC)
                db.commit()
            return
        finally:
            if manager is not None:
                await manager.close()
            db.close()


def _is_retryable_incass_runtime_exception(exc: Exception) -> bool:
    if isinstance(exc, (CapacitasInCassSessionExpiredError, httpx.TimeoutException, httpx.NetworkError)):
        return True
    if isinstance(exc, httpx.HTTPStatusError):
        return exc.response.status_code in {429, 500, 502, 503, 504}
    if isinstance(exc, RuntimeError):
        message = str(exc).lower()
        return any(marker in message for marker in ("sessione", "errore.aspx", "timeout", "tempor"))
    return False


def _is_deferred_credential_exception(exc: RuntimeError) -> bool:
    message = str(exc)
    return (
        "Nessuna credenziale Capacitas disponibile" in message
        or "non attiva" in message
        or "fuori fascia oraria" in message
    )


def _defer_incass_job_for_credentials(job, exc: RuntimeError) -> None:
    job.status = "queued_resume"
    job.started_at = None
    job.completed_at = None
    job.error_detail = f"Credenziale Capacitas temporaneamente non disponibile: {exc}"
    if isinstance(job.result_json, dict):
        resume_count = int(job.result_json.get("resume_count", 0) or 0) + 1
        job.result_json = {
            **job.result_json,
            "resume_reason": "credentials_unavailable",
            "resume_count": resume_count,
        }


class _InvoltureJob(Protocol):
    credential_id: int | None
    payload_json: dict | list | None
    status: str
    error_detail: str | None
    completed_at: datetime | None


_JobT = TypeVar("_JobT", bound=_InvoltureJob)


def _fail_job(job: _InvoltureJob, exc: Exception) -> None:
    job.status = "failed"
    job.error_detail = str(exc)
    job.completed_at = datetime.now(UTC)


async def _run_involture_job_by_id(
    job_id: int,
    *,
    load_job: Callable[[Session, int], _JobT | None],
    requested_credential_id: Callable[[_JobT], int | None],
    execute: Callable[
        [Session, _JobT, CapacitasCredential, str, list[CapacitasSessionManager]],
        Awaitable[None],
    ],
    error_log_message: str,
) -> None:
    db = SessionLocal()
    managers: list[CapacitasSessionManager] = []
    credential_id: int | None = None
    try:
        job = load_job(db, job_id)
        if job is None:
            return

        requested_id = requested_credential_id(job)
        try:
            credential, password = pick_credential(db, requested_id)
        except RuntimeError as exc:
            _fail_job(job, exc)
            db.commit()
            return

        credential_id = credential.id
        await execute(db, job, credential, password, managers)
        mark_credential_used(db, credential.id)
    except Exception as exc:
        logger.exception(error_log_message, job_id, exc)
        db.rollback()
        if credential_id is not None:
            mark_credential_error(db, credential_id, str(exc))
        job = load_job(db, job_id)
        if job is not None and job.status not in TERMINAL_JOB_STATUSES:
            _fail_job(job, exc)
            db.commit()
    finally:
        for manager in managers:
            await manager.close()
        db.close()


def _job_credential_id(job: _InvoltureJob) -> int | None:
    return job.credential_id


def _payload_or_job_credential_id(request_model: type[BaseModel], job: _InvoltureJob) -> int | None:
    payload = request_model.model_validate(job.payload_json or {})
    return payload.credential_id or job.credential_id


async def _activate_involture_session(manager: CapacitasSessionManager) -> None:
    await manager.login()
    await manager.activate_app("involture")
    await manager.start_keepalive("involture")


async def _open_parallel_involture_sessions(
    credential: CapacitasCredential,
    password: str,
    managers: list[CapacitasSessionManager],
    session_count: int,
) -> None:
    for _ in range(session_count):
        manager = CapacitasSessionManager(credential.username, password)
        await _activate_involture_session(manager)
        managers.append(manager)


async def _open_single_involture_session(
    credential: CapacitasCredential,
    password: str,
    managers: list[CapacitasSessionManager],
) -> CapacitasSessionManager:
    manager = CapacitasSessionManager(credential.username, password)
    managers.append(manager)
    await _activate_involture_session(manager)
    return manager


async def _execute_terreni_job(
    db: Session,
    job: CapacitasTerreniSyncJob,
    credential: CapacitasCredential,
    password: str,
    managers: list[CapacitasSessionManager],
) -> None:
    payload = CapacitasTerreniJobCreateRequest.model_validate(job.payload_json or {})
    session_count = min(payload.parallel_workers, max(1, len(payload.items)))
    await _open_parallel_involture_sessions(credential, password, managers, session_count)
    client = InVoltureClient(managers[0])
    clients = [InVoltureClient(active_manager) for active_manager in managers]
    await run_terreni_sync_job(db, client, job, session_factory=SessionLocal, clients=clients)


async def run_terreni_job_by_id(job_id: int) -> None:
    await _run_involture_job_by_id(
        job_id,
        load_job=get_terreni_sync_job,
        requested_credential_id=_job_credential_id,
        execute=_execute_terreni_job,
        error_log_message="Errore worker job terreni Capacitas: job_id=%d err=%s",
    )


async def _execute_particelle_job(
    db: Session,
    job: CapacitasParticelleSyncJob,
    credential: CapacitasCredential,
    password: str,
    managers: list[CapacitasSessionManager],
) -> None:
    payload = CapacitasParticelleSyncJobCreateRequest.model_validate(job.payload_json or {})
    await _open_parallel_involture_sessions(
        credential, password, managers, payload.parallel_workers
    )
    clients = [InVoltureClient(manager) for manager in managers]
    await run_particelle_sync_job(
        db, clients[0], job, session_factory=SessionLocal, clients=clients
    )


async def run_particelle_job_by_id(job_id: int) -> None:
    await _run_involture_job_by_id(
        job_id,
        load_job=get_particelle_sync_job,
        requested_credential_id=_job_credential_id,
        execute=_execute_particelle_job,
        error_log_message="Errore worker job particelle Capacitas: job_id=%d err=%s",
    )


async def _execute_anagrafica_history_job(
    db: Session,
    job: CapacitasAnagraficaHistoryImportJob,
    credential: CapacitasCredential,
    password: str,
    managers: list[CapacitasSessionManager],
) -> None:
    manager = await _open_single_involture_session(credential, password, managers)
    client = InVoltureClient(manager)
    await run_anagrafica_history_job(db, client, job)


async def run_anagrafica_history_job_by_id(job_id: int) -> None:
    await _run_involture_job_by_id(
        job_id,
        load_job=get_anagrafica_history_job,
        requested_credential_id=partial(
            _payload_or_job_credential_id, CapacitasAnagraficaHistoryImportJobCreateRequest
        ),
        execute=_execute_anagrafica_history_job,
        error_log_message="Errore worker job storico anagrafica Capacitas: job_id=%d err=%s",
    )


async def _execute_domande_irrigue_job(
    db: Session,
    job: CapacitasDomandeIrrigueSyncJob,
    credential: CapacitasCredential,
    password: str,
    managers: list[CapacitasSessionManager],
) -> None:
    manager = await _open_single_involture_session(credential, password, managers)
    client = InVoltureClient(manager)
    scraper = limit_scraper(DomandeIrrigueScraper(manager), job.payload_json)
    await run_domande_irrigue_sync_job(db, client, scraper, job)


async def run_domande_irrigue_job_by_id(job_id: int) -> None:
    await _run_involture_job_by_id(
        job_id,
        load_job=get_domande_irrigue_sync_job,
        requested_credential_id=partial(
            _payload_or_job_credential_id, CapacitasDomandeIrrigueSyncJobCreateRequest
        ),
        execute=_execute_domande_irrigue_job,
        error_log_message="Errore worker job domande irrigue Capacitas: job_id=%d err=%s",
    )
