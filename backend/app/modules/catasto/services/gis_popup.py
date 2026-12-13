from __future__ import annotations

from sqlalchemy.orm import Session

from app.modules.catasto.schemas.gis_schemas import ParticellaPopupTitolare
from app.modules.catasto.services import gis_service
from app.modules.catasto.services.gis_popup_owner import load_live_titolare, load_local_titolare


def get_popup_titolare(db: Session, particella_id: str) -> ParticellaPopupTitolare | None:
    """Titolare della particella, cercato in Capacitas quando manca in GAIA."""
    particella = gis_service.get_operational_particella(db, particella_id)
    return load_local_titolare(db, particella) or load_live_titolare(db, particella)
