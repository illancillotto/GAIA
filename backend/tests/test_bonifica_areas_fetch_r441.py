"""Characterization of the White areas datatable + detail client (slice R441).

Synthetic rows only: no portal, no network, no credentials (httpx.MockTransport).
"""

from __future__ import annotations

import asyncio
from decimal import Decimal

import httpx
import pytest

from app.core.config import settings
from app.modules.elaborazioni.bonifica_oristanese.apps.areas.client import (
    BonificaAreaRow,
    BonificaAreasClient,
)


class _FakeSessionManager:
    def __init__(self, client: httpx.AsyncClient) -> None:
        self._client = client

    def resolve_url(self, path: str) -> str:
        return f"https://white.invalid{path}"

    def get_http_client(self) -> httpx.AsyncClient:
        return self._client

    async def fetch_page(self, path: str) -> httpx.Response:
        response = await self._client.get(self.resolve_url(path))
        response.raise_for_status()
        return response


def _fetch(
    responses: dict[str, list[httpx.Response]],
) -> tuple[tuple[list[BonificaAreaRow], int], list[httpx.Request]]:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return responses[request.url.path].pop(0)

    async def runner():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http:
            return await BonificaAreasClient(_FakeSessionManager(http)).fetch_areas()

    return asyncio.run(runner()), seen


def _link(wc_id: int | str) -> str:
    return f'<a href="/areas/edit/{wc_id}/">Modifica</a>'


def _detail(body: str) -> httpx.Response:
    return httpx.Response(200, text=f"<form>{body}</form>")


@pytest.fixture(autouse=True)
def _no_delay(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "wc_sync_request_delay_ms", 0)
    monkeypatch.setattr(settings, "wc_sync_detail_delay_ms", 0)


def test_fetch_paginates_then_fetches_details_in_row_order_without_dedup() -> None:
    responses = {
        "/areas/datatable": [
            httpx.Response(200, json={"recordsTotal": 101, "data": [["A", _link(7)]]}),
            httpx.Response(
                200, json={"recordsTotal": 103, "data": [["B", _link(3)], ["A bis", _link(7)]]}
            ),
        ],
        "/areas/edit/7": [_detail(""), _detail('<input name="name" value="Sette">')],
        "/areas/edit/3": [_detail("")],
    }

    (rows, total), seen = _fetch(responses)

    assert [(request.method, request.url.path) for request in seen] == [
        ("GET", "/areas/datatable"),
        ("GET", "/areas/datatable"),
        ("GET", "/areas/edit/7"),
        ("GET", "/areas/edit/3"),
        ("GET", "/areas/edit/7"),
    ]
    for request, (start, draw) in zip(seen[:2], [(0, 1), (100, 2)], strict=True):
        params = dict(request.url.params)
        assert {key: params[key] for key in ("draw", "start", "length")} == {
            "draw": str(draw),
            "start": str(start),
            "length": "100",
        }
        assert params["search[value]"] == ""
        assert params["search[regex]"] == "false"
        assert sorted(key for key in params if key.startswith("columns[")) == sorted(
            f"columns[{index}][{field}]"
            for index in range(3)
            for field in (
                "data",
                "name",
                "searchable",
                "orderable",
                "search][value",
                "search][regex",
            )
        )
    assert all(not request.url.query for request in seen[2:])
    assert [(row.wc_id, row.name) for row in rows] == [(7, "A"), (3, "B"), (7, "Sette")]
    assert total == 103


def test_fetch_skips_invalid_rows_and_parses_detail_fields() -> None:
    data = [
        "not-a-list",
        {"0": "dict"},
        ["solo"],
        ["no link", "<b>niente</b>"],
        ["link estraneo", '<a href="/users/edit/9">x</a>'],
        ["id non numerico", _link("abc")],
        ["<b> Riga </b>", "ignored", _link(11)],
        ["", _link(12)],
        ["Riga bool", _link(13)],
        ["Riga lista", _link(14)],
    ]
    responses = {
        "/areas/datatable": [httpx.Response(200, json={"recordsTotal": 0, "data": data})],
        "/areas/edit/11": [
            _detail(
                '<input name="_token" value="secret">'
                '<input name="name" value="&lt;b&gt;Area  Nord&lt;/b&gt;">'
                '<input name="area_color" value=" #FF0000 ">'
                '<input type="checkbox" name="area_is_district" checked>'
                '<textarea name="description"> <p>Zona <i>alta</i></p> </textarea>'
                '<input name="area_position_lat" value=" 39,9031 ">'
                '<input name="area_position_lng" value="8.5916">'
                '<input name="area_polygon" value="POLYGON((1 2, 3 4))">'
            )
        ],
        "/areas/edit/12": [
            _detail(
                '<input name="name" value="  ">'
                '<input name="area_color" value="">'
                '<input type="checkbox" name="area_is_district">'
                '<textarea name="description"><b> </b></textarea>'
                '<input name="area_position_lat" value="nord">'
                '<input name="area_position_lng" value="">'
            )
        ],
        "/areas/edit/13": [
            _detail(
                '<input type="checkbox" name="name">'
                '<input type="checkbox" name="area_color">'
                '<input type="checkbox" name="description" checked>'
                '<input name="area_is_district" value="on">'
                '<input type="checkbox" name="area_position_lat" checked>'
                '<input type="checkbox" name="area_polygon">'
            )
        ],
        "/areas/edit/14": [
            _detail(
                '<select name="name" multiple><option value="x" selected></option></select>'
                '<select name="area_color" multiple></select>'
                '<input name="area_is_district" value="1">'
                '<select name="area_position_lng" multiple>'
                '<option value="1" selected></option></select>'
                '<input type="radio" name="area_polygon" value="p">'
            )
        ],
    }

    (rows, total), seen = _fetch(responses)

    assert [request.url.path for request in seen] == [
        "/areas/datatable",
        "/areas/edit/11",
        "/areas/edit/12",
        "/areas/edit/13",
        "/areas/edit/14",
    ]
    assert total == 10
    assert rows == [
        BonificaAreaRow(
            wc_id=11,
            name="Area Nord",
            color="#FF0000",
            is_district=True,
            description="Zona alta",
            lat=Decimal("39.9031"),
            lng=Decimal("8.5916"),
            polygon="POLYGON((1 2, 3 4))",
        ),
        BonificaAreaRow(
            wc_id=12,
            name="Area 12",
            color=None,
            is_district=False,
            description=None,
            lat=None,
            lng=None,
            polygon=None,
        ),
        BonificaAreaRow(
            wc_id=13,
            name="Riga bool",
            color="False",
            is_district=True,
            description="True",
            lat=None,
            lng=None,
            polygon="False",
        ),
        BonificaAreaRow(
            wc_id=14,
            name="['x']",
            color="[]",
            is_district=True,
            description=None,
            lat=None,
            lng=None,
            polygon=None,
        ),
    ]


@pytest.mark.parametrize("failing_path", ["/areas/datatable", "/areas/edit/5"])
def test_fetch_propagates_http_errors(failing_path: str) -> None:
    responses = {
        "/areas/datatable": [
            httpx.Response(200, json={"recordsTotal": 1, "data": [["A", _link(5)]]})
        ],
        "/areas/edit/5": [_detail("")],
    }
    responses[failing_path] = [httpx.Response(502, json={"error": "bad gateway"})]

    with pytest.raises(httpx.HTTPStatusError):
        _fetch(responses)
