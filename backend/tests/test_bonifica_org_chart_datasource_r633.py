"""Characterization tests for the org chart datasource walker (R633)."""

from __future__ import annotations

import json
from typing import Any

import pytest

from app.modules.elaborazioni.bonifica_oristanese.apps.org_charts.client import (
    BonificaOrgChartEntryRow,
    _extract_datasource_entries,
)


def _html(payload: object) -> str:
    text = payload if isinstance(payload, str) else json.dumps(payload)
    return f"<script>var datasource = {text};</script>"


def _rows(entries: list[BonificaOrgChartEntryRow]) -> list[tuple[Any, ...]]:
    return [
        (e.wc_id, e.label, e.role, e.operator_wc_id, e.area_wc_id, e.source_field, e.sort_order)
        for e in entries
    ]


_NESTED = {
    "id": 10,
    "name": "<b>Root</b>  node",
    "title": "Capo",
    "children": [
        {"id": 11, "children": []},
        {
            "id": 12,
            "name": 7,
            "title": ["x"],
            "children": [{"id": 13, "name": "Deep", "children": [{"id": 14}]}],
        },
        {"name": "No id", "children": [{"id": 99}]},
        None,
        [1, 2],
        {"id": 15.0},
        {"id": True, "name": "Bool id"},
    ],
}

_CASES = [
    pytest.param(
        _html(_NESTED),
        "user",
        [
            (10, "Root node", "Capo", 10, None, "datasource_node|chart=user|depth=0", 0),
            (11, None, None, 11, None, "datasource_node|chart=user|depth=1|parent=10", 1),
            (12, "7", "['x']", 12, None, "datasource_node|chart=user|depth=1|parent=10", 2),
            (13, "Deep", None, 13, None, "datasource_node|chart=user|depth=2|parent=12", 3),
            (14, None, None, 14, None, "datasource_node|chart=user|depth=3|parent=13", 4),
            (True, "Bool id", None, True, None, "datasource_node|chart=user|depth=1|parent=10", 5),
        ],
        id="nested-user",
    ),
    pytest.param(
        _html({"id": 0, "name": " ", "title": None, "children": [{"id": 1, "title": "T"}]}),
        "area",
        [
            (0, None, None, None, 0, "datasource_node|chart=area|depth=0", 0),
            (1, None, "T", None, 1, "datasource_node|chart=area|depth=1|parent=0", 1),
        ],
        id="area-zero-root-id",
    ),
    pytest.param(
        _html({"id": 3, "name": "Other", "children": [{"id": 4}]}),
        "other",
        [
            (3, "Other", None, None, None, "datasource_node|chart=other|depth=0", 0),
            (4, None, None, None, None, "datasource_node|chart=other|depth=1|parent=3", 1),
        ],
        id="unknown-chart-type",
    ),
    pytest.param(
        _html({"id": 5, "children": None}),
        "user",
        [(5, None, None, 5, None, "datasource_node|chart=user|depth=0", 0)],
        id="children-null",
    ),
    pytest.param(
        _html({"id": 5, "children": False}),
        "user",
        [(5, None, None, 5, None, "datasource_node|chart=user|depth=0", 0)],
        id="children-false",
    ),
    pytest.param(
        _html({"id": 5, "children": 0}),
        "user",
        [(5, None, None, 5, None, "datasource_node|chart=user|depth=0", 0)],
        id="children-zero",
    ),
    pytest.param(
        _html({"id": 5, "children": "ab"}),
        "user",
        [(5, None, None, 5, None, "datasource_node|chart=user|depth=0", 0)],
        id="children-string",
    ),
    pytest.param(
        _html({"id": 5, "children": {"id": 6}}),
        "user",
        [(5, None, None, 5, None, "datasource_node|chart=user|depth=0", 0)],
        id="children-dict-iterates-keys",
    ),
    pytest.param(
        _html({"name": "Missing id", "children": [{"id": 1}]}), "user", [], id="root-without-id"
    ),
    pytest.param(_html({"id": "1"}), "user", [], id="root-string-id"),
    pytest.param(_html({}), "user", [], id="empty-object"),
    pytest.param(_html("{not json}"), "user", [], id="invalid-json"),
    pytest.param("<p>no datasource here</p>", "user", [], id="no-datasource"),
]


@pytest.mark.parametrize(("html", "chart_type", "expected"), _CASES)
def test_datasource_entries_keep_order_keys_and_types(
    html: str, chart_type: str, expected: list[tuple[Any, ...]]
) -> None:
    entries = _extract_datasource_entries(html, chart_type)

    assert _rows(entries) == expected
    assert [type(e.wc_id) for e in entries] == [type(row[0]) for row in expected]
    assert [type(e.sort_order) for e in entries] == [int] * len(expected)


def test_children_with_truthy_non_iterable_value_raises() -> None:
    with pytest.raises(TypeError):
        _extract_datasource_entries(_html({"id": 5, "children": 1}), "user")
