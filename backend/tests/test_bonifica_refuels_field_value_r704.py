"""Characterization of the refuel detail cell value reader (slice R704).

Synthetic HTML only: no portal, no network, no credentials.
"""

from __future__ import annotations

import pytest
from bs4 import BeautifulSoup

from app.modules.elaborazioni.bonifica_oristanese.apps.refuels.client import (
    _field_value_from_container,
)


def _cell(html: str):
    return BeautifulSoup(f"<table><tr><td>{html}</td></tr></table>", "html.parser").td


@pytest.mark.parametrize(
    ("html", "expected"),
    [
        pytest.param("", None, id="empty-cell"),
        pytest.param("   ", None, id="blank-cell"),
        pytest.param("  testo   libero ", "testo libero", id="plain-text-collapsed"),
        pytest.param("<b>uno</b><i>due</i>", "uno due", id="nested-text-joined-with-space"),
        pytest.param("<input value=' 12 '>", " 12 ", id="input-value-returned-raw"),
        pytest.param(
            "<input value='a' placeholder='b'>", "a", id="input-value-wins-over-placeholder"
        ),
        pytest.param("<input placeholder='segnaposto'>", "segnaposto", id="input-placeholder"),
        pytest.param(
            "<input value='' placeholder='p'>", "p", id="input-empty-value-uses-placeholder"
        ),
        pytest.param("<input> testo", "testo", id="input-without-values-falls-back-to-text"),
        pytest.param("<input value=''>", None, id="input-without-values-and-no-text"),
        pytest.param(
            "<input><select><option value='1'>Uno</option></select>",
            "Uno",
            id="empty-input-falls-through-to-select",
        ),
        pytest.param(
            "<input placeholder=''><textarea> nota </textarea>",
            "nota",
            id="empty-input-falls-through-to-textarea",
        ),
        pytest.param(
            "<textarea>t</textarea><select><option>s</option></select><input value='i'>",
            "i",
            id="input-precedes-select-and-textarea-regardless-of-position",
        ),
        pytest.param(
            "<textarea>t</textarea><select><option>s</option></select>",
            "s",
            id="select-precedes-textarea-regardless-of-position",
        ),
        pytest.param(
            "<input value='primo'><input value='secondo'>",
            "primo",
            id="only-first-input-is-read",
        ),
        pytest.param("<input><input value='secondo'>", None, id="second-input-is-ignored"),
        pytest.param(
            "<div><span><input value='profondo'></span></div>",
            "profondo",
            id="nested-input",
        ),
        pytest.param(
            "<select><option value='1'>A</option><option value='2' selected> Fiat   Panda </option></select>",
            "Fiat Panda",
            id="select-selected-option-text",
        ),
        pytest.param(
            "<select><option value='1'>Primo</option><option value='2'>Secondo</option></select>",
            "Primo",
            id="select-without-selected-uses-first-option",
        ),
        pytest.param(
            "<select><option value='9' selected>  </option></select>",
            "9",
            id="select-selected-blank-text-uses-value",
        ),
        pytest.param(
            "<select><option value='1'>Primo</option><option selected> </option></select>",
            None,
            id="select-selected-blank-without-value-returns-none",
        ),
        pytest.param(
            "<select><option value='7'> </option></select>",
            "7",
            id="select-first-option-blank-text-uses-value",
        ),
        pytest.param(
            "<select><option> </option></select><textarea>nota</textarea>",
            None,
            id="select-first-option-blank-returns-none-without-textarea",
        ),
        pytest.param(
            "<select><option value=''>  </option></select> resto",
            None,
            id="select-option-empty-value-returns-none-without-text",
        ),
        pytest.param("<select></select> libero", "libero", id="empty-select-falls-back-to-text"),
        pytest.param(
            "<select></select><textarea> nota </textarea>",
            "nota",
            id="empty-select-falls-through-to-textarea",
        ),
        pytest.param(
            "<select><option selected>&amp;lt;i&amp;gt;y</option></select>",
            "<i>y",
            id="select-text-cleaned-once",
        ),
        pytest.param(
            "<select><optgroup><option value='g'>Gruppo</option></optgroup></select>",
            "Gruppo",
            id="select-option-inside-optgroup",
        ),
        pytest.param(
            "<textarea>\n  riga uno\n  riga   due  \n</textarea>",
            "riga uno\n  riga   due",
            id="textarea-stripped-not-collapsed",
        ),
        pytest.param(
            "<textarea> </textarea>altro", None, id="blank-textarea-returns-none-ignoring-text"
        ),
        pytest.param(
            "<textarea>&lt;b&gt;grassetto&lt;/b&gt;</textarea>",
            "<b>grassetto</b>",
            id="textarea-text-not-cleaned",
        ),
    ],
)
def test_field_value_from_container(html: str, expected: str | None) -> None:
    assert _field_value_from_container(_cell(html)) == expected


def test_field_value_from_whole_document_container() -> None:
    soup = BeautifulSoup("<p>intro</p><input placeholder='doc'>", "html.parser")

    assert _field_value_from_container(soup) == "doc"


def test_field_value_from_none_container_raises() -> None:
    with pytest.raises(AttributeError):
        _field_value_from_container(None)
