"""Characterization of the White vehicles datatable + detail client (slice R463).

Synthetic rows only: no portal, no network, no credentials (httpx.MockTransport).
"""

from __future__ import annotations

import asyncio

import httpx
import pytest

from app.core.config import settings
from app.modules.elaborazioni.bonifica_oristanese.apps.vehicles.client import (
    BonificaVehicleRow,
    BonificaVehiclesClient,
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
) -> tuple[tuple[list[BonificaVehicleRow], int], list[httpx.Request]]:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return responses[request.url.path].pop(0)

    async def runner():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http:
            return await BonificaVehiclesClient(_FakeSessionManager(http)).fetch_vehicles()

    return asyncio.run(runner()), seen


def _link(wc_id: int | str) -> str:
    return f'<a href="/vehicles/edit/{wc_id}/">Modifica</a>'


def _detail(body: str) -> httpx.Response:
    return httpx.Response(200, text=f"<form>{body}</form>")


def _row(wc_id: int, code: str | None, name: str | None, **overrides: object) -> BonificaVehicleRow:
    values: dict[str, object] = {
        "vehicle_type_label": "automezzo",
        "km_start": None,
        "km_limit": None,
        "override_km_global": False,
        "override_ask_km_overflow": False,
    }
    values.update(overrides)
    return BonificaVehicleRow(wc_id=wc_id, vehicle_code=code, vehicle_name=name, **values)


@pytest.fixture(autouse=True)
def _no_delay(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "wc_sync_request_delay_ms", 0)
    monkeypatch.setattr(settings, "wc_sync_detail_delay_ms", 0)


def test_fetch_paginates_then_fetches_details_in_row_order_without_dedup() -> None:
    responses = {
        "/vehicles/datatable": [
            httpx.Response(200, json={"recordsTotal": 101, "data": [["A", "C1", _link(7)]]}),
            httpx.Response(
                200,
                json={
                    "recordsTotal": 103,
                    "data": [["B", "C3", _link(3)], ["A bis", "C1 bis", _link(7)]],
                },
            ),
        ],
        "/vehicles/edit/7": [_detail(""), _detail('<input name="vehicle_name" value="Sette">')],
        "/vehicles/edit/3": [_detail("")],
    }

    (rows, total), seen = _fetch(responses)

    assert [(request.method, request.url.path) for request in seen] == [
        ("GET", "/vehicles/datatable"),
        ("GET", "/vehicles/datatable"),
        ("GET", "/vehicles/edit/7"),
        ("GET", "/vehicles/edit/3"),
        ("GET", "/vehicles/edit/7"),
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
    assert rows == [_row(7, "C1", "A"), _row(3, "C3", "B"), _row(7, "C1 bis", "Sette")]
    assert total == 103


def test_fetch_skips_invalid_rows_and_parses_detail_fields() -> None:
    data = [
        "not-a-list",
        {"0": "dict"},
        ["solo", "due"],
        ["no link", "X", "<b>niente</b>"],
        ["link estraneo", "X", '<a href="/users/edit/9">x</a>'],
        ["id non numerico", "X", _link("abc")],
        ["<b> Riga </b>", "<i> R11 </i>", _link(11), "extra"],
        ["", "", _link(12)],
        ["Riga bool", "RB", _link(13)],
        ["Riga lista", "RL", _link(14)],
    ]
    responses = {
        "/vehicles/datatable": [httpx.Response(200, json={"recordsTotal": 0, "data": data})],
        "/vehicles/edit/11": [
            _detail(
                '<input name="_token" value="secret">'
                '<input name="vehicle_id" value=" &lt;b&gt;AB  123&lt;/b&gt; ">'
                '<input name="vehicle_name" value="Fiat  Panda">'
                '<input name="vehicle_type" value=" 1 ">'
                '<input name="vehicle[km][start]" value=" 1200 ">'
                '<input name="vehicle[km][limit]" value="15000">'
                '<input type="checkbox" name="vehicle_override_km_global" checked>'
                '<input name="vehicle_override_ask_km_overflow" value="on">'
            )
        ],
        "/vehicles/edit/12": [
            _detail(
                '<input name="vehicle_id" value="  ">'
                '<input name="vehicle_name" value="">'
                '<input name="vehicle_type" value="2">'
                '<input name="vehicle[km][start]" value="  ">'
                '<input name="vehicle[km][limit]" value="mille">'
                '<input type="checkbox" name="vehicle_override_km_global">'
                '<input name="vehicle_override_ask_km_overflow" value="">'
            )
        ],
        "/vehicles/edit/13": [
            _detail(
                '<input type="checkbox" name="vehicle_id" checked>'
                '<input type="checkbox" name="vehicle_name">'
                '<input type="checkbox" name="vehicle_type" checked>'
                '<input type="checkbox" name="vehicle[km][start]" checked>'
            )
        ],
        "/vehicles/edit/14": [
            _detail(
                '<select name="vehicle_id" multiple><option value="x" selected></option></select>'
                '<select name="vehicle_name" multiple></select>'
                '<select name="vehicle_type" multiple><option value="1" selected></option></select>'
                '<select name="vehicle[km][limit]" multiple>'
                '<option value="5" selected></option></select>'
            )
        ],
    }

    (rows, total), seen = _fetch(responses)

    assert [request.url.path for request in seen] == [
        "/vehicles/datatable",
        "/vehicles/edit/11",
        "/vehicles/edit/12",
        "/vehicles/edit/13",
        "/vehicles/edit/14",
    ]
    assert total == 10
    assert rows == [
        _row(
            11,
            "AB 123",
            "Fiat Panda",
            vehicle_type_label="attrezzatura",
            km_start=1200,
            km_limit=15000,
            override_km_global=True,
            override_ask_km_overflow=True,
        ),
        _row(12, None, None),
        _row(13, "True", "Riga bool"),
        _row(14, "['x']", "Riga lista"),
    ]


@pytest.mark.parametrize("failing_path", ["/vehicles/datatable", "/vehicles/edit/5"])
def test_fetch_propagates_http_errors(failing_path: str) -> None:
    responses = {
        "/vehicles/datatable": [
            httpx.Response(200, json={"recordsTotal": 1, "data": [["A", "C", _link(5)]]})
        ],
        "/vehicles/edit/5": [_detail("")],
    }
    responses[failing_path] = [httpx.Response(502, json={"error": "bad gateway"})]

    with pytest.raises(httpx.HTTPStatusError):
        _fetch(responses)
