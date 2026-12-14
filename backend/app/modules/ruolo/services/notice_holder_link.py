"""Link to an anagrafica the positions of a notice whose tax code cannot identify the holder.

The ruolo links its avvisi to Utenze by codice fiscale; with an invalid code ("M", "C", ...)
the avviso stays without holder and the cumulative refuses it. The operator chooses the
subject here: only positions still without holder and without a valid code are linked.
"""

from uuid import UUID

from sqlalchemy import select

from app.modules.ruolo.models import RuoloAvviso
from app.modules.ruolo.models import RuoloTributiReminderBatchItem as Item
from app.modules.ruolo.services import notice_cumulative_sources as sources
from app.modules.ruolo.services.notice_recipient_identity import valid_tax_code
from app.modules.ruolo.services.poste_dispatch_state import DispatchConflict, DispatchNotFound
from app.modules.utenze.models import AnagraficaSubject
from app.modules.utenze.routes.support import _create_subject_audit

ACTION = "ruolo_avviso_collegato"


def _positions(db, identity: UUID) -> list[RuoloAvviso]:
    item = db.get(Item, identity)
    if item is not None:
        if item.status != "generated" or not (item.payload_json or {}).get("notice_number"):
            raise DispatchConflict("Seleziona un avviso originale ancora disponibile")
        return sources._positions(db, item)
    avviso = db.scalar(select(RuoloAvviso).where(RuoloAvviso.id == identity).with_for_update())
    if avviso is None:
        raise DispatchNotFound("Avviso non trovato")
    return [avviso]


def link(db, identity: UUID, subject_id: UUID, *, actor_id: int) -> dict:
    """Set the holder of the unlinked positions; flushes, caller commits."""
    subject = db.get(AnagraficaSubject, subject_id)
    if subject is None:
        raise DispatchNotFound("Anagrafica non trovata")
    positions = _positions(db, identity)
    if not positions:
        raise DispatchConflict("L'avviso non ha posizioni nel Registro")
    others = {p.subject_id for p in positions if p.subject_id not in (None, subject_id)}
    if others:
        raise DispatchConflict("Le posizioni sono già collegate a un'altra anagrafica")
    unlinked = [p for p in positions if p.subject_id is None]
    if not unlinked:
        raise DispatchConflict("L'avviso è già collegato a questa anagrafica")
    if any(valid_tax_code(p.codice_fiscale_raw) for p in unlinked):
        raise DispatchConflict(
            "Il codice fiscale dell'avviso è valido: va collegato dall'anagrafica con quel codice"
        )
    for position in unlinked:
        position.subject_id = subject_id
    _create_subject_audit(
        db,
        subject_id,
        actor_id,
        ACTION,
        {
            "origin": "ruolo_modifica_avviso",
            "identity": str(identity),
            "avvisi": [
                {"id": str(p.id), "codice_fiscale_raw": p.codice_fiscale_raw, "before": None}
                for p in unlinked
            ],
        },
    )
    db.flush()
    return {"subject_id": str(subject_id), "linked": [str(p.id) for p in unlinked]}
