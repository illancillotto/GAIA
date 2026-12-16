"""What an operator should look at before confirming or sending a notice.

Read only. The rules follow those of the sending channels: the PEC is the one of the
latest annuality, the postal address is the one printed on the notice. A notice
addressed to a holder is sent to the holder: Utenze PEC and printed address. An
original replaced by its recipient copies no longer leaves: only the copies are checked.
"""

import re
from collections.abc import Iterator

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.modules.ruolo.scarichi import attachments, document
from app.modules.ruolo.scarichi.models import (
    ScarichiNotice,
    ScarichiNoticePosition,
    ScarichiPayer,
    ScarichiRun,
    ScarichiYear,
)
from app.modules.ruolo.services import poste_dispatch_scarichi
from app.modules.ruolo.services.poste_dispatch_recipient import clean
from app.modules.utenze.contact_models import AnagraficaElectronicContact as Contact
from app.modules.utenze.models import AnagraficaPerson
from app.modules.utenze.services.electronic_contacts import contact_values

HIGH, MEDIUM, INFO = "high", "medium", "info"
PLACEHOLDER = re.compile(r"\[[^\[\]]+\]")
INSOLVENCY = re.compile(r"LIQUIDAZIONE|FALLIMENTO|FALLITA|CONCORDATO|CESSATA", re.IGNORECASE)
POSTAL = {"address": "via", "cap": "CAP", "city": "città", "province": "provincia"}
ENCLOSED = {"map": "planimetria", "detail": "dettaglio delle aree"}
Check = dict[str, str]


def _check(code: str, level: str, label: str, message: str) -> Check:
    return {"code": code, "level": level, "label": label, "message": message}


def _line(values: dict) -> str | None:
    """A postal address on one line, None when nothing is known."""
    town = " ".join(filter(None, (values["cap"], values["city"], values["province"])))
    return ", ".join(filter(None, (values["address"], town))) or None


def _year(db: Session, row: ScarichiNoticePosition, payer: ScarichiPayer) -> Iterator[Check]:
    if payer.hold_reason:
        yield _check("hold", HIGH, "Sospeso", f"{row.year}: {payer.hold_reason}")
    if payer.requested_amount is not None or payer.requested_reference:
        reference = payer.requested_reference or "riferimento non indicato"
        yield _check("requested", HIGH, "Già richiesto", f"{row.year}: {reference}")
    if db.get(ScarichiRun, row.run_id).status != "approved":
        message = f"{row.year}: il riparto è cambiato, annullare e rigenerare l'avviso"
        yield _check("outdated", HIGH, "Riparto superato", message)


def _text(year: ScarichiYear, category: str | None) -> Iterator[Check]:
    if category is None:
        message = "Va scelto se è Comune, altro ente o privato: decide il testo dell'avviso"
        yield _check("category", HIGH, "Da classificare", message)
        return
    notice_text = getattr(year, document.NOTICE_TEXTS[category])
    if not notice_text or not year.payment_text:
        yield _check("text", HIGH, "Testo mancante", f"{year.year}: testo o pagamento da scrivere")
    elif found := PLACEHOLDER.findall(notice_text + year.payment_text):
        message = f"Nel testo c'è una parte da completare: {found[0]}"
        yield _check("text", HIGH, "Testo da completare", message)


def _pec(db: Session, payer: ScarichiPayer, utenze: str | None) -> Iterator[Check]:
    own = (payer.pec or "").strip().lower()
    active = select(func.count(Contact.id)).where(
        Contact.subject_id == payer.subject_id, Contact.channel == "pec", Contact.state == "active"
    )
    if payer.subject_id is None:
        message = "Non è collegato a un'anagrafica di Utenze: la PEC non è confrontabile"
        yield _check("unlinked", MEDIUM, "Senza anagrafica", message)
    elif db.scalar(active) > 1:
        message = "In Utenze ci sono più PEC attive: verificare quale è giusta"
        yield _check("pec_many", MEDIUM, "Più PEC in Utenze", message)
    if own and utenze and own != utenze.strip().lower():
        message = f"Excel: {own}. Utenze: {utenze}. Va scelta quale usare, altrimenti non parte"
        yield _check("pec_different", HIGH, "PEC diverse", message)
    elif not own and utenze:
        message = f"La PEC {utenze} è solo in Utenze: va confermata per poterla usare"
        yield _check("pec_unconfirmed", MEDIUM, "PEC da confermare", message)
    elif not own:
        message = "Nessuna PEC: l'avviso va spedito con raccomandata"
        yield _check("pec_missing", MEDIUM, "Senza PEC", message)


def _postal(payer: ScarichiPayer, printed: dict) -> Iterator[Check]:
    if missing := [label for field, label in POSTAL.items() if not printed[field]]:
        message = f"Nell'indirizzo manca: {', '.join(missing)}. Serve per la raccomandata"
        yield _check("address", MEDIUM if payer.pec else HIGH, "Indirizzo incompleto", message)
    card = {field: getattr(payer, field) for field in POSTAL}
    if any(clean(card[field]) != printed[field] for field in ("address", "cap", "city")):
        message = f"Nella scheda è {_line(card) or 'vuoto'}: diverso da quello dell'avviso"
        yield _check("address_changed", MEDIUM, "Indirizzo cambiato", message)
    if payer.second_address:
        second = _line({field: getattr(payer, f"second_{field}") for field in POSTAL})
        yield _check("second_address", INFO, "Secondo indirizzo", f"Anche a: {second}")


def _subject(db: Session, notice: ScarichiNotice, payer: ScarichiPayer) -> Iterator[Check]:
    """A draft is addressed with «Intestazione», a final notice with «Modifica destinatario»."""
    action = "Intestazione" if notice.status == "draft" else "Modifica destinatario"
    person = db.get(AnagraficaPerson, payer.subject_id) if payer.subject_id else None
    if person and (person.data_decesso or person.capacitas_deceduto):
        message = f"In Utenze risulta deceduto: intestare l'avviso all'erede ({action})"
        yield _check("deceased", HIGH, "Deceduto", message)
    if INSOLVENCY.search(notice.name):
        message = (
            "Lo indica la denominazione: verificare a chi va notificato l'avviso "
            f"ed eventualmente intestarlo al nuovo intestatario ({action})"
        )
        yield _check("insolvency", MEDIUM, "Liquidazione o cessazione", message)


def _holder(notice: ScarichiNotice, pec: str | None) -> Iterator[Check]:
    """The channels go to the holder: its Utenze PEC, or the printed address with province."""
    name = notice.recipient_name
    yield _check("holder", INFO, "Intestato a destinatario", f"{name}, {notice.qualification}")
    missing = [label for field, label in POSTAL.items() if not notice.recipient[field]]
    if not pec and missing:
        message = f"{name}: nessuna PEC in Utenze e nell'indirizzo manca {', '.join(missing)}"
        yield _check("holder_unreachable", HIGH, "Destinatario senza recapiti", message)
    elif not pec:
        message = f"{name} non ha una PEC in Utenze: l'avviso va spedito con raccomandata"
        yield _check("pec_missing", MEDIUM, "Senza PEC", message)
    elif missing:
        message = f"Nell'indirizzo di {name} manca: {', '.join(missing)}. Serve per la raccomandata"
        yield _check("address", MEDIUM, "Indirizzo incompleto", message)


def _enclosed(files) -> Iterator[Check]:
    kinds = {row.kind for row in files}
    if missing := [label for kind, label in ENCLOSED.items() if kind not in kinds]:
        message = f"Non caricati: {', '.join(missing)}"
        yield _check("attachments", MEDIUM, "Allegati mancanti", message)


def _files(db: Session, notice: ScarichiNotice) -> list[Check]:
    """The files of a draft, or those frozen with it; nothing for a replaced original."""
    if notice.replaced_at is not None:
        return []
    draft = notice.status == "draft"
    files = attachments.active_for(db, notice.tax_code) if draft else None
    return list(_enclosed(attachments.frozen(db, notice.id) if files is None else files))


def _contacts(db: Session, notice, payer, printed, pec) -> list[Check]:
    if notice.replaced_at is not None:
        message = "Sostituito dalle copie per destinatario: partono solo le copie"
        return [_check("replaced", INFO, "Sostituito dalle copie", message)]
    if notice.recipient:
        return list(_holder(notice, pec))
    return [*_subject(db, notice, payer), *_pec(db, payer, pec), *_postal(payer, printed)]


def review(db: Session, notice: ScarichiNotice) -> dict:
    """Contacts of the payer and the points that need a person, most serious first."""
    query = select(ScarichiNoticePosition).where(ScarichiNoticePosition.notice_id == notice.id)
    positions = db.scalars(query.order_by(ScarichiNoticePosition.year)).all()
    years = [row.year for row in positions]
    payers = [db.get(ScarichiPayer, (year, notice.tax_code)) for year in years]
    payer = payers[-1]
    utenze = contact_values(db, payer.subject_id) if payer.subject_id else {}
    printed = poste_dispatch_scarichi.recipient(db, notice)
    holder = contact_values(db, notice.recipient_subject_id) if notice.recipient else {}
    holder_pec = holder.get("pec")
    draft = notice.status == "draft"
    category = payer.category if len({item.category for item in payers}) == 1 else None
    found: list[Check] = []
    if draft:
        for row, item in zip(positions, payers, strict=True):
            found += _year(db, row, item)
        found += _text(db.get(ScarichiYear, years[-1]), category)
    if notice.status != "cancelled":
        pec = holder_pec if notice.recipient else utenze.get("pec")
        found += _contacts(db, notice, payer, printed, pec)
        found += _files(db, notice)
    return {
        "category": category,
        "subject_id": str(payer.subject_id) if payer.subject_id else None,
        "pec": payer.pec,
        "utenze_pec": utenze.get("pec"),
        "utenze_email": utenze.get("email"),
        "address": _line(printed),
        "recipient_pec": holder_pec,
        "checks": sorted(found, key=lambda row: (HIGH, MEDIUM, INFO).index(row["level"])),
    }
