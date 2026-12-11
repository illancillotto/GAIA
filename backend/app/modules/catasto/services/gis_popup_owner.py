from __future__ import annotations

import asyncio
import logging
import re

from sqlalchemy import desc, join, or_, select
from sqlalchemy.orm import Session

from app.models.catasto_phase1 import (
    CatCapacitasCertificato,
    CatCapacitasIntestatario,
    CatParticella,
    CatUtenzaIntestatario,
    CatUtenzaIrrigua,
)
from app.modules.catasto.schemas.gis_schemas import ParticellaPopupTitolare
from app.modules.elaborazioni.capacitas.models import CapacitasTerrenoCertificato

logger = logging.getLogger(__name__)
ZERO_SHARE_TITLE_RE = re.compile(r"\b0\s*/\s*0\b")


def _parcel_token(value: object) -> str:
    token = str(value or "").strip().casefold()
    return str(int(token)) if token.isascii() and token.isdecimal() else token


def _parcel_key(foglio: object, particella: object, subalterno: object) -> tuple[str, str, str]:
    sub = _parcel_token(subalterno)
    return _parcel_token(foglio), _parcel_token(particella), "" if sub == "0" else sub


def _certificate_covers_parcel(
    particella: CatParticella,
    comune: object,
    terreni: object,
) -> bool:
    if (
        not isinstance(comune, str)
        or not particella.nome_comune
        or comune.strip().casefold() != particella.nome_comune.strip().casefold()
        or not isinstance(terreni, list)
    ):
        return False

    parcel_key = _parcel_key(particella.foglio, particella.particella, particella.subalterno)
    return any(
        isinstance(row, dict)
        and _parcel_key(row.get("foglio"), row.get("particella"), row.get("sub")) == parcel_key
        for row in terreni
    )


def _owner_rows(db: Session, utenze: list[CatUtenzaIrrigua]):
    # The collection timestamp links an annual owner record to the snapshot that produced it.
    # CCO alone is insufficient. Capacitas can return several unrelated certificates for one CCO.
    return db.execute(
        select(
            CatUtenzaIntestatario,
            CatCapacitasCertificato.id,
            CatCapacitasCertificato.parsed_json,
            CatUtenzaIrrigua.cco,
        )
        .join(CatUtenzaIrrigua, CatUtenzaIrrigua.id == CatUtenzaIntestatario.utenza_id)
        .outerjoin(
            join(CatCapacitasIntestatario, CatCapacitasCertificato),
            (CatCapacitasIntestatario.collected_at == CatUtenzaIntestatario.collected_at)
            & (CatCapacitasCertificato.cco == CatUtenzaIrrigua.cco)
            & or_(
                CatCapacitasIntestatario.idxesa == CatUtenzaIntestatario.idxesa,
                CatCapacitasIntestatario.codice_fiscale == CatUtenzaIntestatario.codice_fiscale,
            ),
        )
        .where(CatUtenzaIntestatario.utenza_id.in_([utenza.id for utenza in utenze]))
        .order_by(
            desc(CatUtenzaIntestatario.anno_riferimento).nullslast(),
            desc(CatUtenzaIntestatario.data_agg).nullslast(),
            desc(CatUtenzaIntestatario.collected_at),
            CatUtenzaIntestatario.id,
        )
    )


def _load_linked_owner(
    db: Session, particella: CatParticella, utenze: list[CatUtenzaIrrigua]
) -> ParticellaPopupTitolare | None:
    for owner, certificate_id, payload, cco in _owner_rows(db, utenze):
        if not (
            owner.denominazione or owner.codice_fiscale or owner.partita_iva
        ) or ZERO_SHARE_TITLE_RE.search(owner.titoli or ""):
            continue
        if certificate_id is not None and not _snapshot_covers_parcel(particella, payload):
            continue
        return ParticellaPopupTitolare(
            subject_id=str(owner.subject_id) if owner.subject_id is not None else None,
            subject_display_name=owner.denominazione,
            cco=cco,
            codice_fiscale=owner.codice_fiscale,
            partita_iva=owner.partita_iva,
            denominazione=owner.denominazione,
            titoli=owner.titoli,
            source="intestatario",
        )
    return None


def _snapshot_covers_parcel(particella: CatParticella, payload: object) -> bool:
    return isinstance(payload, dict) and _certificate_covers_parcel(
        particella,
        payload.get("comune_label"),
        payload.get("terreni"),
    )


def load_local_titolare(db: Session, particella: CatParticella) -> ParticellaPopupTitolare | None:
    utenze = list(
        db.scalars(
            select(CatUtenzaIrrigua)
            .where(CatUtenzaIrrigua.particella_id == particella.id)
            .order_by(
                desc(CatUtenzaIrrigua.anno_campagna),
                desc(CatUtenzaIrrigua.created_at),
                CatUtenzaIrrigua.id,
            )
            .limit(25)
        )
    )
    if not utenze:
        return None
    linked_owner = _load_linked_owner(db, particella, utenze)
    if linked_owner is not None:
        return linked_owner

    latest_utenza = utenze[0]
    if latest_utenza.denominazione or latest_utenza.codice_fiscale:
        return ParticellaPopupTitolare(
            subject_display_name=latest_utenza.denominazione,
            codice_fiscale=latest_utenza.codice_fiscale,
            denominazione=latest_utenza.denominazione,
            source="utenza",
        )
    return None


def _titolare_from_live_certificate(
    certificate: CapacitasTerrenoCertificato,
) -> ParticellaPopupTitolare | None:
    for owner in certificate.intestatari:
        if any((owner.denominazione, owner.codice_fiscale)) and not ZERO_SHARE_TITLE_RE.search(
            owner.titoli or ""
        ):
            cf = (owner.codice_fiscale or "").strip()
            return ParticellaPopupTitolare(
                subject_display_name=owner.denominazione,
                denominazione=owner.denominazione,
                codice_fiscale=cf or None,
                partita_iva=cf if re.fullmatch(r"[0-9]{11}", cf) else None,
                titoli=owner.titoli,
                source="capacitas",
            )
    return None


async def _fetch_live_titolare(
    db: Session, particella: CatParticella
) -> ParticellaPopupTitolare | None:
    from app.modules.catasto.routes.anagrafica import _build_match, _CapacitasLiveResolver

    resolver = _CapacitasLiveResolver(db)
    try:
        match = _build_match(
            db, particella, presente_in_catasto_consorzio=False, live_authoritative=True
        )
        context = resolver._resolve_cert_params(particella, match)
        if context is None:
            return None
        certificate = await resolver._fetch_certificato(*context)
        if certificate is None or not _certificate_covers_parcel(
            particella,
            certificate.comune_label,
            [row.model_dump() for row in certificate.terreni],
        ):
            return None
        return _titolare_from_live_certificate(certificate)
    except Exception as exc:
        logger.warning(
            "Capacitas live popup fallback failed: particella_id=%s err=%s", particella.id, exc
        )
    finally:
        await resolver.close()
    return None


def load_live_titolare(db: Session, particella: CatParticella) -> ParticellaPopupTitolare | None:
    """Cerca il titolare in Capacitas. Va chiamata fuori dall'event loop."""
    return asyncio.run(_fetch_live_titolare(db, particella))
