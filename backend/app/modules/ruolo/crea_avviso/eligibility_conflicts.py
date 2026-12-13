"""RULE 2 of «Crea avviso»: a parcel already billed (or drafted) for the year is not available.

Matching key: comune (codice catastale or normalized name) + foglio + particella, numeric tokens
without leading zeros, subalterno NULL == ''. A ruolo row linked to the cadastral parcel
(``cat_particella_id``) always matches: this also covers the Arborea/Terralba code swap, which the
ruolo linker resolves when it links the row (``catasto_linking.resolve_cat_particella_match``).

Sub rule: a whole parcel on the ruolo blocks the whole and every sub; a sub blocks itself and the
whole parcel, other subs stay free.
"""

from collections.abc import Iterable
from dataclasses import dataclass
from uuid import UUID

from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from app.modules.ruolo.crea_avviso.models import RuoloCreatedNotice
from app.modules.ruolo.crea_avviso.schemas import ParcelConflict, ParcelOption
from app.modules.ruolo.models import RuoloAvviso, RuoloParticella, RuoloPartita
from app.modules.ruolo.services.parcel_control_identity import token
from app.modules.ruolo.services.parsing_common import (
    ORISTANO_FRAZIONE_SECTION_HINTS,
    normalize_partita_comune_nome,
    resolve_section_hint_for_ruolo_comune,
)

DRAFT_CODE = "BOZZA"
_FRAZIONE_SECTIONS = frozenset(ORISTANO_FRAZIONE_SECTION_HINTS.values())
_FRAZIONI_PARENT = "ORISTANO"
_MAX_PADDING = 6


@dataclass(frozen=True)
class Holder:
    """A parcel occurrence that can block another: a ruolo row or a line of a draft."""

    avviso_id: UUID
    codice_cnc: str
    nominativo: str | None
    codice_fiscale: str | None
    cat_particella_id: UUID | None
    comune_codice: str | None
    comune_nome: str | None
    sezione: str | None
    foglio: str | None
    particella: str | None
    subalterno: str | None
    from_draft: bool


def comune_name(value: str | None) -> str:
    return normalize_partita_comune_nome(value or "").upper()


def raw_variants(value: str) -> list[str]:
    """Stored spellings of a token, so the (anno, foglio, particella) index stays usable."""
    normalized = token(value)
    if not normalized.isdigit():
        return [normalized]
    return sorted({normalized.zfill(width) for width in range(len(normalized), _MAX_PADDING)})


def sub_reason(holder_sub: str | None, parcel_sub: str | None) -> str | None:
    held, wanted = token(holder_sub), token(parcel_sub)
    if held == wanted:
        return "same"
    if not held:
        return "whole_blocks_sub"
    if not wanted:
        return "sub_blocks_whole"
    return None


def _code(value: str | None) -> str:
    return (value or "").strip().upper()


def _same_comune(holder: Holder, parcel: ParcelOption) -> bool:
    code = _code(holder.comune_codice)
    if code and code == _code(parcel.codice_catastale):
        return True
    name = comune_name(holder.comune_nome)
    return bool(name) and name == comune_name(parcel.comune_nome)


def _same_section(holder: Holder, parcel: ParcelOption) -> bool:
    wanted = token(parcel.sezione_catastale)
    if holder.from_draft:
        return token(holder.sezione) == wanted
    hint = resolve_section_hint_for_ruolo_comune(holder.comune_nome)
    if hint:
        return wanted in ("", hint)
    return not (
        comune_name(parcel.comune_nome) == _FRAZIONI_PARENT and wanted in _FRAZIONE_SECTIONS
    )


def _same_place(holder: Holder, parcel: ParcelOption) -> bool:
    return (
        token(holder.foglio) == token(parcel.foglio)
        and token(holder.particella) == token(parcel.particella)
        and _same_comune(holder, parcel)
        and _same_section(holder, parcel)
    )


def reason_for(holder: Holder, parcel: ParcelOption) -> str | None:
    if (
        holder.cat_particella_id is not None
        and holder.cat_particella_id == parcel.cat_particella_id
    ):
        return "same"
    if not _same_place(holder, parcel):
        return None
    return sub_reason(holder.subalterno, parcel.subalterno)


def _conflict(holder: Holder, parcel: ParcelOption, reason: str) -> ParcelConflict:
    return ParcelConflict(
        avviso_id=holder.avviso_id,
        codice_cnc=holder.codice_cnc,
        nominativo=holder.nominativo,
        codice_fiscale=holder.codice_fiscale,
        foglio=holder.foglio or parcel.foglio,
        particella=holder.particella or parcel.particella,
        subalterno=holder.subalterno if holder.foglio else parcel.subalterno,
        reason=reason,
    )


def conflicts_for(parcel: ParcelOption, holders: Iterable[Holder]) -> list[ParcelConflict]:
    result = []
    for holder in holders:
        reason = reason_for(holder, parcel)
        if reason is not None:
            result.append(_conflict(holder, parcel, reason))
    return result


def ruolo_holders(db: Session, anno: int, parcels: list[ParcelOption]) -> list[Holder]:
    """One query: ruolo rows of the year linked to the parcels or sharing foglio and particella."""
    if not parcels:
        return []
    fogli = sorted({raw for parcel in parcels for raw in raw_variants(parcel.foglio)})
    numbers = sorted({raw for parcel in parcels for raw in raw_variants(parcel.particella)})
    ids = [parcel.cat_particella_id for parcel in parcels]
    rows = db.execute(
        select(RuoloParticella, RuoloPartita.comune_nome, RuoloPartita.comune_codice, RuoloAvviso)
        .join(RuoloPartita, RuoloPartita.id == RuoloParticella.partita_id)
        .join(RuoloAvviso, RuoloAvviso.id == RuoloPartita.avviso_id)
        .where(
            RuoloParticella.anno_tributario == anno,
            or_(
                RuoloParticella.cat_particella_id.in_(ids),
                and_(RuoloParticella.foglio.in_(fogli), RuoloParticella.particella.in_(numbers)),
            ),
        )
    ).all()
    return [_ruolo_holder(*row) for row in rows]


def _ruolo_holder(row: RuoloParticella, comune_nome, comune_codice, avviso: RuoloAvviso) -> Holder:
    return Holder(
        avviso_id=avviso.id,
        codice_cnc=avviso.codice_cnc,
        nominativo=avviso.nominativo_raw,
        codice_fiscale=avviso.codice_fiscale_raw,
        cat_particella_id=row.cat_particella_id,
        comune_codice=comune_codice,
        comune_nome=comune_nome,
        sezione=None,
        foglio=row.foglio,
        particella=row.particella,
        subalterno=row.subalterno,
        from_draft=False,
    )


def draft_holders(db: Session, anno: int, exclude_draft_id: UUID | None) -> list[Holder]:
    """One query: lines of the other open drafts of the year.

    A draft has no avviso yet: its holder uses the draft id as ``avviso_id`` and ``BOZZA`` as
    ``codice_cnc``; the name comes from ``calculation_json["subject"]["display_name"]``.
    Confirmed drafts are already in the ruolo tables and are matched there.
    """
    query = select(RuoloCreatedNotice).where(
        RuoloCreatedNotice.anno_tributario == anno, RuoloCreatedNotice.status == "draft"
    )
    if exclude_draft_id is not None:
        query = query.where(RuoloCreatedNotice.id != exclude_draft_id)
    return [holder for draft in db.scalars(query) for holder in _draft_lines(draft)]


def _calculated_lines(draft: RuoloCreatedNotice) -> list[dict]:
    partite = (draft.calculation_json or {}).get("partite") or []
    return [line for partita in partite for line in partita.get("lines") or []]


def _input_only_lines(draft: RuoloCreatedNotice, calculated: list[dict]) -> list[dict]:
    known = {str(line.get("cat_particella_id")) for line in calculated}
    lines = (draft.input_json or {}).get("lines") or []
    return [line for line in lines if str(line.get("cat_particella_id")) not in known]


def _draft_lines(draft: RuoloCreatedNotice) -> list[Holder]:
    subject = (draft.calculation_json or {}).get("subject") or {}
    calculated = _calculated_lines(draft)
    lines = calculated + _input_only_lines(draft, calculated)
    return [_draft_holder(draft, subject.get("display_name"), line) for line in lines]


def _draft_holder(draft: RuoloCreatedNotice, nominativo: str | None, line: dict) -> Holder:
    parcel_id = line.get("cat_particella_id")
    return Holder(
        avviso_id=draft.id,
        codice_cnc=DRAFT_CODE,
        nominativo=nominativo,
        codice_fiscale=draft.codice_fiscale,
        cat_particella_id=UUID(str(parcel_id)) if parcel_id else None,
        comune_codice=line.get("codice_catastale"),
        comune_nome=line.get("comune_nome"),
        sezione=line.get("sezione_catastale"),
        foglio=line.get("foglio"),
        particella=line.get("particella"),
        subalterno=line.get("subalterno"),
        from_draft=True,
    )
