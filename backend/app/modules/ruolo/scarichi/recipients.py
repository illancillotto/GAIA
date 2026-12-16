"""Recipients of a year: Utenze identity, PEC agreement, postal address, attachments.

Missing subjects are created from the workbook data only after a preview. A person
is created only when the surname/name split reproduces the codice fiscale; any
other case stays manual. PEC differences between the workbook and Utenze are
never resolved automatically: an approver decides each one with a reason.
"""

import re
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.ruolo.scarichi import extra_pecs, holders, recipient_box
from app.modules.ruolo.scarichi.attachments import active_for
from app.modules.ruolo.scarichi.common import Conflict, audit, change, lock_year, require
from app.modules.ruolo.scarichi.models import ScarichiPayer
from app.modules.ruolo.scarichi.years import find_subject
from app.modules.utenze.contact_models import AnagraficaElectronicContact as Contact
from app.modules.utenze.models import (
    AnagraficaAuditLog,
    AnagraficaCompany,
    AnagraficaPerson,
    AnagraficaSubject,
)
from app.modules.utenze.services.electronic_contacts import contact_values

SOURCE = "gaia_scarichi"
_PERSON_CF = re.compile(r"^[A-Z]{6}\d{2}[A-Z]\d{2}[A-Z]\d{3}[A-Z]$")
_NUMERIC_CF = re.compile(r"^\d{11}$")
_VOWELS = set("AEIOU")


def _letters(text: str) -> tuple[str, str]:
    clean = re.sub(r"[^A-Z]", "", text.upper())
    return "".join(c for c in clean if c not in _VOWELS), "".join(c for c in clean if c in _VOWELS)


def _surname_code(text: str) -> str:
    consonants, vowels = _letters(text)
    return (consonants + vowels + "XXX")[:3]


def _name_code(text: str) -> str:
    consonants, vowels = _letters(text)
    if len(consonants) >= 4:
        consonants = consonants[0] + consonants[2] + consonants[3]
    return (consonants + vowels + "XXX")[:3]


def split_person(full_name: str, tax_code: str) -> tuple[str, str] | None:
    """The only surname/name split whose codes match the codice fiscale, if unique."""
    words = full_name.split()
    matches = [
        (" ".join(words[:cut]), " ".join(words[cut:]))
        for cut in range(1, len(words))
        if _surname_code(" ".join(words[:cut])) == tax_code[:3]
        and _name_code(" ".join(words[cut:])) == tax_code[3:6]
    ]
    return matches[0] if len(matches) == 1 else None


def _pec_status(excel: str | None, utenze: str | None, linked: bool) -> str:
    if not linked:
        return "unlinked"
    left, right = (excel or "").strip().lower(), (utenze or "").strip().lower()
    if left and right:
        return "same" if left == right else "different"
    return "only_excel" if left else "only_utenze" if right else "missing"


def _row(db: Session, payer: ScarichiPayer) -> dict:
    contacts = (
        contact_values(db, payer.subject_id) if payer.subject_id else {"pec": None, "email": None}
    )
    postal = all((payer.address, payer.city, payer.cap, payer.province))
    return {
        "tax_code": payer.tax_code,
        "name": payer.name,
        "subject_id": str(payer.subject_id) if payer.subject_id else None,
        "pec": payer.pec,
        "utenze_pec": contacts["pec"],
        "utenze_email": contacts["email"],
        "pec_status": _pec_status(payer.pec, contacts["pec"], payer.subject_id is not None),
        "address": payer.address,
        "city": payer.city,
        "cap": payer.cap,
        "province": payer.province,
        "postal_ready": postal,
        "attachments": _attachments(db, payer.tax_code),
        "hold_reason": payer.hold_reason,
        **_for_every_year(db, payer.tax_code),
        "category": payer.category,
        "holder": _holder(db, payer),
    }


def _for_every_year(db: Session, tax_code: str) -> dict:
    """What the office decided for the taxpayer as a whole: additional PECs, recipient box."""
    return {
        "extra_pecs": extra_pecs.described(db, tax_code),
        "recipient_box": recipient_box.described(db, tax_code),
    }


def _holder(db: Session, payer: ScarichiPayer) -> dict | None:
    row = holders.active(db, payer.tax_code)
    return holders.describe(db, row, payer.name) if row else None


def _attachments(db: Session, tax_code: str) -> dict:
    files = active_for(db, tax_code)
    return {kind: sum(1 for row in files if row.kind == kind) for kind in ("detail", "map", "other")}


def _suggest(db: Session, row: dict) -> dict:
    """Province of the address town, only when the comuni table gives a single answer."""
    found = None if row["province"] else holders.province_of(db, row["city"])
    return {**row, "suggested_province": found}


def set_province(db: Session, year: int, tax_code: str, province: str, reason: str, actor_id: int):
    """Poste needs the province and the workbook does not carry it: an operator sets it."""
    lock_year(db, year)
    payer = require(db, ScarichiPayer, (year, tax_code.upper()), "Contribuente")
    change(db, payer, {"province": province}, actor_id, f"payer:{payer.tax_code}", reason)
    return _suggest(db, _row(db, payer))


def overview(db: Session, year: int) -> dict:
    lock_year(db, year, editable=False)
    payers = db.scalars(
        select(ScarichiPayer).where(ScarichiPayer.year == year).order_by(ScarichiPayer.name)
    ).all()
    rows = [_suggest(db, _row(db, payer)) for payer in payers]
    counts: dict[str, int] = {}
    for row in rows:
        counts[row["pec_status"]] = counts.get(row["pec_status"], 0) + 1
    return {"items": rows, "pec_status": counts}


def _plan(db: Session, payer: ScarichiPayer) -> dict:
    code = payer.tax_code.upper()
    existing = find_subject(db, code)
    if existing:
        return {"tax_code": code, "name": payer.name, "action": "link", "subject_id": str(existing)}
    if _NUMERIC_CF.match(code):
        return {"tax_code": code, "name": payer.name, "action": "create_company"}
    if _PERSON_CF.match(code):
        split = split_person(payer.name, code)
        if split is None:
            return {
                "tax_code": code,
                "name": payer.name,
                "action": "manual",
                "note": "Cognome e nome non coerenti con il codice fiscale: creare in Utenze",
            }
        return {
            "tax_code": code,
            "name": payer.name,
            "action": "create_person",
            "surname": split[0],
            "first_name": split[1],
        }
    return {"tax_code": code, "name": payer.name, "action": "manual", "note": "Codice non valido"}


def _create(db: Session, payer: ScarichiPayer, plan: dict, actor_id: int) -> UUID:
    person = plan["action"] == "create_person"
    subject = AnagraficaSubject(
        subject_type="person" if person else "company",
        status="active",
        source_system=SOURCE,
        source_external_id=f"{payer.year}:{plan['tax_code']}",
        source_name_raw=payer.name,
        requires_review=True,
    )
    db.add(subject)
    db.flush()
    if person:
        db.add(
            AnagraficaPerson(
                subject_id=subject.id,
                cognome=plan["surname"],
                nome=plan["first_name"],
                codice_fiscale=plan["tax_code"],
                indirizzo=payer.address,
                comune_residenza=payer.city,
                cap=payer.cap,
            )
        )
    else:
        db.add(
            AnagraficaCompany(
                subject_id=subject.id,
                ragione_sociale=payer.name,
                partita_iva=plan["tax_code"],
                codice_fiscale=plan["tax_code"],
                sede_legale=payer.address,
                comune_sede=payer.city,
                cap=payer.cap,
                email_pec=payer.pec,
            )
        )
    db.add(
        AnagraficaAuditLog(
            subject_id=subject.id,
            changed_by_user_id=actor_id,
            action="created_from_scarichi",
            diff_json={"year": payer.year, "tax_code": plan["tax_code"], "name": payer.name},
        )
    )
    db.flush()
    return subject.id


def subjects(
    db: Session, year: int, tax_codes: list[str] | None, confirm: bool, actor_id: int
) -> dict:
    lock_year(db, year)
    query = select(ScarichiPayer).where(
        ScarichiPayer.year == year, ScarichiPayer.subject_id.is_(None)
    )
    if tax_codes:
        query = query.where(ScarichiPayer.tax_code.in_([code.upper() for code in tax_codes]))
    payers = db.scalars(query.order_by(ScarichiPayer.name)).all()
    plans = [_plan(db, payer) for payer in payers]
    if not confirm:
        return {"items": plans, "confirmed": False}
    for payer, plan in zip(payers, plans, strict=True):
        if plan["action"] == "manual":
            continue
        subject_id = (
            UUID(plan["subject_id"])
            if plan["action"] == "link"
            else _create(db, payer, plan, actor_id)
        )
        payer.subject_id = subject_id
        plan["subject_id"] = str(subject_id)
        audit(
            db,
            actor_id,
            plan["action"],
            f"payer:{payer.tax_code}",
            year=year,
            after={"subject_id": str(subject_id)},
        )
    db.flush()
    return {"items": plans, "confirmed": True}


def _activate_pec(db: Session, subject_id: UUID, address: str, reference: str, actor_id: int):
    """The chosen PEC becomes the only active typed PEC of the subject."""
    address = address.strip().lower()
    for contact in db.scalars(
        select(Contact).where(
            Contact.subject_id == subject_id, Contact.channel == "pec", Contact.state == "active"
        )
    ):
        if contact.address != address:
            contact.state, contact.version, contact.updated_by = (
                "revoked",
                contact.version + 1,
                actor_id,
            )
    contact = db.scalar(
        select(Contact).where(Contact.subject_id == subject_id, Contact.address == address)
    )
    if contact is None:
        contact = Contact(subject_id=subject_id, address=address, version=0)
        db.add(contact)
    contact.channel, contact.state, contact.source = "pec", "active", SOURCE
    contact.evidence_reference, contact.updated_by = reference[:500], actor_id
    contact.version = (contact.version or 0) + 1
    db.add(
        AnagraficaAuditLog(
            subject_id=subject_id,
            changed_by_user_id=actor_id,
            action="electronic_contact_classified",
            diff_json={"address": address, "source": SOURCE, "reference": reference[:500]},
        )
    )


def decide_pec(db: Session, year: int, tax_code: str, use: str, reason: str, actor_id: int) -> dict:
    """Excel wins: Utenze gets the workbook PEC. Utenze wins: the payer takes it."""
    lock_year(db, year)
    payer = require(db, ScarichiPayer, (year, tax_code.upper()), "Contribuente")
    if payer.subject_id is None:
        raise Conflict("Collegare prima il contribuente a un'anagrafica Utenze")
    contacts = contact_values(db, payer.subject_id)
    before = {"pec": payer.pec, "utenze_pec": contacts["pec"]}
    if use == "excel":
        if not payer.pec:
            raise Conflict("Nessuna PEC nell'Excel per questo contribuente")
        _activate_pec(db, payer.subject_id, payer.pec, f"Scarichi {year}: {reason}", actor_id)
    else:
        if not contacts["pec"]:
            raise Conflict("Nessuna PEC univoca in Utenze per questo contribuente")
        payer.pec = contacts["pec"]
    db.flush()
    audit(
        db,
        actor_id,
        "pec_decision",
        f"payer:{payer.tax_code}",
        year=year,
        before=before,
        after={"use": use, "pec": payer.pec},
        reason=reason,
    )
    db.flush()
    return _row(db, payer)
