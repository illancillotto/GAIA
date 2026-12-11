"""Controllo degli incassi: uno spostamento tra avvisi non deve far sparire denaro."""

from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass
from decimal import Decimal

TOLERANCE = Decimal("0.05")
ZERO = Decimal("0.00")


@dataclass(frozen=True)
class CollectedChange:
    codice_fiscale: str
    nominativo: str
    before: Decimal
    after: Decimal

    @property
    def lost(self) -> bool:
        return self.before - self.after > TOLERANCE


def collected(state: dict[str, str | None]) -> Decimal:
    """inCASS registra il riscosso in negativo."""
    return -Decimal(state.get("importo_riscosso") or "0")


def moved_collections(changes: Iterable) -> list[CollectedChange]:
    """Contribuenti con almeno un avviso che perde un incasso, con il saldo complessivo."""
    grouped = defaultdict(list)
    for change in changes:
        grouped[change.codice_fiscale].append(change)
    result = []
    for tax_code, items in sorted(grouped.items()):
        pairs = [(collected(item.before), collected(item.after)) for item in items]
        if any(after < before for before, after in pairs):
            before = sum((pair[0] for pair in pairs), ZERO)
            after = sum((pair[1] for pair in pairs), ZERO)
            result.append(CollectedChange(tax_code, items[0].nominativo, before, after))
    return result
