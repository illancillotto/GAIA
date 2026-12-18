"""Lookups shared by every part of the Indagine: registry, letter, declaration and Poste."""

from __future__ import annotations

from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.riordino.models import (
    RiordinoSurvey,
    RiordinoSurveyContact,
    RiordinoSurveyContactParcel,
    RiordinoSurveyParcel,
)


def get_survey(db: Session, survey_id: UUID) -> RiordinoSurvey:
    """Return the survey, or answer 404 when missing or deleted."""
    survey = db.get(RiordinoSurvey, survey_id)
    if survey is None or survey.deleted_at is not None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Indagine non trovata.")
    return survey


def get_contact(db: Session, survey_id: UUID, contact_id: UUID) -> RiordinoSurveyContact:
    """Return a contact of that survey, or answer 404."""
    get_survey(db, survey_id)
    contact = db.get(RiordinoSurveyContact, contact_id)
    if contact is None or contact.survey_id != survey_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Persona non trovata nell'indagine.")
    return contact


def _natural(value: str | None) -> tuple[int, str]:
    text = value or ""
    digits = "".join(char for char in text if char.isdigit())
    return (int(digits) if digits else 0, text)


def parcel_order(parcel: RiordinoSurveyParcel) -> tuple:
    """Sort key: municipality, section, then sheet, parcel and sub in numeric order."""
    return (
        parcel.comune,
        parcel.sezione or "",
        _natural(parcel.foglio),
        _natural(parcel.particella),
        _natural(parcel.sub),
    )


def contact_parcels(db: Session, contact_id: UUID) -> list[RiordinoSurveyParcel]:
    """Parcels of the contact, by municipality, sheet, parcel and sub in numeric order."""
    parcels = db.scalars(
        select(RiordinoSurveyParcel)
        .join(
            RiordinoSurveyContactParcel,
            RiordinoSurveyContactParcel.parcel_id == RiordinoSurveyParcel.id,
        )
        .where(RiordinoSurveyContactParcel.contact_id == contact_id)
    )
    return sorted(parcels, key=parcel_order)


def address_complete(contact: RiordinoSurveyContact) -> bool:
    """Street, postal code and municipality are all needed to send a letter."""
    return all((value or "").strip() for value in (contact.address, contact.cap, contact.city))
