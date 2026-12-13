"""Characterization of the label target value reader (slice R721).

Synthetic HTML only: no portal, no network, no credentials.
"""

from __future__ import annotations

import pytest

from app.modules.elaborazioni.bonifica_oristanese.apps.refuels.client import _extract_labeled_values


@pytest.mark.parametrize(
    ("html", "expected"),
    [
        pytest.param(
            '<label for="n">Note</label><p>x</p><textarea id="n">  a\n b </textarea>',
            {"note": "a b"},
            id="label-for-textarea-by-id",
        ),
        pytest.param(
            '<label for="m">Mezzo</label><select id="m"><option selected>&nbsp;Fiat&nbsp;</option></select>',
            {"mezzo": "Fiat"},
            id="label-for-select-by-id-nbsp",
        ),
        pytest.param(
            '<label for="m">Mezzo</label><select id="m"><option selected value="3"> </option></select>',
            {},
            id="label-select-ignores-option-value",
        ),
        pytest.param(
            "<label>&nbsp;Litri&#160;Erogati&nbsp;</label><input value='&nbsp;12,5&#160;'>",
            {"litri erogati": "12,5"},
            id="nbsp-in-label-and-value",
        ),
        pytest.param(
            "<label>Km<input value='5' placeholder='p'><label>Ore</label><input placeholder='8'",
            {"kmore": "5"},
            id="malformed-unclosed-label-nests-next-label",
        ),
        pytest.param(
            "<label>Km</label><input value='0'>",
            {"km": "0"},
            id="input-zero-value-kept",
        ),
        pytest.param(
            "<label>Km</label><button value='b'></button><input value='7'>",
            {"km": "7"},
            id="next-field-skips-non-field-tags",
        ),
    ],
)
def test_label_target_value_characterization(html: str, expected: dict[str, str]) -> None:
    assert _extract_labeled_values(html) == expected
