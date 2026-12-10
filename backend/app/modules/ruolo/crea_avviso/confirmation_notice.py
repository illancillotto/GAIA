"""Print and register the definitive notice of one hand-made avviso, whatever its year.

The ordinary reminder flow is not reused as a whole: it only selects GAIA-managed years,
keeps 2022/2023 as private drafts and keeps the inCASS number when a year's rule says so.
A «Crea avviso» notice was already reviewed and confirmed by the operator, it always gets
a GAIA number and is always a definitive, registered document. The candidate is built
with the same blocks as the ordinary flow, so the year's calculation rule (surcharge,
interest, slip) applies exactly as for imported avvisi.
"""

from datetime import UTC, datetime
from typing import Any

from sqlalchemy.orm import Session

from app.modules.ruolo import tributi_repositories as repo
from app.modules.ruolo.crea_avviso.errors import CreaAvvisoError
from app.modules.ruolo.models import (
    RuoloAvviso,
    RuoloTributiReminderBatch,
    RuoloTributiReminderBatchItem,
)
from app.modules.ruolo.services import notice_candidates, notice_drafts, notice_recipient_identity
from app.modules.ruolo.services.candidate_avviso_entry import candidate_avviso_entry
from app.modules.ruolo.services.tributi_notice_registry import reserve_notice_number


class GenerationFailed(CreaAvvisoError):
    """The notice could not be printed or registered: nothing of the confirmation is kept."""

    status = 502


def generate(db: Session, avviso: RuoloAvviso, *, actor_id: int) -> RuoloTributiReminderBatchItem:
    try:
        item = _generate(db, avviso, actor_id)
    except Exception as exc:
        raise GenerationFailed(f"Stampa dell'avviso non riuscita: {exc}") from exc
    if item.status != "generated":
        raise GenerationFailed(f"Stampa dell'avviso non riuscita: {item.error_detail}")
    return item


def _generate(db: Session, avviso: RuoloAvviso, actor_id: int) -> RuoloTributiReminderBatchItem:
    generated_at = datetime.now(UTC)
    candidate = build_candidate(db, avviso)
    batch = RuoloTributiReminderBatch(
        title=f"Crea avviso {avviso.anno_tributario}",
        # Explicitly not private: the operator confirmed this notice in «Crea avviso».
        filters_json={
            "source": "crea_avviso",
            "years": [avviso.anno_tributario],
            notice_drafts.PRIVATE_BATCH_KEY: False,
        },
        template_path=repo.DEFAULT_BATCH_TEMPLATE_PATH,
        notes=f"Avviso {avviso.codice_cnc} creato con «Crea avviso»",
        generated_by=actor_id,
        status="running",
        items_total=1,
        items_generated=0,
        items_failed=0,
        generated_at=generated_at,
    )
    db.add(batch)
    db.flush()
    item = _prepare_item(db, batch, candidate, generated_at)
    repo._generate_prepared_batch_item(db, item=item, candidate=candidate, preview_only=False)
    generated = item.status == "generated"
    batch.items_generated, batch.items_failed = (1, 0) if generated else (0, 1)
    batch.status = "generated" if generated else "failed"
    db.flush()
    return item


def build_candidate(db: Session, avviso: RuoloAvviso) -> dict[str, Any]:
    """The reminder candidate of this single avviso, amounts by the year's calculation rule."""
    query, _, _ = repo._base_tributi_query()
    row = db.execute(query.where(RuoloAvviso.id == avviso.id)).one()
    core = repo._precompute_tributi_effective_cores(db, rows=[row])[avviso.id]
    item = repo._row_to_tributi_item(db, row, core=core)
    tax_code = avviso.codice_fiscale_raw
    subject_id, nas_folder_path = notice_recipient_identity.resolve_archive(
        db, tax_code, avviso.subject_id, repo._resolve_subject_archive
    )
    label = item["annuality_manager_label"]
    candidate = {
        "codice_fiscale": tax_code,
        "display_name": item["display_name"] or avviso.nominativo_raw,
        "comune": repo._first_avviso_comune(db, avviso.id),
        "years": [avviso.anno_tributario],
        "avvisi_count": 1,
        "due_amount": item["adjusted_due_amount"],
        "paid_amount": item["paid_amount"],
        "saldo_amount": item["saldo_amount"],
        "surcharge_amount": item["surcharge_amount"],
        "interest_amount": item["interest_amount"],
        "subject_id": subject_id or avviso.subject_id,
        "nas_folder_path": nas_folder_path,
        "has_nas_folder": bool(nas_folder_path),
        "annuality_managers": [label] if label else [],
        "avvisi": [candidate_avviso_entry(avviso, item)],
    }
    [printed] = notice_candidates.batch_candidates(db, [candidate], [])
    return printed


def _prepare_item(
    db: Session,
    batch: RuoloTributiReminderBatch,
    candidate: dict[str, Any],
    generated_at: datetime,
) -> RuoloTributiReminderBatchItem:
    """Like the ordinary batch item, but always with a reserved GAIA number."""
    emission_year = generated_at.year
    years = candidate["years"]
    reservation = reserve_notice_number(
        db, emission_year=emission_year, candidate=candidate, reference_years=years
    )
    item = RuoloTributiReminderBatchItem(
        batch_id=batch.id,
        notice_number_id=reservation.id,
        subject_id=candidate["subject_id"],
        codice_fiscale=candidate["codice_fiscale"],
        display_name=candidate["display_name"],
        comune_key=candidate["comune"],
        years_json=years,
        avviso_ids_json=[str(avviso["id"]) for avviso in candidate["avvisi"]],
        due_amount=candidate["due_amount"],
        paid_amount=candidate["paid_amount"],
        saldo_amount=candidate["saldo_amount"],
        surcharge_amount=candidate["surcharge_amount"],
        interest_amount=candidate["interest_amount"],
        nas_folder_path=candidate["nas_folder_path"],
        status="pending",
    )
    db.add(item)
    db.flush()
    payload = repo._build_batch_item_payload(
        db,
        candidate,
        template_path=batch.template_path,
        generated_at=generated_at,
        notice_number=reservation.notice_number,
        notice_emission_year=emission_year,
        notice_progressive=reservation.progressive,
        notice_reference_years=years,
    )
    item.payload_json = {**payload, **notice_candidates.payload_overrides(candidate)}
    db.flush()
    return item
