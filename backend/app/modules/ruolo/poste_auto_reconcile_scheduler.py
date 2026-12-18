"""Every half hour in office time, check on Poste the lots still waiting for INVIA."""

import logging
import os
from collections.abc import Callable
from typing import Any

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.cron import CronTrigger

from app.modules.ruolo.services.poste_dispatch_auto_reconcile import queue_due_reconciles

logger = logging.getLogger(__name__)
# Mon-Sat, 7:00-19:30 Italian time. POSTE_AUTO_RECONCILE_ENABLED=0 switches it off.
CRON = "*/30 7-19 * * 1-6"


def auto_reconcile_enabled() -> bool:
    return os.getenv("POSTE_AUTO_RECONCILE_ENABLED", "1").strip().lower() not in {
        "0",
        "false",
        "no",
    }


def run_auto_reconcile(get_db: Callable[[], Any]) -> list[int]:
    resource = get_db()
    db = next(resource)
    try:
        queued = queue_due_reconciles(db)
    finally:
        resource.close()
    if queued:
        logger.info("Riconciliazione Poste automatica: lavori %s", queued)
    return queued


async def register_poste_auto_reconcile_scheduler(
    scheduler: AsyncIOScheduler, get_db: Callable[[], Any]
) -> None:
    if not auto_reconcile_enabled():
        logger.info("Riconciliazione Poste automatica disattivata")
        return
    scheduler.add_job(
        run_auto_reconcile,
        trigger=CronTrigger.from_crontab(CRON, timezone="Europe/Rome"),
        id="poste_auto_reconcile",
        replace_existing=True,
        max_instances=1,
        coalesce=True,
        misfire_grace_time=600,
        kwargs={"get_db": get_db},
    )
    logger.info("Riconciliazione Poste automatica: cron %s", CRON)
