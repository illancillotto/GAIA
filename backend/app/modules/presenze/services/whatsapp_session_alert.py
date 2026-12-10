"""E-mail al CED quando la sessione WhatsApp (WAHA) smette di funzionare, e quando torna.

Il controllo gira ogni pochi minuti nello scheduler di piattaforma. Una sessione che non
è ``WORKING`` da almeno ``GRACE`` fa partire una sola mail; un riavvio breve di WAHA
(STOPPED/STARTING per pochi secondi) non ne genera. Lo stato vive nel processo dello
scheduler: dopo un suo riavvio, un guasto ancora aperto viene segnalato di nuovo.
"""

from __future__ import annotations

import logging
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

from app.core.config import settings
from app.modules.presenze.services.punch_reminder_dispatch import ROME
from app.modules.presenze.services.whatsapp_admin import _session_status
from app.modules.presenze.services.whatsapp_config import load_whatsapp_config
from app.services.email import send_email

logger = logging.getLogger(__name__)

GRACE = timedelta(minutes=10)
_NOT_IN_USE = {"disabled", "dry_run"}
_STATUS_LABELS = {
    "failed": "FAILED (scollegata o rifiutata da WhatsApp)",
    "scan_qr_code": "in attesa della scansione del QR",
    "stopped": "ferma",
    "starting": "bloccata in avvio",
    "unavailable": "WAHA non raggiungibile",
}


@dataclass
class SessionWatch:
    down_since: datetime | None = None
    alerted: bool = False


_watch = SessionWatch()


def check_whatsapp_session(
    db: Any,
    *,
    now: datetime | None = None,
    send: Callable[..., None] = send_email,
    watch: SessionWatch = _watch,
) -> str | None:
    """Controlla la sessione e invia la mail dovuta; restituisce "alert", "restored" o None."""
    current = now or datetime.now(UTC)
    status, detail = _session_status(load_whatsapp_config(db))
    if status in _NOT_IN_USE or status == "working":
        return _session_up(watch, send, current, restored=status == "working")
    return _session_down(watch, send, current, status, detail)


def _session_up(
    watch: SessionWatch, send: Callable[..., None], now: datetime, *, restored: bool
) -> str | None:
    if restored and watch.alerted:
        since = watch.down_since or now
        if not _deliver(send, *_restored_mail(since, now)):
            return None
        watch.down_since, watch.alerted = None, False
        return "restored"
    watch.down_since, watch.alerted = None, False
    return None


def _session_down(
    watch: SessionWatch,
    send: Callable[..., None],
    now: datetime,
    status: str,
    detail: str | None,
) -> str | None:
    watch.down_since = watch.down_since or now
    if watch.alerted or now - watch.down_since < GRACE:
        return None
    watch.alerted = _deliver(send, *_alert_mail(status, detail, watch.down_since))
    return "alert" if watch.alerted else None


def _deliver(send: Callable[..., None], subject: str, body: str) -> bool:
    recipient = settings.presenze_whatsapp_alert_email or settings.smtp_from_email
    if not recipient:
        logger.warning("Avviso sessione WhatsApp non inviato: nessun destinatario configurato")
        return False
    try:
        send(to_email=recipient, subject=subject, text_body=body)
    except Exception:
        logger.exception("Invio della mail sullo stato della sessione WhatsApp non riuscito")
        return False
    return True


def _clock(value: datetime) -> str:
    return value.astimezone(ROME).strftime("%d/%m/%Y alle %H:%M")


def _alert_mail(status: str, detail: str | None, since: datetime) -> tuple[str, str]:
    page = f"{settings.frontend_public_url.rstrip('/')}/presenze/whatsapp"
    label = _STATUS_LABELS.get(status, status.upper())
    lines = [
        "La sessione WhatsApp di GAIA non funziona: nessun messaggio WhatsApp può partire.",
        "Sono sospesi i promemoria timbrature delle 9:30 e gli avvisi chiesti dalla console GATE.",
        "",
        f"Stato della sessione: {label}",
        *([f"Dettaglio: {detail}"] if detail else []),
        f"Non funziona dal {_clock(since)}.",
        "",
        "Come ricollegarla (serve un super admin di GAIA e il telefono del numero GAIA):",
        f'1. Apri {page}, riquadro "Numero WhatsApp", pulsante "Gestisci collegamento".',
        '2. Premi "Avvia e genera QR".',
        "3. Sul telefono GAIA: WhatsApp > Dispositivi collegati > Collega un dispositivo,",
        "   poi inquadra il QR. Il QR scade dopo circa 5 minuti: se scade, ripremi il pulsante.",
        "",
        "Se dopo l'avvio il QR non compare e la sessione torna subito FAILED, WhatsApp sta",
        "rifiutando la versione di WAHA: sul server CED aggiorna l'immagine con",
        "   cd /opt/gaia && docker compose pull waha && docker compose up -d waha",
        "e ripeti i passi 1-3.",
        "",
        "Riceverai un'altra mail quando la sessione tornerà attiva.",
    ]
    return "[GAIA] WhatsApp scollegato: promemoria e avvisi sospesi", "\n".join(lines)


def _restored_mail(since: datetime, now: datetime) -> tuple[str, str]:
    body = (
        f"La sessione WhatsApp di GAIA è di nuovo attiva dal {_clock(now)}"
        f" (non funzionava dal {_clock(since)}).\n"
        "Promemoria timbrature e avvisi dalla console GATE ripartono regolarmente."
    )
    return "[GAIA] WhatsApp di nuovo collegato", body
