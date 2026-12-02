"""Validate complete source notices and preserve their financial position snapshots."""

from decimal import Decimal
from uuid import UUID

from sqlalchemy import String, cast, func, select

from app.modules.ruolo.models import RuoloAvviso
from app.modules.ruolo.models import RuoloTributiReminderBatchItem as Item
from app.modules.ruolo.notice_cumulative_models import CumulativePosition
from app.modules.ruolo.notice_register_models import NoticeDocument, NoticePosition
from app.modules.ruolo.services.notice_eligibility import _step_assigned_avviso_ids
from app.modules.ruolo.services.notice_recipient_copy import _validate_original
from app.modules.ruolo.services.poste_dispatch_state import DispatchConflict
from app.modules.ruolo.services.tributi_reminder_service import GAIA_PROPOSAL_TEMPLATE_KEY

AMOUNTS = ("due_amount", "paid_amount", "saldo_amount", "surcharge_amount", "interest_amount")


def search(db, term):
    payload = Item.payload_json
    query = select(Item).where(
        Item.status == "generated",
        payload["template_path"].as_string() == GAIA_PROPOSAL_TEMPLATE_KEY,
        payload["notice_number"].as_string() != "",
        payload["heir_delivery"]["reference"].as_string().is_(None),
        (
            payload["notice_number"].as_string().icontains(term, autoescape=True)
            | Item.display_name.icontains(term, autoescape=True)
            | Item.codice_fiscale.icontains(term, autoescape=True)
            | _matches_utenza(term)
        ),
    )
    return [
        {
            "id": item.id,
            "number": item.payload_json["notice_number"],
            "name": item.display_name,
            "years": item.years_json,
            "tax_code": item.codice_fiscale,
        }
        for item in db.scalars(query.order_by(Item.created_at.desc(), Item.id).limit(30))
    ]


def _matches_utenza(term):
    return (
        select(NoticePosition.id)
        .join(NoticeDocument)
        .join(RuoloAvviso)
        .where(
            _registered_batch_item(),
            RuoloAvviso.codice_utenza.icontains(term, autoescape=True),
        )
        .exists()
    )


def load(db, source_ids):
    sources = db.scalars(
        select(Item).where(Item.id.in_(source_ids)).order_by(Item.id).with_for_update()
    ).all()
    if len(sources) != len(source_ids):
        raise DispatchConflict("Uno o più avvisi di origine non sono disponibili")
    rows = [_source(db, item) for item in sources]
    ids = [row["id"] for source in rows for row in source["positions"]]
    if len(ids) != len(set(ids)):
        raise DispatchConflict("Una posizione è presente in più avvisi selezionati")
    claims = select(CumulativePosition.avviso_id).where(
        CumulativePosition.avviso_id.in_(map(UUID, ids))
    )
    if db.scalar(claims.limit(1)) is not None:
        raise DispatchConflict("Una posizione è già inclusa in un cumulativo")
    _ensure_unshared(db, source_ids, ids)
    return rows


def _registered_batch_item():
    item_key = func.replace(cast(Item.id, String), "-", "")
    document_key = func.replace(NoticeDocument.source_key, "-", "")
    return (NoticeDocument.source_system == "gaia_batch_item") & (document_key == item_key)


def _ensure_unshared(db, source_ids, position_ids):
    query = (
        select(NoticePosition.id)
        .join(NoticeDocument)
        .join(Item, _registered_batch_item())
        .where(
            NoticePosition.avviso_id.in_(map(UUID, position_ids)),
            NoticeDocument.reconciled_into_id.is_(None),
            Item.status == "generated",
            Item.id.not_in(source_ids),
        )
        .limit(1)
    )
    if db.scalar(query) is not None:
        raise DispatchConflict("Una posizione compare anche in un altro avviso GAIA ancora attivo")


def _source(db, item):
    payload = item.payload_json or {}
    if item.status != "generated" or "heir_delivery" in payload:
        raise DispatchConflict("Seleziona avvisi originali ancora disponibili")
    _validate_original(db, item)
    positions = _positions(db, item)
    subjects = {position.subject_id for position in positions}
    if len(subjects) != 1 or None in subjects:
        raise DispatchConflict("L'avviso deve avere un intestatario univoco collegato a Utenze")
    return {
        "id": str(item.id),
        "number": str(payload["notice_number"]),
        "name": payload["display_name"],
        "tax_code": item.codice_fiscale,
        "subject_id": str(subjects.pop()),
        "years": item.years_json,
        "positions": _snapshots(db, item, positions),
    }


def _positions(db, item):
    return db.scalars(
        select(RuoloAvviso)
        .join(NoticePosition, NoticePosition.avviso_id == RuoloAvviso.id)
        .join(NoticeDocument, NoticeDocument.id == NoticePosition.document_id)
        .where(
            NoticeDocument.source_system == "gaia_batch_item",
            NoticeDocument.source_key == str(item.id),
            NoticeDocument.document_number == str(item.payload_json["notice_number"]),
            NoticeDocument.reconciled_into_id.is_(None),
        )
        .order_by(RuoloAvviso.id)
        .with_for_update(of=RuoloAvviso)
    ).all()


def _snapshots(db, item, positions):
    snapshots = {str(row["id"]): row for row in item.payload_json.get("avvisi", [])}
    ids = {str(row.id) for row in positions}
    if {row.id for row in positions} & _step_assigned_avviso_ids(db):
        raise DispatchConflict("Una posizione è ancora in gestione STEP")
    if not ids or ids != set(item.avviso_ids_json) or ids != snapshots.keys():
        raise DispatchConflict("Le posizioni dell'avviso non coincidono con il Registro")
    return [_snapshot(db, position, snapshots[str(position.id)]) for position in positions]


def _snapshot(db, position, saved):
    from app.modules.ruolo.tributi_repositories import get_tributi_avviso

    current = get_tributi_avviso(db, position.id)
    balance = Decimal(str(current["saldo_amount"] or 0))
    if balance <= 0 or current["payment_status"] in {"paid", "overpaid"}:
        raise DispatchConflict("Una posizione selezionata risulta già saldata")
    current["due_amount"] = current["adjusted_due_amount"]
    amounts = {
        key: str(Decimal(str(current.get(key) or 0)).quantize(Decimal("0.01"))) for key in AMOUNTS
    }
    return {
        **saved,
        **amounts,
        "anno_tributario": position.anno_tributario,
        "codice_utenza": position.codice_utenza,
        "codice_fiscale": position.codice_fiscale_raw,
    }
