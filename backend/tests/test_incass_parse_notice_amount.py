"""Characterization of ``_parse_notice_amount`` (slice W1250).

The oracle is a verbatim copy of the parser before W1250 removed two
redundant branches (``if not raw`` and the NaN guard); the differential test
compares it with the runtime function on every short string over an alphabet
of digits, separators, sign, letters and spaces.
"""

import math
import re
from decimal import Decimal
from itertools import product

import pytest

from app.services.elaborazioni_capacitas_incass import _parse_notice_amount


def _original_parse_notice_amount(value):
    if not value:
        return None
    raw = re.sub(r"[^\d,.-]", "", str(value).strip())
    if not raw:
        return None
    normalized = raw
    if "," in raw:
        normalized = raw.replace(".", "").replace(",", ".")
    elif "." in raw:
        parts = raw.split(".")
        if len(parts) > 2:
            decimal_like = len(parts[-1]) != 3
            normalized = f"{''.join(parts[:-1])}.{parts[-1]}" if decimal_like else "".join(parts)
    try:
        parsed = float(normalized)
    except ValueError:
        return None
    return parsed if parsed == parsed else None


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        (None, None),
        ("", None),
        ("abc", None),
        ("nan", None),
        ("NaN", None),
        ("inf", None),
        ("€", None),
        (" .. ", None),
        (",", None),
        (".", None),
        ("-", None),
        ("1--2", None),
        ("0", 0.0),
        ("0,00", 0.0),
        ("-12,50", -12.5),
        ("€ 1.234,56", 1234.56),
        ("12.50", 12.5),
        ("12.345", 12.345),
        ("1.234.56", 1234.56),
        ("1.234.567", 1234567.0),
        ("1..2", 1.2),
        ("1e5", 15.0),
        (Decimal("0"), None),
        (Decimal("10.00"), 10.0),
        (Decimal("NaN"), None),
        (Decimal("-Infinity"), None),
    ],
)
def test_parse_notice_amount_table(value, expected) -> None:
    assert _parse_notice_amount(value) == expected


def test_parse_notice_amount_overflow_is_infinite_not_none() -> None:
    parsed = _parse_notice_amount("1" * 400)
    assert parsed is not None
    assert math.isinf(parsed)


def test_parse_notice_amount_matches_original_on_short_strings() -> None:
    alphabet = "01,.-x "
    checked = 0
    for length in range(7):
        for chars in product(alphabet, repeat=length):
            value = "".join(chars)
            assert _parse_notice_amount(value) == _original_parse_notice_amount(value), value
            checked += 1
    assert checked == sum(len(alphabet) ** length for length in range(7))
