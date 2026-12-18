"""Indagine: registry of the people holding land in a district."""

from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.api.deps import require_module, require_section
from app.core.database import get_db
from app.models.application_user import ApplicationUser
from app.modules.riordino.schemas.survey import (
    ContactCreate,
    ContactDetail,
    ContactFilter,
    ContactInput,
    ContactPage,
    DistrictOption,
    PuntoFiscoInput,
    PuntoFiscoResult,
    SelectionInput,
    SelectionResult,
    SurveyCreate,
    SurveyDetail,
    SurveyRefreshResult,
    SurveySummary,
    SurveyUpdate,
)
from app.modules.riordino.services import survey_contacts as contacts
from app.modules.riordino.services import survey_service as service
from app.modules.riordino.services.survey_access import get_survey
from app.modules.riordino.services.survey_export import contacts_workbook
from app.modules.riordino.services.survey_puntofisco import parse_puntofisco

VIEW_SECTION = "riordino.indagini"
MANAGE_SECTION = "riordino.indagini.manage"
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

router = APIRouter(
    dependencies=[Depends(require_module("riordino")), Depends(require_section(VIEW_SECTION))]
)

Db = Annotated[Session, Depends(get_db)]
Manager = Annotated[ApplicationUser, Depends(require_section(MANAGE_SECTION))]
Filter = Annotated[ContactFilter, Query(alias="filter")]


@router.get("", response_model=list[SurveySummary])
def list_surveys(db: Db) -> list[SurveySummary]:
    return service.list_surveys(db)


@router.post("", response_model=SurveyDetail, status_code=status.HTTP_201_CREATED)
def create_survey(data: SurveyCreate, db: Db, user: Manager) -> SurveyDetail:
    survey = service.create_survey(db, data, user)
    db.commit()
    return survey


@router.get("/districts", response_model=list[DistrictOption])
def list_districts(db: Db) -> list[DistrictOption]:
    return service.list_districts(db)


@router.post("/parse-puntofisco", response_model=PuntoFiscoResult)
def read_puntofisco(data: PuntoFiscoInput, _: Manager) -> PuntoFiscoResult:
    return parse_puntofisco(data.text)


@router.get("/{survey_id}", response_model=SurveyDetail)
def get_survey_detail(survey_id: UUID, db: Db) -> SurveyDetail:
    return service.survey_detail(db, get_survey(db, survey_id))


@router.patch("/{survey_id}", response_model=SurveyDetail)
def update_survey(survey_id: UUID, data: SurveyUpdate, db: Db, _: Manager) -> SurveyDetail:
    survey = service.update_survey(db, survey_id, data)
    db.commit()
    return survey


@router.post("/{survey_id}/refresh", response_model=SurveyRefreshResult)
def refresh_survey(survey_id: UUID, db: Db, _: Manager) -> SurveyRefreshResult:
    result = service.refresh_survey(db, survey_id)
    db.commit()
    return result


@router.get("/{survey_id}/contacts.xlsx")
def export_contacts(survey_id: UUID, db: Db, name: Filter = "all") -> Response:
    return Response(
        contacts_workbook(db, survey_id, name),
        media_type=XLSX,
        headers={
            "Content-Disposition": 'attachment; filename="anagrafica-indagine.xlsx"',
            "Cache-Control": "private, no-store",
        },
    )


@router.get("/{survey_id}/contacts", response_model=ContactPage)
def list_contacts(
    survey_id: UUID,
    db: Db,
    name: Filter = "all",
    q: Annotated[str, Query(max_length=200)] = "",
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=500)] = 50,
) -> ContactPage:
    return contacts.list_contacts(db, survey_id, name=name, q=q, page=page, page_size=page_size)


@router.post(
    "/{survey_id}/contacts", response_model=ContactDetail, status_code=status.HTTP_201_CREATED
)
def create_contact(survey_id: UUID, data: ContactCreate, db: Db, user: Manager) -> ContactDetail:
    contact = contacts.create_contact(db, survey_id, data, user)
    db.commit()
    return contact


@router.post("/{survey_id}/contacts/selection", response_model=SelectionResult)
def select_contacts(survey_id: UUID, data: SelectionInput, db: Db, _: Manager) -> SelectionResult:
    result = contacts.select_contacts(db, survey_id, data)
    db.commit()
    return result


@router.get("/{survey_id}/contacts/{contact_id}", response_model=ContactDetail)
def get_contact(survey_id: UUID, contact_id: UUID, db: Db) -> ContactDetail:
    return contacts.contact_detail(db, survey_id, contact_id)


@router.patch("/{survey_id}/contacts/{contact_id}", response_model=ContactDetail)
def update_contact(
    survey_id: UUID, contact_id: UUID, data: ContactInput, db: Db, _: Manager
) -> ContactDetail:
    contact = contacts.update_contact(db, survey_id, contact_id, data)
    db.commit()
    return contact
