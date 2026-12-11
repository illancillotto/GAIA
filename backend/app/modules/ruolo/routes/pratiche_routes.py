"""HTTP delle pratiche tributi: parametri, serie Euribor 3M, calcolo e pratiche."""

from collections.abc import Iterator
from contextlib import contextmanager
from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.api.deps import require_module, require_section
from app.core.database import get_db
from app.models.application_user import ApplicationUser
from app.modules.ruolo.pratiche import (
    documenti_pdf,
    euribor_store,
    import_registro,
    parametri_store,
    pratiche_store,
    righe_gaia,
)
from app.modules.ruolo.pratiche.documenti_pdf import TipoDocumento
from app.modules.ruolo.pratiche.errors import PraticheError
from app.modules.ruolo.pratiche.import_schemas import ImportRegistroOut, PraticaImportata
from app.modules.ruolo.pratiche.pratica_schemas import (
    AnnullaIn,
    CalcoloIn,
    CalcoloOut,
    EventoOut,
    PraticaIn,
    PraticaOut,
    PraticaSintesi,
    PraticaUpdate,
    RegistroLegacyIn,
    Stato,
    VersioneIn,
)
from app.modules.ruolo.pratiche.righe_gaia import AvvisoGaia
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
from app.services.permission_resolver import can_access_section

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


# --- Pratiche ----------------------------------------------------------------------------------


@router.post("/calcolo", response_model=CalcoloOut)
def calcolo(payload: CalcoloIn, db: Database):
    """Anteprima del calcolo, senza salvare."""
    with _dominio(db):
        esito = pratiche_store.calcola(db, payload)
    return CalcoloOut(
        parametri_id=esito.parametri.id,
        valido_dal=esito.parametri.valido_dal,
        risultato=esito.risultato,
    )


@router.get("/avvisi", response_model=list[AvvisoGaia])
def avvisi_contribuente(subject_id: UUID, db: Database):
    """Gli avvisi GAIA del contribuente, per precompilare le righe della pratica."""
    return righe_gaia.avvisi_contribuente(db, subject_id)


@router.post("/import-registro", response_model=ImportRegistroOut)
def importa_registro(payload: RegistroLegacyIn, db: Database, user: Admin):
    """Importa le pratiche dell'app. La prova esegue tutto e poi scarta ogni modifica."""
    esiti = import_registro.importa(db, payload.pratiche, actor_id=user.id)
    if payload.prova:
        db.rollback()
        esiti = [_senza_id_di_prova(e) for e in esiti]
    else:
        db.commit()
    return ImportRegistroOut(prova=payload.prova, pratiche=esiti)


def _senza_id_di_prova(esito: PraticaImportata) -> PraticaImportata:
    if esito.esito == "importata":
        esito.pratica_id = None
    return esito


@router.get("", response_model=list[PraticaSintesi])
def lista_pratiche(
    db: Database,
    codice_fiscale: Annotated[str | None, Query(max_length=16)] = None,
    stato: Stato | None = None,
):
    trovate = pratiche_store.lista(db, codice_fiscale=codice_fiscale, stato=stato)
    return pratiche_store.sintesi(db, trovate)


@router.post("", response_model=PraticaOut, status_code=status.HTTP_201_CREATED)
def crea_pratica(payload: PraticaIn, db: Database, user: Editor):
    with _dominio(db):
        pratica = pratiche_store.crea(db, payload, actor_id=user.id)
        db.commit()
    return pratiche_store.completa(db, pratica)


@router.get("/{pratica_id}", response_model=PraticaOut)
def dettaglio_pratica(pratica_id: UUID, db: Database):
    with _dominio(db):
        return pratiche_store.completa(db, pratiche_store.dettaglio(db, pratica_id))


@router.put("/{pratica_id}", response_model=PraticaOut)
def aggiorna_pratica(pratica_id: UUID, payload: PraticaUpdate, db: Database, user: Editor):
    dati = PraticaIn.model_validate(payload.model_dump(exclude={"versione"}))
    with _dominio(db):
        pratica = pratiche_store.aggiorna(db, pratica_id, dati, payload.versione, actor_id=user.id)
        db.commit()
    return pratiche_store.completa(db, pratica)


@router.post("/{pratica_id}/conferma", response_model=PraticaOut)
def conferma_pratica(pratica_id: UUID, payload: VersioneIn, db: Database, user: Editor):
    with _dominio(db):
        pratica = pratiche_store.conferma(db, pratica_id, payload.versione, actor_id=user.id)
        db.commit()
    return pratiche_store.completa(db, pratica)


@router.post("/{pratica_id}/annulla", response_model=PraticaOut)
def annulla_pratica(pratica_id: UUID, payload: AnnullaIn, db: Database, user: Editor):
    amministratore = can_access_section(db, user, "ruolo.tributi.admin")
    with _dominio(db):
        pratica = pratiche_store.annulla(
            db, pratica_id, payload, actor_id=user.id, puo_annullare_confermate=amministratore
        )
        db.commit()
    return pratiche_store.completa(db, pratica)


@router.get("/{pratica_id}/eventi", response_model=list[EventoOut])
def eventi_pratica(pratica_id: UUID, db: Database):
    with _dominio(db):
        return pratiche_store.eventi(db, pratica_id)


@router.get("/{pratica_id}/documenti/{tipo}", response_class=Response)
def documento_pratica(pratica_id: UUID, tipo: TipoDocumento, db: Database):
    """Il PDF da stampare; bozze e pratiche annullate portano la filigrana."""
    with _dominio(db):
        nome, contenuto = documenti_pdf.genera(db, pratica_id, tipo)
    headers = {
        "Cache-Control": "private, no-store",
        "Content-Disposition": f'attachment; filename="{nome}"',
    }
    return Response(contenuto, media_type="application/pdf", headers=headers)
