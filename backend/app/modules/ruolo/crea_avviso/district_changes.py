"""Register of the parcels that moved district: found in the ruoli, confirmed by the office.

A water line that now arrives from another district moves the parcel: GAIA holds the new
district, while each past year keeps the one its ruolo was billed on. The register lists
every change for the office to confirm or discard; it never changes how a year is billed.

Years whose ruolo lists the parcel on several districts are left out: they are a different
problem (repeated parcel numbers), which the operator settles avviso by avviso.
"""

from collections.abc import Iterable, Iterator
from dataclasses import dataclass
from datetime import UTC, datetime
from itertools import groupby, pairwise
from uuid import UUID

from sqlalchemy import Select, func, select
from sqlalchemy.orm import Session

from app.models.catasto_phase1 import CatParticella
from app.modules.ruolo.crea_avviso import tariffs
from app.modules.ruolo.crea_avviso.errors import NotFound
from app.modules.ruolo.crea_avviso.models import RuoloDistrictChange
from app.modules.ruolo.crea_avviso.schemas import (
    DistrictChangeDecision,
    DistrictChangeGroup,
    DistrictChangeOut,
    DistrictChangePage,
    DistrictChangeRef,
    DistrictChangeRefresh,
)
from app.modules.ruolo.models import RuoloParticella

PENDING = "da_confermare"
# {year: canonical districts of that ruolo}
Years = dict[int, set[str]]
Key = tuple[UUID, str, str, str]


@dataclass(frozen=True)
class ChangeFilter:
    stato: str | None = None
    comune: str | None = None
    da: str | None = None
    a: str | None = None


@dataclass(frozen=True)
class Change:
    da: str
    a: str
    anno_da: int
    anno_a: int | None
    origine: str


def detect(years: Years, current: str) -> list[Change]:
    """Changes between consecutive single-district ruoli, then from the last one to GAIA."""
    single = sorted((year, next(iter(codes))) for year, codes in years.items() if len(codes) == 1)
    changes = [
        Change(code, next_code, year, next_year, "ruolo")
        for (year, code), (next_year, next_code) in pairwise(single)
        if code != next_code
    ]
    if single and current and single[-1][1] != current:
        year, code = single[-1]
        changes.append(Change(code, current, year, None, "catasto"))
    return changes


def latest(
    parcel_id: UUID, years: Years, current: str, decided: dict[Key, str]
) -> DistrictChangeRef | None:
    """The parcel's most recent change with the office's decision, for the avviso line."""
    changes = detect(years, current)
    if not changes:
        return None
    change = changes[-1]
    status = decided.get((parcel_id, change.da, change.a, change.origine), PENDING)
    return DistrictChangeRef(
        distretto_da=change.da,
        distretto_a=change.a,
        anno_da=change.anno_da,
        anno_a=change.anno_a,
        origine=change.origine,
        stato=status,
    )


def decisions(db: Session, ids: Iterable[UUID]) -> dict[Key, str]:
    """The office's decisions on the given parcels' changes."""
    rows = db.execute(
        select(
            RuoloDistrictChange.cat_particella_id,
            RuoloDistrictChange.distretto_da,
            RuoloDistrictChange.distretto_a,
            RuoloDistrictChange.origine,
            RuoloDistrictChange.stato,
        ).where(RuoloDistrictChange.cat_particella_id.in_(list(ids)))
    )
    return {(row[0], row[1], row[2], row[3]): row[4] for row in rows}


# --- Rilevamento dai ruoli ---------------------------------------------------------------------


def _parcel_years(db: Session) -> Iterator[tuple[UUID, Years, str]]:
    """Every ruolo parcel linked to the cadastre with its districts per year and GAIA's one."""
    rows = db.execute(
        select(
            RuoloParticella.cat_particella_id,
            RuoloParticella.anno_tributario,
            RuoloParticella.distretto,
            CatParticella.num_distretto,
        )
        .join(CatParticella, CatParticella.id == RuoloParticella.cat_particella_id)
        .distinct()
        .order_by(RuoloParticella.cat_particella_id)
        .execution_options(yield_per=5000)
    )
    for parcel_id, group in groupby(rows, key=lambda row: row[0]):
        years: Years = {}
        current = ""
        for _, year, code, gaia in group:
            current = tariffs.known_district(gaia) or ""
            canonical = tariffs.known_district(code)
            if canonical:
                years.setdefault(year, set()).add(canonical)
        yield parcel_id, years, current


def refresh(db: Session) -> DistrictChangeRefresh:
    """Add the new changes, follow the pending ones, drop those the ruoli no longer show.

    Decided changes are never touched. Flushes; the caller commits.
    """
    existing = {
        (row.cat_particella_id, row.distretto_da, row.distretto_a, row.origine): row
        for row in db.scalars(select(RuoloDistrictChange))
    }
    seen: set[Key] = set()
    added = updated = 0
    for parcel_id, years, current in _parcel_years(db):
        for change in detect(years, current):
            key = (parcel_id, change.da, change.a, change.origine)
            if key in seen:
                continue  # back and forth: the register keeps the first move
            seen.add(key)
            row = existing.get(key)
            if row is None:
                db.add(_new(parcel_id, change))
                added += 1
                continue
            span = (change.anno_da, change.anno_a)
            if row.stato == PENDING and (row.anno_da, row.anno_a) != span:
                row.anno_da, row.anno_a = span
                updated += 1
    stale = [row for key, row in existing.items() if key not in seen and row.stato == PENDING]
    for row in stale:
        db.delete(row)
    db.flush()
    return DistrictChangeRefresh(
        nuove=added, aggiornate=updated, rimosse=len(stale), da_confermare=_pending_count(db)
    )


def _new(parcel_id: UUID, change: Change) -> RuoloDistrictChange:
    return RuoloDistrictChange(
        cat_particella_id=parcel_id,
        distretto_da=change.da,
        distretto_a=change.a,
        origine=change.origine,
        anno_da=change.anno_da,
        anno_a=change.anno_a,
        stato=PENDING,
    )


def _pending_count(db: Session) -> int:
    query = select(func.count()).where(RuoloDistrictChange.stato == PENDING)
    return db.scalar(query) or 0


# --- Elenco e decisioni ------------------------------------------------------------------------


def _filtered(query: Select, where: ChangeFilter) -> Select:
    query = query.join(CatParticella, CatParticella.id == RuoloDistrictChange.cat_particella_id)
    conditions = (
        (where.stato, RuoloDistrictChange.stato),
        (where.comune, CatParticella.nome_comune),
        (where.da, RuoloDistrictChange.distretto_da),
        (where.a, RuoloDistrictChange.distretto_a),
    )
    for value, column in conditions:
        if value:
            query = query.where(column == value)
    return query


def list_groups(db: Session, *, stato: str | None) -> list[DistrictChangeGroup]:
    """Changes per comune and pair of districts: the office often decides a whole block."""
    columns = (
        CatParticella.nome_comune,
        RuoloDistrictChange.distretto_da,
        RuoloDistrictChange.distretto_a,
        RuoloDistrictChange.stato,
    )
    query = _filtered(
        select(*columns, func.count(), func.min(RuoloDistrictChange.anno_a)),
        ChangeFilter(stato=stato),
    )
    rows = db.execute(query.group_by(*columns).order_by(func.count().desc(), *columns))
    return [
        DistrictChangeGroup(
            comune=comune,
            distretto_da=da,
            distretto_a=a,
            stato=status,
            particelle=count,
            dal_anno=first,
        )
        for comune, da, a, status, count, first in rows
    ]


def list_changes(
    db: Session, where: ChangeFilter, *, limit: int, offset: int
) -> DistrictChangePage:
    total = db.scalar(_filtered(select(func.count(RuoloDistrictChange.id)), where)) or 0
    query = _filtered(select(RuoloDistrictChange, CatParticella), where).order_by(
        CatParticella.nome_comune,
        CatParticella.foglio,
        CatParticella.particella,
        RuoloDistrictChange.anno_da,
    )
    rows = db.execute(query.limit(limit).offset(offset))
    return DistrictChangePage(total=total, items=[_out(change, parcel) for change, parcel in rows])


def _out(change: RuoloDistrictChange, parcel: CatParticella) -> DistrictChangeOut:
    return DistrictChangeOut(
        id=change.id,
        cat_particella_id=parcel.id,
        comune=parcel.nome_comune,
        foglio=parcel.foglio,
        particella=parcel.particella,
        subalterno=parcel.subalterno,
        distretto_gaia=tariffs.known_district(parcel.num_distretto),
        distretto_da=change.distretto_da,
        distretto_a=change.distretto_a,
        anno_da=change.anno_da,
        anno_a=change.anno_a,
        origine=change.origine,
        stato=change.stato,
        motivo=change.motivo,
        deciso_da=change.deciso_da,
        deciso_il=change.deciso_il,
    )


def decide(db: Session, data: DistrictChangeDecision, *, actor_id: int) -> int:
    """Confirm or discard the chosen changes, or a whole pending block. Flushes; returns how many."""
    query = select(RuoloDistrictChange)
    if data.ids:
        query = query.where(RuoloDistrictChange.id.in_(data.ids))
    else:
        group = data.gruppo
        where = ChangeFilter(PENDING, group.comune, group.distretto_da, group.distretto_a)
        query = _filtered(query, where)
    rows = list(db.scalars(query))
    if not rows:
        raise NotFound("Nessun cambio di distretto da decidere.")
    now = datetime.now(UTC)
    for row in rows:
        row.stato = data.stato
        row.motivo = data.motivo
        row.deciso_da = actor_id
        row.deciso_il = now
    db.flush()
    return len(rows)
