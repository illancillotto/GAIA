"""Characterization of the notice PDF links that `_sync_incass_subject` hands to the upsert.

The upsert must receive the links enriched by `_download_notice_pdfs` (or an empty list when
details are not fetched), never the raw dump of the detail PDF links. A failing download
propagates before any upsert. The DB lookups and the upsert are replaced by recorders, the
client is a fake: no Capacitas session and no database are involved.
"""

import asyncio
import uuid
from unittest.mock import Mock

import pytest

from app.modules.elaborazioni.capacitas.models import (
    CapacitasInCassNoticeDetail,
    CapacitasInCassNoticePdf,
    CapacitasInCassNoticeRow,
    CapacitasInCassSearchResult,
)
from app.services import elaborazioni_capacitas_incass as incass

AVVISO = "020250000000001"
RAW_PDFS = [
    CapacitasInCassNoticePdf(label="Avviso", url="https://incass.test/pdf/1"),
    CapacitasInCassNoticePdf(label="Bollettino", filename="b.pdf", url="https://incass.test/pdf/2"),
]
ENRICHED_LINKS = [
    {
        "label": "Avviso",
        "filename": None,
        "url": "https://incass.test/pdf/1",
        "download_url": "/utenze/documents/x",
    },
    {
        "label": "Bollettino",
        "filename": "b.pdf",
        "url": "https://incass.test/pdf/2",
        "download_error": "timeout",
    },
]


class _FakeClient:
    def __init__(self) -> None:
        self.calls: list[tuple[str, str]] = []

    async def search_notices(self, identifier: str) -> CapacitasInCassSearchResult:
        self.calls.append(("search_notices", identifier))
        return CapacitasInCassSearchResult(
            total=1, rows=[CapacitasInCassNoticeRow(Avviso=AVVISO, Anno="2025")]
        )

    async def fetch_notice_detail(self, avviso: str) -> CapacitasInCassNoticeDetail:
        self.calls.append(("fetch_notice_detail", avviso))
        return CapacitasInCassNoticeDetail(
            avviso=avviso,
            detail_url="https://incass.test/detail",
            info_text="Dettaglio",
            pdf_links=RAW_PDFS,
        )


def _run(monkeypatch: pytest.MonkeyPatch, *, include_details: bool, download_result):
    upserts: list[dict[str, object]] = []
    downloads: list[dict[str, object]] = []

    async def fake_download(**kwargs):
        downloads.append(kwargs)
        if isinstance(download_result, Exception):
            raise download_result
        return download_result

    def fake_upsert(db, **kwargs):
        upserts.append(kwargs)
        return None

    monkeypatch.setattr(incass, "_find_payment_notice_for_upsert", lambda *a, **k: Mock())
    monkeypatch.setattr(incass, "_download_notice_pdfs", fake_download)
    monkeypatch.setattr(incass, "_upsert_payment_notice", fake_upsert)
    client = _FakeClient()
    coroutine = incass._sync_incass_subject(
        client=client,
        db=Mock(),
        subject_id=uuid.uuid4(),
        identifier="RSSMRA80A01H501U",
        display_name="Rossi Mario",
        include_details=include_details,
        include_partitario=False,
        include_details_for_new_notices=False,
        include_partitario_for_new_notices=False,
        include_mailing_list=False,
        download_mailing_receipts=False,
        throttle_ms=0,
    )
    return client, upserts, downloads, coroutine


@pytest.mark.parametrize(
    (
        "include_details",
        "expected_links",
        "expected_downloaded",
        "expected_preserve",
        "expected_downloads",
    ),
    [
        (True, ENRICHED_LINKS, 1, False, 1),
        (False, [], 0, True, 0),
    ],
)
def test_upsert_receives_enriched_pdf_links(
    monkeypatch: pytest.MonkeyPatch,
    include_details: bool,
    expected_links: list[dict[str, str | None]],
    expected_downloaded: int,
    expected_preserve: bool,
    expected_downloads: int,
) -> None:
    client, upserts, downloads, coroutine = _run(
        monkeypatch,
        include_details=include_details,
        download_result=(ENRICHED_LINKS, 1),
    )

    result = asyncio.run(coroutine)

    assert len(upserts) == 1
    assert upserts[0]["pdf_links_json"] == expected_links
    assert upserts[0]["preserve_heavy_fields"] is expected_preserve
    assert len(downloads) == expected_downloads
    if downloads:
        assert downloads[0]["pdf_links"] == RAW_PDFS
        assert downloads[0]["referer"] == "https://incass.test/detail"
    assert result.notice_pdfs_downloaded == expected_downloaded
    assert result.notices_synced == 1
    assert [name for name, _ in client.calls] == ["search_notices"] + [
        "fetch_notice_detail"
    ] * include_details


def test_download_failure_propagates_before_upsert(monkeypatch: pytest.MonkeyPatch) -> None:
    _client, upserts, downloads, coroutine = _run(
        monkeypatch,
        include_details=True,
        download_result=RuntimeError("nas down"),
    )

    with pytest.raises(RuntimeError, match="nas down"):
        asyncio.run(coroutine)

    assert len(downloads) == 1
    assert upserts == []
