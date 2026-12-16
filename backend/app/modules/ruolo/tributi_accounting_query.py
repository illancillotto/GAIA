"""Accounting SQL used by list, detail and payment reconciliation."""

from collections.abc import Sequence
from typing import Any

from sqlalchemy import case, func, literal, select
from sqlalchemy.orm import Session

from app.modules.ruolo.enums import RuoloTributiPaymentRecordStatus, RuoloTributiPaymentStatus
from app.modules.ruolo.models import (
    RuoloAvviso,
    RuoloTributiAvvisoStatus,
    RuoloTributiNote,
    RuoloTributiPayment,
)
from app.modules.ruolo.services.notice_cumulative_payment import PAYMENT_SOURCE


def _payment_summary_subquery():
    return (
        select(
            RuoloTributiPayment.avviso_id.label("avviso_id"),
            func.coalesce(func.sum(RuoloTributiPayment.amount), 0).label("paid_amount"),
            func.max(RuoloTributiPayment.paid_at).label("last_payment_at"),
            func.max(case((RuoloTributiPayment.source == PAYMENT_SOURCE, 1), else_=0)).label(
                "has_cumulative_payment"
            ),
        )
        .where(RuoloTributiPayment.status == RuoloTributiPaymentRecordStatus.VALID.value)
        .group_by(RuoloTributiPayment.avviso_id)
        .subquery()
    )


def _notes_summary_subquery():
    return (
        select(
            RuoloTributiNote.avviso_id.label("avviso_id"),
            func.count(RuoloTributiNote.id).label("notes_count"),
        )
        .group_by(RuoloTributiNote.avviso_id)
        .subquery()
    )


def _payment_status_expression(paid_amount_expr: Any):
    return case(
        (
            RuoloAvviso.importo_totale_euro.is_(None),
            literal(RuoloTributiPaymentStatus.TO_REVIEW.value),
        ),
        (paid_amount_expr == 0, literal(RuoloTributiPaymentStatus.UNPAID.value)),
        (
            paid_amount_expr < RuoloAvviso.importo_totale_euro,
            literal(RuoloTributiPaymentStatus.PARTIAL.value),
        ),
        (
            paid_amount_expr == RuoloAvviso.importo_totale_euro,
            literal(RuoloTributiPaymentStatus.PAID.value),
        ),
        else_=literal(RuoloTributiPaymentStatus.OVERPAID.value),
    )


def base_tributi_query():
    payment_summary = _payment_summary_subquery()
    notes_summary = _notes_summary_subquery()
    paid_amount_expr = func.coalesce(payment_summary.c.paid_amount, 0)
    payment_status_expr = _payment_status_expression(paid_amount_expr).label(
        "derived_payment_status"
    )
    saldo_expr = case(
        (RuoloAvviso.importo_totale_euro.is_(None), None),
        else_=RuoloAvviso.importo_totale_euro - paid_amount_expr,
    ).label("derived_saldo_amount")

    query = (
        select(
            RuoloAvviso,
            RuoloTributiAvvisoStatus,
            paid_amount_expr.label("paid_amount"),
            payment_summary.c.last_payment_at,
            func.coalesce(notes_summary.c.notes_count, 0).label("notes_count"),
            payment_status_expr,
            saldo_expr,
            payment_summary.c.has_cumulative_payment,
        )
        .outerjoin(payment_summary, payment_summary.c.avviso_id == RuoloAvviso.id)
        .outerjoin(RuoloTributiAvvisoStatus, RuoloTributiAvvisoStatus.avviso_id == RuoloAvviso.id)
        .outerjoin(notes_summary, notes_summary.c.avviso_id == RuoloAvviso.id)
    )
    return query, paid_amount_expr, payment_status_expr


def load_payment_overview(db: Session, avvisi: Sequence[RuoloAvviso]) -> dict[Any, dict[str, Any]]:
    """Stato di pagamento derivato, come in Tributi, per gli avvisi indicati."""
    if not avvisi:
        return {}
    payment_summary = _payment_summary_subquery()
    paid_amount_expr = func.coalesce(payment_summary.c.paid_amount, 0)
    saldo_expr = case(
        (RuoloAvviso.importo_totale_euro.is_(None), None),
        else_=RuoloAvviso.importo_totale_euro - paid_amount_expr,
    )
    query = (
        select(
            RuoloAvviso.id.label("avviso_id"),
            _payment_status_expression(paid_amount_expr).label("payment_status"),
            paid_amount_expr.label("paid_amount"),
            saldo_expr.label("saldo_amount"),
            payment_summary.c.last_payment_at,
        )
        .outerjoin(payment_summary, payment_summary.c.avviso_id == RuoloAvviso.id)
        .where(RuoloAvviso.id.in_([avviso.id for avviso in avvisi]))
    )
    return {row["avviso_id"]: dict(row) for row in db.execute(query).mappings()}
