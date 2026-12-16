"""Display names for register documents. Read-only: a name is never evidence of a link."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.ruolo.models import RuoloAvviso, RuoloTributiRegisteredMail
from app.modules.ruolo.notice_register_api_schemas import DocumentSummary
from app.modules.ruolo.notice_register_models import NoticeAttempt, NoticePosition, active_attempt
from app.modules.utenze.models import AnagraficaCompany, AnagraficaPerson


def _names_by_document(db: Session, documents: list[DocumentSummary]) -> tuple[dict, dict]:
    """Holder of the linked notices and recipient of the mail; the latest one wins."""
    ids = [document.id for document in documents]
    mail = RuoloTributiRegisteredMail
    holders = (
        select(NoticePosition.document_id, RuoloAvviso.nominativo_raw)
        .join(RuoloAvviso, RuoloAvviso.id == NoticePosition.avviso_id)
        .where(NoticePosition.document_id.in_(ids), RuoloAvviso.nominativo_raw != "")
        .order_by(NoticePosition.tax_year, NoticePosition.id)
    )
    recipients = (
        select(NoticeAttempt.document_id, mail.recipient_name)
        .join(mail, mail.id == NoticeAttempt.registered_mail_id)
        .where(NoticeAttempt.document_id.in_(ids), active_attempt(), mail.recipient_name != "")
        .order_by(NoticeAttempt.sent_at, NoticeAttempt.id)
    )
    return dict(db.execute(holders).tuples().all()), dict(db.execute(recipients).tuples().all())


def _names_by_tax_code(db: Session, tax_codes: set[str]) -> dict[str, str]:
    """Later queries override earlier ones: the Utenze registry beats the Ruolo text."""
    avviso, company, person = RuoloAvviso, AnagraficaCompany, AnagraficaPerson
    names: dict[str, str] = {}
    for query in (
        select(avviso.codice_fiscale_raw, avviso.nominativo_raw)
        .where(avviso.codice_fiscale_raw.in_(tax_codes), avviso.nominativo_raw != "")
        .order_by(avviso.anno_tributario, avviso.id),
        select(company.codice_fiscale, company.ragione_sociale).where(
            company.codice_fiscale.in_(tax_codes)
        ),
        select(company.partita_iva, company.ragione_sociale).where(
            company.partita_iva.in_(tax_codes)
        ),
        select(person.codice_fiscale, person.cognome + " " + person.nome).where(
            person.codice_fiscale.in_(tax_codes)
        ),
    ):
        names.update(db.execute(query).tuples().all())
    return names


def document_names(db: Session, documents: list[DocumentSummary]) -> dict:
    holders, recipients = _names_by_document(db, documents)
    keys = {document.id: (document.tax_code or "").strip().upper() for document in documents}
    registry = _names_by_tax_code(db, set(keys.values()) - {""})
    return {
        key: holders.get(key) or registry.get(tax_code) or recipients.get(key)
        for key, tax_code in keys.items()
    }
