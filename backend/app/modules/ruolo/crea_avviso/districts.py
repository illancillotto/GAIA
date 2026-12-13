"""Which district bills a parcel in a year: utenza, then the nearest ruolo, then the cadastre."""

from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.catasto_phase1 import CatDistretto
from app.modules.catasto.services.indici import DISTRETTO_INDEX_CATALOG
from app.modules.ruolo.crea_avviso import district_changes, tariffs
from app.modules.ruolo.crea_avviso.schemas import (
    CropOption,
    DistrictChangeRef,
    DistrictOption,
    ParcelOption,
)
from app.modules.ruolo.models import RuoloParticella

# Past this many years after its last ruolo a parcel follows its current district.
_RUOLO_VALID_YEARS = 2

# {year: {canonical code: code as written in that ruolo}}
RuoloYears = dict[int, dict[str, str]]


def with_districts(db: Session, anno: int, options: list[ParcelOption]) -> list[ParcelOption]:
    """The options with the district of the year, its origin and index; unknown ones stay empty."""
    ids = [option.cat_particella_id for option in options]
    years = _ruolo_years(db, ids)
    decided = district_changes.decisions(db, ids)
    return [
        option.model_copy(
            update={
                **_district(anno, option, years.get(option.cat_particella_id, {})),
                "cambio_distretto": _change(option, years.get(option.cat_particella_id, {}), decided),
            }
        )
        for option in options
    ]


def _change(option: ParcelOption, years: RuoloYears, decided: dict) -> DistrictChangeRef | None:
    codes = {year: set(found) for year, found in years.items()}
    current = tariffs.known_district(option.num_distretto) or ""
    return district_changes.latest(option.cat_particella_id, codes, current, decided)


def _district(anno: int, option: ParcelOption, years: RuoloYears) -> dict:
    """A moved water line changes the district: each year keeps the one its ruolo was billed on."""
    utenza = _text(option.utenza.num_distretto) if option.utenza else ""
    if tariffs.known_district(utenza):
        return _found(anno, option, utenza, "utenza")
    nearest = min(years, key=lambda year: (abs(year - anno), -year), default=None)
    if tariffs.known_district(option.num_distretto) and _outdated(anno, nearest):
        return _found(anno, option, option.num_distretto, "catasto")
    if nearest is None:
        return {}
    codes = years[nearest]
    if len(codes) > 1:
        return {"distretti_ruolo": sorted(codes), "distretto_anno": nearest}
    (code,) = codes.values()
    return {**_found(anno, option, code, "ruolo"), "distretto_anno": nearest}


def _outdated(anno: int, nearest: int | None) -> bool:
    return nearest is None or anno - nearest > _RUOLO_VALID_YEARS


def _found(anno: int, option: ParcelOption, code: str, source: str) -> dict:
    current = tariffs.known_district(option.num_distretto)
    return {
        "distretto": code,
        "distretto_source": source,
        "indice_distretto": tariffs.fixed_index(anno, code),
        "distretto_attuale": None if current == tariffs.known_district(code) else current,
    }


def _text(value: int | None) -> str:
    return "" if value is None else str(value)


def _ruolo_years(db: Session, ids: list[UUID]) -> dict[UUID, RuoloYears]:
    rows = db.execute(
        select(
            RuoloParticella.cat_particella_id,
            RuoloParticella.anno_tributario,
            RuoloParticella.distretto,
        )
        .where(RuoloParticella.cat_particella_id.in_(ids))
        .distinct()
    )
    found: dict[UUID, RuoloYears] = {}
    for parcel_id, year, code in rows:
        canonical = tariffs.known_district(code)
        if canonical:
            found.setdefault(parcel_id, {}).setdefault(year, {})[canonical] = code
    return found


def list_districts(db: Session) -> list[DistrictOption]:
    """Every district with an index, for the parcels whose district is unknown or ambiguous."""
    rows = db.execute(select(CatDistretto.num_distretto, CatDistretto.nome_distretto))
    names = {tariffs.known_district(code): name for code, name in rows if name}
    options = [
        DistrictOption(codice=code, nome=names.get(code), gruppo=metadata.label)
        for code, metadata in DISTRETTO_INDEX_CATALOG.items()
    ]
    canals = DistrictOption(codice="50", nome=names.get("50"), gruppo="Solo irrigazione")
    return [*options, canals]


def list_crops() -> list[CropOption]:
    crops = sorted(tariffs.CROPS.values(), key=lambda crop: crop.key)
    return [CropOption(nome=crop.key, indice=crop.index) for crop in crops]
