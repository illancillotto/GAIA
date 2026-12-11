"""HTTP layer of «Crea avviso»: rates, taxpayer, parcels, calculation, drafts and confirmation."""

from collections.abc import Iterator
from contextlib import contextmanager
from typing import Annotated
from urllib.parse import quote
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Response, status
from sqlalchemy.orm import Session

from app.api.deps import require_module, require_section
from app.core.database import get_db
from app.models.application_user import ApplicationUser
from app.modules.ruolo.crea_avviso import (
    confirmation,
    districts,
    drafts,
    eligibility,
    rates,
    subject_completion,
    subjects,
)
from app.modules.ruolo.crea_avviso.errors import CreaAvvisoError, Invalid
from app.modules.ruolo.crea_avviso.schemas import (
    DraftIn,
    DraftOut,
    DraftStatus,
    DraftSummary,
    ParcelOption,
    RateIn,
    RateOut,
    SubjectCreate,
    SubjectDetail,
    SubjectOption,
    SubjectUpdate,
    SubjectYearCheck,
    TariffOptions,
)

router = APIRouter(
    prefix="/crea-avviso",
    tags=["ruolo-crea-avviso"],
    dependencies=[Depends(require_module("ruolo")), Depends(require_section("ruolo.tributi.view"))],
)
Database = Annotated[Session, Depends(get_db)]
Editor = Annotated[ApplicationUser, Depends(require_section("ruolo.tributi.manage_status"))]
Admin = Annotated[ApplicationUser, Depends(require_section("ruolo.tributi.admin"))]
# Same bounds as schemas.Year, expressed as a query parameter.
YearQuery = Annotated[int, Query(ge=1990, le=2200)]
Text = Annotated[str, Query(min_length=1, max_length=100)]
PDF_HEADERS = {"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"}


@contextmanager
def _domain(db: Session) -> Iterator[None]:
    """Map domain errors to HTTP errors, discarding the unit of work."""
    try:
        yield
    except CreaAvvisoError as exc:
        db.rollback()
        raise HTTPException(
            status_code=exc.status, detail={"message": exc.message, "detail": exc.detail}
        ) from exc


# --- Aliquote ----------------------------------------------------------------------------------


@router.get("/aliquote", response_model=list[RateOut])
def list_rates(db: Database):
    return rates.list_rates(db)


@router.put("/aliquote/{anno}", response_model=RateOut)
def put_rate(
    anno: Annotated[int, Path(ge=1990, le=2200)], payload: RateIn, db: Database, user: Admin
):
    with _domain(db):
        row = rates.upsert_rate(db, anno, payload, actor_id=user.id)
        db.commit()
    return row


@router.get("/tariffe", response_model=TariffOptions)
def list_tariff_options(db: Database):
    """Districts and crops the operator can choose for a parcel."""
    return TariffOptions(distretti=districts.list_districts(db), colture=districts.list_crops())


# --- Contribuente ------------------------------------------------------------------------------


@router.get("/soggetti", response_model=list[SubjectOption])
def search_subjects(q: Annotated[str, Query(max_length=100)], db: Database):
    return subjects.search_subjects(db, q.strip())


@router.post("/soggetti", response_model=SubjectOption, status_code=status.HTTP_201_CREATED)
def create_subject(payload: SubjectCreate, db: Database, user: Editor):
    with _domain(db):
        subject = subjects.create_subject(db, payload, actor_id=user.id)
        db.commit()
    return subject


@router.get("/soggetti/{subject_id}/anagrafica", response_model=SubjectDetail)
def get_subject_detail(subject_id: UUID, db: Database, user: Editor):
    with _domain(db):
        return subject_completion.get_detail(db, subject_id)


@router.put("/soggetti/{subject_id}", response_model=SubjectOption)
def complete_subject(subject_id: UUID, payload: SubjectUpdate, db: Database, user: Editor):
    with _domain(db):
        subject = subject_completion.complete_subject(db, subject_id, payload, actor_id=user.id)
        db.commit()
    return subject


@router.get("/soggetti/{subject_id}/verifica", response_model=SubjectYearCheck)
def check_subject(subject_id: UUID, anno: YearQuery, db: Database):
    with _domain(db):
        key = subjects.tax_key(subjects.get_subject_option(db, subject_id))
        if key is None:
            raise Invalid("Il soggetto non ha codice fiscale né partita IVA")
        return eligibility.check_subject_year(db, key, anno)


# --- Particelle --------------------------------------------------------------------------------


@router.get("/particelle", response_model=list[ParcelOption])
def search_parcels(
    anno: YearQuery,
    comune: Text,
    foglio: Text,
    db: Database,
    particella: Annotated[str | None, Query(max_length=100)] = None,
):
    with _domain(db):
        return eligibility.search_parcels(
            db, anno, comune=comune.strip(), foglio=foglio.strip(), particella=particella
        )


# --- Calcolo e bozze ---------------------------------------------------------------------------


@router.post("/calcolo", response_model=DraftOut)
def calculate(payload: DraftIn, db: Database, user: Editor):
    with _domain(db):
        return drafts.preview(db, payload)


@router.get("/bozze", response_model=list[DraftSummary])
def list_drafts(
    db: Database,
    status_filter: Annotated[DraftStatus | None, Query(alias="status")] = None,
    anno: Annotated[int | None, Query(ge=1990, le=2200)] = None,
):
    return drafts.list_drafts(db, status=status_filter, anno=anno)


@router.post("/bozze", response_model=DraftOut, status_code=status.HTTP_201_CREATED)
def create_draft(payload: DraftIn, db: Database, user: Editor):
    with _domain(db):
        draft = drafts.create_draft(db, payload, actor_id=user.id)
        db.commit()
    return draft


@router.get("/bozze/{draft_id}", response_model=DraftOut)
def get_draft(draft_id: UUID, db: Database):
    with _domain(db):
        return drafts.get_draft(db, draft_id)


@router.put("/bozze/{draft_id}", response_model=DraftOut)
def update_draft(draft_id: UUID, payload: DraftIn, db: Database, user: Editor):
    with _domain(db):
        draft = drafts.update_draft(db, draft_id, payload, actor_id=user.id)
        db.commit()
    return draft


@router.delete("/bozze/{draft_id}", response_model=DraftOut)
def discard_draft(draft_id: UUID, db: Database, user: Editor):
    with _domain(db):
        draft = drafts.discard_draft(db, draft_id, actor_id=user.id)
        db.commit()
    return draft


@router.post("/bozze/{draft_id}/conferma", response_model=DraftOut)
def confirm_draft(draft_id: UUID, db: Database, user: Editor):
    with _domain(db):
        draft = confirmation.confirm_draft(db, draft_id, actor_id=user.id)
        db.commit()
    return draft


@router.get("/bozze/{draft_id}/documento")
def download_document(draft_id: UUID, db: Database) -> Response:
    with _domain(db):
        content, filename = confirmation.document(db, draft_id)
    disposition = f"attachment; filename*=UTF-8''{quote(filename)}"
    headers = {**PDF_HEADERS, "Content-Disposition": disposition}
    return Response(content, media_type="application/pdf", headers=headers)
