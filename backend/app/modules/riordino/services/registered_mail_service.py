"""Search Riordino registered mails and link each one to the recipient's registry subject.

Automatic links use only an exact, unique tax-code match; any other link is an
explicit operator choice. Mails stay in the Ruolo table, classified by category.
"""

import re
from datetime import date, datetime, time, timedelta
from uuid import UUID

from sqlalchemy import String, cast, func, or_, select
from sqlalchemy.orm import Session

from app.modules.riordino.models.registered_mail_link import (
    LINK_SOURCE_OPERATOR,
    LINK_SOURCE_TAX_CODE,
    RiordinoRegisteredMailLink,
)
from app.modules.riordino.schemas.registered_mail import (
    RegisteredMailLinkInfo,
    RegistrySubject,
    RiordinoRegisteredMailItem,
    RiordinoRegisteredMailSummary,
    TaxCodeLinkReport,
)
from app.modules.ruolo.models import RuoloTributiRegisteredMail as Mail
from app.modules.ruolo.services.registered_mail_category import RIORDINO_CATEGORY
from app.modules.utenze.models import AnagraficaCompany, AnagraficaPerson, AnagraficaSubject

TAX_CODE_PATTERN = re.compile(r"^[A-Z0-9]{11}$|^[A-Z0-9]{16}$")
SUBJECT_SEARCH_LIMIT = 15


class RegisteredMailNotFound(LookupError):
    pass


def recipient_tax_code(mail: Mail) -> str | None:
    payload = mail.raw_payload_json if isinstance(mail.raw_payload_json, dict) else {}
    raw = payload.get("raw")
    value = raw.get("recipient_cf") if isinstance(raw, dict) else None
    normalized = str(value or "").strip().upper()
    return normalized or None


def _riordino_mails():
    return select(Mail).where(Mail.category == RIORDINO_CATEGORY)


def _text_filter(q: str):
    term = f"%{q}%"
    clauses = [
        func.coalesce(column, "").ilike(term)
        for column in (
            Mail.recipient_name,
            Mail.recipient_address,
            Mail.recipient_city,
            Mail.tracking_number,
            Mail.source_shipment_id,
            Mail.shipment_name,
        )
    ]
    if TAX_CODE_PATTERN.match(q.upper()):
        clauses.append(cast(Mail.raw_payload_json, String).ilike(f"%{q.upper()}%"))
    return or_(*clauses)


def _linked_ids():
    return select(RiordinoRegisteredMailLink.registered_mail_id)


def _filtered(q: str | None, sent_on: date | None, link_status: str | None):
    query = _riordino_mails()
    if q and q.strip():
        query = query.where(_text_filter(q.strip()))
    if sent_on is not None:
        start = datetime.combine(sent_on, time.min)
        query = query.where(Mail.sent_at >= start, Mail.sent_at < start + timedelta(days=1))
    if link_status == "linked":
        query = query.where(Mail.id.in_(_linked_ids()))
    elif link_status == "unlinked":
        query = query.where(Mail.id.not_in(_linked_ids()))
    return query


def _person_subject(person: AnagraficaPerson, subject: AnagraficaSubject) -> RegistrySubject:
    return RegistrySubject(
        subject_id=subject.id,
        display_name=f"{person.cognome} {person.nome}".strip(),
        subject_type=subject.subject_type,
        tax_code=person.codice_fiscale,
    )


def _company_subject(company: AnagraficaCompany, subject: AnagraficaSubject) -> RegistrySubject:
    return RegistrySubject(
        subject_id=subject.id,
        display_name=company.ragione_sociale,
        subject_type=subject.subject_type,
        tax_code=company.codice_fiscale or company.partita_iva,
    )


def _people(db: Session, condition) -> list[RegistrySubject]:
    return [_person_subject(person, subject) for person, subject in _person_rows(db, condition)]


def _companies(db: Session, condition) -> list[RegistrySubject]:
    return [_company_subject(company, subject) for company, subject in _company_rows(db, condition)]


def _person_rows(db: Session, condition):
    return db.execute(
        select(AnagraficaPerson, AnagraficaSubject)
        .join(AnagraficaSubject, AnagraficaSubject.id == AnagraficaPerson.subject_id)
        .where(condition)
        .order_by(AnagraficaPerson.cognome, AnagraficaPerson.nome)
        .limit(500)
    ).all()


def _company_rows(db: Session, condition):
    return db.execute(
        select(AnagraficaCompany, AnagraficaSubject)
        .join(AnagraficaSubject, AnagraficaSubject.id == AnagraficaCompany.subject_id)
        .where(condition)
        .order_by(AnagraficaCompany.ragione_sociale)
        .limit(500)
    ).all()


def subjects_by_tax_code(db: Session, tax_codes: set[str]) -> dict[str, list[RegistrySubject]]:
    """Exact tax-code (or VAT number) matches, keyed by the normalized code."""
    result: dict[str, list[RegistrySubject]] = {code: [] for code in tax_codes}
    if not tax_codes:
        return result
    codes = list(tax_codes)
    for person, subject in _person_rows(db, func.upper(AnagraficaPerson.codice_fiscale).in_(codes)):
        result[person.codice_fiscale.upper()].append(_person_subject(person, subject))
    company_match = or_(
        func.upper(AnagraficaCompany.codice_fiscale).in_(codes),
        func.upper(AnagraficaCompany.partita_iva).in_(codes),
    )
    for company, subject in _company_rows(db, company_match):
        keys = {(company.codice_fiscale or "").upper(), company.partita_iva.upper()} & tax_codes
        for key in keys:
            result[key].append(_company_subject(company, subject))
    return result


def search_subjects(db: Session, q: str) -> list[RegistrySubject]:
    text = q.strip().upper()
    if len(text) < 3:
        return []
    if TAX_CODE_PATTERN.match(text):
        return subjects_by_tax_code(db, {text})[text][:SUBJECT_SEARCH_LIMIT]
    term = f"%{text}%"
    full_name = func.upper(AnagraficaPerson.cognome + " " + AnagraficaPerson.nome)
    found = _people(db, full_name.like(term)) + _companies(
        db, func.upper(AnagraficaCompany.ragione_sociale).like(term)
    )
    return found[:SUBJECT_SEARCH_LIMIT]


def _subject_info(db: Session, subject_id: UUID) -> RegistrySubject:
    found = _people(db, AnagraficaPerson.subject_id == subject_id) + _companies(
        db, AnagraficaCompany.subject_id == subject_id
    )
    if found:
        return found[0]
    subject = db.get(AnagraficaSubject, subject_id)  # the foreign key guarantees it exists
    return RegistrySubject(
        subject_id=subject.id,
        display_name=subject.source_name_raw,
        subject_type=subject.subject_type,
    )


def _link_info(db: Session, link: RiordinoRegisteredMailLink) -> RegisteredMailLinkInfo:
    subject = _subject_info(db, link.subject_id)
    return RegisteredMailLinkInfo(
        **subject.model_dump(), link_source=link.link_source, created_at=link.created_at
    )


def _item(db, mail, link, candidates) -> RiordinoRegisteredMailItem:
    return RiordinoRegisteredMailItem(
        id=mail.id,
        sent_at=mail.sent_at,
        shipment_id=mail.source_shipment_id,
        shipment_name=mail.shipment_name,
        tracking_number=mail.tracking_number,
        status_label=mail.status_label,
        recipient_name=mail.recipient_name,
        recipient_address=mail.recipient_address,
        recipient_city=mail.recipient_city,
        recipient_tax_code=recipient_tax_code(mail),
        price_amount=float(mail.price_amount) if mail.price_amount is not None else None,
        link=_link_info(db, link) if link is not None else None,
        candidates=[] if link is not None else candidates,
    )


def _links_for(db: Session, mail_ids: list[UUID]) -> dict[UUID, RiordinoRegisteredMailLink]:
    links = db.scalars(
        select(RiordinoRegisteredMailLink).where(
            RiordinoRegisteredMailLink.registered_mail_id.in_(mail_ids)
        )
    )
    return {link.registered_mail_id: link for link in links}


def list_mails(
    db: Session,
    *,
    q: str | None = None,
    sent_on: date | None = None,
    link_status: str | None = None,
    page: int = 1,
    page_size: int = 50,
) -> tuple[list[RiordinoRegisteredMailItem], int]:
    query = _filtered(q, sent_on, link_status)
    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    mails = list(
        db.scalars(
            query.order_by(
                Mail.sent_at.desc().nullslast(), Mail.source_shipment_id, Mail.recipient_index
            )
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    )
    links = _links_for(db, [mail.id for mail in mails])
    codes = {code for mail in mails if (code := recipient_tax_code(mail))}
    candidates = subjects_by_tax_code(db, codes)
    items = [
        _item(db, mail, links.get(mail.id), candidates.get(recipient_tax_code(mail) or "", []))
        for mail in mails
    ]
    return items, total


def summary(db: Session) -> RiordinoRegisteredMailSummary:
    total = db.scalar(select(func.count()).select_from(_riordino_mails().subquery())) or 0
    linked = (
        db.scalar(select(func.count()).select_from(_filtered(None, None, "linked").subquery())) or 0
    )
    return RiordinoRegisteredMailSummary(total=total, linked=linked, unlinked=total - linked)


def _riordino_mail(db: Session, mail_id: UUID) -> Mail:
    mail = db.scalar(_riordino_mails().where(Mail.id == mail_id).with_for_update())
    if mail is None:
        raise RegisteredMailNotFound("Raccomandata del Riordino non trovata")
    return mail


def link_mail(
    db: Session, mail_id: UUID, subject_id: UUID, actor_id: int
) -> RiordinoRegisteredMailItem:
    """Caller owns authorization and transaction; an operator link replaces any previous one."""
    mail = _riordino_mail(db, mail_id)
    if db.get(AnagraficaSubject, subject_id) is None:
        raise RegisteredMailNotFound("Soggetto non trovato in anagrafica")
    link = _links_for(db, [mail.id]).get(mail.id)
    if link is None:
        link = RiordinoRegisteredMailLink(registered_mail_id=mail.id, subject_id=subject_id)
        db.add(link)
    link.subject_id = subject_id
    link.link_source = LINK_SOURCE_OPERATOR
    link.created_by = actor_id
    db.flush()
    db.refresh(link)
    return _item(db, mail, link, [])


def unlink_mail(db: Session, mail_id: UUID) -> RiordinoRegisteredMailItem:
    mail = _riordino_mail(db, mail_id)
    link = _links_for(db, [mail.id]).get(mail.id)
    if link is not None:
        db.delete(link)
        db.flush()
    code = recipient_tax_code(mail)
    candidates = subjects_by_tax_code(db, {code})[code] if code else []
    return _item(db, mail, None, candidates)


def link_by_tax_code(db: Session, *, actor_id: int, apply: bool) -> TaxCodeLinkReport:
    """Link every unlinked mail whose tax code matches exactly one registry subject."""
    mails = list(db.scalars(_filtered(None, None, "unlinked").with_for_update()))
    codes = {code for mail in mails if (code := recipient_tax_code(mail))}
    matches = subjects_by_tax_code(db, codes)
    counts = {"linked": 0, "ambiguous": 0, "not_found": 0, "without_tax_code": 0}
    for mail in mails:
        outcome = _tax_code_outcome(matches, recipient_tax_code(mail))
        counts[outcome] += 1
        if outcome == "linked" and apply:
            subject = matches[recipient_tax_code(mail)][0]
            db.add(
                RiordinoRegisteredMailLink(
                    registered_mail_id=mail.id,
                    subject_id=subject.subject_id,
                    link_source=LINK_SOURCE_TAX_CODE,
                    created_by=actor_id,
                )
            )
    db.flush()
    return TaxCodeLinkReport(applied=apply, **counts)


def _tax_code_outcome(matches: dict[str, list[RegistrySubject]], code: str | None) -> str:
    if code is None:
        return "without_tax_code"
    found = matches.get(code, [])
    if len(found) == 1:
        return "linked"
    return "ambiguous" if found else "not_found"
