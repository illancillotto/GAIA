"""People of a survey: list, selection for the letter, corrections and new entries."""

from __future__ import annotations

from collections.abc import Sequence
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.application_user import ApplicationUser
from app.modules.riordino.models import (
    RiordinoSurveyContact,
    RiordinoSurveyContactParcel,
    RiordinoSurveyDeclaration,
    RiordinoSurveyParcel,
)
from app.modules.riordino.schemas.survey import (
    ContactCreate,
    ContactDetail,
    ContactFilter,
    ContactInput,
    ContactPage,
    ContactRow,
    Declaration,
    ParcelRow,
    SelectionInput,
    SelectionResult,
)
from app.modules.riordino.services.survey_access import (
    address_complete,
    contact_parcels,
    get_contact,
    get_survey,
)
from app.modules.riordino.services.survey_conditions import can_receive_letter, matches_filter
from app.modules.riordino.services.survey_holders import Holder
from app.modules.riordino.services.survey_registry import (
    Municipalities,
    contact_display_name,
    create_registry_subject,
    merged_contact_values,
    registered_holders,
    require_valid_tax_code,
    tax_code_kind,
)
from app.modules.ruolo.poste_dispatch_models import PosteDispatchItem

Contact = RiordinoSurveyContact
SEARCHED = (
    Contact.display_name,
    Contact.tax_code,
    Contact.address,
    Contact.city,
    Contact.phone,
    Contact.email,
)
STORED = (
    "id",
    "tax_code",
    "kind",
    "display_name",
    "last_name",
    "first_name",
    "birth_date",
    "birth_place",
    "address",
    "city",
    "cap",
    "province",
    "phone",
    "email",
    "deceased",
    "source",
    "selected_for_letter",
    "notes",
)
ADDRESS = ("address", "cap", "city")
MAILED = (*ADDRESS, "province")


def contacts_query(survey_id: UUID, name: ContactFilter = "all", q: str = ""):
    """Contacts of the survey matching the filter and every word of the search."""
    query = select(Contact).where(Contact.survey_id == survey_id, matches_filter(name))
    for word in q.split():
        query = query.where(or_(*(column.icontains(word, autoescape=True) for column in SEARCHED)))
    return query


def _parcel_totals(db: Session, ids: list[UUID]) -> dict[UUID, tuple[int, int]]:
    link, parcel = RiordinoSurveyContactParcel, RiordinoSurveyParcel
    rows = db.execute(
        select(
            link.contact_id,
            func.count(),
            func.count().filter(parcel.in_letter_area.is_(True)),
        )
        .join(parcel, parcel.id == link.parcel_id)
        .where(link.contact_id.in_(ids))
        .group_by(link.contact_id)
    )
    return {contact_id: (total, in_area) for contact_id, total, in_area in rows}


def _letter_statuses(db: Session, ids: list[UUID]) -> dict[UUID, str]:
    """Status of the latest Poste item of each contact, cancelled ones aside."""
    item = PosteDispatchItem
    rows = db.execute(
        select(item.riordino_contact_id, item.status)
        .where(item.riordino_contact_id.in_(ids), item.status != "cancelled")
        .order_by(item.created_at, item.id)
    )
    return dict(rows.tuples().all())


def _declaration_statuses(db: Session, ids: list[UUID]) -> dict[UUID, str]:
    declaration = RiordinoSurveyDeclaration
    rows = db.execute(
        select(declaration.contact_id, declaration.signed_filename).where(
            declaration.contact_id.in_(ids)
        )
    )
    return {contact_id: "signed" if filename else "draft" for contact_id, filename in rows}


def contact_rows(db: Session, contacts: Sequence[RiordinoSurveyContact]) -> list[ContactRow]:
    ids = [contact.id for contact in contacts]
    parcels = _parcel_totals(db, ids)
    letters = _letter_statuses(db, ids)
    declarations = _declaration_statuses(db, ids)
    rows = []
    for contact in contacts:
        total, in_area = parcels.get(contact.id, (0, 0))
        rows.append(
            ContactRow(
                **{name: getattr(contact, name) for name in STORED},
                parcels_count=total,
                in_letter_area=in_area > 0,
                address_complete=address_complete(contact),
                letter_status=letters.get(contact.id),
                declaration_status=declarations.get(contact.id, "none"),
            )
        )
    return rows


def list_contacts(
    db: Session, survey_id: UUID, *, name: ContactFilter, q: str, page: int, page_size: int
) -> ContactPage:
    get_survey(db, survey_id)
    query = contacts_query(survey_id, name, q)
    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    contacts = db.scalars(
        query.order_by(Contact.display_name, Contact.id)
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()
    return ContactPage(items=contact_rows(db, contacts), total=total)


def _detail(db: Session, contact: RiordinoSurveyContact) -> ContactDetail:
    stored = db.scalar(
        select(RiordinoSurveyDeclaration).where(RiordinoSurveyDeclaration.contact_id == contact.id)
    )
    declaration = None
    if stored is not None:
        declaration = Declaration.model_validate(stored)
        declaration.has_signed_pdf = stored.signed_filename is not None
    return ContactDetail(
        **contact_rows(db, [contact])[0].model_dump(),
        parcels=[ParcelRow.model_validate(parcel) for parcel in contact_parcels(db, contact.id)],
        declaration=declaration,
    )


def contact_detail(db: Session, survey_id: UUID, contact_id: UUID) -> ContactDetail:
    return _detail(db, get_contact(db, survey_id, contact_id))


def select_contacts(db: Session, survey_id: UUID, data: SelectionInput) -> SelectionResult:
    """Select or clear the listed people, or those of a filter.

    Deceased people and incomplete addresses are never selected, even when listed."""
    get_survey(db, survey_id)
    if data.contact_ids is None and data.filter is None:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "Indicare le persone o un filtro."
        )
    conditions = [
        Contact.survey_id == survey_id,
        matches_filter(data.filter or "all"),
        Contact.selected_for_letter.is_not(data.selected),
    ]
    if data.contact_ids is not None:
        conditions.append(Contact.id.in_(data.contact_ids))
    if data.selected:
        conditions.append(can_receive_letter())
    changed = db.execute(
        update(Contact)
        .where(*conditions)
        .values(selected_for_letter=data.selected)
        .execution_options(synchronize_session=False)
    ).rowcount
    selected_total = db.scalar(
        select(func.count()).where(
            Contact.survey_id == survey_id, Contact.selected_for_letter.is_(True)
        )
    )
    return SelectionResult(changed=changed, selected_total=selected_total or 0)


def _refuse_duplicate(
    db: Session, survey_id: UUID, tax_code: str, *, own_id: UUID | None = None
) -> None:
    """The same person twice means two letters: also under the other code of a company."""
    registered = registered_holders(db, [tax_code]).get(tax_code)
    same = Contact.tax_code == tax_code
    if registered is not None:
        same = or_(same, Contact.subject_id == registered.subject_id)
    query = select(Contact.display_name).where(Contact.survey_id == survey_id, same)
    if own_id is not None:
        query = query.where(Contact.id != own_id)
    found = db.scalar(query.limit(1))
    if found is not None:
        raise HTTPException(
            status.HTTP_409_CONFLICT, f"{found} ({tax_code}) è già presente nell'indagine."
        )


def _kind(tax_code: str, declared: str | None) -> str:
    """Sixteen characters are always a person; eleven digits can be a person's temporary code."""
    kind = tax_code_kind(tax_code)
    return (declared or kind) if kind == "PG" else kind


def _typed_holder(tax_code: str, data: ContactInput) -> Holder:
    return Holder(
        tax_code=tax_code,
        name=data.company_name,
        last_name=data.last_name,
        first_name=data.first_name,
        birth_date=data.birth_date,
        birth_place=data.birth_place,
        address=data.address,
        city=data.city,
        cap=data.cap,
        phone=data.phone,
        email=data.email,
        deceased=bool(data.deceased),
    )


def _complete_name(values: dict, data: ContactInput) -> None:
    """Typed surname and name fill the gaps; a company cannot do without its name."""
    if values["kind"] == "PF":
        for name in ("last_name", "first_name"):
            values[name] = values[name] or getattr(data, name) or None
        values["display_name"] = contact_display_name(
            values, values["display_name"], values["tax_code"]
        )
    elif values["display_name"] == values["tax_code"]:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "La denominazione è obbligatoria."
        )


def _prefer_typed_address(values: dict, data: ContactInput, towns: Municipalities) -> None:
    """A typed address replaces the registry one as a whole: the two are never mixed."""
    if any(getattr(data, name) for name in ADDRESS):
        values.update({name: getattr(data, name) or None for name in ADDRESS})
        values["province"] = towns.province(data.city)
    values["province"] = (data.province or values["province"] or "").upper() or None


def _new_values(db: Session, tax_code: str, data: ContactInput) -> dict:
    """What was typed, completed with the Utenze registry when it knows the tax code."""
    registered = registered_holders(db, [tax_code]).get(tax_code)
    towns = Municipalities(db)
    values = merged_contact_values(
        tax_code, _typed_holder(tax_code, data), [registered] if registered else [], towns
    )
    values["kind"] = _kind(tax_code, data.kind)
    _prefer_typed_address(values, data, towns)
    _complete_name(values, data)
    return values


def create_contact(
    db: Session, survey_id: UUID, data: ContactCreate, user: ApplicationUser
) -> ContactDetail:
    """Add a person; the Utenze registry gets a new entry only for an unknown tax code."""
    get_survey(db, survey_id)
    tax_code = require_valid_tax_code(data.tax_code)
    _refuse_duplicate(db, survey_id, tax_code)
    values = _new_values(db, tax_code, data)
    try:
        if values["subject_id"] is None:
            values["subject_id"] = create_registry_subject(db, values, actor_id=user.id)
        contact = RiordinoSurveyContact(
            survey_id=survey_id, source=data.source, notes=data.notes or None, **values
        )
        db.add(contact)
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status.HTTP_409_CONFLICT, "Persona appena inserita da un altro operatore: ricaricare."
        ) from exc
    return _detail(db, contact)


def _change_tax_code(
    db: Session, contact: RiordinoSurveyContact, value: str | None, kind: str | None
) -> None:
    tax_code = require_valid_tax_code(value)
    _refuse_duplicate(db, contact.survey_id, tax_code, own_id=contact.id)
    registered = registered_holders(db, [tax_code]).get(tax_code)
    contact.tax_code = tax_code
    contact.kind = _kind(tax_code, kind or contact.kind)
    contact.subject_id = registered.subject_id if registered else None


def _apply(contact: RiordinoSurveyContact, changes: dict) -> None:
    company = changes.pop("company_name", None)
    deceased = changes.pop("deceased", None)
    for name, value in changes.items():
        setattr(contact, name, value or None)
    if contact.province:
        contact.province = contact.province.upper()
    if deceased is not None:
        contact.deceased = deceased
    if contact.kind == "PF":
        names = {"last_name": contact.last_name, "first_name": contact.first_name}
        contact.display_name = contact_display_name(names, contact.display_name, contact.tax_code)
    else:
        contact.display_name = company or contact.display_name


def _letter_data(contact: RiordinoSurveyContact) -> tuple:
    return (contact.display_name, contact.deceased, *(getattr(contact, name) for name in MAILED))


def _refuse_stale_letter(db: Session, contact: RiordinoSurveyContact) -> None:
    """The letter in preparation is a frozen PDF: it would leave with the old data."""
    status_now = _letter_statuses(db, [contact.id]).get(contact.id)
    if status_now in (None, "sent"):
        return
    db.rollback()
    raise HTTPException(
        status.HTTP_409_CONFLICT,
        "Lettera già in preparazione con i dati precedenti: annullarla nella scheda Lettera, "
        "poi correggere nome, indirizzo o decesso.",
    )


def update_contact(
    db: Session, survey_id: UUID, contact_id: UUID, data: ContactInput
) -> ContactDetail:
    """Correct the survey's copy only: the Utenze registry is not touched."""
    contact = get_contact(db, survey_id, contact_id)
    # Whoever is preparing the letters holds the same lock: no letter is born meanwhile.
    db.refresh(contact, with_for_update=True)
    before = _letter_data(contact)
    changes = data.model_dump(exclude_unset=True)
    kind = changes.pop("kind", None)
    tax_code = changes.pop("tax_code", contact.tax_code)
    if (tax_code or "").upper() != contact.tax_code:
        _change_tax_code(db, contact, tax_code, kind)
    elif kind is not None:
        contact.kind = _kind(contact.tax_code, kind)
    _apply(contact, changes)
    if _letter_data(contact) != before:
        _refuse_stale_letter(db, contact)
    if contact.deceased or not address_complete(contact):
        contact.selected_for_letter = False
    db.flush()
    return _detail(db, contact)
