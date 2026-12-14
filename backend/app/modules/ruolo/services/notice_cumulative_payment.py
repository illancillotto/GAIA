"""Post a full cumulative payment once and allocate it to its original positions."""

from decimal import Decimal

from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError

from app.modules.ruolo.models import RuoloAvviso, RuoloTributiPayment
from app.modules.ruolo.notice_cumulative_models import CumulativeNotice, CumulativePosition
from app.modules.ruolo.services.poste_dispatch_state import DispatchConflict, DispatchNotFound

PAYMENT_SOURCE = "gaia_cumulativo"


def waived_amounts(payload):
    """Surcharge and interest left out of each position, by avviso id: the payment settles them."""
    return {
        position["id"]: Decimal(position.get("waived_amount") or 0)
        for position in payload.get("avvisi", [])
    }


def register(db, *, number, amount, reference, paid_at, actor_id):
    from app.modules.ruolo.services.notice_cumulative_retirement import retire_copies

    row = db.scalar(
        select(CumulativeNotice)
        .where(or_(CumulativeNotice.number == number, CumulativeNotice.payment_code == number))
        .with_for_update()
    )
    if row is None:
        raise DispatchNotFound("Cumulativo non trovato")
    if row.status == "paid" and row.payment_reference == reference and row.total == amount:
        return {"number": row.number, "status": row.status}
    if row.status != "generated" or row.total != amount:
        raise DispatchConflict("Serve un cumulativo da pagare e l'intero importo del bollettino")
    _reserve_reference(db, row, reference)
    retire_copies(db, row.id, actor_id)
    _allocate(db, row, reference, paid_at, actor_id)
    row.status = "paid"
    db.flush()
    return {"number": row.number, "status": row.status}


def _reserve_reference(db, row, reference):
    row.payment_reference = reference
    try:
        db.flush()
    except IntegrityError as exc:
        raise DispatchConflict("Riferimento di accredito già registrato") from exc


def _allocate(db, row, reference, paid_at, actor_id):
    from app.modules.ruolo.tributi_repositories import (
        create_payment,
        get_tributi_avviso,
        refresh_avviso_status_summary,
    )

    positions = db.execute(
        select(CumulativePosition, RuoloAvviso)
        .join(RuoloAvviso, RuoloAvviso.id == CumulativePosition.avviso_id)
        .where(CumulativePosition.notice_id == row.id)
        .order_by(RuoloAvviso.id)
        .with_for_update()
    ).all()
    waived = waived_amounts(row.draft["payload"])
    for position, avviso in positions:
        current = get_tributi_avviso(db, avviso.id)
        expected = position.amount + waived.get(str(avviso.id), Decimal(0))
        if Decimal(str(current["saldo_amount"] or 0)) != expected:
            raise DispatchConflict("Il saldo di una posizione è cambiato: riconcilia il pagamento")
    for position, avviso in positions:
        payment = create_payment(
            db,
            avviso=avviso,
            amount=position.amount,
            paid_at=paid_at,
            payment_reference=f"{row.number}:{avviso.id}",
            source=PAYMENT_SOURCE,
            raw_payload_json={"cumulative_id": str(row.id), "reference": reference},
            created_by=actor_id,
        )
        position.payment_id = payment.id
    db.flush()
    for _, avviso in positions:
        refresh_avviso_status_summary(db, avviso, updated_by=actor_id)


def _confirmed_positions(db, rows):
    candidates = [row[0].id for row in rows if row.has_cumulative_payment]
    if not candidates:
        return set()
    return set(
        db.scalars(
            select(CumulativePosition.avviso_id)
            .join(RuoloTributiPayment, RuoloTributiPayment.id == CumulativePosition.payment_id)
            .where(
                CumulativePosition.avviso_id.in_(candidates),
                RuoloTributiPayment.avviso_id == CumulativePosition.avviso_id,
                RuoloTributiPayment.source == PAYMENT_SOURCE,
                RuoloTributiPayment.status == "valid",
            )
        )
    )


def _settled_core(core):
    if core["payment_status"] == "overpaid":
        return core
    paid = max(core["paid_amount"], core["adjusted_due_amount"])
    return {
        **core,
        "paid_amount": paid,
        "saldo_amount": 0.0,
        "principal_saldo_amount": 0.0,
        "payment_status": "paid",
    }


def merge_confirmation(db, rows, by_avviso):
    for identity in _confirmed_positions(db, rows):
        by_avviso[identity] = _settled_core(by_avviso[identity])
    return by_avviso
