"""Avvisi al collaboratore chiesti dalla console GATE: WhatsApp e mail.

GATE tiene questi comandi fuori dall'elenco predefinito delle pending action:
il poller degli avvisi (``app.scripts.gate_notice_polling``, ogni 30 secondi) li chiede per tipo e li completa con ``ack`` o ``fail``.
Anche l'invio di prova di HR (``send_notice_test``) passa da qui. Un
comando rimandato (WhatsApp in pausa o fuori fascia) resta in coda.
"""

from __future__ import annotations

import httpx
from sqlalchemy.orm import Session

from app.modules.presenze.services.gate_email_command import run_email_command
from app.modules.presenze.services.gate_notice_test_command import run_test_command
from app.modules.presenze.services.gate_whatsapp_command import run_whatsapp_command

PATH = "/api/mobile/connector/presenze/pending-actions"
RUNNERS = {
    "send_whatsapp_anomaly": run_whatsapp_command,
    "send_email_anomaly": run_email_command,
    "send_notice_test": run_test_command,
}


async def process_notice_commands(db: Session, client: httpx.AsyncClient, headers: dict) -> None:
    for action_type, runner in RUNNERS.items():
        response = await client.get(PATH, params={"action_type": action_type}, headers=headers)
        if response.status_code == 400:
            continue  # GATE without this command yet
        response.raise_for_status()
        for action in response.json()["actions"]:
            if action.get("action_type") != action_type:
                continue
            outcome = runner(db, action)
            if outcome is not None:
                result = await client.post(
                    f"{PATH}/{action['id']}/{outcome[0]}", headers=headers, json=outcome[1]
                )
                result.raise_for_status()
