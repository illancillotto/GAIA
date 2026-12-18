"""SQL conditions on the contacts of a survey, shared by totals, lists and selection."""

from __future__ import annotations

from sqlalchemy import ColumnElement, and_, exists, func, select, true

from app.modules.riordino.models import (
    RiordinoSurveyContact,
    RiordinoSurveyContactParcel,
    RiordinoSurveyDeclaration,
    RiordinoSurveyParcel,
)
from app.modules.riordino.schemas.survey import ContactFilter

Contact = RiordinoSurveyContact


def complete_address() -> ColumnElement[bool]:
    """The same rule as survey_access.address_complete, in SQL."""
    columns = (Contact.address, Contact.cap, Contact.city)
    return and_(*(func.trim(func.coalesce(column, "")) != "" for column in columns))


def can_receive_letter() -> ColumnElement[bool]:
    return and_(Contact.deceased.is_(False), complete_address())


def holds_letter_land() -> ColumnElement[bool]:
    """At least one parcel in the sheets named in the letter."""
    link, parcel = RiordinoSurveyContactParcel, RiordinoSurveyParcel
    return exists(
        select(link.parcel_id)
        .join(parcel, parcel.id == link.parcel_id)
        .where(link.contact_id == Contact.id, parcel.in_letter_area.is_(True))
        .correlate(Contact)
    )


def has_declaration() -> ColumnElement[bool]:
    declaration = RiordinoSurveyDeclaration
    return exists(
        select(declaration.id).where(declaration.contact_id == Contact.id).correlate(Contact)
    )


def matches_filter(name: ContactFilter) -> ColumnElement[bool]:
    conditions = {
        "all": true,
        "letter_area": holds_letter_land,
        "selected": lambda: Contact.selected_for_letter.is_(True),
        "incomplete": lambda: ~complete_address(),
        "deceased": lambda: Contact.deceased.is_(True),
        "no_declaration": lambda: ~has_declaration(),
    }
    return conditions[name]()
