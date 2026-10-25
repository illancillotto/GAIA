from __future__ import annotations

from collections.abc import Callable, Sequence
from dataclasses import asdict, dataclass
from typing import Generic, Protocol, TypeVar
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import String, asc, cast, desc, func, or_, select
from sqlalchemy.orm import Session

from app.api.deps import require_admin_user
from app.core.database import get_db
from app.models.application_user import ApplicationUser
from app.models.catasto_phase1 import CatAnomalia, CatComune, CatParticella, CatUtenzaIrrigua
from app.modules.catasto.services.ade_status_scan import (
    create_ade_status_scan_batch,
    get_ade_status_scan_summary,
    list_ade_status_scan_candidates,
)
from app.modules.catasto.services.anomalie_matching import (
    normalize_lookup_text as _normalize_lookup_text,
)
from app.modules.catasto.services.anomalie_matching import score_comune_candidate
from app.modules.catasto.services.anomalie_payloads import build_anomalia_payload
from app.modules.catasto.services.import_capacitas import ANOMALIA_TYPES
from app.modules.catasto.services.validation import validate_codice_fiscale
from app.schemas.catasto_phase1 import (
    CatAdeStatusScanCandidateListResponse,
    CatAdeStatusScanCandidateResponse,
    CatAdeStatusScanRunInput,
    CatAdeStatusScanRunResponse,
    CatAdeStatusScanSummaryResponse,
    CatAnomaliaCfWizardApplyInput,
    CatAnomaliaCfWizardApplyItemInput,
    CatAnomaliaCfWizardApplyResponse,
    CatAnomaliaCfWizardItemResponse,
    CatAnomaliaCfWizardListResponse,
    CatAnomaliaComuneCandidateResponse,
    CatAnomaliaComuneWizardApplyInput,
    CatAnomaliaComuneWizardApplyItemInput,
    CatAnomaliaComuneWizardApplyResponse,
    CatAnomaliaComuneWizardItemResponse,
    CatAnomaliaComuneWizardListResponse,
    CatAnomaliaListResponse,
    CatAnomaliaParticellaCandidateResponse,
    CatAnomaliaParticellaWizardApplyInput,
    CatAnomaliaParticellaWizardApplyItemInput,
    CatAnomaliaParticellaWizardApplyResponse,
    CatAnomaliaParticellaWizardItemResponse,
    CatAnomaliaParticellaWizardListResponse,
    CatAnomaliaResponse,
    CatAnomaliaSummaryBucketResponse,
    CatAnomaliaSummaryResponse,
    CatAnomaliaUpdateInput,
)
from app.services.elaborazioni_credentials import ElaborazioneCredentialNotFoundError

router = APIRouter(prefix="/catasto/anomalie", tags=["catasto-anomalie"])

CF_WIZARD_TYPES = {"VAL-02-cf_invalido", "VAL-03-cf_mancante"}
COMUNE_WIZARD_TYPES = {"VAL-04-comune_invalido"}
PARTICELLA_WIZARD_TYPES = {"VAL-05-particella_assente"}
SEVERITY_RANK = {"error": 3, "warning": 2, "info": 1}


def _serialize_anomalia(anomalia: CatAnomalia, utenza: CatUtenzaIrrigua | None = None) -> CatAnomaliaResponse:
    return CatAnomaliaResponse(
        id=anomalia.id,
        particella_id=anomalia.particella_id,
        utenza_id=anomalia.utenza_id,
        anno_campagna=anomalia.anno_campagna,
        tipo=anomalia.tipo,
        severita=anomalia.severita,
        descrizione=anomalia.descrizione,
        dati_json=build_anomalia_payload(anomalia, utenza),
        status=anomalia.status,
        note_operatore=anomalia.note_operatore,
        assigned_to=anomalia.assigned_to,
        segnalazione_id=anomalia.segnalazione_id,
        created_at=anomalia.created_at,
        updated_at=anomalia.updated_at,
    )


def _apply_anomalie_filters(
    query,
    *,
    tipo: str | None,
    status_filter: str | None,
    severita: str | None,
    anno: int | None,
    distretto: str | None,
):
    if tipo:
        query = query.where(CatAnomalia.tipo == tipo)
    if status_filter:
        query = query.where(CatAnomalia.status == status_filter)
    if severita:
        query = query.where(CatAnomalia.severita == severita)
    if anno is not None:
        query = query.where(CatAnomalia.anno_campagna == anno)
    if distretto:
        if distretto.isdigit():
            query = query.join(CatUtenzaIrrigua, CatUtenzaIrrigua.id == CatAnomalia.utenza_id).where(
                CatUtenzaIrrigua.num_distretto == int(distretto)
            )
        else:
            query = query.where(False)
    return query


def _apply_anomalie_search(query, *, search: str | None):
    if not search:
        return query

    search_value = f"%{search.strip()}%"
    if not search_value.strip("%"):
        return query

    return query.where(
        or_(
            CatAnomalia.tipo.ilike(search_value),
            CatAnomalia.status.ilike(search_value),
            CatAnomalia.severita.ilike(search_value),
            CatAnomalia.descrizione.ilike(search_value),
            CatAnomalia.note_operatore.ilike(search_value),
            cast(CatAnomalia.id, String).ilike(search_value),
            cast(CatAnomalia.utenza_id, String).ilike(search_value),
            cast(CatAnomalia.particella_id, String).ilike(search_value),
        )
    )


def _apply_anomalie_sort(query, *, sort_by: str, sort_dir: str):
    sort_columns = {
        "created_at": CatAnomalia.created_at,
        "updated_at": CatAnomalia.updated_at,
        "tipo": CatAnomalia.tipo,
        "status": CatAnomalia.status,
        "severita": CatAnomalia.severita,
        "anno_campagna": CatAnomalia.anno_campagna,
    }
    column = sort_columns.get(sort_by, CatAnomalia.created_at)
    direction = asc if sort_dir == "asc" else desc
    return query.order_by(direction(column), desc(CatAnomalia.created_at))


def _extract_source_comune_code(anomalia: CatAnomalia, utenza: CatUtenzaIrrigua) -> int | None:
    dati_json = anomalia.dati_json if isinstance(anomalia.dati_json, dict) else {}
    raw_value = dati_json.get("cod_istat")
    if raw_value is None:
        raw_value = utenza.cod_comune_capacitas
    try:
        return int(raw_value) if raw_value is not None else None
    except (TypeError, ValueError):
        return utenza.cod_comune_capacitas


def _build_comune_candidates(
    db: Session,
    anomalia: CatAnomalia,
    utenza: CatUtenzaIrrigua,
) -> list[CatAnomaliaComuneCandidateResponse]:
    source_code = _extract_source_comune_code(anomalia, utenza)
    source_name = _normalize_lookup_text(utenza.nome_comune)

    rows = db.execute(select(CatComune).order_by(CatComune.nome_comune.asc()).limit(500)).scalars().all()
    candidates: list[CatAnomaliaComuneCandidateResponse] = []
    for row in rows:
        score = score_comune_candidate(row, source_code, source_name)

        if score <= 0:
            continue

        candidates.append(
            CatAnomaliaComuneCandidateResponse(
                id=row.id,
                nome_comune=row.nome_comune,
                nome_comune_legacy=row.nome_comune_legacy,
                codice_catastale=row.codice_catastale,
                cod_comune_capacitas=row.cod_comune_capacitas,
                codice_comune_formato_numerico=row.codice_comune_formato_numerico,
                codice_comune_numerico_2017_2025=row.codice_comune_numerico_2017_2025,
                sigla_provincia=row.sigla_provincia,
                match_score=score,
            )
        )

    return sorted(
        candidates,
        key=lambda item: (-item.match_score, item.nome_comune.lower(), item.cod_comune_capacitas),
    )


def _text_or_empty(value: str | None) -> str:
    return value or ""


def _cadastral_key(value: str | None) -> str:
    return _text_or_empty(value).strip().upper()


def _build_particella_candidates(db: Session, utenza: CatUtenzaIrrigua) -> list[CatAnomaliaParticellaCandidateResponse]:
    if not (utenza.foglio and utenza.particella):
        return []

    query = select(CatParticella).where(
        CatParticella.is_current.is_(True),
        CatParticella.foglio == utenza.foglio,
        CatParticella.particella == utenza.particella,
    )
    base_score = 0
    if utenza.cod_comune_capacitas is not None:
        query = query.where(CatParticella.cod_comune_capacitas == utenza.cod_comune_capacitas)
        base_score = 5
    elif utenza.nome_comune:
        query = query.where(CatParticella.nome_comune.ilike(utenza.nome_comune.strip()))

    rows = db.execute(query.limit(25)).scalars().all()
    if not rows:
        return []

    particella_ids = [row.id for row in rows]
    anagrafica_ids = set(
        db.execute(select(CatUtenzaIrrigua.particella_id).where(CatUtenzaIrrigua.particella_id.in_(particella_ids))).scalars().all()
    )

    candidates: list[CatAnomaliaParticellaCandidateResponse] = []
    for row in rows:
        score = base_score
        if _cadastral_key(utenza.sezione_catastale) == _cadastral_key(row.sezione_catastale):
            score += 3
        if _cadastral_key(utenza.subalterno) == _cadastral_key(row.subalterno):
            score += 2
        if not utenza.subalterno and row.subalterno is None:
            score += 1
        candidates.append(
            CatAnomaliaParticellaCandidateResponse(
                id=row.id,
                cod_comune_capacitas=row.cod_comune_capacitas,
                codice_catastale=row.codice_catastale,
                nome_comune=row.nome_comune,
                sezione_catastale=row.sezione_catastale,
                foglio=row.foglio,
                particella=row.particella,
                subalterno=row.subalterno,
                num_distretto=row.num_distretto,
                nome_distretto=row.nome_distretto,
                ha_anagrafica=row.id in anagrafica_ids,
                match_score=score,
            )
        )

    return sorted(
        candidates,
        key=lambda item: (-item.match_score, _text_or_empty(item.nome_comune), _text_or_empty(item.sezione_catastale), _text_or_empty(item.subalterno)),
    )


@router.get("/", response_model=CatAnomaliaListResponse)
def list_anomalie(
    tipo: str | None = Query(None),
    status_filter: str | None = Query(None, alias="status"),
    severita: str | None = Query(None),
    anno: int | None = Query(None),
    distretto: str | None = Query(None),
    search: str | None = Query(None, alias="q"),
    sort_by: str = Query("created_at"),
    sort_dir: str = Query("desc", pattern="^(asc|desc)$"),
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
    _: ApplicationUser = Depends(require_admin_user),
) -> CatAnomaliaListResponse:
    query = select(CatAnomalia)
    count_query = select(func.count()).select_from(CatAnomalia)
    query = _apply_anomalie_filters(
        query,
        tipo=tipo,
        status_filter=status_filter,
        severita=severita,
        anno=anno,
        distretto=distretto,
    )
    query = _apply_anomalie_search(query, search=search)
    count_query = _apply_anomalie_filters(
        count_query,
        tipo=tipo,
        status_filter=status_filter,
        severita=severita,
        anno=anno,
        distretto=distretto,
    )
    count_query = _apply_anomalie_search(count_query, search=search)
    query = _apply_anomalie_sort(query, sort_by=sort_by, sort_dir=sort_dir)

    total = db.execute(count_query).scalar_one()
    items = db.execute(query.offset((page - 1) * page_size).limit(page_size)).scalars().all()
    utenza_ids = [item.utenza_id for item in items if item.utenza_id is not None]
    utenze_by_id = (
        {
            utenza.id: utenza
            for utenza in db.execute(select(CatUtenzaIrrigua).where(CatUtenzaIrrigua.id.in_(utenza_ids))).scalars().all()
        }
        if utenza_ids
        else {}
    )
    return CatAnomaliaListResponse(
        items=[_serialize_anomalia(item, utenze_by_id.get(item.utenza_id)) for item in items],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.get("/summary", response_model=CatAnomaliaSummaryResponse)
def anomalie_summary(
    status_filter: str | None = Query(None, alias="status"),
    severita: str | None = Query(None),
    anno: int | None = Query(None),
    distretto: str | None = Query(None),
    db: Session = Depends(get_db),
    _: ApplicationUser = Depends(require_admin_user),
) -> CatAnomaliaSummaryResponse:
    summary_query = (
        select(
            CatAnomalia.tipo,
            func.max(CatAnomalia.descrizione),
            CatAnomalia.severita,
            func.count(),
        )
        .select_from(CatAnomalia)
        .group_by(CatAnomalia.tipo, CatAnomalia.severita)
    )
    summary_query = _apply_anomalie_filters(
        summary_query,
        tipo=None,
        status_filter=status_filter,
        severita=severita,
        anno=anno,
        distretto=distretto,
    )
    rows = db.execute(summary_query).all()

    buckets_map: dict[str, CatAnomaliaSummaryBucketResponse] = {}
    for tipo_value, descrizione, severita_value, count in rows:
        current = buckets_map.get(str(tipo_value))
        next_rank = SEVERITY_RANK.get(str(severita_value), 0)
        label = str(descrizione or ANOMALIA_TYPES.get(str(tipo_value), str(tipo_value)))
        count_value = int(count or 0)

        if current is None:
            buckets_map[str(tipo_value)] = CatAnomaliaSummaryBucketResponse(
                tipo=str(tipo_value),
                label=label,
                severita=str(severita_value),
                count=count_value,
            )
            continue

        current.count += count_value
        if next_rank > SEVERITY_RANK.get(current.severita, 0):
            current.severita = str(severita_value)
        if not current.label and label:
            current.label = label

    buckets = sorted(
        buckets_map.values(),
        key=lambda item: (-SEVERITY_RANK.get(item.severita, 0), -item.count, item.label.lower()),
    )
    return CatAnomaliaSummaryResponse(total=sum(item.count for item in buckets), buckets=buckets)


@router.get("/ade-scan/summary", response_model=CatAdeStatusScanSummaryResponse)
def ade_status_scan_summary(
    db: Session = Depends(get_db),
    _: ApplicationUser = Depends(require_admin_user),
) -> CatAdeStatusScanSummaryResponse:
    return CatAdeStatusScanSummaryResponse(**get_ade_status_scan_summary(db))


@router.get("/ade-scan/candidates", response_model=CatAdeStatusScanCandidateListResponse)
def ade_status_scan_candidates(
    limit: int = Query(100, ge=1, le=500),
    db: Session = Depends(get_db),
    _: ApplicationUser = Depends(require_admin_user),
) -> CatAdeStatusScanCandidateListResponse:
    items = list_ade_status_scan_candidates(db, limit=limit)
    return CatAdeStatusScanCandidateListResponse(
        items=[CatAdeStatusScanCandidateResponse(**asdict(item)) for item in items],
        total=len(items),
    )


@router.post("/ade-scan/run", response_model=CatAdeStatusScanRunResponse)
def run_ade_status_scan(
    payload: CatAdeStatusScanRunInput,
    db: Session = Depends(get_db),
    current_user: ApplicationUser = Depends(require_admin_user),
) -> CatAdeStatusScanRunResponse:
    try:
        result = create_ade_status_scan_batch(
                db,
                user_id=current_user.id,
                limit=payload.limit if payload.limit is None else max(1, payload.limit),
                match_reasons=payload.match_reasons or None,
            )
    except ElaborazioneCredentialNotFoundError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    return CatAdeStatusScanRunResponse(**result)


@router.get("/wizard/cf/items", response_model=CatAnomaliaCfWizardListResponse)
def list_cf_wizard_items(
    status_filter: str = Query("aperta", alias="status"),
    anno: int | None = Query(None),
    distretto: str | None = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=200),
    db: Session = Depends(get_db),
    _: ApplicationUser = Depends(require_admin_user),
) -> CatAnomaliaCfWizardListResponse:
    query = (
        select(CatAnomalia, CatUtenzaIrrigua)
        .join(CatUtenzaIrrigua, CatUtenzaIrrigua.id == CatAnomalia.utenza_id)
        .where(CatAnomalia.tipo.in_(sorted(CF_WIZARD_TYPES)))
        .order_by(desc(CatAnomalia.created_at))
    )
    count_query = (
        select(func.count())
        .select_from(CatAnomalia)
        .join(CatUtenzaIrrigua, CatUtenzaIrrigua.id == CatAnomalia.utenza_id)
        .where(CatAnomalia.tipo.in_(sorted(CF_WIZARD_TYPES)))
    )
    query = _apply_anomalie_filters(
        query,
        tipo=None,
        status_filter=status_filter,
        severita=None,
        anno=anno,
        distretto=distretto,
    )
    count_query = _apply_anomalie_filters(
        count_query,
        tipo=None,
        status_filter=status_filter,
        severita=None,
        anno=anno,
        distretto=distretto,
    )

    rows = db.execute(query.offset((page - 1) * page_size).limit(page_size)).all()
    total = db.execute(count_query).scalar_one()
    items: list[CatAnomaliaCfWizardItemResponse] = []
    for anomalia, utenza in rows:
        validation = validate_codice_fiscale(utenza.codice_fiscale_raw or utenza.codice_fiscale)
        suggested = validation.get("cf_normalizzato")
        suggested_cf = str(suggested) if isinstance(suggested, str) and bool(validation.get("is_valid")) else None
        items.append(
            CatAnomaliaCfWizardItemResponse(
                anomalia_id=anomalia.id,
                utenza_id=utenza.id,
                particella_id=anomalia.particella_id,
                anno_campagna=anomalia.anno_campagna,
                tipo=anomalia.tipo,
                severita=anomalia.severita,
                descrizione=anomalia.descrizione,
                status=anomalia.status,
                denominazione=utenza.denominazione,
                codice_fiscale=utenza.codice_fiscale,
                codice_fiscale_raw=utenza.codice_fiscale_raw,
                num_distretto=utenza.num_distretto,
                nome_comune=utenza.nome_comune,
                sezione_catastale=utenza.sezione_catastale,
                foglio=utenza.foglio,
                particella=utenza.particella,
                subalterno=utenza.subalterno,
                error_code=str(validation.get("error_code")) if validation.get("error_code") else None,
                suggested_codice_fiscale=suggested_cf,
                created_at=anomalia.created_at,
            )
        )

    return CatAnomaliaCfWizardListResponse(items=items, total=int(total or 0), page=page, page_size=page_size)


@router.get("/wizard/comune/items", response_model=CatAnomaliaComuneWizardListResponse)
def list_comune_wizard_items(
    status_filter: str = Query("aperta", alias="status"),
    anno: int | None = Query(None),
    distretto: str | None = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=200),
    db: Session = Depends(get_db),
    _: ApplicationUser = Depends(require_admin_user),
) -> CatAnomaliaComuneWizardListResponse:
    query = (
        select(CatAnomalia, CatUtenzaIrrigua)
        .join(CatUtenzaIrrigua, CatUtenzaIrrigua.id == CatAnomalia.utenza_id)
        .where(CatAnomalia.tipo.in_(sorted(COMUNE_WIZARD_TYPES)))
        .order_by(desc(CatAnomalia.created_at))
    )
    count_query = (
        select(func.count())
        .select_from(CatAnomalia)
        .join(CatUtenzaIrrigua, CatUtenzaIrrigua.id == CatAnomalia.utenza_id)
        .where(CatAnomalia.tipo.in_(sorted(COMUNE_WIZARD_TYPES)))
    )
    query = _apply_anomalie_filters(
        query,
        tipo=None,
        status_filter=status_filter,
        severita=None,
        anno=anno,
        distretto=distretto,
    )
    count_query = _apply_anomalie_filters(
        count_query,
        tipo=None,
        status_filter=status_filter,
        severita=None,
        anno=anno,
        distretto=distretto,
    )

    rows = db.execute(query.offset((page - 1) * page_size).limit(page_size)).all()
    total = db.execute(count_query).scalar_one()
    items: list[CatAnomaliaComuneWizardItemResponse] = []
    for anomalia, utenza in rows:
        items.append(
            CatAnomaliaComuneWizardItemResponse(
                anomalia_id=anomalia.id,
                utenza_id=utenza.id,
                anno_campagna=anomalia.anno_campagna,
                tipo=anomalia.tipo,
                severita=anomalia.severita,
                descrizione=anomalia.descrizione,
                status=anomalia.status,
                denominazione=utenza.denominazione,
                nome_comune=utenza.nome_comune,
                cod_comune_capacitas=utenza.cod_comune_capacitas,
                source_cod_comune_capacitas=_extract_source_comune_code(anomalia, utenza),
                num_distretto=utenza.num_distretto,
                sezione_catastale=utenza.sezione_catastale,
                foglio=utenza.foglio,
                particella=utenza.particella,
                subalterno=utenza.subalterno,
                candidates=_build_comune_candidates(db, anomalia, utenza)[:10],
                created_at=anomalia.created_at,
            )
        )

    return CatAnomaliaComuneWizardListResponse(items=items, total=int(total or 0), page=page, page_size=page_size)


@router.get("/wizard/particella/items", response_model=CatAnomaliaParticellaWizardListResponse)
def list_particella_wizard_items(
    status_filter: str = Query("aperta", alias="status"),
    anno: int | None = Query(None),
    distretto: str | None = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=200),
    db: Session = Depends(get_db),
    _: ApplicationUser = Depends(require_admin_user),
) -> CatAnomaliaParticellaWizardListResponse:
    query = (
        select(CatAnomalia, CatUtenzaIrrigua)
        .join(CatUtenzaIrrigua, CatUtenzaIrrigua.id == CatAnomalia.utenza_id)
        .where(CatAnomalia.tipo.in_(sorted(PARTICELLA_WIZARD_TYPES)))
        .order_by(desc(CatAnomalia.created_at))
    )
    count_query = (
        select(func.count())
        .select_from(CatAnomalia)
        .join(CatUtenzaIrrigua, CatUtenzaIrrigua.id == CatAnomalia.utenza_id)
        .where(CatAnomalia.tipo.in_(sorted(PARTICELLA_WIZARD_TYPES)))
    )
    query = _apply_anomalie_filters(
        query,
        tipo=None,
        status_filter=status_filter,
        severita=None,
        anno=anno,
        distretto=distretto,
    )
    count_query = _apply_anomalie_filters(
        count_query,
        tipo=None,
        status_filter=status_filter,
        severita=None,
        anno=anno,
        distretto=distretto,
    )

    rows = db.execute(query.offset((page - 1) * page_size).limit(page_size)).all()
    total = db.execute(count_query).scalar_one()
    items: list[CatAnomaliaParticellaWizardItemResponse] = []
    for anomalia, utenza in rows:
        items.append(
            CatAnomaliaParticellaWizardItemResponse(
                anomalia_id=anomalia.id,
                utenza_id=utenza.id,
                anno_campagna=anomalia.anno_campagna,
                tipo=anomalia.tipo,
                severita=anomalia.severita,
                descrizione=anomalia.descrizione,
                status=anomalia.status,
                denominazione=utenza.denominazione,
                nome_comune=utenza.nome_comune,
                sezione_catastale=utenza.sezione_catastale,
                foglio=utenza.foglio,
                particella=utenza.particella,
                subalterno=utenza.subalterno,
                cod_comune_capacitas=utenza.cod_comune_capacitas,
                num_distretto=utenza.num_distretto,
                candidates=_build_particella_candidates(db, utenza)[:10],
                created_at=anomalia.created_at,
            )
        )

    return CatAnomaliaParticellaWizardListResponse(items=items, total=int(total or 0), page=page, page_size=page_size)


class _WizardApplyItem(Protocol):
    anomalia_id: UUID
    note_operatore: str | None


WizardItemT = TypeVar("WizardItemT", bound=_WizardApplyItem)


@dataclass(frozen=True)
class _WizardSpec(Generic[WizardItemT]):
    types: set[str]
    label: str
    default_note: str
    apply_item: Callable[[Session, WizardItemT, CatAnomalia], CatUtenzaIrrigua]
    link_particella: bool = False


def _load_wizard_anomalia(db: Session, anomalia_id: UUID, spec: _WizardSpec[WizardItemT]) -> CatAnomalia:
    anomalia = db.get(CatAnomalia, anomalia_id)
    if anomalia is None:
        raise HTTPException(status_code=404, detail=f"Anomalia {anomalia_id} not found")
    if anomalia.tipo not in spec.types:
        raise HTTPException(status_code=409, detail=f"Anomalia {anomalia_id} is not supported by {spec.label} wizard")
    if anomalia.utenza_id is None:
        raise HTTPException(status_code=409, detail=f"Anomalia {anomalia_id} has no utenza linked")
    return anomalia


def _load_wizard_utenza(db: Session, anomalia: CatAnomalia) -> CatUtenzaIrrigua:
    utenza = db.get(CatUtenzaIrrigua, anomalia.utenza_id)
    if utenza is None:
        raise HTTPException(status_code=404, detail=f"Utenza {anomalia.utenza_id} not found")
    return utenza


def _apply_wizard_items(
    db: Session,
    items: Sequence[WizardItemT],
    current_user: ApplicationUser,
    spec: _WizardSpec[WizardItemT],
) -> tuple[int, int]:
    """Shared skeleton of the wizard apply routes: returns (updated utenze, closed anomalies)."""
    if not items:
        raise HTTPException(status_code=422, detail="No wizard items provided")

    seen_ids: set[UUID] = set()
    updated_utenze: set[UUID] = set()
    closed_anomalies = 0

    for item in items:
        if item.anomalia_id in seen_ids:
            raise HTTPException(status_code=422, detail="Duplicate anomaly ids are not allowed in wizard apply")
        seen_ids.add(item.anomalia_id)

        anomalia = _load_wizard_anomalia(db, item.anomalia_id, spec)
        utenza = spec.apply_item(db, item, anomalia)
        db.add(utenza)
        updated_utenze.add(utenza.id)

        related = db.execute(
            select(CatAnomalia).where(
                CatAnomalia.utenza_id == utenza.id,
                CatAnomalia.tipo.in_(sorted(spec.types)),
                CatAnomalia.status == "aperta",
            )
        ).scalars().all()
        note = item.note_operatore.strip() if item.note_operatore and item.note_operatore.strip() else spec.default_note
        for related_anomalia in related:
            if spec.link_particella:
                related_anomalia.particella_id = utenza.particella_id
            related_anomalia.status = "chiusa"
            related_anomalia.note_operatore = note
            related_anomalia.assigned_to = current_user.id
            db.add(related_anomalia)
            closed_anomalies += 1

    db.commit()
    return len(updated_utenze), closed_anomalies


def _apply_cf_wizard_item(
    db: Session, item: CatAnomaliaCfWizardApplyItemInput, anomalia: CatAnomalia
) -> CatUtenzaIrrigua:
    validation = validate_codice_fiscale(item.codice_fiscale)
    normalized_cf = validation.get("cf_normalizzato")
    if not bool(validation.get("is_valid")) or not isinstance(normalized_cf, str):
        raise HTTPException(
            status_code=422,
            detail=f"Codice fiscale non valido per anomalia {item.anomalia_id}: {validation.get('error_code') or 'CHECKSUM_ERRATO'}",
        )

    utenza = _load_wizard_utenza(db, anomalia)
    utenza.codice_fiscale = normalized_cf
    utenza.codice_fiscale_raw = normalized_cf
    utenza.anomalia_cf_invalido = False
    utenza.anomalia_cf_mancante = False
    return utenza


CF_WIZARD = _WizardSpec(
    CF_WIZARD_TYPES,
    "CF",
    "Correzione CF tramite wizard anomalie",
    _apply_cf_wizard_item,
)


@router.post("/wizard/cf/apply", response_model=CatAnomaliaCfWizardApplyResponse)
def apply_cf_wizard(
    payload: CatAnomaliaCfWizardApplyInput,
    db: Session = Depends(get_db),
    current_user: ApplicationUser = Depends(require_admin_user),
) -> CatAnomaliaCfWizardApplyResponse:
    updated_utenze, closed_anomalies = _apply_wizard_items(
        db, payload.items, current_user, CF_WIZARD
    )
    return CatAnomaliaCfWizardApplyResponse(
        applied_count=len(payload.items),
        updated_utenze=updated_utenze,
        closed_anomalies=closed_anomalies,
    )


def _apply_comune_wizard_item(
    db: Session, item: CatAnomaliaComuneWizardApplyItemInput, anomalia: CatAnomalia
) -> CatUtenzaIrrigua:
    utenza = _load_wizard_utenza(db, anomalia)
    comune = db.get(CatComune, item.comune_id)
    if comune is None:
        raise HTTPException(status_code=404, detail=f"Comune {item.comune_id} not found")

    allowed_candidate_ids = {candidate.id for candidate in _build_comune_candidates(db, anomalia, utenza)}
    if item.comune_id not in allowed_candidate_ids:
        raise HTTPException(status_code=409, detail=f"Comune {item.comune_id} is not a valid candidate for anomalia {item.anomalia_id}")

    utenza.comune_id = comune.id
    utenza.cod_comune_capacitas = comune.cod_comune_capacitas
    utenza.nome_comune = comune.nome_comune
    utenza.anomalia_comune_invalido = False
    return utenza


COMUNE_WIZARD = _WizardSpec(
    COMUNE_WIZARD_TYPES,
    "comune",
    "Correzione comune tramite wizard anomalie",
    _apply_comune_wizard_item,
)


@router.post("/wizard/comune/apply", response_model=CatAnomaliaComuneWizardApplyResponse)
def apply_comune_wizard(
    payload: CatAnomaliaComuneWizardApplyInput,
    db: Session = Depends(get_db),
    current_user: ApplicationUser = Depends(require_admin_user),
) -> CatAnomaliaComuneWizardApplyResponse:
    updated_utenze, closed_anomalies = _apply_wizard_items(
        db, payload.items, current_user, COMUNE_WIZARD
    )
    return CatAnomaliaComuneWizardApplyResponse(
        applied_count=len(payload.items),
        updated_utenze=updated_utenze,
        closed_anomalies=closed_anomalies,
    )


def _apply_particella_wizard_item(
    db: Session, item: CatAnomaliaParticellaWizardApplyItemInput, anomalia: CatAnomalia
) -> CatUtenzaIrrigua:
    utenza = _load_wizard_utenza(db, anomalia)
    particella = db.get(CatParticella, item.particella_id)
    if particella is None:
        raise HTTPException(status_code=404, detail=f"Particella {item.particella_id} not found")
    if not particella.is_current:
        raise HTTPException(status_code=409, detail=f"Particella {item.particella_id} is not current")

    allowed_candidate_ids = {candidate.id for candidate in _build_particella_candidates(db, utenza)}
    if item.particella_id not in allowed_candidate_ids:
        raise HTTPException(status_code=409, detail=f"Particella {item.particella_id} is not a valid candidate for anomalia {item.anomalia_id}")

    utenza.particella_id = particella.id
    utenza.cod_comune_capacitas = particella.cod_comune_capacitas
    utenza.nome_comune = particella.nome_comune
    utenza.sezione_catastale = particella.sezione_catastale
    utenza.foglio = particella.foglio
    utenza.particella = particella.particella
    utenza.subalterno = particella.subalterno
    utenza.anomalia_particella_assente = False
    return utenza


PARTICELLA_WIZARD = _WizardSpec(
    PARTICELLA_WIZARD_TYPES,
    "particella",
    "Collegamento particella tramite wizard anomalie",
    _apply_particella_wizard_item,
    link_particella=True,
)


@router.post("/wizard/particella/apply", response_model=CatAnomaliaParticellaWizardApplyResponse)
def apply_particella_wizard(
    payload: CatAnomaliaParticellaWizardApplyInput,
    db: Session = Depends(get_db),
    current_user: ApplicationUser = Depends(require_admin_user),
) -> CatAnomaliaParticellaWizardApplyResponse:
    updated_utenze, closed_anomalies = _apply_wizard_items(
        db, payload.items, current_user, PARTICELLA_WIZARD
    )
    return CatAnomaliaParticellaWizardApplyResponse(
        applied_count=len(payload.items),
        updated_utenze=updated_utenze,
        closed_anomalies=closed_anomalies,
    )


@router.patch("/{anomalia_id}", response_model=CatAnomaliaResponse)
def update_anomalia(
    anomalia_id: UUID,
    payload: CatAnomaliaUpdateInput,
    db: Session = Depends(get_db),
    _: ApplicationUser = Depends(require_admin_user),
):
    item = db.get(CatAnomalia, anomalia_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Anomalia not found")

    if payload.status is not None:
        item.status = payload.status
    if payload.note_operatore is not None:
        item.note_operatore = payload.note_operatore
    if payload.assigned_to is not None:
        item.assigned_to = payload.assigned_to
    if payload.segnalazione_id is not None:
        item.segnalazione_id = payload.segnalazione_id

    db.add(item)
    db.commit()
    db.refresh(item)
    utenza = db.get(CatUtenzaIrrigua, item.utenza_id) if item.utenza_id is not None else None
    return _serialize_anomalia(item, utenza)
