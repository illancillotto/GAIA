"""API della verifica territoriale: lettura con `catasto.verifiche`, scrittura con `.manage`."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from sqlalchemy.orm.exc import StaleDataError

from app.api.deps import require_module, require_section
from app.core.database import get_db
from app.models.application_user import ApplicationUser
from app.modules.catasto.verifiche import dettaglio as scheda
from app.modules.catasto.verifiche import perimetro
from app.modules.catasto.verifiche.salvataggio import VerificaConflitto, salva
from app.modules.catasto.verifiche.schemas import (
    ANNO_CORRENTE,
    ElencoFiltri,
    LayerFiltri,
    Operatrice,
    VerificaDettaglio,
    VerificaElenco,
    VerificaFiltri,
    VerificaLayer,
    VerificaRiepilogo,
    VerificaSalvataggio,
    VerificaStato,
)

router = APIRouter(
    prefix="/catasto/verifiche",
    tags=["catasto-verifiche"],
    dependencies=[
        Depends(require_module("catasto")),
        Depends(require_section("catasto.verifiche")),
    ],
)
Database = Annotated[Session, Depends(get_db)]
Reader = Annotated[ApplicationUser, Depends(require_section("catasto.verifiche"))]
Writer = Annotated[ApplicationUser, Depends(require_section("catasto.verifiche.manage"))]
Filtri = Annotated[VerificaFiltri, Query()]
NO_STORE = {"Cache-Control": "private, no-store"}


def _no_store(response: Response) -> None:
    response.headers.update(NO_STORE)


def _bbox(value: str | None) -> tuple[float, float, float, float] | None:
    if not value:
        return None
    try:
        parts = tuple(float(part) for part in value.split(","))
    except ValueError as exc:
        raise HTTPException(422, "Riquadro mappa non valido") from exc
    if len(parts) != 4 or parts[0] >= parts[2] or parts[1] >= parts[3]:
        raise HTTPException(422, "Riquadro mappa non valido")
    return parts[0], parts[1], parts[2], parts[3]


@router.get("", response_model=VerificaElenco)
def list_verifiche(db: Database, response: Response, filtri: Annotated[ElencoFiltri, Query()]):
    _no_store(response)
    return perimetro.elenco(db, filtri, filtri.page, filtri.page_size)


@router.get("/riepilogo", response_model=VerificaRiepilogo)
def summary(db: Database, response: Response, filtri: Filtri):
    _no_store(response)
    return perimetro.riepilogo(db, filtri)


@router.get("/layer", response_model=VerificaLayer)
def map_layer(db: Database, response: Response, filtri: Annotated[LayerFiltri, Query()]):
    _no_store(response)
    return perimetro.layer(db, filtri, _bbox(filtri.bbox), filtri.limit)


@router.get("/operatrici", response_model=list[Operatrice])
def assignable_users(db: Database, response: Response):
    _no_store(response)
    users = db.scalars(
        select(ApplicationUser)
        .where(
            ApplicationUser.is_active.is_(True),
            or_(ApplicationUser.module_catasto.is_(True), ApplicationUser.role == "super_admin"),
        )
        .order_by(ApplicationUser.full_name, ApplicationUser.username)
    )
    return [Operatrice(id=user.id, nome=user.full_name or user.username) for user in users]


@router.get("/particelle/{particella_id}", response_model=VerificaDettaglio)
def detail(
    particella_id: UUID,
    db: Database,
    response: Response,
    user: Reader,
    anno: Annotated[int, Query(ge=2000, le=2100)] = ANNO_CORRENTE,
):
    _no_store(response)
    try:
        particella = scheda.particella_or_404(db, particella_id)
    except LookupError as exc:
        raise HTTPException(404, str(exc)) from exc
    return scheda.dettaglio(db, particella, anno, user)


@router.put("/particelle/{particella_id}", response_model=VerificaStato)
def save(particella_id: UUID, payload: VerificaSalvataggio, db: Database, user: Writer):
    try:
        particella = scheda.particella_or_404(db, particella_id)
        allowed = scheda.pratiche_consentite(db, particella, payload.anno_riferimento)
        verifica = salva(db, particella, payload, user, allowed)
        db.commit()
    except LookupError as exc:
        db.rollback()
        raise HTTPException(404, str(exc)) from exc
    except VerificaConflitto as exc:
        current = scheda.stato_view(db, exc.verifica)
        db.rollback()
        detail_body = {
            "message": str(exc),
            "verifica": current.model_dump(mode="json") if current else None,
        }
        raise HTTPException(409, detail_body) from exc
    except (StaleDataError, IntegrityError) as exc:
        db.rollback()
        raise HTTPException(
            409, {"message": "Verifica modificata da un'altra operatrice", "verifica": None}
        ) from exc
    except ValueError as exc:
        db.rollback()
        raise HTTPException(422, str(exc)) from exc
    db.refresh(verifica)
    return scheda.stato_view(db, verifica)
