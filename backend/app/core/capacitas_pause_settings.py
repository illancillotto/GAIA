from pydantic import Field

from app.core.scarichi_pec_settings import ScarichiPecSettings


class CapacitasPauseSettings(ScarichiPecSettings):
    """Capacitas portals to keep closed while the others work (backend, scheduler, workers)."""

    # Comma separated portal keys or aliases, e.g. "incass,inbollettini".
    capacitas_paused_apps: str = Field(default="", alias="CAPACITAS_PAUSED_APPS")
