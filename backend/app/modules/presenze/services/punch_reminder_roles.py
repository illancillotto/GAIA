"""Ruolo del destinatario e chiusura degli avvisi WhatsApp.

Il ruolo viene dalla qualifica in Organigramma (``org_assignment.position_code``).
I capi operai vi risultano come ``capo_reparto``. Senza qualifica decide il
contratto INAZ; se manca anche quello vale il testo dell'operaio.
"""

from __future__ import annotations

from collections.abc import Iterable
from datetime import UTC, datetime

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.modules.organigramma.models.org_assignment import OrgAssignment
from app.modules.presenze.models import PresenzeCollaborator
from app.modules.presenze.services.contract_profile import (
    PRESENZE_CONTRACT_KIND_IMPIEGATO,
    normalize_contract_kind,
)

ROLE_WORKER = "operaio"
ROLE_FOREMAN = "capo_operai"
ROLE_EMPLOYEE = "impiegato"
ROLE_SECTOR_HEAD = "capo_settore"
ROLE_EXECUTIVE = "dirigente"

_ROLE_BY_POSITION = {
    "dirigente": ROLE_EXECUTIVE,
    "capo_settore": ROLE_SECTOR_HEAD,
    "capo_operai": ROLE_FOREMAN,
    "capo_reparto": ROLE_FOREMAN,
}
_POSITION_RANK = {code: rank for rank, code in enumerate(_ROLE_BY_POSITION)}

_CONTACT_BY_ROLE = {
    ROLE_WORKER: "rivolgiti al tuo capo operaio",
    ROLE_FOREMAN: "rivolgiti al tuo caposettore",
    ROLE_EMPLOYEE: "rivolgiti al tuo caposettore",
    ROLE_SECTOR_HEAD: "contatta l'ufficio del personale",
    ROLE_EXECUTIVE: "contatta l'ufficio del personale",
}


def recipient_role(position_code: str | None, contract_kind: str | None) -> str:
    role = _ROLE_BY_POSITION.get(position_code or "")
    if role:
        return role
    is_employee = normalize_contract_kind(contract_kind) == PRESENZE_CONTRACT_KIND_IMPIEGATO
    return ROLE_EMPLOYEE if is_employee else ROLE_WORKER


def load_position_codes(db: Session, user_ids: Iterable[int]) -> dict[int, str]:
    """Qualifica in vigore per utente; con più incarichi vale la più alta."""
    now = datetime.now(UTC)
    rows = db.execute(
        select(OrgAssignment.user_id, OrgAssignment.position_code).where(
            OrgAssignment.user_id.in_(list(user_ids)),
            OrgAssignment.structure_kind == "organigramma",
            OrgAssignment.active.is_(True),
            OrgAssignment.position_code.in_(_ROLE_BY_POSITION),
            or_(OrgAssignment.valid_from.is_(None), OrgAssignment.valid_from <= now),
            or_(OrgAssignment.valid_to.is_(None), OrgAssignment.valid_to >= now),
        )
    ).all()
    ordered = sorted(rows, key=lambda row: _POSITION_RANK[row.position_code], reverse=True)
    return {row.user_id: row.position_code for row in ordered}


def load_recipient_roles(db: Session, user_ids: Iterable[int]) -> dict[int, str]:
    ids = list(user_ids)
    positions = load_position_codes(db, ids)
    rows = db.execute(
        select(PresenzeCollaborator.application_user_id, PresenzeCollaborator.contract_kind).where(
            PresenzeCollaborator.application_user_id.in_(ids),
            PresenzeCollaborator.is_active.is_(True),
        )
    ).all()
    contracts = {user_id: contract_kind for user_id, contract_kind in rows}
    return {
        user_id: recipient_role(positions.get(user_id), contracts.get(user_id)) for user_id in ids
    }


def reminder_instruction(role: str) -> str:
    """Ultima indicazione del promemoria automatico."""
    contact = _CONTACT_BY_ROLE[role]
    if role == ROLE_WORKER:
        return f"{contact.capitalize()} per regolarizzarla."
    return f"Inserisci la richiesta di correzione su INAZ. Se non riesci, {contact}."


def fallback_contact(role: str) -> str:
    """A chi rivolgersi nell'avviso manuale se la correzione su INAZ non riesce."""
    return f"Se non riesci, {_CONTACT_BY_ROLE[role]}."
