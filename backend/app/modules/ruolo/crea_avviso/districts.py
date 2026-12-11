"""Which irrigation district bills a parcel: utenza, then cadastre, then its latest ruolo row."""

from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.catasto_phase1 import CatDistretto
from app.modules.catasto.services.indici import DISTRETTO_INDEX_CATALOG
from app.modules.ruolo.crea_avviso import tariffs
from app.modules.ruolo.crea_avviso.schemas import CropOption, DistrictOption, ParcelOption
from app.modules.ruolo.models import RuoloParticella


def with_districts(db: Session, anno: int, options: list[ParcelOption]) -> list[ParcelOption]:
    """The options with district, its origin and the year's index; unknown ones stay empty."""
    found = {option.cat_particella_id: _own_district(option) for option in options}
    missing = [parcel_id for parcel_id, value in found.items() if value is None]
    found |= _ruolo_districts(db, missing)
    return [_with_district(anno, option, found[option.cat_particella_id]) for option in options]


def _with_district(anno: int, option: ParcelOption, found: tuple[str, str] | None) -> ParcelOption:
    if found is None:
        return option
    code, source = found
    update = {
        "distretto": code,
        "distretto_source": source,
        "indice_distretto": tariffs.fixed_index(anno, code),
    }
    return option.model_copy(update=update)


def _own_district(option: ParcelOption) -> tuple[str, str] | None:
    utenza = option.utenza
    if utenza is not None and tariffs.known_district(_text(utenza.num_distretto)):
        return _text(utenza.num_distretto), "utenza"
    if tariffs.known_district(option.num_distretto):
        return option.num_distretto, "catasto"
    return None


def _text(value: int | None) -> str:
    return "" if value is None else str(value)


def _ruolo_districts(db: Session, ids: list[UUID]) -> dict[UUID, tuple[str, str] | None]:
    found: dict[UUID, tuple[str, str] | None] = dict.fromkeys(ids)
    if not ids:
        return found
    rows = db.execute(
        select(RuoloParticella.cat_particella_id, RuoloParticella.distretto)
        .where(RuoloParticella.cat_particella_id.in_(ids))
        .order_by(RuoloParticella.anno_tributario.desc(), RuoloParticella.id)
    )
    for parcel_id, code in rows:
        if found[parcel_id] is None and tariffs.known_district(code):
            found[parcel_id] = (code, "ruolo")
    return found


def list_districts(db: Session) -> list[DistrictOption]:
    """Every district with an index, for the parcels whose district nobody knows."""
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
