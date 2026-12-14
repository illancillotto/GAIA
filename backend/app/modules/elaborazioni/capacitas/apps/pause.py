"""Pausa dei singoli portali Capacitas (CAPACITAS_PAUSED_APPS).

Serve quando un portale e spento mentre gli altri rispondono: la credenziale
Capacitas e una sola, quindi riattivarla rimette in moto tutti i job. I portali
in pausa non vengono mai aperti e i loro errori non contano sulla credenziale.
"""

from __future__ import annotations

from app.core.config import settings
from app.modules.elaborazioni.capacitas.apps.registry import (
    CapacitasAppDefinition,
    get_capacitas_app,
)

PAUSED_APP_ERROR_PREFIX = "Portale Capacitas in pausa"


class CapacitasAppPausedError(RuntimeError):
    pass


def paused_capacitas_apps(raw: str | None = None) -> frozenset[str]:
    value = settings.capacitas_paused_apps if raw is None else raw
    names = (part.strip() for part in value.split(","))
    return frozenset(get_capacitas_app(name).key for name in names if name)


def is_capacitas_app_paused(app_key: str) -> bool:
    return get_capacitas_app(app_key).key in paused_capacitas_apps()


def paused_app_message(app_key: str) -> str:
    app = get_capacitas_app(app_key)
    return f"{PAUSED_APP_ERROR_PREFIX}: {app.display_name} (CAPACITAS_PAUSED_APPS)"


def ensure_capacitas_app_active(app_key: str) -> None:
    if is_capacitas_app_paused(app_key):
        raise CapacitasAppPausedError(paused_app_message(app_key))


def active_capacitas_app(app_key: str) -> CapacitasAppDefinition:
    ensure_capacitas_app_active(app_key)
    return get_capacitas_app(app_key)


def is_paused_app_error(error: str) -> bool:
    return error.startswith(PAUSED_APP_ERROR_PREFIX)
