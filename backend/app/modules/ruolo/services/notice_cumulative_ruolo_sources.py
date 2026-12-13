"""Find and assemble imported Ruolo positions for a cumulative notice."""

from decimal import Decimal

from sqlalchemy import String, cast, func, or_, select

from app.modules.ruolo.models import RuoloAvviso
from app.modules.ruolo.models import RuoloTributiReminderBatchItem as Item
from app.modules.ruolo.notice_register_models import NoticeDocument, NoticePosition
from app.modules.ruolo.services.candidate_avviso_entry import candidate_avviso_entry
from app.modules.ruolo.services.incass_notice_match import cnc_notice_prefix
from app.modules.ruolo.services.poste_dispatch_state import DispatchConflict
from app.modules.utenze.models import AnagraficaPaymentNotice

AMOUNTS = ("due_amount", "paid_amount", "saldo_amount", "surcharge_amount", "interest_amount")
BREAKDOWN = ("importo_totale_0648", "importo_totale_0668", "importo_totale_0985")


def search(db, term, limit):
    avviso = RuoloAvviso
    query = (
        select(avviso)
        .where(
            avviso.subject_id.is_not(None),
            ~_gaia_source(),
            or_(
                avviso.codice_cnc.icontains(term, autoescape=True),
                avviso.codice_utenza.icontains(term, autoescape=True),
                avviso.nominativo_raw.icontains(term, autoescape=True),
                avviso.codice_fiscale_raw.icontains(term, autoescape=True),
                _matches_incass(term),
            ),
        )
        .order_by(avviso.anno_tributario.desc(), avviso.codice_cnc, avviso.id)
        .limit(limit)
    )
    return [
        {
            "id": row.id,
            "number": row.codice_cnc,
            "name": row.nominativo_raw,
            "years": [row.anno_tributario],
            "tax_code": row.codice_fiscale_raw,
        }
        for row in db.scalars(query)
    ]


def _matches_incass(term):
    notice = AnagraficaPaymentNotice
    avviso = RuoloAvviso
    prefix = cnc_notice_prefix(term)
    cnc = func.replace(avviso.codice_cnc, "01.", "")
    if not prefix.isdigit():
        return False
    return (
        select(notice.id)
        .where(
            notice.source_system == "incass",
            notice.anno == cast(avviso.anno_tributario, String),
            notice.subject_id == avviso.subject_id,
            notice.source_notice_id == prefix,
            func.substr(notice.source_notice_id, 1, func.length(cnc)) == cnc,
        )
        .exists()
    )


def registered_batch_item():
    item_key = func.replace(cast(Item.id, String), "-", "")
    document_key = func.replace(NoticeDocument.source_key, "-", "")
    return (NoticeDocument.source_system == "gaia_batch_item") & (document_key == item_key)


def _gaia_source():
    return (
        select(NoticePosition.id)
        .join(NoticeDocument)
        .join(Item, registered_batch_item())
        .where(
            NoticePosition.avviso_id == RuoloAvviso.id,
            NoticeDocument.reconciled_into_id.is_(None),
            Item.status == "generated",
            Item.payload_json["heir_delivery"]["reference"].as_string().is_(None),
        )
        .exists()
    )


def load(db, source_ids):
    query = select(RuoloAvviso).where(RuoloAvviso.id.in_(source_ids)).order_by(RuoloAvviso.id)
    return list(db.scalars(query.with_for_update()))


def source(db, avviso):
    from app.modules.ruolo.tributi_repositories import _batch_avvisi_payload

    if avviso.subject_id is None:
        raise DispatchConflict("L'avviso deve avere un intestatario collegato a Utenze")
    current = accounting(db, avviso)
    saved = _batch_avvisi_payload(db, [candidate_avviso_entry(avviso, current)])[0]
    return {
        "id": str(avviso.id),
        "number": avviso.codice_cnc,
        "name": current["display_name"],
        "tax_code": avviso.codice_fiscale_raw,
        "subject_id": str(avviso.subject_id),
        "years": [avviso.anno_tributario],
        "ruolo_position": True,
        "positions": [snapshot(avviso, saved, current)],
    }


def accounting(db, position):
    from app.modules.ruolo.tributi_repositories import get_tributi_avviso

    return get_tributi_avviso(db, position.id)


def snapshot(position, saved, current):
    balance = Decimal(str(current["saldo_amount"] or 0))
    if balance <= 0 or current["payment_status"] in {"paid", "overpaid"}:
        raise DispatchConflict("Una posizione selezionata risulta già saldata")
    current["due_amount"] = current["adjusted_due_amount"]
    amounts = {
        key: str(Decimal(str(current.get(key) or 0)).quantize(Decimal("0.01"))) for key in AMOUNTS
    }
    return {
        **(saved | missing_breakdown(position, saved)),
        **amounts,
        "anno_tributario": position.anno_tributario,
        "codice_utenza": position.codice_utenza,
        "codice_fiscale": position.codice_fiscale_raw,
    }


def missing_breakdown(position, saved):
    """Tribute split recovered on the register after the snapshot was taken; saved values win."""
    if any(saved.get(key) is not None for key in BREAKDOWN):
        return {}
    return {
        key: str(Decimal(str(value)).quantize(Decimal("0.01")))
        for key in BREAKDOWN
        if (value := getattr(position, key)) is not None
    }
