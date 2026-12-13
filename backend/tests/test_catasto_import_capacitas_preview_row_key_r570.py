"""Characterization of the Capacitas preview row key built from an active utenza mapping."""

from decimal import Decimal
from typing import Any

import pandas as pd
import pytest

from app.modules.catasto.services.import_capacitas import _preview_row_key_from_mapping

FULL_MAPPING: dict[str, Any] = {
    "cco": "C001",
    "cod_comune_capacitas": 165,
    "foglio": "12",
    "particella": "345",
    "subalterno": "A",
    "codice_fiscale": "RSSMRA80A01H501U",
    "denominazione": "Rossi Mario",
}


@pytest.mark.parametrize(
    ("mapping", "expected"),
    [
        (FULL_MAPPING, "C001|165|12|345|A|RSSMRA80A01H501U|Rossi Mario"),
        ({}, "||||||"),
        (dict.fromkeys(FULL_MAPPING), "||||||"),
        (dict.fromkeys(FULL_MAPPING, ""), "||||||"),
        (dict.fromkeys(FULL_MAPPING, " "), " | | | | | | "),
        (dict.fromkeys(FULL_MAPPING, 0), "||||||"),
        (dict.fromkeys(FULL_MAPPING, False), "||||||"),
        (dict.fromkeys(FULL_MAPPING, Decimal("0")), "||||||"),
        (dict.fromkeys(FULL_MAPPING, float("nan")), "nan|nan|nan|nan|nan|nan|nan"),
        (dict.fromkeys(FULL_MAPPING, 1.5), "1.5|1.5|1.5|1.5|1.5|1.5|1.5"),
        ({"cod_comune_capacitas": 165.0, "foglio": 7, "num_distretto": 8}, "|165.0|7||||"),
        ({"denominazione": "Rossi", "cco": "C9"}, "C9||||||Rossi"),
        ({"particella": "pd.NA", "subalterno": True}, "|||pd.NA|True||"),
    ],
)
def test_preview_row_key_from_mapping_is_ordered_pipe_join_with_falsy_as_empty(
    mapping: dict[str, Any], expected: str
) -> None:
    assert _preview_row_key_from_mapping(mapping) == expected


def test_preview_row_key_from_mapping_rejects_ambiguous_pandas_na() -> None:
    with pytest.raises(TypeError):
        _preview_row_key_from_mapping({"cco": pd.NA})
