"""Perimetro di lavoro: elenco, contatori e layer della verifica territoriale.

Nel perimetro entrano le particelle con una verifica registrata e, solo dentro un
distretto o un comune scelto, le particelle correnti non collegate al ruolo
dell'anno: queste ultime risultano «da verificare» senza scrivere nulla nel database.
La mancata presenza nel ruolo non è trattata come omissione: è solo un motivo di controllo.
"""

from __future__ import annotations

import json
from typing import Any

from sqlalchemy import ColumnElement, Select, and_, case, exists, false, func, or_, select
from sqlalchemy.orm import Session

from app.models.application_user import ApplicationUser
from app.models.catasto_phase1 import CatParticella
from app.modules.catasto.services.indici import expand_distretto_code_variants
from app.modules.catasto.verifiche.models import STATI, CatVerificaTerritoriale
from app.modules.catasto.verifiche.schemas import Riferimento, VerificaFiltri, VerificaRiga
from app.modules.ruolo.models import RuoloParticella
from app.modules.ruolo.parcel_control_models import ParcelControlCase

P = CatParticella
V = CatVerificaTerritoriale
STATO = func.coalesce(V.stato, "da_verificare")
LAYER_LIMIT_MAX = 8000
CONCLUSI = ("verificata", "non_verificabile")
PRATICA_APERTA = ("open", "investigating")


def _same_number(column, value: str) -> ColumnElement[bool]:
    """Foglio e particella: gli zeri iniziali non distinguono due riferimenti."""
    return func.ltrim(func.upper(func.trim(column)), "0") == value.strip().upper().lstrip("0")


def _particella_conditions(filtri: VerificaFiltri) -> list[ColumnElement[bool]]:
    conditions: list[ColumnElement[bool]] = [P.is_current.is_(True), P.suppressed.is_(False)]
    if filtri.distretto:
        conditions.append(P.num_distretto.in_(expand_distretto_code_variants(filtri.distretto)))
    if filtri.comune:
        comune = filtri.comune.upper()
        conditions.append(
            or_(func.upper(P.nome_comune) == comune, func.upper(P.codice_catastale) == comune)
        )
    if filtri.foglio:
        conditions.append(_same_number(P.foglio, filtri.foglio))
    if filtri.particella:
        conditions.append(_same_number(P.particella, filtri.particella))
    return conditions


def _non_a_ruolo(anno: int) -> ColumnElement[bool]:
    return ~exists().where(
        RuoloParticella.cat_particella_id == P.id, RuoloParticella.anno_tributario == anno
    )


def scoped(statement: Select, filtri: VerificaFiltri) -> Select:
    """Applica perimetro e filtri a una select che parte da `cat_particelle`."""
    statement = statement.outerjoin(V, V.particella_id == P.id).where(
        *_particella_conditions(filtri)
    )
    candidate = _non_a_ruolo(filtri.anno) if filtri.ha_perimetro else false()
    statement = statement.where(or_(V.id.is_not(None), candidate))
    if filtri.stato:
        statement = statement.where(STATO == filtri.stato)
    if filtri.assegnataria_id is not None:
        statement = statement.where(V.assegnataria_id == filtri.assegnataria_id)
    return statement


def _riferimento(particella: CatParticella) -> Riferimento:
    return Riferimento(
        comune=particella.nome_comune,
        codice_catastale=particella.codice_catastale,
        sezione=particella.sezione_catastale,
        foglio=particella.foglio,
        particella=particella.particella,
        subalterno=particella.subalterno,
    )


def user_names(db: Session, ids: set[int | None]) -> dict[int, str]:
    wanted = {value for value in ids if value is not None}
    if not wanted:
        return {}
    rows = db.execute(
        select(ApplicationUser.id, ApplicationUser.full_name, ApplicationUser.username).where(
            ApplicationUser.id.in_(wanted)
        )
    )
    return {row.id: row.full_name or row.username for row in rows}


def _riga(
    particella: CatParticella, verifica: CatVerificaTerritoriale | None, names: dict[int, str]
) -> VerificaRiga:
    base = VerificaRiga(
        particella_id=particella.id,
        riferimento=_riferimento(particella),
        distretto=particella.num_distretto,
        stato="da_verificare",
        registrata=False,
    )
    if verifica is None:
        return base
    return base.model_copy(
        update={
            "stato": verifica.stato,
            "registrata": True,
            "motivazione": verifica.motivazione,
            "assegnataria_id": verifica.assegnataria_id,
            "assegnataria": names.get(verifica.assegnataria_id),
            "aggiornata_il": verifica.aggiornata_il,
            "version": verifica.version,
        }
    )


def elenco(db: Session, filtri: VerificaFiltri, page: int, page_size: int) -> dict[str, Any]:
    total = db.scalar(scoped(select(func.count()).select_from(P), filtri)) or 0
    statement = scoped(select(P, V).select_from(P), filtri).order_by(
        case((V.stato == "in_lavorazione", 0), (V.id.is_(None), 1), else_=2),
        P.nome_comune,
        func.length(P.foglio),
        P.foglio,
        func.length(P.particella),
        P.particella,
        P.subalterno,
    )
    rows = db.execute(statement.limit(page_size).offset((page - 1) * page_size)).all()
    names = user_names(db, {verifica.assegnataria_id for _, verifica in rows if verifica})
    return {
        "items": [_riga(particella, verifica, names) for particella, verifica in rows],
        "total": total,
        "page": page,
        "page_size": page_size,
        "perimetro_richiesto": not filtri.ha_perimetro,
    }


def riepilogo(db: Session, filtri: VerificaFiltri) -> dict[str, Any]:
    counts = dict.fromkeys(STATI, 0)
    for stato, count in db.execute(
        scoped(select(STATO, func.count()).select_from(P), filtri).group_by(STATO)
    ):
        counts[stato] = count
    pratiche = scoped(select(func.count()).select_from(P), filtri).join(
        ParcelControlCase,
        and_(ParcelControlCase.id == V.pratica_id, ParcelControlCase.status.in_(PRATICA_APERTA)),
    )
    totale = sum(counts.values())
    conclusi = sum(counts[stato] for stato in CONCLUSI)
    return {
        **counts,
        "totale": totale,
        "pratiche_in_attesa": db.scalar(pratiche) or 0,
        "avanzamento_pct": round(conclusi * 100 / totale, 1) if totale else 0.0,
        "perimetro_richiesto": not filtri.ha_perimetro,
    }


def _geometry_columns(db: Session):
    if db.get_bind().dialect.name == "postgresql":
        simplified = func.ST_SimplifyPreserveTopology(P.geometry, 0.000002)
        return func.ST_AsGeoJSON(simplified, 6)
    return P.geometry


def _bbox_condition(
    db: Session, bbox: tuple[float, float, float, float] | None
) -> ColumnElement[bool] | None:
    if bbox is None or db.get_bind().dialect.name != "postgresql":
        return None
    return P.geometry.op("&&")(func.ST_MakeEnvelope(*bbox, 4326))


def _feature(
    particella_id, stato: str, registrata: bool, geometry: str | None
) -> dict[str, Any] | None:
    if not geometry:
        return None
    try:
        parsed = json.loads(geometry)
    except ValueError:
        return None
    return {
        "type": "Feature",
        "geometry": parsed,
        "properties": {"id": str(particella_id), "stato": stato, "registrata": registrata},
    }


def layer(
    db: Session,
    filtri: VerificaFiltri,
    bbox: tuple[float, float, float, float] | None,
    limit: int,
) -> dict[str, Any]:
    """Geometrie semplificate del perimetro, limitate alla vista: mai l'intero territorio."""
    limit = min(limit, LAYER_LIMIT_MAX)
    statement = scoped(
        select(P.id, STATO, V.id.is_not(None), _geometry_columns(db)).select_from(P), filtri
    ).where(P.geometry.is_not(None))
    bbox_condition = _bbox_condition(db, bbox)
    if bbox_condition is not None:
        statement = statement.where(bbox_condition)
    rows = db.execute(statement.limit(limit + 1)).all()
    features = [_feature(*row) for row in rows[:limit]]
    return {
        "type": "FeatureCollection",
        "features": [feature for feature in features if feature is not None],
        "truncated": len(rows) > limit,
        "limit": limit,
    }
