from datetime import datetime
from pathlib import Path
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import ColumnElement, Select, func, or_, select
from sqlalchemy.orm import InstrumentedAttribute, Session

from app.api.deps import require_active_user
from app.core.database import get_db
from app.models.application_user import ApplicationUser
from app.models.catasto import CatastoDocument, CatastoVisuraRequest
from app.models.catasto_phase1 import CatParticella
from app.services.catasto_documents import document_read_filter

router = APIRouter(prefix="/catasto/particelle", tags=["catasto-particelle"])


class ParticellaVisuraResponse(BaseModel):
    id: UUID
    created_at: datetime


def _matches_reference(
    column: InstrumentedAttribute[str] | InstrumentedAttribute[str | None],
    value: str | None,
) -> ColumnElement[bool]:
    normalized_column = func.upper(func.trim(func.coalesce(column, "")))
    return func.ltrim(normalized_column, "0") == (value or "").strip().upper().lstrip("0")


def _matching_documents(
    parcel: CatParticella, codice_catastale: str, user: ApplicationUser
) -> Select[tuple[CatastoDocument]]:
    comune_sister = func.upper(func.trim(CatastoVisuraRequest.comune_codice))
    section = func.upper(func.trim(func.coalesce(CatastoVisuraRequest.sezione, "")))
    return (
        select(CatastoDocument)
        .join(CatastoVisuraRequest, CatastoVisuraRequest.id == CatastoDocument.request_id)
        .where(
            document_read_filter(user),
            CatastoDocument.search_mode == "immobile",
            CatastoDocument.catasto == "Terreni",
            or_(
                comune_sister == codice_catastale,
                comune_sister.startswith(f"{codice_catastale}#", autoescape=True),
            ),
            section == (parcel.sezione_catastale or "").strip().upper(),
            _matches_reference(CatastoDocument.foglio, parcel.foglio),
            _matches_reference(CatastoDocument.particella, parcel.particella),
            _matches_reference(CatastoDocument.subalterno, parcel.subalterno),
        )
        .order_by(CatastoDocument.created_at.desc(), CatastoDocument.id.desc())
    )


# Usata anche dalla verifica territoriale: stessa regola di abbinamento esatto e di lettura.
matching_documents = _matching_documents


@router.get("/{particella_id}/visura-sister")
def get_particella_visura(
    particella_id: UUID,
    current_user: Annotated[ApplicationUser, Depends(require_active_user)],
    db: Annotated[Session, Depends(get_db)],
) -> ParticellaVisuraResponse | None:
    parcel = db.get(CatParticella, particella_id)
    if parcel is None:
        raise HTTPException(status_code=404, detail="Particella not found")

    codice_catastale = (parcel.codice_catastale or "").strip().upper()
    if not codice_catastale:
        return None

    for document in db.scalars(_matching_documents(parcel, codice_catastale, current_user)):
        if Path(document.filepath).is_file():
            return ParticellaVisuraResponse(id=document.id, created_at=document.created_at)
    return None
