"""Registry data of the survey's people: what Utenze and Catasto know of each tax code."""

from __future__ import annotations

import re
from collections.abc import Iterable
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.models.catasto_phase1 import CatComune
from app.modules.riordino.services.survey_holders import Holder, chunks, person_holder
from app.modules.ruolo.crea_avviso.subjects import is_provisional
from app.modules.ruolo.scarichi.recipients import split_person
from app.modules.ruolo.services.parcel_control_identity import tax_code_check
from app.modules.utenze.models import AnagraficaCompany, AnagraficaPerson, AnagraficaSubject
from app.modules.utenze.routes.support import _apply_subject_payload, _create_subject_audit
from app.modules.utenze.schemas import AnagraficaCompanyPayload, AnagraficaPersonPayload

SOURCE_SYSTEM = "gaia_riordino"
_CADASTRAL_CODE = re.compile(r"^[A-Z]\d{3}$")
# Longest value of each column, shorter than some of the Capacitas ones.
_LENGTHS = {
    "last_name": 255,
    "first_name": 255,
    "birth_place": 255,
    "address": 255,
    "city": 255,
    "cap": 16,
    "phone": 64,
    "email": 255,
}


def normalize_tax_code(value: str | None) -> str | None:
    """Upper case without spaces; None when it cannot identify anybody."""
    code = re.sub(r"\s+", "", value or "").upper()
    if len(code) > 32 or len(set(code)) < 2:  # e.g. eleven zeros, shared by strangers
        return None
    return code


def tax_code_kind(code: str) -> str:
    return "PF" if len(code) == 16 else "PG"


def is_valid_tax_code(code: str) -> bool:
    """Format and check character of a person's code, or check digit of a company's one."""
    return tax_code_check(code)["anomaly"] is None


def require_valid_tax_code(value: str | None) -> str:
    """The normalized code, or 422: the office types these by hand."""
    code = normalize_tax_code(value)
    if code is None:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "Il codice fiscale è obbligatorio."
        )
    if not is_provisional(code) and not is_valid_tax_code(code):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            f"Codice fiscale {code} non valido: controllare i caratteri.",
        )
    return code


def _registered_person(person: AnagraficaPerson) -> Holder:
    deceased = (
        person.data_decesso is not None
        or bool(person.capacitas_deceduto)
        or person.stato_anpr == "deceased"
    )
    return person_holder(person, deceased=deceased)


def _registered_company(company: AnagraficaCompany) -> Holder:
    return Holder(
        tax_code=company.codice_fiscale or company.partita_iva,
        name=company.ragione_sociale,
        address=company.sede_legale,
        city=company.comune_sede,
        cap=company.cap,
        phone=company.telefono,
        email=company.email_pec,
        subject_id=company.subject_id,
        seen_at=company.updated_at,
    )


def registered_holders(db: Session, tax_codes: Iterable[str]) -> dict[str, Holder]:
    """Utenze registry by tax code; a company is found by its VAT number as well."""
    found: dict[str, Holder] = {}
    for codes in chunks(sorted(set(tax_codes))):
        people = db.scalars(
            select(AnagraficaPerson).where(func.upper(AnagraficaPerson.codice_fiscale).in_(codes))
        )
        for person in people:
            found.setdefault(person.codice_fiscale.upper(), _registered_person(person))
        companies = db.scalars(
            select(AnagraficaCompany)
            .where(
                or_(
                    func.upper(AnagraficaCompany.codice_fiscale).in_(codes),
                    AnagraficaCompany.partita_iva.in_(codes),
                )
            )
            .order_by(AnagraficaCompany.subject_id)
        )
        for company in companies:
            for code in {(company.codice_fiscale or "").upper(), company.partita_iva}:
                found.setdefault(code, _registered_company(company))
    return found


class Municipalities:
    """The comuni table: names for cadastral codes, and the province of a municipality."""

    def __init__(self, db: Session) -> None:
        rows = db.execute(
            select(CatComune.nome_comune, CatComune.codice_catastale, CatComune.sigla_provincia)
        ).all()
        self._names = {row.codice_catastale.upper(): row.nome_comune for row in rows}
        self._provinces = {
            row.nome_comune.strip().upper(): row.sigla_provincia
            for row in rows
            if row.sigla_provincia
        }

    def name(self, value: str | None) -> str | None:
        """Capacitas writes some municipalities as cadastral code: an unknown one is dropped."""
        text = clean(value)
        if text and _CADASTRAL_CODE.match(text.upper()):
            return self._names.get(text.upper())
        return text

    def province(self, city: str | None) -> str | None:
        return self._provinces.get((city or "").strip().upper())


def clean(value: str | None) -> str | None:
    """Trimmed text; None for the placeholders of the sources, such as "0" or "-"."""
    text = " ".join((value or "").split())
    return text if text.strip("0-./ ") else None


def _first(holders: list[Holder], name: str) -> str | None:
    values = (clean(getattr(holder, name)) for holder in holders)
    return next((value[: _LENGTHS[name]] for value in values if value), None)


def _address(holders: list[Holder], towns: Municipalities) -> dict[str, str | None]:
    """Street, postal code and municipality of one source, never mixed: the most complete."""
    options = [
        {
            "address": _first([holder], "address"),
            "cap": _first([holder], "cap"),
            "city": towns.name(_first([holder], "city")),
        }
        for holder in holders
    ]
    best = max(options, key=lambda option: sum(value is not None for value in option.values()))
    return {**best, "province": towns.province(best["city"])}


def _person_names(tax_code: str, holders: list[Holder]) -> dict[str, str | None]:
    if tax_code_kind(tax_code) == "PG":
        return {"last_name": None, "first_name": None}
    last_name, first_name = _first(holders, "last_name"), _first(holders, "first_name")
    if last_name is None:
        full_name = next((name for holder in holders if (name := clean(holder.name))), "")
        # Without a split proved by the tax code the words are kept in order.
        last_name, first_name = (
            split_person(full_name, tax_code) or ([*full_name.split(maxsplit=1), None, None][:2])
        )
    return {"last_name": last_name, "first_name": first_name}


def contact_display_name(values: dict, fallback: str | None, tax_code: str) -> str:
    person = " ".join(filter(None, (values.get("last_name"), values.get("first_name"))))
    return (person or clean(fallback) or tax_code)[:512]


def merged_contact_values(
    tax_code: str, registered: Holder | None, sources: list[Holder], towns: Municipalities
) -> dict:
    """Columns of a contact: the Utenze registry first, then the most recent Capacitas data."""
    recent = sorted(
        sources,
        key=lambda holder: holder.seen_at.isoformat() if holder.seen_at else "",
        reverse=True,
    )
    holders = [holder for holder in (registered, *recent) if holder is not None]
    names = _person_names(tax_code, holders)
    name = next((name for holder in holders if (name := clean(holder.name))), None)
    return {
        "tax_code": tax_code,
        "kind": tax_code_kind(tax_code),
        "subject_id": next((h.subject_id for h in holders if h.subject_id), None),
        **names,
        "display_name": contact_display_name(names, name, tax_code),
        "birth_date": next((h.birth_date for h in holders if h.birth_date), None),
        "birth_place": _first(holders, "birth_place"),
        **_address(holders, towns),
        "phone": _first(holders, "phone"),
        "email": _first(holders, "email"),
        "deceased": any(holder.deceased for holder in holders),
    }


def _person_payload(values: dict) -> AnagraficaPersonPayload:
    if not values["last_name"] or not values["first_name"]:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "Cognome e nome sono obbligatori."
        )
    return AnagraficaPersonPayload(
        cognome=values["last_name"],
        nome=values["first_name"],
        codice_fiscale=values["tax_code"],
        data_nascita=values["birth_date"],
        comune_nascita=values["birth_place"],
        indirizzo=values["address"],
        comune_residenza=values["city"],
        cap=values["cap"],
        email=values["email"],
        telefono=values["phone"],
    )


def _company_payload(values: dict) -> AnagraficaCompanyPayload:
    return AnagraficaCompanyPayload(
        ragione_sociale=values["display_name"][:255],
        partita_iva=values["tax_code"],
        codice_fiscale=values["tax_code"],
        sede_legale=values["address"],
        comune_sede=values["city"],
        cap=values["cap"],
        email_pec=values["email"],
        telefono=values["phone"],
    )


def create_registry_subject(db: Session, values: dict, *, actor_id: int) -> UUID:
    """New Utenze subject for a tax code the registry does not have. The caller commits."""
    is_person = values["kind"] == "PF"
    person = _person_payload(values) if is_person else None
    company = None if is_person else _company_payload(values)
    subject_type = "person" if is_person else "company"
    subject = AnagraficaSubject(
        subject_type=subject_type,
        status="active",
        source_system=SOURCE_SYSTEM,
        source_name_raw=values["display_name"].upper(),
        requires_review=False,
    )
    db.add(subject)
    db.flush()
    _apply_subject_payload(db, subject, subject_type, person, company)
    _create_subject_audit(
        db,
        subject.id,
        actor_id,
        "created_from_riordino_survey",
        {"tax_code": values["tax_code"], "source_name_raw": subject.source_name_raw},
    )
    return subject.id
