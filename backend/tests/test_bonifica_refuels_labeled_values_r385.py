"""Characterization of the refuel detail label parser (slice R385).

Synthetic HTML only: no portal, no network, no credentials.
"""

from __future__ import annotations

import asyncio
import logging
from datetime import date
from decimal import Decimal

import httpx
import pytest

from app.core.config import settings
from app.modules.elaborazioni.bonifica_oristanese.apps.refuels.client import (
    BonificaRefuelRow,
    BonificaRefuelsClient,
    BonificaVehicleSearchResult,
    _extract_labeled_values,
    _first_decimal,
    _first_decimal_from_labels,
    _first_text,
    _first_text_from_labels,
    _to_decimal,
    _to_int,
)


@pytest.mark.parametrize(
    ("html", "expected"),
    [
        pytest.param("", {}, id="empty-document"),
        pytest.param("<p>nessuna etichetta</p>", {}, id="no-labels-no-rows"),
        pytest.param(
            '<label for="a">Litri</label><input id="a" value="32,5">',
            {"litri": "32,5"},
            id="label-for-input-value",
        ),
        pytest.param(
            '<input id="a" value="prima"><label for="a">Prima</label><input value="dopo">',
            {"prima": "prima"},
            id="label-for-targets-earlier-field",
        ),
        pytest.param(
            '<label for="missing">Km</label><input value="1200">',
            {"km": "1200"},
            id="label-for-missing-id-falls-back-to-next-field",
        ),
        pytest.param(
            '<label for="">Km</label><input value="1300">',
            {"km": "1300"},
            id="label-empty-for-falls-back-to-next-field",
        ),
        pytest.param(
            "<label>Km</label><div><span><input value='1400'></span></div>",
            {"km": "1400"},
            id="label-without-for-uses-next-field",
        ),
        pytest.param(
            "<label>Operatore <input value='Mario'></label>",
            {"operatore": "Mario"},
            id="label-wrapping-field",
        ),
        pytest.param(
            "<label>   </label><input value='x'><label></label><input value='y'>",
            {},
            id="blank-labels-skipped",
        ),
        pytest.param("<label>Orfana</label><p>testo</p>", {}, id="label-without-field-skipped"),
        pytest.param(
            "<label>  Totale   EURO :  </label><input value='  58,40  '>",
            {"totale euro :": "58,40"},
            id="label-spaces-case-colon-normalized",
        ),
        pytest.param(
            "<label><b>Litri</b>\n erogati</label><input value='10'>",
            {"litri erogati": "10"},
            id="label-nested-markup-and-newlines",
        ),
        pytest.param(
            "<label>Note</label><textarea>\n  riga uno\n  riga   due  \n</textarea>",
            {"note": "riga uno riga due"},
            id="textarea-whitespace-collapsed",
        ),
        pytest.param(
            "<label>Note</label><textarea>   \n </textarea>",
            {},
            id="textarea-blank-skipped",
        ),
        pytest.param(
            "<label>Note</label><textarea>&lt;b&gt;grassetto&lt;/b&gt; fine</textarea>",
            {"note": "grassetto fine"},
            id="textarea-escaped-markup-cleaned",
        ),
        pytest.param(
            "<label>Mezzo</label><select><option value='1'>A</option>"
            "<option value='2' selected> Fiat   Panda </option></select>",
            {"mezzo": "Fiat Panda"},
            id="select-selected-option-text",
        ),
        pytest.param(
            "<label>Mezzo</label><select><option value='1'>A</option><option value='2'>B</option></select>",
            {},
            id="select-without-selected-skipped",
        ),
        pytest.param(
            "<label>Mezzo</label><select><option value='9' selected>  </option></select>",
            {},
            id="select-selected-blank-text-skipped",
        ),
        pytest.param(
            "<label>Mezzo</label><select><option selected>&amp;lt;i&amp;gt;y</option></select>",
            {"mezzo": "y"},
            id="select-text-cleaned-twice",
        ),
        pytest.param(
            "<label>Km</label><input placeholder='stimati'>",
            {"km": "stimati"},
            id="input-placeholder-when-no-value",
        ),
        pytest.param(
            "<label>Km</label><input value='' placeholder='vuoto'>",
            {"km": "vuoto"},
            id="input-placeholder-when-empty-value",
        ),
        pytest.param("<label>Km</label><input>", {}, id="input-without-value-skipped"),
        pytest.param(
            "<label>Km</label><input value='   '>",
            {},
            id="input-blank-value-skipped",
        ),
        pytest.param(
            "<label>Km</label><input value='a &lt;b&gt;c&lt;/b&gt; d'>",
            {"km": "a c d"},
            id="input-value-markup-cleaned",
        ),
        pytest.param(
            '<label for="box">Box</label><div id="box" value="dal div">x</div>',
            {"box": "dal div"},
            id="label-for-non-field-element-value",
        ),
        pytest.param(
            '<label for="box">Box</label><div id="box">x</div><input value="ignorato">',
            {},
            id="label-for-non-field-element-without-value",
        ),
        pytest.param(
            "<label>Litri</label><input value='1'><label>LITRI</label><input value='2'>",
            {"litri": "2"},
            id="duplicate-labels-last-wins",
        ),
        pytest.param(
            "<label>Litri</label><input value='1'><label>Litri</label><input value=''>",
            {"litri": "1"},
            id="duplicate-label-blank-does-not-override",
        ),
        pytest.param(
            "<table><tr><th>Distributore</th><td>Q8   Oristano</td></tr></table>",
            {"distributore": "Q8 Oristano"},
            id="row-th-td",
        ),
        pytest.param(
            "<table><tr><td>  Data :</td><td>01/02/2026</td></tr></table>",
            {"data :": "01/02/2026"},
            id="row-td-td-label-colon",
        ),
        pytest.param(
            "<table><tr><td>Solo</td></tr><tr><th>Header</th></tr></table>",
            {},
            id="row-single-cell-skipped",
        ),
        pytest.param("<table><tr></tr></table>", {}, id="row-without-cells-skipped"),
        pytest.param(
            "<table><tr><td> </td><td>valore</td></tr></table>",
            {},
            id="row-blank-header-skipped",
        ),
        pytest.param(
            "<table><tr><th>Vuoto</th><td>  </td></tr></table>",
            {},
            id="row-blank-value-skipped",
        ),
        pytest.param(
            "<table><tr><th>Tre</th><td>medio</td><td>ultimo</td></tr></table>",
            {"tre": "ultimo"},
            id="row-uses-last-cell",
        ),
        pytest.param(
            "<table><tr><td>Primo</td><th>Secondo</th></tr></table>",
            {"primo": "Secondo"},
            id="row-header-is-first-cell-in-document-order",
        ),
        pytest.param(
            "<table><tr><th>Stazione</th><td><input value='Agip'></td></tr></table>",
            {"stazione": "Agip"},
            id="row-cell-input-value",
        ),
        pytest.param(
            "<table><tr><th>Stazione</th><td><input placeholder='segnaposto'></td></tr></table>",
            {"stazione": "segnaposto"},
            id="row-cell-input-placeholder",
        ),
        pytest.param(
            "<table><tr><th>Stazione</th><td><input> testo</td></tr></table>",
            {"stazione": "testo"},
            id="row-cell-empty-input-falls-back-to-text",
        ),
        pytest.param(
            "<table><tr><th>Mezzo</th><td><select><option value='1'>Primo</option>"
            "<option value='2'>Secondo</option></select></td></tr></table>",
            {"mezzo": "Primo"},
            id="row-cell-select-first-option",
        ),
        pytest.param(
            "<table><tr><th>Mezzo</th><td><select><option value='1'>Primo</option>"
            "<option value='2' selected>Secondo</option></select></td></tr></table>",
            {"mezzo": "Secondo"},
            id="row-cell-select-selected-option",
        ),
        pytest.param(
            "<table><tr><th>Mezzo</th><td><select><option value='7'> </option></select></td></tr></table>",
            {"mezzo": "7"},
            id="row-cell-select-option-value-fallback",
        ),
        pytest.param(
            "<table><tr><th>Mezzo</th><td><select></select> libero</td></tr></table>",
            {"mezzo": "libero"},
            id="row-cell-empty-select-falls-back-to-text",
        ),
        pytest.param(
            "<table><tr><th>Note</th><td><textarea>  testo libero  </textarea></td></tr></table>",
            {"note": "testo libero"},
            id="row-cell-textarea",
        ),
        pytest.param(
            "<table><tr><th>Note</th><td><textarea> </textarea>altro</td></tr></table>",
            {},
            id="row-cell-blank-textarea-skipped",
        ),
        pytest.param(
            "<table><tr><th>Esterna</th><td><table><tr><td>Interna</td><td>valore</td></tr></table></td></tr></table>",
            {"esterna": "valore", "interna": "valore"},
            id="nested-table-rows",
        ),
        pytest.param(
            "<table><tr><th>Litri</th><td>9</td></tr><tr><th>LITRI</th><td>8</td></tr></table>",
            {"litri": "9"},
            id="duplicate-rows-first-wins",
        ),
        pytest.param(
            "<label>Litri</label><input value='32,50'><table><tr><th>Litri</th><td>99</td></tr></table>",
            {"litri": "32,50"},
            id="label-value-beats-row-value",
        ),
        pytest.param(
            "<label>Litri</label><input value=''><table><tr><th>Litri</th><td>99</td></tr></table>",
            {"litri": "99"},
            id="row-fills-label-without-value",
        ),
        pytest.param(
            "<table><tr><th><label>Targa</label></th><td><input value='AB123CD'></td></tr></table>",
            {"targa": "AB123CD"},
            id="label-inside-row",
        ),
    ],
)
def test_extract_labeled_values_characterization(html: str, expected: dict[str, str]) -> None:
    assert _extract_labeled_values(html) == expected


def test_extract_labeled_values_preserves_insertion_order() -> None:
    html = (
        "<label>Zeta</label><input value='1'>"
        "<label>Alfa</label><input value='2'>"
        "<label>ZETA</label><input value='3'>"
        "<table><tr><th>Beta</th><td>4</td></tr><tr><th>Alfa</th><td>5</td></tr></table>"
    )

    assert list(_extract_labeled_values(html).items()) == [
        ("zeta", "3"),
        ("alfa", "2"),
        ("beta", "4"),
    ]


@pytest.mark.parametrize(
    ("value", "expected"),
    [(None, None), ("", None), ("km", None), ("1.234 km", 1234), ("\u00b2", None)],
)
def test_to_int(value: str | None, expected: int | None) -> None:
    assert _to_int(value) == expected


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        (True, None),
        (["1"], None),
        (None, None),
        ("   ", None),
        (" 1,50 ", Decimal("1.50")),
        ("abc", None),
    ],
)
def test_to_decimal(value: object, expected: Decimal | None) -> None:
    assert _to_decimal(value) == expected


def test_first_decimal_and_first_text() -> None:
    fields: dict[str, str | list[str] | bool] = {
        "flag": True,
        "many": ["a"],
        "bad": "x",
        "blank": "<b> </b>",
        "liters": "12,5",
        "name": " <i>Agip</i> ",
    }

    assert _first_decimal(fields, ("missing", "bad", "liters")) == Decimal("12.5")
    assert _first_decimal(fields, ("missing", "bad")) is None
    assert _first_text(fields, ("missing", "flag", "many", "blank", "name")) == "Agip"
    assert _first_text(fields, ("missing", "flag", "blank")) is None


def test_first_values_from_labels() -> None:
    labeled = {
        "litri stimati": "n/d",
        "totale litri": "30,5",
        "distributore": " ",
        "stazione q8": "Q8",
    }

    assert _first_decimal_from_labels(labeled, ("litri",)) == Decimal("30.5")
    assert _first_decimal_from_labels(labeled, ("costo",)) is None
    assert _first_decimal_from_labels(labeled, ("stazione",)) is None
    assert _first_text_from_labels(labeled, ("distributore", "stazione")) == "Q8"
    assert _first_text_from_labels(labeled, ("distributore",)) is None


class _FakeSessionManager:
    def __init__(self, client: httpx.AsyncClient) -> None:
        self._client = client

    def resolve_url(self, path: str) -> str:
        return f"https://white.invalid{path}"

    def get_http_client(self) -> httpx.AsyncClient:
        return self._client


def _run_with_client(handler, call):
    async def runner():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http:
            return await call(BonificaRefuelsClient(_FakeSessionManager(http)))

    return asyncio.run(runner())


def _search_handler(payload: object, seen: list[httpx.Request] | None = None):
    def handler(request: httpx.Request) -> httpx.Response:
        if seen is not None:
            seen.append(request)
        return httpx.Response(200, json=payload)

    return handler


def test_search_vehicle_exact_match_and_request_params() -> None:
    seen: list[httpx.Request] = []
    payload = {
        "results": [
            "non-dict",
            {"isVehicle": 0, "text": "AB123", "id": 1},
            {"isVehicle": 1, "text": "<b>AB123</b>", "id": "7"},
            {"isVehicle": 1, "text": "ab123", "id": 9},
        ]
    }

    result = _run_with_client(
        _search_handler(payload, seen), lambda c: c._search_vehicle(" AB123 ")
    )

    assert result == BonificaVehicleSearchResult(vehicle_filter_id=9, vehicle_code="ab123")
    assert seen[0].url.path == "/vehicles/search"
    assert dict(seen[0].url.params) == {"term": " AB123 ", "_type": "query", "q": " AB123 "}


@pytest.mark.parametrize(
    ("payload", "expected"),
    [
        ({}, None),
        ({"results": None}, None),
        ({"results": [{"isVehicle": 0, "id": 3}]}, None),
        (
            {"results": [{"isVehicle": 1, "text": "ZZ999", "id": 5}]},
            BonificaVehicleSearchResult(5, "ZZ999"),
        ),
        (
            {"results": [{"isVehicle": 1, "text": "", "id": 6}]},
            BonificaVehicleSearchResult(6, "AB123"),
        ),
        ({"results": [{"isVehicle": 1, "text": "AB123", "id": "6"}]}, None),
        (
            {
                "results": [
                    {"isVehicle": 1, "text": "ZZ1", "id": 4},
                    {"isVehicle": 1, "text": "ZZ2", "id": 8},
                ]
            },
            BonificaVehicleSearchResult(4, "ZZ1"),
        ),
        ({"results": []}, None),
        ({"results": ["non-dict", {"isVehicle": 0, "text": "AB123", "id": 3}]}, None),
        ({"results": [{"isVehicle": 1, "text": "ZZ1", "id": None}]}, None),
        (
            {
                "results": [
                    {"isVehicle": 1, "text": "ZZ1", "id": "4"},
                    {"isVehicle": 1, "text": "ZZ2", "id": 8},
                ]
            },
            None,
        ),
        (
            {
                "results": [
                    {"isVehicle": 1, "text": "ZZ1", "id": "4"},
                    {"isVehicle": 1, "text": "ab123", "id": 8},
                ]
            },
            BonificaVehicleSearchResult(8, "ab123"),
        ),
        (
            {
                "results": [
                    {"isVehicle": 1, "text": "AB123", "id": "4"},
                    {"isVehicle": 1, "text": "ZZ2", "id": 8},
                ]
            },
            None,
        ),
    ],
)
def test_search_vehicle_fallbacks(
    payload: object, expected: BonificaVehicleSearchResult | None
) -> None:
    assert (
        _run_with_client(_search_handler(payload), lambda c: c._search_vehicle("AB123")) == expected
    )


def test_search_vehicle_blank_code_uses_raw_code() -> None:
    payload = {"results": [{"isVehicle": 1, "text": None, "id": 2}]}

    result = _run_with_client(_search_handler(payload), lambda c: c._search_vehicle("  "))

    assert result == BonificaVehicleSearchResult(vehicle_filter_id=2, vehicle_code="  ")


def test_search_vehicle_raises_on_http_error() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(500, json={})

    with pytest.raises(httpx.HTTPStatusError):
        _run_with_client(handler, lambda c: c._search_vehicle("AB123"))


def test_parse_refuel_list_rows() -> None:
    client = BonificaRefuelsClient(_FakeSessionManager(None))  # type: ignore[arg-type]
    rows: list[object] = [
        "not-a-list",
        ["a", "b", "c", "d"],
        ["a", "b", "c", "d", "<a href='/vehicles/other/1'>x</a>"],
        [
            "<b>AB123</b>",
            " ",
            "01/02/2026",
            "1.200 km",
            "<a href='/vehicles/refuel/edit/42/'>apri</a>",
        ],
    ]

    assert client._parse_refuel_list_rows(rows, source_issue="nota") == [
        BonificaRefuelRow(
            wc_id=42,
            vehicle_code="AB123",
            operator_name=None,
            fueled_at_text="01/02/2026",
            odometer_km=1200,
            liters=None,
            total_cost=None,
            station_name=None,
            source_issue="nota",
        )
    ]


def test_fetch_refuels_is_not_supported() -> None:
    client = BonificaRefuelsClient(_FakeSessionManager(None))  # type: ignore[arg-type]

    with pytest.raises(NotImplementedError, match="fetch_refuels_for_vehicle_codes"):
        asyncio.run(client.fetch_refuels(date_from=date(2026, 1, 1), date_to=date(2026, 1, 31)))


def _edit_link(wc_id: int) -> str:
    return f"<a href='/vehicles/refuel/edit/{wc_id}'>apri</a>"


def test_fetch_refuels_for_vehicle_codes(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    monkeypatch.setattr(settings, "wc_sync_request_delay_ms", 0)
    search = {
        "AA1": {"results": [{"isVehicle": 1, "text": "AA1", "id": 11}]},
        "BB2": {"results": [{"isVehicle": 1, "text": "BB2", "id": 22}]},
        "NONE": {"results": []},
    }
    datatable = {
        "11": {
            "data": [
                ["AA1", "Rossi", "01/01/2026", "100", _edit_link(1)],
                ["AA1", "", "", "", "x"],
            ],
            "recordsTotal": 2,
        },
        "22": {
            "data": [
                ["BB2", "Bianchi", "02/01/2026", "200", _edit_link(1)],
                ["BB2", "", "", "7", _edit_link(2)],
            ]
        },
    }
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        if request.url.path == "/vehicles/search":
            return httpx.Response(200, json=search[request.url.params["q"]])
        return httpx.Response(200, json=datatable[request.url.params["filter_code[]"]])

    with caplog.at_level(logging.WARNING):
        parsed, total = _run_with_client(
            handler,
            lambda c: c.fetch_refuels_for_vehicle_codes(
                vehicle_codes=["AA1", "NONE", "BB2"],
                date_from=date(2026, 1, 1),
                date_to=date(2026, 1, 31),
            ),
        )

    assert total == 4
    assert [(row.wc_id, row.vehicle_code, row.odometer_km) for row in parsed] == [
        (1, "AA1", 100),
        (2, "BB2", 7),
    ]
    assert all(
        row.source_issue and row.source_issue.startswith("Datatable WhiteCompany") for row in parsed
    )
    assert "nessun mezzo White trovato per vehicle_code=NONE" in caplog.text
    datatable_requests = [
        request for request in seen if request.url.path == "/vehicles/refuel/datatable"
    ]
    assert len(datatable_requests) == 2
    params = datatable_requests[0].url.params
    assert params["enable_date_filter"] == "1"
    assert params["date_start"] == "2026-01-01"
    assert params["date_end"] == "2026-01-31"
    assert params["filter_code[]"] == "11"
    assert params["filter_validity"] == ""
    assert params["length"] == "250"
