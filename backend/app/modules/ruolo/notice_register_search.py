"""Text search over register documents. A match never establishes a link."""

from sqlalchemy import and_, func, or_, select, union_all

from app.modules.ruolo.models import RuoloAvviso, RuoloTributiRegisteredMail
from app.modules.ruolo.notice_register_models import NoticeAttempt, NoticeDocument, NoticePosition
from app.modules.utenze.models import AnagraficaCompany, AnagraficaPerson


def _has_words(q: str, *columns):
    """Every word must appear in the same record, in any order and column."""
    return and_(
        *(
            or_(*(column.icontains(word, autoescape=True) for column in columns))
            for word in q.split()
        )
    )


def _tax_key(column):
    return func.nullif(func.upper(func.trim(column)), "")


def _match_references(q: str):
    """Document number, tax code, annual reference or tracking code."""
    positions = select(NoticePosition.document_id).where(
        NoticePosition.source_reference.icontains(q, autoescape=True)
    )
    attempts = select(NoticeAttempt.document_id).where(
        NoticeAttempt.tracking_code.icontains(q, autoescape=True)
    )
    return or_(
        NoticeDocument.document_number.icontains(q, autoescape=True),
        NoticeDocument.tax_code.icontains(q, autoescape=True),
        NoticeDocument.id.in_(positions),
        NoticeDocument.id.in_(attempts),
    )


def _match_people(q: str):
    """Holder or recipient: name, company, tax code, VAT number, CNC or account code."""
    person, company, avviso = AnagraficaPerson, AnagraficaCompany, RuoloAvviso
    is_person = _has_words(q, person.cognome, person.nome, person.codice_fiscale)
    is_company = _has_words(q, company.ragione_sociale, company.partita_iva, company.codice_fiscale)
    subjects = union_all(
        select(person.subject_id).where(is_person),
        select(company.subject_id).where(is_company),
    )
    # Documents without linked positions are reachable only through their own tax code.
    tax_codes = union_all(
        select(_tax_key(person.codice_fiscale)).where(is_person),
        select(_tax_key(company.partita_iva)).where(is_company),
        select(_tax_key(company.codice_fiscale)).where(is_company),
        select(_tax_key(avviso.codice_fiscale_raw)).where(_has_words(q, avviso.nominativo_raw)),
    )
    linked = (
        select(NoticePosition.document_id)
        .join(avviso, avviso.id == NoticePosition.avviso_id)
        .where(
            or_(
                _has_words(
                    q,
                    avviso.nominativo_raw,
                    avviso.codice_fiscale_raw,
                    avviso.codice_cnc,
                    avviso.codice_utenza,
                ),
                avviso.subject_id.in_(subjects),
            )
        )
    )
    mail = RuoloTributiRegisteredMail
    recipients = (
        select(NoticeAttempt.document_id)
        .join(mail, mail.id == NoticeAttempt.registered_mail_id)
        .where(_has_words(q, mail.recipient_name))
    )
    return or_(
        NoticeDocument.id.in_(linked),
        NoticeDocument.id.in_(recipients),
        _tax_key(NoticeDocument.tax_code).in_(tax_codes),
    )


def search_documents(q: str, references_only: bool):
    """Poste reconciliation searches references only: a name is not evidence of a match."""
    if references_only:
        return _match_references(q)
    return or_(_match_references(q), _match_people(q))
