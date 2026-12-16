"""Arricchisce le righe della lista avvisi con lo stato di pagamento di Tributi."""

from typing import Any

from sqlalchemy.orm import Session

from app.modules.ruolo.tributi_accounting_query import load_payment_overview


def attach_payment_overview(db: Session, rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    payments = load_payment_overview(db, [row["avviso"] for row in rows])
    return [{**row, "payment": payments.get(row["avviso"].id)} for row in rows]
