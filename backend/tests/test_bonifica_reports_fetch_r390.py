"""Characterization of the White reports datatable client (slice R390).

Synthetic rows only: no portal, no network, no credentials (httpx.MockTransport).
"""

from __future__ import annotations

import asyncio
from datetime import date

import httpx
import pytest

from app.core.config import settings
from app.modules.elaborazioni.bonifica_oristanese.apps.reports.client import (
    BonificaReportRow,
    BonificaReportsClient,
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
) -> tuple[tuple[list[BonificaReportRow], int], list[httpx.Request]]:
    seen = [] if seen is None else seen

    async def runner():
        transport = httpx.MockTransport(_paged_handler(pages, seen))
        async with httpx.AsyncClient(transport=transport) as http:
            client = BonificaReportsClient(_FakeSessionManager(http))
            return await client.fetch_reports(date_from=DATE_FROM, date_to=DATE_TO)

    return asyncio.run(runner()), seen


def _row(code: object, *, size: int = 21, **cells: object) -> list[object]:
    row: list[object] = [f"c{index}" for index in range(size)]
    row[0] = code
    for key, value in cells.items():
        row[int(key.removeprefix("c"))] = value
    return row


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
        "show_archived": "0",
        "export_details": "simplified",
    }
    for index in range(21):
        params[f"columns[{index}][data]"] = str(index)
    return params


@pytest.fixture(autouse=True)
def _no_delay(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "wc_sync_request_delay_ms", 0)


def test_fetch_reports_paginates_with_report_filters() -> None:
    first = [_row(f"R{index}") for index in range(250)]
    pages = [
        httpx.Response(200, json={"recordsTotal": 300, "data": first}),
        httpx.Response(200, json={"recordsTotal": 300, "data": [_row("R250"), _row("R0")]}),
    ]

    (rows, count), seen = _fetch(pages)

    assert len(seen) == 2
    for request, (start, draw) in zip(seen, [(0, 1), (250, 2)], strict=True):
        assert request.method == "GET"
        assert request.url.host == "white.invalid"
        assert request.url.path == "/statistics/export-reports-datatable"
        params = dict(request.url.params)
        assert {key: params[key] for key in _expected_params(start, draw)} == _expected_params(
            start, draw
        )
    # Duplicates across pages keep the first occurrence; count is the parsed length, not recordsTotal.
    assert [row.external_code for row in rows] == [f"R{index}" for index in range(251)]
    assert count == 251


def test_fetch_reports_parses_and_filters_rows() -> None:
    data = [
        "not-a-list",
        {"0": "R-dict"},
        None,
        _row("R-short", size=18),
        _row("R-min", size=19),
        _row(None),
        _row(""),
        _row("<b> </b>"),
        _row(
            " <b>R-1</b> ",
            c1="<span>Perdita</span>  idrica",
            c2="SI",
            c3="Tubo &amp; <i>valvola</i>",
            c4="  Mario   Rossi ",
            c5="A01",
            c6="10/03/2026 08:15",
            c7="39.9",
            c8="8.6",
            c15="Si",
            c17="<em>Aperta</em>",
            c18="Bianchi, Verdi",
        ),
        _row(
            "R-2",
            c1="",
            c2="no",
            c3="",
            c4="<p> </p>",
            c5=None,
            c6="",
            c7="",
            c8="",
            c15="",
            c17="",
            c18="",
        ),
        _row("R-1", c1="duplicate"),
        _row("R-3", c2="sì", c15="NO"),
    ]

    (rows, count), seen = _fetch(
        [httpx.Response(200, json={"recordsTotal": len(data), "data": data})]
    )

    assert len(seen) == 1
    assert count == 4
    assert rows == [
        BonificaReportRow(
            external_code="R-min",
            report_type_name="c1",
            urgent=False,
            description="c3",
            reporter_name="c4",
            area_code="c5",
            created_at_text="c6",
            latitude_text="c7",
            longitude_text="c8",
            archived=False,
            status_text="c17",
            assigned_responsibles="c18",
        ),
        BonificaReportRow(
            external_code="R-1",
            report_type_name="Perdita idrica",
            urgent=True,
            description="Tubo & valvola",
            reporter_name="Mario Rossi",
            area_code="A01",
            created_at_text="10/03/2026 08:15",
            latitude_text="39.9",
            longitude_text="8.6",
            archived=True,
            status_text="Aperta",
            assigned_responsibles="Bianchi, Verdi",
        ),
        BonificaReportRow(
            external_code="R-2",
            report_type_name="",
            urgent=False,
            description=None,
            reporter_name=None,
            area_code=None,
            created_at_text=None,
            latitude_text=None,
            longitude_text=None,
            archived=False,
            status_text=None,
            assigned_responsibles=None,
        ),
        BonificaReportRow(
            external_code="R-3",
            report_type_name="c1",
            urgent=False,
            description="c3",
            reporter_name="c4",
            area_code="c5",
            created_at_text="c6",
            latitude_text="c7",
            longitude_text="c8",
            archived=False,
            status_text="c17",
            assigned_responsibles="c18",
        ),
    ]


def test_fetch_reports_empty_dataset() -> None:
    (rows, count), seen = _fetch([httpx.Response(200, json={"recordsTotal": 0, "data": []})])

    assert (rows, count) == ([], 0)
    assert len(seen) == 1


def test_fetch_reports_propagates_http_errors_without_retry() -> None:
    first = [_row(f"R{index}") for index in range(250)]
    pages = [
        httpx.Response(200, json={"recordsTotal": 300, "data": first}),
        httpx.Response(503, json={"error": "unavailable"}),
    ]

    seen: list[httpx.Request] = []

    with pytest.raises(httpx.HTTPStatusError):
        _fetch(pages, seen)

    assert [dict(request.url.params)["start"] for request in seen] == ["0", "250"]
