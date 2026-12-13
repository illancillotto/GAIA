"""Characterization of ``classify_payment_notice_fields`` (slice R626).

The oracle below is a verbatim copy of the classification logic before the
refactoring; the differential test compares it with the runtime function on
every combination of the synthetic fields.
"""

from datetime import date
from decimal import Decimal
from itertools import product

import pytest

from app.services.elaborazioni_capacitas_incass import (
    _is_paid_like_status,
    _parse_notice_amount,
    classify_payment_notice_fields,
)


def _original_classification(
    *,
    importo_residuo,
    importo_riscosso,
    importo_carico,
    stato_label,
    data_pagamento,
) -> str:
    residuo = _parse_notice_amount(importo_residuo)
    riscosso = _parse_notice_amount(importo_riscosso) or 0
    carico = _parse_notice_amount(importo_carico)
    if (
        (residuo is not None and residuo <= 0.005)
        or data_pagamento is not None
        or _is_paid_like_status(stato_label)
    ):
        return "paid"
    if riscosso > 0.005 or (
        carico is not None and residuo is not None and residuo > 0.005 and residuo < carico
    ):
        return "partial"
    return "unpaid"


AMOUNTS = (
    None,
    "",
    "abc",
    "0",
    "0,00",
    "0.005",
    "0,006",
    "-1",
    "-12,50",
    "10",
    "12.50",
    "100,00",
    "1.234,56",
    "1" * 400,
    Decimal("0"),
    Decimal("0.00"),
    Decimal("0.004"),
    Decimal("-3.00"),
    Decimal("10.00"),
    Decimal("99.99"),
)
STATI = (None, "", "Pagato", "Non pagato", "Parzialmente pagato", "Senza pagamenti")
DATE = (None, date(2026, 1, 31))


def test_classification_matches_original_on_every_field_combination() -> None:
    combos = 0
    for residuo, riscosso, carico, stato, data in product(AMOUNTS, AMOUNTS, AMOUNTS, STATI, DATE):
        fields = {
            "importo_residuo": residuo,
            "importo_riscosso": riscosso,
            "importo_carico": carico,
            "stato_label": stato,
            "data_pagamento": data,
        }
        assert classify_payment_notice_fields(**fields) == _original_classification(**fields), (
            fields
        )
        combos += 1
    assert combos == len(AMOUNTS) ** 3 * len(STATI) * len(DATE)


@pytest.mark.parametrize(
    ("residuo", "riscosso", "carico", "stato", "data", "expected"),
    [
        ("0,00", None, "100,00", None, None, "paid"),
        ("-1", None, None, None, None, "paid"),
        (Decimal("0.004"), None, None, None, None, "paid"),
        (None, None, None, None, date(2026, 1, 31), "paid"),
        ("50,00", "0", "100,00", "Pagato", None, "paid"),
        ("50,00", None, "100,00", None, None, "partial"),
        (None, "10,00", None, None, None, "partial"),
        ("50,00", "0,006", None, "Non pagato", None, "partial"),
        ("100,00", None, "100,00", None, None, "unpaid"),
        ("100,00", "0,005", "50,00", "Senza pagamenti", None, "unpaid"),
        (None, None, "100,00", None, None, "unpaid"),
        (Decimal("0"), None, Decimal("10.00"), None, None, "unpaid"),
        ("1" * 400, None, "1" * 400, None, None, "unpaid"),
    ],
)
def test_classification_table(residuo, riscosso, carico, stato, data, expected) -> None:
    assert (
        classify_payment_notice_fields(
            importo_residuo=residuo,
            importo_riscosso=riscosso,
            importo_carico=carico,
            stato_label=stato,
            data_pagamento=data,
        )
        == expected
    )
