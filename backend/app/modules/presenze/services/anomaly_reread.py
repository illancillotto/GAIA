"""INAZ reread limited to the people with anomalies in a month.

Decided on 9/12/2026. A closed month changes only where something is still
wrong, so the reread skips the people whose days are all in order:

- the automatic sync of days 1-10 rereads the previous month only for the
  people with red or yellow days, and the current month for everyone;
- the GATE console command ``sync_month_anomalies`` queues the same reread
  for the month it names. From 10/12/2026 GATE console admins may ask for it
  too, for their own teams only: those teams live in GATE, so GATE sends their
  people as ``employee_codes`` and GAIA rereads, among them, the anomalies.

The GAIA outbound push publishes the current and previous month, so the
reread reaches GATE with the next push.
"""

from __future__ import annotations

import logging
import uuid
from collections.abc import Callable
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.modules.presenze.models import PresenzeAutoSyncConfig, PresenzeCredential, PresenzeSyncJob
from app.modules.presenze.services.sync_runtime import build_period, prepare_sync_job_artifacts

logger = logging.getLogger(__name__)

ACTION_TYPE = "sync_month_anomalies"
ANOMALY_STATUSES = frozenset({"blocking", "in_analysis"})
CLOSING_SCOPE = "previous_and_current_month"


def anomalous_employee_codes(db: Session, month: str) -> list[str]:
    """Employee codes with at least one red or yellow day, as GATE receives them."""
    from app.services.gate_mobile_sync import build_presenze_giornaliere_push_payload

    rows = build_presenze_giornaliere_push_payload(db, month=month)["giornaliere"]
    return sorted({
        str(row["employee_code"])
        for row in rows
        if row.get("employee_code") and row.get("operational_status") in ANOMALY_STATUSES
    })


def _open_codes(db: Session, period_start, period_end) -> set[str]:
    jobs = db.scalars(select(PresenzeSyncJob).where(
        PresenzeSyncJob.period_start == period_start,
        PresenzeSyncJob.period_end == period_end,
        PresenzeSyncJob.status.in_(("pending", "running")),
    ))
    return {str(code) for job in jobs for code in (job.params_json or {}).get("employee_codes") or []}


def _chunks(codes: list[str]) -> list[list[str]]:
    size = max(1, settings.presenze_auto_sync_parallel_chunk_size)
    count = min(max(1, settings.presenze_auto_sync_parallel_max_jobs), -(-len(codes) // size))
    step = -(-len(codes) // count)
    return [codes[index:index + step] for index in range(0, len(codes), step)]


def queue_anomaly_reread(
    db: Session, *, month: str, credential_id: int, requested_by_user_id: int, trigger: str, priority: int = 100,
) -> list[PresenzeSyncJob]:
    """Queue sharded INAZ jobs for the people with anomalies not already queued."""
    fields = {"credential_id": credential_id, "requested_by_user_id": requested_by_user_id, "priority": priority, "trigger": trigger}
    return _queue_people(db, month, anomalous_employee_codes(db, month), fields)


def _queue_people(db: Session, month: str, people: list[str], fields: dict[str, Any]) -> list[PresenzeSyncJob]:
    start, end = build_period(int(month[:4]), int(month[5:]))
    queued = _open_codes(db, start, end)
    codes = [code for code in people if code not in queued]
    if not codes:
        return []
    group = uuid.uuid4().hex
    chunks = _chunks(codes)
    jobs = []
    for index, chunk in enumerate(chunks, start=1):
        job = PresenzeSyncJob(
            status="pending", requested_by_user_id=fields["requested_by_user_id"], credential_id=fields["credential_id"],
            period_start=start, period_end=end, collaborator_limit=len(chunk), priority=fields["priority"],
            max_attempts=settings.presenze_sync_max_attempts,
            params_json={
                "auth_mode": "credential", "year": start.year, "month": start.month, "trigger": fields["trigger"],
                "target_scope": "month_anomalies_shard", "target_months": [month], "employee_codes": chunk,
                "sync_group_id": group, "shard_index": index, "shard_count": len(chunks),
            },
        )
        db.add(job)
        db.flush()
        prepare_sync_job_artifacts(job)
        jobs.append(job)
    db.commit()
    logger.info("Presenze anomaly reread queued; month=%s people=%d jobs=%d", month, len(codes), len(jobs))
    return jobs


def split_closing_month(db: Session, resolved: tuple, *, credential_id: int, requested_by_user_id: int) -> tuple:
    """Days 1-10: previous month for the anomalies only, current month for everyone."""
    _, _, months, scope = resolved
    if scope != CLOSING_SCOPE:
        return resolved
    previous, current = months
    try:
        queue_anomaly_reread(
            db, month=previous, credential_id=credential_id,
            requested_by_user_id=requested_by_user_id, trigger="auto",
        )
    except Exception:
        # Without the anomaly list the closing month is reread for everyone, as before.
        db.rollback()
        logger.exception("Presenze anomaly reread unavailable; month=%s", previous)
        return resolved
    start, end = build_period(int(current[:4]), int(current[5:]))
    return start, end, [current], "current_month_only"


def _command_month(payload: dict[str, Any]) -> str:
    month = str(payload.get("month") or "")
    if len(month) != 7 or month[4] != "-" or not month.replace("-", "").isdigit() or not 1 <= int(month[5:]) <= 12:
        raise ValueError("Mese non valido")
    return month


def _command_codes(payload: dict[str, Any], actor) -> frozenset[str] | None:
    """People named by GATE for a console admin; without them the author must see all the staff."""
    from app.modules.presenze.gate_router import _can_view_all_data

    codes = payload.get("employee_codes")
    if codes is None:
        if not _can_view_all_data(actor):
            raise ValueError("Rilettura delle anomalie riservata a chi vede tutto il personale")
        return None
    if not isinstance(codes, list) or not all(isinstance(code, str) and code for code in codes):
        raise ValueError("Matricole delle squadre non valide")
    if not actor.module_presenze and not actor.is_super_admin:
        raise ValueError("Utente non abilitato al modulo Presenze")
    return frozenset(codes)


def apply_anomaly_reread_command(db: Session, action: dict[str, Any]) -> dict[str, Any]:
    from app.services.gate_mobile_sync import (
        _ack_payload,
        _pending_action_id,
        _pending_action_payload,
        _pending_action_user,
    )

    payload = _pending_action_payload(action)
    actor = _pending_action_user(db, payload)
    only_codes = _command_codes(payload, actor)
    month = _command_month(payload)
    config = db.get(PresenzeAutoSyncConfig, 1)
    credential = db.get(PresenzeCredential, config.credential_id) if config and config.credential_id else None
    if credential is None or not credential.active:
        raise ValueError("Configurare una credenziale INAZ attiva nella sincronizzazione automatica GAIA")
    # A console admin's command names the people of the admin's teams: the anomalies among them.
    named = [code for code in anomalous_employee_codes(db, month) if only_codes is None or code in only_codes]
    jobs = _queue_people(db, month, named, {
        "credential_id": credential.id, "requested_by_user_id": actor.id, "priority": 0, "trigger": "gate_month_anomalies",
    })
    people = sum(len(job.params_json["employee_codes"]) for job in jobs)
    ack = _ack_payload("presenze_sync_group", jobs[0].params_json["sync_group_id"] if jobs else month, action_id=_pending_action_id(action))
    ack["extra"].update({"month": month, "people": people, "jobs": len(jobs)})
    return ack


def with_anomaly_reread(apply: Callable[[Session, dict[str, Any]], dict[str, Any]]):
    """Pending action dispatcher that also handles the GATE anomaly reread command."""
    def dispatch(db: Session, action: dict[str, Any]) -> dict[str, Any]:
        if (action.get("type") or action.get("action_type")) == ACTION_TYPE:
            return apply_anomaly_reread_command(db, action)
        return apply(db, action)
    return dispatch
