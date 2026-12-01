"""Names for new copies of definitive notices attached to PEC messages."""

import re
import unicodedata

from app.modules.utenze.models import AnagraficaCompany, AnagraficaPerson

from .recipient_copies import recipient_id


def _component(value: str | None) -> str:
    ascii_name = unicodedata.normalize("NFKD", value or "").encode("ascii", "ignore").decode()
    return re.sub(r"[^a-zA-Z0-9]+", "_", ascii_name).strip("_")


def _holder(db, source) -> str:
    subject_id = recipient_id(source)
    if subject_id is None:
        return _component(source.display_name)
    person = db.get(AnagraficaPerson, subject_id)
    if person is not None:
        return "_".join(filter(None, (_component(person.nome), _component(person.cognome))))
    company = db.get(AnagraficaCompany, subject_id)
    return _component(company.ragione_sociale if company else source.display_name)


def primary_filename(db, message, source) -> str:
    if message.channel != "pec":
        return f"avviso-{message.id}.pdf"
    suffix = f"_{_component(message.notice_number)}.pdf"
    holder = _holder(db, source) or "avviso"
    return holder[: 160 - len(suffix)].rstrip("_") + suffix
