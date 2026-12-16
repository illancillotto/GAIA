"""Scarichi notices as a communications source: final, protocolled, frozen documents.

The notice PDF and its frozen maps and area details are read from the database
exactly as approved. The PEC address is the taxpayer's address of the latest
annuality; a different active PEC in Utenze must be decided before sending.
Additional PECs of the taxpayer (purpose "pec_additional") receive the same
message, each as its own message, and may leave even when the main PEC cannot.
A notice addressed to a holder (heir, coobligor, new holder) is sent to the
holder's PEC in Utenze; the additional PECs of the taxpayer still receive it.
A recipient copy of a final notice goes to its recipient's PEC in Utenze, under its
own reservation; it carries no additional PEC. The original replaced by its copies
no longer leaves.
"""

import re

from sqlalchemy import select

from app.modules.ruolo.notice_register_models import NoticeDocument
from app.modules.ruolo.scarichi import extra_pecs
from app.modules.ruolo.scarichi.attachments import frozen
from app.modules.ruolo.scarichi.models import (
    ScarichiNotice,
    ScarichiNoticePosition,
    ScarichiPayer,
)
from app.modules.ruolo.scarichi.register import SOURCE_SYSTEM
from app.modules.ruolo.services.poste_dispatch_scarichi import require_original_removed
from app.modules.ruolo.services.poste_dispatch_state import DispatchConflict
from app.modules.utenze.services.electronic_contacts import contact_values

from .notice_attachment_name import component
from .policy import Conflict, Missing, digest, pdf_page_count, sha256

MODULE = "scarichi"
ADDITIONAL = "pec_additional"
# Maps up to A2 can weigh about 45 MB: one file may use the whole message budget.
FILE_MAX_BYTES = 100 * 1024 * 1024


def notice(db, identity):
    value = db.scalar(
        select(ScarichiNotice)
        .where(ScarichiNotice.id == identity)
        .execution_options(populate_existing=True)
    )
    if value is None:
        raise Missing("Avviso scarichi non trovato")
    return value


def lock(db, identity):
    db.scalar(
        select(ScarichiNotice.id).where(ScarichiNotice.id == identity).with_for_update(read=True)
    )


def positions(db, value):
    query = select(ScarichiNoticePosition).where(ScarichiNoticePosition.notice_id == value.id)
    return list(db.scalars(query.order_by(ScarichiNoticePosition.year)))


def _same(left, right):
    return (left or "").strip().lower() == (right or "").strip().lower()


def contacts(db, value):
    """The contacts the channels use: the holder's, or the taxpayer's for its own notice."""
    found = _holder_contacts if value.recipient_subject_id else _taxpayer_contacts
    return found(db, value)


def _holder_contacts(db, value):
    """A notice addressed to a holder goes to the holder's Utenze PEC only."""
    utenze = contact_values(db, value.recipient_subject_id)
    pec = (utenze["pec"] or "").strip().lower()
    return {"pec": pec, "utenze_pec": utenze["pec"], "utenze_email": utenze["email"]}


def _taxpayer_contacts(db, value):
    """PEC of the latest annuality and the active Utenze contacts of the same payer."""
    rows = positions(db, value)
    payer = db.get(ScarichiPayer, (rows[-1].year, value.tax_code)) if rows else None
    utenze = contact_values(db, payer.subject_id) if payer and payer.subject_id else {}
    return {
        "pec": (payer.pec or "").strip().lower() if payer else "",
        "utenze_pec": utenze.get("pec"),
        "utenze_email": utenze.get("email"),
    }


def recipient_pec(found):
    if not found["pec"]:
        raise Conflict("Contribuente senza PEC: usare la raccomandata")
    if found["utenze_pec"] and not _same(found["pec"], found["utenze_pec"]):
        raise Conflict("PEC da decidere: Excel e Utenze indicano indirizzi diversi")
    return found["pec"]


def default_recipient(db, value, channel):
    found = contacts(db, value)
    if channel == "pec":
        return recipient_pec(found)
    if not found["utenze_email"]:
        raise Conflict("Nessuna email in Utenze: indicare il destinatario")
    return found["utenze_email"]


def _sendable(db, value):
    """A final notice still in force: not replaced by its recipient copies and, for a
    copy, with no letter of the original still waiting on Posta Online."""
    if value.status == "cancelled":
        raise Conflict("Avviso annullato")
    if value.status != "final":
        raise Conflict("Avviso non definitivo")
    if value.replaced_at is not None:
        raise Conflict("Avviso sostituito dalle copie per destinatario: inviare le copie")
    try:
        require_original_removed(db, value)
    except DispatchConflict as exc:
        raise Conflict(str(exc)) from exc


def _document(db, value):
    _sendable(db, value)
    if not value.protocol_reference or value.register_document_id is None:
        raise Conflict("Avviso senza protocollo: registrare prima il protocollo")
    document = db.scalar(
        select(NoticeDocument)
        .where(NoticeDocument.id == value.register_document_id)
        .execution_options(populate_existing=True)
    )
    if (
        document is None
        or document.reconciled_into_id
        or document.source_system != SOURCE_SYSTEM
        or document.source_key != str(value.id)
        or document.document_number != value.notice_number
    ):
        raise Conflict("Registro avvisi non coerente con l'avviso")
    return document


def _content(value):
    content = value.pdf or b""
    if sha256(content) != value.sha256:
        raise Conflict("PDF dell'avviso alterato")
    return content


def frozen_files(db, value):
    rows = frozen(db, value.id)
    for row in rows:
        if sha256(row.content) != row.sha256 or len(row.content) != row.size:
            raise Conflict(f"Allegato {row.filename} alterato")
    return rows


def inspect(db, identity, channel):
    value = notice(db, identity)
    document = _document(db, value)
    content = _content(value)
    found = contacts(db, value)
    if channel == "pec":
        recipient_pec(found)
    fingerprint = digest(
        {
            "notice": [value.id, value.status, value.notice_number, value.protocol_reference],
            "document": [document.id, document.version, document.document_number],
            "positions": [(row.year, row.amount, row.run_id) for row in positions(db, value)],
            "attachments": [(row.id, row.sha256) for row in frozen_files(db, value)],
            "contacts": found,
            "pdf": sha256(content),
        }
    )
    return value, document, content, fingerprint


def inspect_message(db, message):
    """The main PEC must be decided, except for a PEC to an additional address."""
    channel = None if message.purpose == ADDITIONAL else message.channel
    return inspect(db, message.source_entity_id, channel)


def check_additional(db, value, recipient):
    """Still active, and not the main PEC: a revoked address stops a message not yet sent.

    The additional PECs stay with the original notice: a recipient copy has none.
    """
    if value.copy_of_id is not None:
        raise Conflict("Le PEC aggiuntive restano sull'avviso originale, non sulle copie")
    address = recipient.strip().lower()
    if address not in extra_pecs.addresses(db, value.tax_code):
        raise Conflict("PEC aggiuntiva ritirata o non registrata per il contribuente")
    found = contacts(db, value)
    if address in {found["pec"], (found["utenze_pec"] or "").strip().lower()}:
        raise Conflict("L'indirizzo è ora la PEC principale: usare la PEC dell'avviso")


def check_recipient(db, value, message):
    if message.channel == "pec" and not _same(
        message.recipient, recipient_pec(contacts(db, value))
    ):
        raise Conflict("Usa la PEC del contribuente decisa per l'avviso scarichi")


def check_delivery(db, value, message):
    """A revoked additional PEC, or a changed main PEC, stops a message not yet sent."""
    if message.purpose == ADDITIONAL:
        return check_additional(db, value, message.recipient)
    return check_recipient(db, value, message)


def delivery_key(db, message):
    """The notice number for the main PEC; one key per address for the additional ones;
    one key per recipient for a recipient copy, beside the original's."""
    copy = notice(db, message.source_entity_id)
    if copy.copy_of_id is not None:
        identity = str(copy.recipient_subject_id).encode()
        return f"{message.notice_number} E{sha256(identity)[:12]}"
    if message.purpose != ADDITIONAL:
        return message.notice_number
    address = message.recipient.strip().lower().encode()
    return f"{message.notice_number} P{sha256(address)[:12]}"


def check_parts(db, value, parts):
    """The frozen files must still travel, in their order, after the notice."""
    expected = [row.sha256 for row in frozen(db, value.id)]
    if [part.sha256 for part in parts[1 : len(expected) + 1]] != expected:
        raise Conflict("Allegati congelati dell'avviso mancanti o in ordine diverso")


def _filename(position, name):
    stem = component(re.sub(r"\.pdf$", "", name, flags=re.IGNORECASE))[:140] or "allegato"
    return f"{position:02d}_{stem}.pdf"


def attachments(db, value):
    """Frozen maps and details as (filename, content, pages), in the frozen order."""
    return [
        (
            _filename(position, row.filename),
            row.content,
            pdf_page_count(row.content, FILE_MAX_BYTES, strict=False),
        )
        for position, row in enumerate(frozen_files(db, value), start=1)
    ]


def primary_filename(value):
    return f"avviso_scarichi_{value.notice_number}.pdf"


def _amount(value):
    text = f"{value.total:,.2f}"
    return text.replace(",", "_").replace(".", ",").replace("_", ".")


def _names(value):
    """{nome} is the taxpayer; {destinatario} and {qualifica} the holder, if any."""
    return {
        "nome": value.name,
        "codice_fiscale": value.tax_code,
        "destinatario": value.recipient_name or value.name,
        "qualifica": value.qualification or "",
    }


def template_variables(db, value):
    years = [str(row.year) for row in positions(db, value)]
    return {
        **_names(value),
        "numero_avviso": value.notice_number or "",
        "anni": ", ".join(years),
        "totale": _amount(value),
        "protocollo": value.protocol_reference or "",
    }
