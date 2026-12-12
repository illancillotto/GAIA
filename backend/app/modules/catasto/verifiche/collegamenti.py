"""Dati già presenti in GAIA collegati alla particella: utenze, anomalie, visure e pratiche.

Nulla viene copiato: si leggono le tabelle esistenti e si restituiscono riferimenti.
"""

from __future__ import annotations

import json
import uuid

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.application_user import ApplicationUser
from app.models.catasto import CatastoDocument
from app.models.catasto_phase1 import CatAnomalia, CatParticella, CatUtenzaIrrigua
from app.modules.catasto.routes.particella_visura import matching_documents
from app.modules.catasto.verifiche.schemas import Documento, Pratica, PraticaApribile
from app.modules.ruolo.models import RuoloParticella, RuoloPartita
from app.modules.ruolo.parcel_control_models import ParcelControlCase, ParcelControlIndex
from app.modules.ruolo.services.parcel_control_identity import source_identity
from app.services.catasto_documents import document_read_filter

MAX_DOCUMENTI = 10
MAX_INTESTATARI = 10


def intestatari(db: Session, particella_id: uuid.UUID) -> tuple[list[dict], int]:
    """Intestatari dell'ultima campagna delle utenze irrigue e numero totale di utenze collegate."""
    utenze = (
        db.scalar(select(func.count()).where(CatUtenzaIrrigua.particella_id == particella_id)) or 0
    )
    latest = db.scalar(
        select(func.max(CatUtenzaIrrigua.anno_campagna)).where(
            CatUtenzaIrrigua.particella_id == particella_id
        )
    )
    if latest is None:
        return [], utenze
    rows = db.execute(
        select(CatUtenzaIrrigua.denominazione, CatUtenzaIrrigua.codice_fiscale)
        .where(
            CatUtenzaIrrigua.particella_id == particella_id,
            CatUtenzaIrrigua.anno_campagna == latest,
        )
        .distinct()
        .limit(MAX_INTESTATARI)
    )
    return [
        {"nome": row.denominazione, "codice_fiscale": row.codice_fiscale, "anno": latest}
        for row in rows
    ], utenze


def anomalie_aperte(db: Session, particella_id: uuid.UUID) -> list[str]:
    rows = db.execute(
        select(CatAnomalia.tipo, CatAnomalia.descrizione).where(
            CatAnomalia.particella_id == particella_id, CatAnomalia.status == "aperta"
        )
    )
    return [row.descrizione or row.tipo for row in rows]


def documenti(db: Session, particella: CatParticella, user: ApplicationUser) -> list[Documento]:
    """Visure SISTER già in archivio per lo stesso riferimento catastale esatto."""
    codice = (particella.codice_catastale or "").strip().upper()
    if not codice:
        return []
    found = db.scalars(matching_documents(particella, codice, user).limit(MAX_DOCUMENTI))
    return [
        Documento(
            id=document.id,
            creato_il=document.created_at,
            descrizione=f"Visura Fg.{document.foglio} Part.{document.particella}",
        )
        for document in found
    ]


def documenti_leggibili(db: Session, ids: list[uuid.UUID], user: ApplicationUser) -> set[uuid.UUID]:
    if not ids:
        return set()
    statement = select(CatastoDocument.id).where(
        CatastoDocument.id.in_(ids), document_read_filter(user)
    )
    return set(db.scalars(statement))


def _indici(
    db: Session, righe: list[tuple[RuoloParticella, RuoloPartita]]
) -> list[ParcelControlIndex]:
    """Voci del controllo particelle con la stessa identità delle righe ruolo della particella."""
    keys = {source_identity(riga, partita)["key"] for riga, partita in righe}
    if not keys:
        return []
    return list(
        db.scalars(select(ParcelControlIndex).where(ParcelControlIndex.identity_key.in_(keys)))
    )


def pratiche(
    db: Session,
    righe: list[tuple[RuoloParticella, RuoloPartita]],
    collegata_id: uuid.UUID | None,
) -> tuple[list[Pratica], list[PraticaApribile]]:
    indici = _indici(db, righe)
    cases: list[ParcelControlCase] = []
    if indici:
        statement = select(ParcelControlCase).where(
            ParcelControlCase.parcel_id.in_([item.id for item in indici])
        )
        cases = list(db.scalars(statement))
    if collegata_id is not None and all(case.id != collegata_id for case in cases):
        linked = db.get(ParcelControlCase, collegata_id)
        cases += [linked] if linked is not None else []
    with_case = {case.parcel_id for case in cases}
    return (
        [
            Pratica(
                id=case.id,
                stato=case.status,
                version=case.version,
                collegata=case.id == collegata_id,
            )
            for case in cases
        ],
        [
            PraticaApribile(indice_id=item.id, etichetta=item.label)
            for item in indici
            if item.id not in with_case
        ],
    )


def geometria(db: Session, particella: CatParticella) -> dict | None:
    if particella.geometry is None:
        return None
    if db.get_bind().dialect.name == "postgresql":
        raw = db.scalar(
            select(func.ST_AsGeoJSON(CatParticella.geometry, 6)).where(
                CatParticella.id == particella.id
            )
        )
    else:
        raw = particella.geometry
    try:
        return json.loads(raw) if raw else None
    except (TypeError, ValueError):
        return None
