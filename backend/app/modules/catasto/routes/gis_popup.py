"""Popup particella del GIS.

Le route sono sincrone: FastAPI le esegue fuori dall'event loop, quindi una ricerca
lenta in Capacitas non ferma le altre richieste.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import require_active_user
from app.core.database import get_db
from app.models.application_user import ApplicationUser
from app.modules.catasto.schemas.gis_schemas import ParticellaPopupData, ParticellaPopupTitolare
from app.modules.catasto.services import gis_popup, gis_service

router = APIRouter(prefix="/catasto/gis", tags=["catasto-gis"])


@router.get(
    "/particella/{particella_id}/popup",
    response_model=ParticellaPopupData,
    summary="Dati popup particella",
    description=(
        "Dati essenziali per il popup mappa, senza geometria. Il titolare è quello presente in GAIA: "
        "se manca, va chiesto all'endpoint titolare."
    ),
)
def get_particella_popup(
    particella_id: str,
    db: Session = Depends(get_db),
    _: ApplicationUser = Depends(require_active_user),
) -> ParticellaPopupData:
    return gis_service.get_popup_data(db, particella_id)


@router.get(
    "/particella/{particella_id}/titolare",
    response_model=ParticellaPopupTitolare | None,
    summary="Titolare particella per il popup",
    description="Titolare presente in GAIA oppure, se manca, quello letto dal certificato Capacitas.",
)
def get_particella_titolare(
    particella_id: str,
    db: Session = Depends(get_db),
    _: ApplicationUser = Depends(require_active_user),
) -> ParticellaPopupTitolare | None:
    return gis_popup.get_popup_titolare(db, particella_id)
