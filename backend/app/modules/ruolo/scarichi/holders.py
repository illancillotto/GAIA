"""The holder of a taxpayer's notices: an heir, a coobligor or a new holder from Utenze.

Decided by the office on 2026-12-14, as the «pagatore diverso» of the ruolo notices
combined with the qualifications of the recipient copies. A draft drawn while a holder
is active is addressed to the holder: name, qualification line, postal address and PEC
of the holder, with the taxpayer named as «Intestatario». The debt stays the
taxpayer's. The final notice keeps the recipient it was finalized with.
"""

import re

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.catasto_phase1 import CatComune
from app.modules.ruolo.notice_qualification import recipient_qualification
from app.modules.ruolo.scarichi.common import Conflict, fields
from app.modules.ruolo.scarichi.models import ScarichiHolder
from app.modules.ruolo.services import poste_dispatch_recipient as postal
from app.modules.ruolo.services.payer_assignments import load_payer
from app.modules.utenze.services.electronic_contacts import contact_values

FIELDS = (
    "id", "tax_code", "subject_id", "role", "reason", "state", "actor_id", "created_at",
    "revoked_by", "revoked_at", "revoke_reason",
)  # fmt: skip
# A deceased taxpayer is listed as «NAME eredi»: an heir is the heir of NAME.
_HEIRS = re.compile(r"[\s,\-\u2013(]+eredi\)?\s*$", re.IGNORECASE)
# The recipient columns of a notice, empty when it is addressed to the taxpayer.
SNAPSHOT = (
    "recipient_subject_id", "recipient_role", "recipient_name", "recipient_tax_code",
    "qualification", "recipient",
)  # fmt: skip


def active(db: Session, tax_code: str) -> ScarichiHolder | None:
    query = select(ScarichiHolder).where(
        ScarichiHolder.tax_code == tax_code.upper(), ScarichiHolder.state == "active"
    )
    return db.scalar(query)


def province_of(db: Session, city: str | None) -> str | None:
    """Province of a town, only when the comuni table gives a single answer."""
    if not city:
        return None
    town = func.upper(CatComune.nome_comune) == city.strip().upper()
    query = select(CatComune.sigla_provincia).where(town, CatComune.sigla_provincia.is_not(None))
    found = set(db.scalars(query))
    return found.pop() if len(found) == 1 else None


def _payer(db: Session, subject_id):
    payer = load_payer(db, subject_id)
    if payer is None:
        raise Conflict("Destinatario non più presente in Utenze: ritirare l'intestazione")
    return payer


def qualification(role: str, owner: str) -> str:
    """«in qualità di erede di ORRU' EGISTO», not «… di ORRU' EGISTO eredi»."""
    if role == "heir":
        owner = _HEIRS.sub("", owner) or owner
    return recipient_qualification(role, owner)


def letter(db: Session, payer, qualification: str) -> dict[str, str]:
    """Poste fields of the holder; a missing province comes from the town when unique."""
    recipient = postal.qualified_recipient(payer, qualification)
    if not recipient["province"]:
        recipient["province"] = postal.clean(province_of(db, recipient["city"]))
    return recipient


def snapshot(db: Session, holder: ScarichiHolder | None, owner: str) -> dict:
    """What a notice prints for this holder; all empty without one."""
    if holder is None:
        return dict.fromkeys(SNAPSHOT)
    return addressed(db, holder.subject_id, holder.role, owner)


def addressed(db: Session, subject_id, role: str, owner: str) -> dict:
    """The recipient columns of a notice addressed to this Utenze subject, as ``role``."""
    payer = _payer(db, subject_id)
    line = qualification(role, owner)
    pec = (contact_values(db, subject_id)["pec"] or "").strip().lower()
    return {
        "recipient_subject_id": subject_id,
        "recipient_role": role,
        "recipient_name": payer.name,
        "recipient_tax_code": payer.tax_code,
        "qualification": line,
        "recipient": {**letter(db, payer, line), "pec": pec or None},
    }


def stamp(db: Session, notice) -> None:
    """Copies the active holder of the taxpayer onto a notice being drawn."""
    for name, value in snapshot(db, active(db, notice.tax_code), notice.name).items():
        setattr(notice, name, value)


def postal_line(recipient: dict) -> str:
    town = " ".join(filter(None, (recipient["cap"], recipient["city"], recipient["province"])))
    return ", ".join(filter(None, (recipient["address"], town)))


def describe(db: Session, row: ScarichiHolder, owner: str = "") -> dict:
    """The holder with the contacts the channels will use: Utenze PEC and postal address."""
    payer = _payer(db, row.subject_id)
    contacts = contact_values(db, row.subject_id)
    recipient = letter(db, payer, qualification(row.role, owner))
    problems = postal.recipient_problems(recipient, manual=True)
    return {
        **fields(row, *FIELDS),
        "name": payer.name,
        "recipient_tax_code": payer.tax_code,
        "pec": contacts["pec"],
        "email": contacts["email"],
        "address": postal_line(recipient),
        "postal_problems": problems,
        "reachable": bool(contacts["pec"]) or not problems,
    }
