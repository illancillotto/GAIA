"""HTTP delle pratiche tributi: versioni dei parametri e serie Euribor 3M."""

from collections.abc import Iterator
from contextlib import contextmanager
from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.api.deps import require_module, require_section
from app.core.database import get_db
from app.models.application_user import ApplicationUser
from app.modules.ruolo.pratiche import euribor_store, parametri_store
from app.modules.ruolo.pratiche.errors import PraticheError
from app.modules.ruolo.pratiche.schemas import (
    EuriborImportOut,
    EuriborIn,
    EuriborLegacyIn,
    EuriborOut,
    ParametriConfig,
    ParametriIn,
    ParametriLegacyIn,
    ParametriOut,
    ParametriVigentiOut,
)

router = APIRouter(
    prefix="/pratiche",
    tags=["ruolo-pratiche"],
    dependencies=[Depends(require_module("ruolo")), Depends(require_section("ruolo.tributi.view"))],
)
Database = Annotated[Session, Depends(get_db)]
Editor = Annotated[ApplicationUser, Depends(require_section("ruolo.tributi.manage_status"))]
Admin = Annotated[ApplicationUser, Depends(require_section("ruolo.tributi.admin"))]


@contextmanager
def _dominio(db: Session) -> Iterator[None]:
    """Traduce gli errori di dominio in errori HTTP, scartando l'unità di lavoro."""
    try:
        yield
    except PraticheError as exc:
        db.rollback()
        raise HTTPException(status_code=exc.status, detail=exc.message) from exc


# --- Parametri ---------------------------------------------------------------------------------


@router.get("/parametri", response_model=list[ParametriOut])
def lista_parametri(db: Database):
    return parametri_store.lista_versioni(db)


@router.get("/parametri/vigenti", response_model=ParametriVigentiOut)
def parametri_vigenti(db: Database, data: Annotated[date | None, Query()] = None):
    with _dominio(db):
        versione = parametri_store.versione_vigente(db, data or date.today())
    config = ParametriConfig.model_validate(versione.config)
    return ParametriVigentiOut(
        versione=ParametriOut.model_validate(versione),
        tassi_regole_gaia=parametri_store.tassi_regole_gaia(db, config),
    )


@router.post("/parametri", response_model=ParametriOut, status_code=status.HTTP_201_CREATED)
def crea_parametri(payload: ParametriIn, db: Database, user: Admin):
    with _dominio(db):
        versione = parametri_store.crea_versione(db, payload, actor_id=user.id)
        db.commit()
    return versione


@router.post(
    "/parametri/import-legacy", response_model=ParametriOut, status_code=status.HTTP_201_CREATED
)
def importa_parametri(payload: ParametriLegacyIn, db: Database, user: Admin):
    with _dominio(db):
        versione = parametri_store.crea_da_legacy(db, payload, actor_id=user.id)
        db.commit()
    return versione


# --- Euribor 3M --------------------------------------------------------------------------------


@router.get("/euribor-3m", response_model=list[EuriborOut])
def lista_euribor(db: Database):
    return euribor_store.lista(db)


@router.put("/euribor-3m/{giorno}", response_model=EuriborOut)
def imposta_euribor(giorno: date, payload: EuriborIn, db: Database, user: Editor):
    punto = euribor_store.imposta(db, giorno, payload, actor_id=user.id)
    db.commit()
    return punto


@router.delete("/euribor-3m/{giorno}", status_code=status.HTTP_204_NO_CONTENT)
def elimina_euribor(giorno: date, db: Database, _user: Admin):
    with _dominio(db):
        euribor_store.elimina(db, giorno)
        db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/euribor-3m/import-legacy", response_model=EuriborImportOut)
def importa_euribor(payload: EuriborLegacyIn, db: Database, user: Admin):
    esito = euribor_store.importa_legacy(db, payload.serie, actor_id=user.id)
    db.commit()
    return esito
