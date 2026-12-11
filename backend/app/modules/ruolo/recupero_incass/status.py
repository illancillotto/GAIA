"""Stato del pagamento ricavato dagli importi: l'export Excel non lo contiene."""

from decimal import Decimal


def payment_status(amounts: dict[str, Decimal]) -> str | None:
    if amounts["importo_rateizzato"]:
        return _installment_status(amounts)
    if amounts["importo_annullato"]:
        return "Annullato"
    if amounts["importo_residuo"] < 0:
        return "Con esubero"
    if amounts["importo_residuo"] == 0:
        return _settled_status(amounts)
    if amounts["importo_riscosso"] or amounts["importo_sgravio"]:
        return "Parzialmente pagato"
    return "Non pagato"


def _installment_status(amounts: dict[str, Decimal]) -> str:
    if amounts["importo_residuo"] == 0:
        return "Rateizzato totalmente pagato"
    if amounts["importo_riscosso"]:
        return "Rateizzato e pagato in parte"
    return "Rateizzato senza pagamenti"


def _settled_status(amounts: dict[str, Decimal]) -> str | None:
    if amounts["importo_riscosso"]:
        return "Pagato"
    return "Totalmente sgravato" if amounts["importo_sgravio"] else None
