"""Characterization of the White vehicle taken-charge datatable client (slice R462).

Synthetic rows only: no portal, no network, no credentials (httpx.MockTransport).
"""

from __future__ import annotations

import asyncio
from datetime import date

import httpx
import pytest

from app.core.config import settings
from app.modules.elaborazioni.bonifica_oristanese.apps.taken_charge.client import (
    BonificaTakenChargeClient,
    BonificaTakenChargeRow,
)

DATE_FROM = date(2026, 4, 1)
DATE_TO = date(2026, 4, 30)


class _FakeSessionManager:
    def __init__(self, client: httpx.AsyncClient) -> None:
        self._client = client

    def resolve_url(self, path: str) -> str:
        return f"https://white.invalid{path}"

    def get_http_client(self) -> httpx.AsyncClient:
        return self._client


def _fetch(
    pages: list[httpx.Response],
) -> tuple[tuple[list[BonificaTakenChargeRow], int], list[httpx.Request]]:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return pages[len(seen) - 1]

    async def runner():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http:
            client = BonificaTakenChargeClient(_FakeSessionManager(http))
            return await client.fetch_taken_charge(date_from=DATE_FROM, date_to=DATE_TO)

    return asyncio.run(runner()), seen


def _link(wc_id: int | str) -> str:
    return f'<a href="/vehicles/taken-charge/edit/{wc_id}/">Modifica</a>'


def _row(wc_id: int, vehicle: str = "V") -> list[str]:
    return [vehicle, "Op", "01/04/2026", "10", "", "", _link(wc_id)]


@pytest.fixture(autouse=True)
def _no_delay(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "wc_sync_request_delay_ms", 0)


def test_fetch_paginates_with_date_filter_and_keeps_duplicates() -> None:
    first = [_row(index) for index in range(1, 251)]
    pages = [
        httpx.Response(200, json={"recordsTotal": 252, "data": first}),
        httpx.Response(200, json={"recordsTotal": 252, "data": [_row(251), first[0]]}),
    ]

    (rows, total), seen = _fetch(pages)

    assert len(seen) == 2
    for request, (start, draw) in zip(seen, [(0, 1), (250, 2)], strict=True):
        assert request.method == "GET"
        assert request.url.host == "white.invalid"
        assert request.url.path == "/vehicles/taken-charge/datatable"
        params = dict(request.url.params)
        expected = {
            "draw": str(draw),
            "start": str(start),
            "length": "250",
            "search[value]": "",
            "search[regex]": "false",
            "enable_date_filter": "1",
            "date_start": "2026-04-01",
            "date_end": "2026-04-30",
        }
        assert {key: params[key] for key in expected} == expected
        assert sorted(key for key in params if not key.startswith("columns[")) == sorted(expected)
        assert sorted(key for key in params if key.startswith("columns[")) == sorted(
            f"columns[{index}][{field}]"
            for index in range(7)
            for field in (
                "data",
                "name",
                "searchable",
                "orderable",
                "search][value",
                "search][regex",
            )
        )
    assert [row.wc_id for row in rows] == [*range(1, 252), 1]
    assert rows[0] == rows[-1]
    assert total == 252


def test_fetch_skips_invalid_rows_and_parses_cells() -> None:
    data = [
        "not-a-list",
        {"6": _link(1)},
        None,
        ["1", "2", "3", "4", "5", _link(2)],
        ["no link", "", "", "", "", "", "<b>niente</b>"],
        ["link estraneo", "", "", "", "", "", '<a href="/vehicles/edit/9">x</a>'],
        ["id non numerico", "", "", "", "", "", _link("abc")],
        [
            "<b> AB-123 </b>",
            "Mario <i>Rossi</i>",
            "<span>01/04/2026 08:15</span>",
            "1.234 km",
            " 02/04/2026  17:40 ",
            "<b>1.300</b>",
            _link(42),
            "extra",
        ],
        ["", "<i> </i>", None, "²", "", "km", _link(43)],
        [7, 8, 9, 10, 11, 12, _link(44)],
    ]
    pages = [httpx.Response(200, json={"recordsTotal": 0, "data": data})]

    (rows, total), seen = _fetch(pages)

    assert len(seen) == 1
    assert total == len(data)
    assert rows == [
        BonificaTakenChargeRow(
            wc_id=42,
            vehicle_code="AB-123",
            operator_name="Mario Rossi",
            started_at_text="01/04/2026 08:15",
            km_start=1234,
            ended_at_text="02/04/2026 17:40",
            km_end=1300,
        ),
        BonificaTakenChargeRow(
            wc_id=43,
            vehicle_code=None,
            operator_name=None,
            started_at_text=None,
            km_start=None,
            ended_at_text=None,
            km_end=None,
        ),
        BonificaTakenChargeRow(
            wc_id=44,
            vehicle_code="7",
            operator_name="8",
            started_at_text="9",
            km_start=10,
            ended_at_text="11",
            km_end=12,
        ),
    ]


def test_fetch_returns_empty_when_payload_has_no_data() -> None:
    (rows, total), seen = _fetch([httpx.Response(200, json={"recordsTotal": None})])

    assert len(seen) == 1
    assert (rows, total) == ([], 0)


def test_fetch_propagates_http_errors() -> None:
    with pytest.raises(httpx.HTTPStatusError):
        _fetch([httpx.Response(502, json={"error": "bad gateway"})])
