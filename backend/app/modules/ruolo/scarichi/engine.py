"""Deterministic allocation in Decimal. No database, no clock, no year-specific rule.

weighted = surface x category index x basin index
amount of a payer = amount to allocate x payer weighted / total weighted

Rounding (rules version below): half-up to the cent once, on the payer total.
The residual is reported and never distributed.
"""

import json
from collections import defaultdict
from dataclasses import dataclass, field
from decimal import ROUND_HALF_UP, Decimal, localcontext
from hashlib import sha256

RULES_VERSION = "proporzionale-1"
CENT = Decimal("0.01")


class AllocationError(ValueError):
    """Inputs that cannot produce an amount; every problem is listed."""


@dataclass(frozen=True)
class AreaInput:
    key: str
    tax_code: str
    category: str
    basin: str
    surface: Decimal
    details: dict = field(default_factory=dict)


@dataclass(frozen=True)
class PayerResult:
    tax_code: str
    surface: Decimal
    weighted: Decimal
    amount: Decimal
    lines: list[dict]


@dataclass(frozen=True)
class Allocation:
    amount: Decimal
    weighted_total: Decimal
    allocated: Decimal
    input_hash: str
    payers: list[PayerResult]

    @property
    def residual(self) -> Decimal:
        return self.amount - self.allocated

    @property
    def coefficient(self) -> Decimal:
        return coefficient(self.amount, self.weighted_total)


def coefficient(amount: Decimal, weighted_total: Decimal) -> Decimal:
    return (amount / weighted_total).quantize(Decimal("1e-16"))


def number(value: Decimal) -> str:
    """Canonical text: 2, 2.0 and 2.000000 are the same input."""
    return format(value.normalize(), "f")


def _problems(amount, categories, basins, areas):
    if amount is None or amount <= 0:
        yield "Importo da ripartire mancante o non positivo"
    if not areas:
        yield "Nessuna superficie da ripartire"
    for kind, indexes in (("tipologia", categories), ("bacino", basins)):
        for code, value in indexes.items():
            if value <= 0:
                yield f"Indice {kind} non valido: {code}"
    for area in areas:
        if area.surface <= 0:
            yield f"Superficie non positiva: {area.key}"
        if area.category not in categories:
            yield f"Indice tipologia mancante: {area.category}"
        if area.basin not in basins:
            yield f"Indice bacino mancante: {area.basin}"


def _hash(amount, categories, basins, areas) -> str:
    payload = [
        RULES_VERSION,
        number(amount),
        sorted((code, number(value)) for code, value in categories.items()),
        sorted((code, number(value)) for code, value in basins.items()),
        [[a.key, a.tax_code, a.category, a.basin, number(a.surface)] for a in areas],
    ]
    return sha256(json.dumps(payload, ensure_ascii=False).encode()).hexdigest()


def allocate(
    amount: Decimal | None,
    categories: dict[str, Decimal],
    basins: dict[str, Decimal],
    areas: list[AreaInput],
) -> Allocation:
    problems = list(dict.fromkeys(_problems(amount, categories, basins, areas)))
    if problems:
        raise AllocationError("; ".join(problems[:20]))
    areas = sorted(areas, key=lambda area: area.key)
    with localcontext() as context:
        context.prec = 50
        groups: dict[str, list[tuple[AreaInput, Decimal]]] = defaultdict(list)
        for area in areas:
            weight = area.surface * categories[area.category] * basins[area.basin]
            groups[area.tax_code].append((area, weight))
        total = sum(weight for rows in groups.values() for _, weight in rows)
        payers = []
        for tax_code, rows in sorted(groups.items()):
            weighted = sum(weight for _, weight in rows)
            payers.append(
                PayerResult(
                    tax_code=tax_code,
                    surface=sum(area.surface for area, _ in rows),
                    weighted=weighted,
                    amount=(amount * weighted / total).quantize(CENT, ROUND_HALF_UP),
                    lines=[
                        {
                            **area.details,
                            "category": area.category,
                            "basin": area.basin,
                            "surface": number(area.surface),
                            "category_index": number(categories[area.category]),
                            "basin_index": number(basins[area.basin]),
                            "weighted": number(weight),
                            "amount": str((amount * weight / total).quantize(Decimal("1e-6"))),
                        }
                        for area, weight in rows
                    ],
                )
            )
    return Allocation(
        amount=amount,
        weighted_total=total,
        allocated=sum(payer.amount for payer in payers),
        input_hash=_hash(amount, categories, basins, areas),
        payers=payers,
    )
