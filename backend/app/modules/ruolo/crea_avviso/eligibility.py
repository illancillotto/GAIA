"""The two rules of «Crea avviso»: one avviso per taxpayer and year; parcels not on another's ruolo."""

import re
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.catasto_phase1 import CatParticella, CatUtenzaIrrigua
from app.modules.catasto.services.dashboard_queries import active_capacitas_batch_id
from app.modules.ruolo.crea_avviso import districts
from app.modules.ruolo.crea_avviso import eligibility_conflicts as rule2
from app.modules.ruolo.crea_avviso.errors import NotFound
from app.modules.ruolo.crea_avviso.models import ACTIVE_STATUSES, RuoloCreatedNotice
from app.modules.ruolo.crea_avviso.schemas import (
    ParcelConflict,
    ParcelOption,
    SubjectYearCheck,
    SubjectYearIssue,
    UtenzaValues,
)
from app.modules.ruolo.models import RuoloAvviso
from app.modules.utenze.models import AnagraficaPaymentNotice

_CADASTRAL_CODE = re.compile(r"^[A-Z]\d{3}$")


def normalize_tax_code(value: str | None) -> str:
    """Same normalization as the tributi engine (``tributi_repositories._normalise_tax_code``)."""
    return "".join(ch for ch in (value or "").upper().strip() if ch.isalnum())


def _sql_tax(column):
    return func.upper(func.replace(func.trim(func.coalesce(column, "")), " ", ""))


# --- RULE 1 ------------------------------------------------------------------------------------


def _ruolo_issues(db: Session, tax: str, anno: int) -> list[SubjectYearIssue]:
    avvisi = db.scalars(
        select(RuoloAvviso)
        .where(RuoloAvviso.anno_tributario == anno, _sql_tax(RuoloAvviso.codice_fiscale_raw) == tax)
        .order_by(RuoloAvviso.codice_cnc)
    ).all()
    return [
        SubjectYearIssue(
            code="avviso_esistente",
            message=f"Per il {anno} esiste gia l'avviso {avviso.codice_cnc} per questo contribuente",
            avviso_id=avviso.id,
            codice_cnc=avviso.codice_cnc,
        )
        for avviso in avvisi
    ]


def _draft_issues(
    db: Session, tax: str, anno: int, exclude_draft_id: UUID | None
) -> list[SubjectYearIssue]:
    query = select(RuoloCreatedNotice).where(
        RuoloCreatedNotice.anno_tributario == anno,
        RuoloCreatedNotice.codice_fiscale == tax,
        RuoloCreatedNotice.status.in_(ACTIVE_STATUSES),
    )
    if exclude_draft_id is not None:
        query = query.where(RuoloCreatedNotice.id != exclude_draft_id)
    return [
        SubjectYearIssue(
            code="bozza_esistente",
            message=f"Per il {anno} esiste gia un avviso in lavorazione per questo contribuente",
            draft_id=draft.id,
            avviso_id=draft.avviso_id,
        )
        for draft in db.scalars(query)
    ]


def _incass_issues(db: Session, tax: str, anno: int) -> list[SubjectYearIssue]:
    tax_code = _sql_tax(
        func.coalesce(AnagraficaPaymentNotice.codice_fiscale, AnagraficaPaymentNotice.partita_iva)
    )
    notices = db.scalars(
        select(AnagraficaPaymentNotice.source_notice_id)
        .where(
            AnagraficaPaymentNotice.source_system == "incass",
            AnagraficaPaymentNotice.anno == str(anno),
            tax_code == tax,
        )
        .order_by(AnagraficaPaymentNotice.source_notice_id)
    ).all()
    return [
        SubjectYearIssue(
            code="avviso_incass_esistente",
            message=f"Per il {anno} inCASS ha gia l'avviso {notice} per questo contribuente",
        )
        for notice in notices
    ]


def check_subject_year(
    db: Session, codice_fiscale: str, anno: int, *, exclude_draft_id: UUID | None = None
) -> SubjectYearCheck:
    """RULE 1: one avviso per taxpayer per tax year (ruolo, open drafts and inCASS notices)."""
    tax = normalize_tax_code(codice_fiscale)
    issues = [
        *_ruolo_issues(db, tax, anno),
        *_draft_issues(db, tax, anno, exclude_draft_id),
        *_incass_issues(db, tax, anno),
    ]
    return SubjectYearCheck(
        codice_fiscale=tax, anno_tributario=anno, allowed=not issues, issues=issues
    )


# --- Parcels -----------------------------------------------------------------------------------


def _available_parcels():
    return select(CatParticella).where(
        CatParticella.is_current.is_(True), CatParticella.suppressed.is_(False)
    )


def _comune_condition(comune: str):
    value = comune.strip().upper()
    if _CADASTRAL_CODE.match(value):
        return CatParticella.codice_catastale == value
    if value.isdigit():
        return CatParticella.cod_comune_capacitas == int(value)
    escaped = value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return CatParticella.nome_comune.ilike(f"%{escaped}%", escape="\\")


def _numeric_order(column):
    return (func.length(column), column)


def _utenze(db: Session, anno: int, ids: list[UUID]) -> dict[UUID, CatUtenzaIrrigua]:
    batch_id = active_capacitas_batch_id(db, anno)
    if batch_id is None or not ids:
        return {}
    rows = db.scalars(
        select(CatUtenzaIrrigua)
        .where(
            CatUtenzaIrrigua.import_batch_id == batch_id, CatUtenzaIrrigua.particella_id.in_(ids)
        )
        .order_by(CatUtenzaIrrigua.sup_irrigabile_mq.desc().nullslast(), CatUtenzaIrrigua.id)
    ).all()
    found: dict[UUID, CatUtenzaIrrigua] = {}
    for row in rows:
        found.setdefault(row.particella_id, row)
    return found


def _utenza_values(row: CatUtenzaIrrigua | None) -> UtenzaValues | None:
    if row is None:
        return None
    return UtenzaValues(
        sup_irrigabile_mq=row.sup_irrigabile_mq,
        ind_spese_fisse=row.ind_spese_fisse,
        esente_0648=bool(row.esente_0648),
        num_distretto=row.num_distretto,
    )


def _option(parcel: CatParticella, utenza: CatUtenzaIrrigua | None) -> ParcelOption:
    return ParcelOption(
        cat_particella_id=parcel.id,
        comune_nome=parcel.nome_comune,
        codice_catastale=parcel.codice_catastale,
        cod_comune_capacitas=parcel.cod_comune_capacitas,
        sezione_catastale=parcel.sezione_catastale,
        foglio=parcel.foglio,
        particella=parcel.particella,
        subalterno=parcel.subalterno,
        superficie_mq=parcel.superficie_mq,
        num_distretto=parcel.num_distretto,
        utenza=_utenza_values(utenza),
        available=True,
        conflicts=[],
    )


def _with_conflicts(
    db: Session, anno: int, parcels: list[CatParticella], exclude_draft_id: UUID | None = None
) -> list[ParcelOption]:
    utenze = _utenze(db, anno, [parcel.id for parcel in parcels])
    options = districts.with_districts(
        db, anno, [_option(parcel, utenze.get(parcel.id)) for parcel in parcels]
    )
    holders = rule2.ruolo_holders(db, anno, options) + rule2.draft_holders(
        db, anno, exclude_draft_id
    )
    result = []
    for option in options:
        conflicts = rule2.conflicts_for(option, holders)
        result.append(
            option.model_copy(update={"conflicts": conflicts, "available": not conflicts})
        )
    return result


def search_parcels(
    db: Session,
    anno: int,
    *,
    comune: str,
    foglio: str,
    particella: str | None = None,
    limit: int = 100,
) -> list[ParcelOption]:
    """Current parcels of a comune and foglio, with the year's utenza values and RULE 2 conflicts."""
    query = _available_parcels().where(
        _comune_condition(comune), CatParticella.foglio.in_(rule2.raw_variants(foglio))
    )
    if particella:
        query = query.where(CatParticella.particella.in_(rule2.raw_variants(particella)))
    query = query.order_by(
        *_numeric_order(CatParticella.foglio),
        *_numeric_order(CatParticella.particella),
        *_numeric_order(func.coalesce(CatParticella.subalterno, "")),
        func.coalesce(CatParticella.sezione_catastale, ""),
    ).limit(limit)
    return _with_conflicts(db, anno, list(db.scalars(query)))


def load_parcels(db: Session, anno: int, ids: list[UUID]) -> dict[UUID, ParcelOption]:
    """Current, not suppressed parcels by id; errors.NotFound naming the missing ids."""
    rows = {
        row.id: row for row in db.scalars(_available_parcels().where(CatParticella.id.in_(ids)))
    }
    missing = [str(parcel_id) for parcel_id in ids if parcel_id not in rows]
    if missing:
        raise NotFound(
            "Particelle non trovate o non piu valide in catasto", detail={"missing": missing}
        )
    ordered = [rows[parcel_id] for parcel_id in dict.fromkeys(ids)]
    return {option.cat_particella_id: option for option in _with_conflicts(db, anno, ordered)}


def parcel_conflicts(
    db: Session, anno: int, parcel: ParcelOption, *, exclude_draft_id: UUID | None = None
) -> list[ParcelConflict]:
    """RULE 2 for one parcel: ruolo rows of the year and other open drafts that block it.

    Draft conflicts carry the draft id as ``avviso_id`` and ``BOZZA`` as ``codice_cnc``.
    """
    holders = rule2.ruolo_holders(db, anno, [parcel]) + rule2.draft_holders(
        db, anno, exclude_draft_id
    )
    return rule2.conflicts_for(parcel, holders)
