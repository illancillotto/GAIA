"""The common PEC message: written once by the office, filled in for every notice.

It is a versioned template of the communications module. Saving it is the office's
approval: the new version replaces the previous one and the drafts already written
keep their own text. Operators write {nome}, as in the texts of the notice; {destinatario}
greets the holder of a notice addressed to an heir, coobligor or new holder.
"""

import re

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.communications import registry, scarichi_source
from app.modules.communications.models import CommunicationTemplate
from app.modules.communications.schemas import TemplateInput
from app.modules.ruolo.scarichi import schemas
from app.modules.ruolo.scarichi.common import Conflict

CODE = "scarichi_avviso_pec"
PROPOSED = {
    "subject": "Avviso di pagamento n. {numero_avviso} - contributi di scarico {anni}",
    "body": (
        "Spett.le {destinatario},\n\n"
        "si trasmette in allegato l'avviso n. {numero_avviso} (prot. {protocollo}), relativo ai "
        "contributi di scarico per {anni}, per un totale di euro {totale}.\n\n"
        "La planimetria e il dettaglio delle aree sono nell'archivio ZIP allegato. Le modalità "
        "di pagamento sono indicate nell'avviso.\n\n"
        "Distinti saluti\n"
        "Consorzio di Bonifica dell'Oristanese"
    ),
}


def _current(db: Session) -> CommunicationTemplate | None:
    query = select(CommunicationTemplate).where(
        CommunicationTemplate.code == CODE,
        CommunicationTemplate.module == scarichi_source.MODULE,
        CommunicationTemplate.status == "approved",
    )
    return db.scalar(query.order_by(CommunicationTemplate.version.desc()).limit(1))


def describe(db: Session) -> dict:
    """The saved message, or the proposed one that nobody has approved yet."""
    value = _current(db)
    if value is None:
        return {**PROPOSED, "saved": False}
    written = {name: re.sub(r"\{\{(\w+)\}\}", r"{\1}", getattr(value, name)) for name in PROPOSED}
    return {**written, "saved": True}


def save(db: Session, body: schemas.PecMessage, actor_id: int) -> dict:
    previous = _current(db)
    template = TemplateInput(
        code=CODE,
        name="Avviso scarichi: messaggio PEC",
        channel="pec",
        module=scarichi_source.MODULE,
        **{name: re.sub(r"\{(\w+)\}", r"{{\1}}", getattr(body, name)) for name in PROPOSED},
    )
    value = registry.create_template(db, template, actor_id)
    registry.approve_template(db, value.id, actor_id)
    if previous is not None:
        registry.delete_template(db, previous.id, actor_id)
    db.flush()
    return describe(db)


def template_id(db: Session, body: schemas.PecInput):
    """The common message, unless the request names a template or brings its own text."""
    if body.template_id or (body.subject and body.body):
        return body.template_id
    if body.channel == "email":
        raise Conflict("L'email di cortesia non ha un messaggio comune: indicare oggetto e testo")
    value = _current(db)
    if value is None:
        raise Conflict(
            "Manca il messaggio PEC: va salvato in Scarichi, «Strumenti», «Messaggio PEC»"
        )
    return value.id
