from __future__ import annotations

from sqlalchemy import ColumnElement, func, select

from app.models.catasto import CatastoParcel
from app.models.catasto_phase1 import CatParticella
from app.modules.ruolo.models import RuoloParticella


def ruolo_parcel_match_condition(particella: CatParticella) -> ColumnElement[bool]:
    """Righe ruolo della particella, per collegamento diretto o per chiave catastale."""
    subalterno = (particella.subalterno or "").strip()
    legacy_conditions = [
        CatastoParcel.comune_codice == particella.codice_catastale,
        CatastoParcel.foglio == particella.foglio,
        CatastoParcel.particella == particella.particella,
    ]
    if subalterno:
        legacy_conditions.append(func.coalesce(CatastoParcel.subalterno, "") == subalterno)
    # Due ricerche separate: un OR fra tabelle diverse impedisce di usare gli indici.
    linked = select(RuoloParticella.id).where(RuoloParticella.cat_particella_id == particella.id)
    legacy = select(RuoloParticella.id).join(
        CatastoParcel, CatastoParcel.id == RuoloParticella.catasto_parcel_id
    )
    return RuoloParticella.id.in_(linked.union_all(legacy.where(*legacy_conditions)))
