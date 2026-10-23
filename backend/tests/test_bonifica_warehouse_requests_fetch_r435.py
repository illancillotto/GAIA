"""Characterization of the White warehouse requests datatable client (slice R435).

Synthetic rows only: no portal, no network, no credentials (httpx.MockTransport).
"""

from __future__ import annotations

import asyncio
import zlib
from datetime import date, datetime

import httpx
import pytest

from app.core.config import settings
from app.modules.elaborazioni.bonifica_oristanese.apps.warehouse_requests.client import (
    BonificaWarehouseRequestRow,
    BonificaWarehouseRequestsClient,
)

DATE_FROM = date(2026, 3, 1)
DATE_TO = date(2026, 3, 31)


class _FakeSessionManager:
    def __init__(self, client: httpx.AsyncClient) -> None:
        self._client = client

    def resolve_url(self, path: str) -> str:
        return f"https://white.invalid{path}"

    def get_http_client(self) -> httpx.AsyncClient:
        return self._client


def _paged_handler(pages: list[httpx.Response], seen: list[httpx.Request]):
    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return pages[len(seen) - 1]

    return handler


def _fetch(
    pages: list[httpx.Response], seen: list[httpx.Request] | None = None
) -> tuple[tuple[list[BonificaWarehouseRequestRow], int], list[httpx.Request]]:
    seen = [] if seen is None else seen

    async def runner():
        transport = httpx.MockTransport(_paged_handler(pages, seen))
        async with httpx.AsyncClient(transport=transport) as http:
            client = BonificaWarehouseRequestsClient(_FakeSessionManager(http))
            return await client.fetch_warehouse_requests(date_from=DATE_FROM, date_to=DATE_TO)

    return asyncio.run(runner()), seen


def _expected_params(start: int, draw: int) -> dict[str, str]:
    params = {
        "draw": str(draw),
        "start": str(start),
        "length": "250",
        "search[value]": "",
        "search[regex]": "false",
        "enable_date_filter": "1",
        "date_start": "2026-03-01",
        "date_end": "2026-03-31",
        "show_archived": "all",
        "show_status": "all",
    }
    for index in range(6):
        params[f"columns[{index}][data]"] = str(index)
    return params


def _crc(*cells: str) -> int:
    return zlib.crc32("|".join(cells).encode("utf-8")) & 0x7FFFFFFF


@pytest.fixture(autouse=True)
def _no_delay(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "wc_sync_request_delay_ms", 0)


def test_fetch_paginates_with_warehouse_filters_and_keeps_duplicates() -> None:
    first = [[f"R{index}", "t", "a", "b", "", ""] for index in range(250)]
    pages = [
        httpx.Response(200, json={"recordsTotal": 252, "data": first}),
        httpx.Response(
            200,
            json={"recordsTotal": 252, "data": [["R250", "t", "a", "b", "", ""], first[0]]},
        ),
    ]

    (rows, total), seen = _fetch(pages)

    assert len(seen) == 2
    for request, (start, draw) in zip(seen, [(0, 1), (250, 2)], strict=True):
        assert request.method == "GET"
        assert request.url.host == "white.invalid"
        assert request.url.path == "/warehouse-requests/datatable"
        params = dict(request.url.params)
        expected = _expected_params(start, draw)
        assert {key: params[key] for key in expected} == expected
        assert sorted(key for key in params if key.startswith("columns[")) == sorted(
            f"columns[{index}][{field}]"
            for index in range(6)
            for field in (
                "data",
                "name",
                "searchable",
                "orderable",
                "search][value",
                "search][regex",
            )
        )
    # No deduplication: duplicated rows across pages are all kept; total is recordsTotal.
    assert [row.wc_report_id for row in rows] == [*range(251), 0]
    assert rows[0] == rows[-1]
    assert total == 252


def test_fetch_parses_and_filters_rows() -> None:
    data = [
        "not-a-list",
        {"0": "R-dict"},
        None,
        ["1", "2", "3", "4", "5"],
        [
            "<b>RIC-0042/2026</b>",
            "<span> Guasto  pompa </span>",
            "Mario <i>Rossi</i>",
            "Anna Bianchi",
            "03/03/2026 08:15",
            "<b>04/03/2026 17:40</b>",
            "extra",
        ],
        [None, "", "<b> </b>", None, "31/02/2026 10:00", "not a date"],
        ["abc", "x", "y", "z", "05/03/2026", ""],
        ["²", 7, 8, 9, 10, 11],
    ]
    pages = [httpx.Response(200, json={"recordsTotal": 0, "data": data})]

    (rows, total), seen = _fetch(pages)

    assert len(seen) == 1
    assert total == 8
    assert rows == [
        BonificaWarehouseRequestRow(
            wc_id=_crc(
                "RIC-0042/2026",
                "Guasto pompa",
                "Mario Rossi",
                "Anna Bianchi",
                "03/03/2026 08:15",
                "04/03/2026 17:40",
            ),
            wc_report_id=422026,
            report_type="Guasto pompa",
            reported_by="Mario Rossi",
            requested_by="Anna Bianchi",
            report_date=datetime(2026, 3, 3, 8, 15),
            request_date=datetime(2026, 3, 4, 17, 40),
            archived=False,
            status_active=True,
        ),
        BonificaWarehouseRequestRow(
            wc_id=_crc("", "", "", "", "31/02/2026 10:00", "not a date"),
            wc_report_id=None,
            report_type=None,
            reported_by=None,
            requested_by=None,
            report_date=None,
            request_date=None,
            archived=False,
            status_active=True,
        ),
        BonificaWarehouseRequestRow(
            wc_id=_crc("abc", "x", "y", "z", "05/03/2026", ""),
            wc_report_id=None,
            report_type="x",
            reported_by="y",
            requested_by="z",
            report_date=None,
            request_date=None,
            archived=False,
            status_active=True,
        ),
        BonificaWarehouseRequestRow(
            wc_id=_crc("²", "7", "8", "9", "10", "11"),
            wc_report_id=None,
            report_type="7",
            reported_by="8",
            requested_by="9",
            report_date=None,
            request_date=None,
            archived=False,
            status_active=True,
        ),
    ]


def test_fetch_propagates_http_errors_without_parsing() -> None:
    pages = [httpx.Response(502, json={"error": "bad gateway"})]

    with pytest.raises(httpx.HTTPStatusError):
        _fetch(pages)
