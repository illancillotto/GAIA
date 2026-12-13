"""Polling of the notices to collaborators requested from the GATE console.

Decided on 10/12/2026: WhatsApp and mail notices are read from GATE every 30
seconds, in their own thread. Collaborator refreshes keep their 3 second thread
(``gate_collaborator_refresh``), because someone waits for them in GATE.
"""

from __future__ import annotations

import asyncio
import logging
import threading

import httpx

from app.core.config import settings
from app.core.database import SessionLocal
from app.modules.presenze.services.gate_notice_commands import process_notice_commands
from app.scripts.gate_collaborator_refresh import start_refresh_polling

logger = logging.getLogger(__name__)
NOTICE_POLL_SECONDS = 30


async def _poll_notices() -> None:
    with SessionLocal() as db:
        async with httpx.AsyncClient(
            base_url=settings.gate_mobile_gateway_base_url.rstrip("/"), timeout=30
        ) as client:
            headers = {"Authorization": f"Bearer {settings.gate_mobile_connector_token}"}
            await process_notice_commands(db, client, headers)


def _run_notices(stop: threading.Event) -> None:
    while not stop.is_set():
        try:
            asyncio.run(_poll_notices())
        except Exception:
            logger.exception("Notice poll failed; retry on next poll")
        if stop.wait(NOTICE_POLL_SECONDS):
            break


def start_gate_polling(stop: threading.Event) -> list[threading.Thread]:
    """Starts the collaborator refresh thread and the notice thread."""
    threads = [start_refresh_polling(stop)]
    if settings.gate_mobile_gateway_base_url and settings.gate_mobile_connector_token:
        thread = threading.Thread(
            target=_run_notices, args=(stop,), name="gate-notices", daemon=True
        )
        thread.start()
        threads.append(thread)
    return [thread for thread in threads if thread is not None]
