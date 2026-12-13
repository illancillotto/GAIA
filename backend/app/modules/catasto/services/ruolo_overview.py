"""Aree a ruolo per la mappa vista da lontano (tabella ``cat_particelle_ruolo_overview``).

La funzione SQL ricalcola le aree solo se i dati del ruolo sono cambiati e un solo
worker alla volta la esegue (advisory lock): chiamarla spesso costa una query leggera.
"""

from __future__ import annotations

import asyncio
import logging
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager, suppress

from sqlalchemy import text
from sqlalchemy.orm import Session

logger = logging.getLogger(__name__)

FIRST_CHECK_DELAY_SECONDS = 60
# Il controllo costa una query leggera: il ricalcolo (circa 20 s) parte solo se i dati sono cambiati.
REFRESH_INTERVAL_SECONDS = 900


def refresh_ruolo_overview(db: Session, *, force: bool = False) -> int:
    """Ricalcola le aree se servono; restituisce quante ne ha create, -1 se nessun ricalcolo."""

    created = int(
        db.execute(
            text("SELECT refresh_cat_particelle_ruolo_overview(:force)"), {"force": force}
        ).scalar_one()
    )
    db.commit()
    return created


def _refresh_once(session_factory: Callable[[], Session]) -> None:
    db = session_factory()
    try:
        created = refresh_ruolo_overview(db)
        if created >= 0:
            logger.info("Aree a ruolo della mappa ricalcolate: %s", created)
    except Exception:
        db.rollback()
        logger.exception("Ricalcolo delle aree a ruolo della mappa non riuscito")
    finally:
        db.close()


async def keep_ruolo_overview_fresh(
    session_factory: Callable[[], Session],
    interval_seconds: float,
    *,
    first_delay_seconds: float = FIRST_CHECK_DELAY_SECONDS,
) -> None:
    """Controlla periodicamente se le aree vanno ricalcolate, fuori dal ciclo degli eventi."""

    await asyncio.sleep(first_delay_seconds)
    while True:
        await asyncio.to_thread(_refresh_once, session_factory)
        await asyncio.sleep(interval_seconds)


@asynccontextmanager
async def ruolo_overview_refresher(
    session_factory: Callable[[], Session], *, enabled: bool
) -> AsyncIterator[None]:
    """Tiene aggiornate le aree finché l'applicazione è attiva."""

    if not enabled:
        yield
        return
    task = asyncio.create_task(keep_ruolo_overview_fresh(session_factory, REFRESH_INTERVAL_SECONDS))
    try:
        yield
    finally:
        task.cancel()
        with suppress(asyncio.CancelledError):
            await task
