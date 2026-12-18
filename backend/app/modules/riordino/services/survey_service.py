"""The Indagine as a whole: creation from the Catasto, refresh, settings and totals."""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterable
from uuid import UUID, uuid4

from fastapi import HTTPException, status
from sqlalchemy import case, func, insert, select, update
from sqlalchemy.orm import Session

from app.models.application_user import ApplicationUser
from app.models.catasto_phase1 import CatDistretto, CatParticella
from app.modules.catasto.services.indici import normalize_num_distretto
from app.modules.riordino.models import (
    RiordinoSurvey,
    RiordinoSurveyContact,
    RiordinoSurveyContactParcel,
    RiordinoSurveyDeclaration,
    RiordinoSurveyParcel,
)
from app.modules.riordino.schemas.survey import (
    DeclarationConfig,
    DistrictOption,
    LetterAreaItem,
    LetterConfig,
    SurveyCreate,
    SurveyDetail,
    SurveyRefreshResult,
    SurveySummary,
    SurveyUpdate,
)
from app.modules.riordino.services.survey_access import get_survey
from app.modules.riordino.services.survey_conditions import (
    can_receive_letter,
    complete_address,
    holds_letter_land,
)
from app.modules.riordino.services.survey_documents import (
    default_declaration_config,
    default_letter_config,
)
from app.modules.riordino.services.survey_holders import Holder, LoadedParcel, load_district
from app.modules.riordino.services.survey_registry import (
    Municipalities,
    merged_contact_values,
    normalize_tax_code,
    registered_holders,
)
from app.modules.ruolo.poste_dispatch_models import PosteDispatchItem

Contact = RiordinoSurveyContact
Parcel = RiordinoSurveyParcel
Link = RiordinoSurveyContactParcel
# Land outside every district: nobody to summon.
OUTSIDE = "fd"
PARCEL_COLUMNS = (
    "cat_particella_id",
    "comune",
    "sezione",
    "foglio",
    "particella",
    "sub",
    "maglia",
    "lotto",
    "riordino_code",
    "area_sqm",
)


def list_districts(db: Session) -> list[DistrictOption]:
    """Districts with land today. The spellings of one district ("8", "08") count once."""
    names: dict[str, str | None] = {}
    for code, name in db.execute(
        select(CatDistretto.num_distretto, CatDistretto.nome_distretto).order_by(
            CatDistretto.num_distretto
        )
    ):
        names.setdefault(normalize_num_distretto(code) or "", name)
    totals: dict[str, int] = defaultdict(int)
    for code, total in db.execute(
        select(CatParticella.num_distretto, func.count())
        .where(CatParticella.is_current.is_(True), CatParticella.suppressed.is_(False))
        .group_by(CatParticella.num_distretto)
    ):
        totals[normalize_num_distretto(code) or ""] += total
    return [
        DistrictOption(code=code, name=names[code], parcel_count=totals[code])
        for code in sorted(totals)
        if code in names and not code.startswith(OUTSIDE)
    ]


def _area_key(comune: str, foglio: str) -> tuple[str, str]:
    return " ".join(comune.split()).casefold(), foglio.strip().lstrip("0").casefold()


def _area_keys(letter_area: Iterable[dict]) -> set[tuple[str, str]]:
    return {_area_key(item["comune"], foglio) for item in letter_area for foglio in item["fogli"]}


def _dump_area(letter_area: list[LetterAreaItem]) -> list[dict]:
    return [item.model_dump() for item in letter_area]


def _parcel_key(parcel: Parcel) -> tuple[str, ...]:
    values = (parcel.comune, parcel.sezione, parcel.foglio, parcel.particella, parcel.sub)
    return tuple((value or "").strip().casefold() for value in values)


def _insert(db: Session, model, rows: list[dict]) -> None:
    if rows:
        db.execute(insert(model), rows)


def _add_parcels(
    db: Session, survey: RiordinoSurvey, loaded: list[LoadedParcel]
) -> tuple[dict[tuple, UUID], int]:
    """Store the parcels the survey does not have; return the ids of all, by parcel key."""
    stored = db.scalars(select(Parcel).where(Parcel.survey_id == survey.id))
    ids = {_parcel_key(parcel): parcel.id for parcel in stored}
    area = _area_keys(survey.letter_area)
    rows = []
    for parcel in loaded:
        if parcel.key in ids:
            continue
        ids[parcel.key] = uuid4()
        values = {name: getattr(parcel, name) for name in PARCEL_COLUMNS}
        rows.append(
            {
                "id": ids[parcel.key],
                "survey_id": survey.id,
                "in_letter_area": _area_key(parcel.comune, parcel.foglio) in area,
                **values,
            }
        )
    _insert(db, Parcel, rows)
    return ids, len(rows)


def _holders_by_tax_code(loaded: list[LoadedParcel]) -> dict[str, list[tuple[tuple, Holder]]]:
    """Every description of each person with the parcel it comes from. Co-owners are separate."""
    people: dict[str, list[tuple[tuple, Holder]]] = defaultdict(list)
    for parcel in loaded:
        for holder in parcel.holders:
            if tax_code := normalize_tax_code(holder.tax_code):
                people[tax_code].append((parcel.key, holder))
    return people


def _contacts_by_code(db: Session, survey: RiordinoSurvey) -> dict[str, UUID]:
    """Contact of each tax code, current or from the Catasto. The current one wins: a code
    taken away from a person by mistake can belong to somebody else of the survey."""
    contacts = db.execute(
        select(Contact.id, Contact.tax_code, Contact.catasto_codes).where(
            Contact.survey_id == survey.id
        )
    ).all()
    by_code = {code: contact.id for contact in contacts for code in contact.catasto_codes}
    return by_code | {contact.tax_code: contact.id for contact in contacts}


def _join_known_subjects(
    db: Session, survey: RiordinoSurvey, groups: dict[object, list[str]]
) -> None:
    """Give a second code of somebody already in the survey to that contact."""
    known = db.scalars(
        select(Contact).where(Contact.survey_id == survey.id, Contact.subject_id.is_not(None))
    )
    for contact in known:
        if codes := groups.pop(contact.subject_id, None):
            contact.catasto_codes = [*contact.catasto_codes, *codes]
    db.flush()


def _add_contacts(db: Session, survey: RiordinoSurvey, people: dict) -> list[UUID]:
    """Store the people the survey does not have; return the new ids.

    Codes of one registry subject, such as tax code and VAT number, are one person."""
    missing = sorted(people.keys() - _contacts_by_code(db, survey).keys())
    registered = registered_holders(db, missing)
    groups: dict[object, list[str]] = defaultdict(list)
    for code in missing:
        groups[registered[code].subject_id if code in registered else code].append(code)
    _join_known_subjects(db, survey, groups)
    towns = Municipalities(db)
    rows = []
    for codes in groups.values():
        sources = [holder for code in codes for _, holder in people[code]]
        values = merged_contact_values(codes[0], registered.get(codes[0]), sources, towns)
        rows.append(
            {
                "id": uuid4(),
                "survey_id": survey.id,
                "source": "catasto",
                "catasto_codes": codes,
                **values,
            }
        )
    _insert(db, Contact, rows)
    return [row["id"] for row in rows]


def _add_links(db: Session, survey: RiordinoSurvey, people: dict, parcel_ids: dict) -> None:
    contact_ids = _contacts_by_code(db, survey)
    existing = set(
        db.execute(
            select(Link.contact_id, Link.parcel_id)
            .join(Contact, Contact.id == Link.contact_id)
            .where(Contact.survey_id == survey.id)
        ).tuples()
    )
    wanted = {
        (contact_ids[tax_code], parcel_ids[key])
        for tax_code, sources in people.items()
        for key, _ in sources
    }
    rows = [{"contact_id": contact, "parcel_id": parcel} for contact, parcel in wanted - existing]
    _insert(db, Link, rows)


def _preselect(db: Session, survey_id: UUID, contact_ids: Iterable[UUID] | None = None) -> None:
    """Select who holds land in the letter's sheets and can receive it; None means everybody."""
    chosen = case((holds_letter_land() & can_receive_letter(), True), else_=False)
    query = update(Contact).where(Contact.survey_id == survey_id)
    if contact_ids is not None:
        query = query.where(Contact.id.in_(list(contact_ids)))
    db.execute(
        query.values(selected_for_letter=chosen).execution_options(synchronize_session=False)
    )


def _load(db: Session, survey: RiordinoSurvey) -> SurveyRefreshResult:
    loaded = load_district(db, survey.district_code)
    if not loaded:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            f"Nessuna particella nel distretto {survey.district_code}.",
        )
    people = _holders_by_tax_code(loaded)
    parcel_ids, parcels_added = _add_parcels(db, survey, loaded)
    added = _add_contacts(db, survey, people)
    _add_links(db, survey, people, parcel_ids)
    _preselect(db, survey.id, added)
    return SurveyRefreshResult(added=len(added), parcels_added=parcels_added)


def create_survey(db: Session, data: SurveyCreate, user: ApplicationUser) -> SurveyDetail:
    """Create the survey and load the district. One transaction: all or nothing."""
    code = normalize_num_distretto(data.district_code)
    district = next((row for row in list_districts(db) if row.code == code), None)
    if district is None:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            f"Distretto {data.district_code} non trovato o senza particelle.",
        )
    letter = LetterConfig.model_validate(default_letter_config())
    declaration = DeclarationConfig.model_validate(default_declaration_config())
    survey = RiordinoSurvey(
        title=data.title,
        district_code=district.code,
        district_name=district.name,
        letter_area=_dump_area(data.letter_area),
        letter_config=letter.model_dump(mode="json"),
        declaration_config=declaration.model_dump(mode="json"),
        created_by=user.id,
    )
    db.add(survey)
    db.flush()
    _load(db, survey)
    return survey_detail(db, survey)


def refresh_survey(db: Session, survey_id: UUID) -> SurveyRefreshResult:
    """Add what is new in the Catasto. People already in the survey keep their data."""
    survey = get_survey(db, survey_id)
    db.refresh(survey, with_for_update=True)
    return _load(db, survey)


def _set_letter_area(db: Session, survey: RiordinoSurvey, letter_area: list) -> None:
    survey.letter_area = _dump_area(letter_area)
    area = _area_keys(survey.letter_area)
    for parcel in db.scalars(select(Parcel).where(Parcel.survey_id == survey.id)):
        parcel.in_letter_area = _area_key(parcel.comune, parcel.foglio) in area


def update_survey(db: Session, survey_id: UUID, data: SurveyUpdate) -> SurveyDetail:
    """Change only what was sent. A new letter area keeps the selection unless reselect."""
    survey = get_survey(db, survey_id)
    if data.title is not None:
        survey.title = data.title
    for name in ("letter_config", "declaration_config"):
        config = getattr(data, name)
        if config is not None:
            changes = config.model_dump(mode="json", exclude_unset=True)
            setattr(survey, name, {**getattr(survey, name), **changes})
    if data.letter_area is not None:
        _set_letter_area(db, survey, data.letter_area)
    db.flush()
    if data.reselect:
        _preselect(db, survey.id)
    return survey_detail(db, survey)


def _count(condition):
    return func.coalesce(func.sum(case((condition, 1), else_=0)), 0)


def _sent_contacts():
    return select(PosteDispatchItem.riordino_contact_id).where(
        PosteDispatchItem.riordino_contact_id.is_not(None), PosteDispatchItem.status == "sent"
    )


def _totals(db: Session, survey_ids: list[UUID]) -> dict[UUID, dict[str, int]]:
    declaration = RiordinoSurveyDeclaration
    rows = db.execute(
        select(
            Contact.survey_id,
            func.count(Contact.id).label("contacts_total"),
            _count(Contact.selected_for_letter.is_(True)).label("selected_total"),
            _count(~complete_address()).label("incomplete_total"),
            _count(Contact.id.in_(_sent_contacts())).label("letters_sent"),
            func.count(declaration.id).label("declarations_total"),
            func.count(declaration.signed_filename).label("declarations_signed"),
        )
        .outerjoin(declaration, declaration.contact_id == Contact.id)
        .where(Contact.survey_id.in_(survey_ids))
        .group_by(Contact.survey_id)
    ).mappings()
    return {row["survey_id"]: dict(row) for row in rows}


def _summary_values(survey: RiordinoSurvey, totals: dict[UUID, dict[str, int]]) -> dict:
    return {
        **totals.get(survey.id, {}),
        "id": survey.id,
        "title": survey.title,
        "district_code": survey.district_code,
        "district_name": survey.district_name,
        "created_at": survey.created_at,
    }


def list_surveys(db: Session) -> list[SurveySummary]:
    surveys = db.scalars(
        select(RiordinoSurvey)
        .where(RiordinoSurvey.deleted_at.is_(None))
        .order_by(RiordinoSurvey.created_at.desc(), RiordinoSurvey.title)
    ).all()
    totals = _totals(db, [survey.id for survey in surveys])
    return [SurveySummary(**_summary_values(survey, totals)) for survey in surveys]


def survey_detail(db: Session, survey: RiordinoSurvey) -> SurveyDetail:
    held = select(Link.parcel_id)
    parcels_total, without_holder = db.execute(
        select(func.count(Parcel.id), _count(Parcel.id.not_in(held))).where(
            Parcel.survey_id == survey.id
        )
    ).one()
    return SurveyDetail(
        **_summary_values(survey, _totals(db, [survey.id])),
        letter_area=survey.letter_area,
        letter_config=survey.letter_config,
        declaration_config=survey.declaration_config,
        parcels_total=parcels_total,
        parcels_without_holder=without_holder,
    )
