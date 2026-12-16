"""Poste Online details with more than one page of recipients are read whole or flagged."""

from __future__ import annotations

import asyncio
from datetime import UTC, datetime
from types import SimpleNamespace
from uuid import uuid4

import pytest

import posta_online_detail_pages as pages
import posta_online_sync
from posta_online_client import (
    POSTA_ONLINE_DETAIL_URL,
    PostaOnlineBrowserClient,
    PostaOnlineScrapeConfig,
    PostaOnlineTransientError,
)


def detail(count: int, footer: str = "") -> str:
    rows = "".join(
        f"<tr><td>{n}</td><td>AR</td><td>Nome {n}</td><td>Via {n} 09170 Oristano</td>"
        f"<td>Raccomandata N. 6190000{n:05d}</td></tr>"
        for n in range(1, count + 1)
    )
    return (
        "<html><script>var destinatari = 999;</script>"
        "<table id='destinatario'><tr><th>N.</th><th>Servizio</th><th>Destinatario</th>"
        f"<th>Indirizzo</th><th>Info</th></tr>{rows}</table>{footer}</html>"
    )


class Response:
    def __init__(self, text: str, status: int = 200) -> None:
        self.status = status
        self.headers = {"content-type": "text/html; charset=utf-8"}
        self._text = text

    async def body(self) -> bytes:
        return self._text.encode()


class Request:
    def __init__(self, *answers) -> None:
        self.answers = list(answers)
        self.numrows: list[str] = []

    async def post(self, url: str, **kwargs):
        assert url == POSTA_ONLINE_DETAIL_URL
        self.numrows.append(kwargs["multipart"]["numrows"])
        answer = self.answers.pop(0)
        return answer if isinstance(answer, Response) else Response(answer)


def fetch(*answers) -> tuple[str, list[str]]:
    request = Request(*answers)
    client = PostaOnlineBrowserClient(PostaOnlineScrapeConfig(max_retries=0))
    client.throttle.wait = lambda _label: asyncio.sleep(0)
    client._context = SimpleNamespace(request=request)
    return asyncio.run(pages.fetch_complete(client, "10802280")), request.numrows


def test_count_and_declared_total_ignore_header_scripts_and_table_text() -> None:
    page = detail(3, "<p>Destinatari totali: 120</p>")
    assert pages.count_recipients(page) == 3
    assert pages.count_recipients("<table id='altro'></table>") == 0
    assert pages.declared_total(page) == 120
    assert pages.declared_total(detail(3)) is None
    assert pages.declared_total(detail(2, "<span>51 - 100 di 130</span>")) == 130
    assert pages.declared_total(detail(2, "<b>80 destinatari</b>")) == 80


@pytest.mark.parametrize(
    ("page", "read", "expected", "truncated"),
    [
        (detail(1), 1, None, False),
        (detail(50), 50, None, True),
        (detail(50, "<p>Destinatari: 50</p>"), 50, 50, False),
        (detail(50, "<p>Destinatari: 95</p>"), 50, 95, True),
        (detail(60), 60, None, False),
        (detail(60, "<ul class='pagination'><li>1</li></ul>"), 60, None, True),
        (detail(3, "<ul class='pagination'></ul>"), 3, None, False),
    ],
)
def test_completeness(page: str, read: int, expected: int | None, truncated: bool) -> None:
    assert pages.completeness(page) == {
        "recipients_read": read,
        "recipients_expected": expected,
        "truncated": truncated,
    }


def test_single_page_detail_needs_one_request() -> None:
    page, numrows = fetch(detail(2))
    assert pages.count_recipients(page) == 2
    assert numrows == [""]


def test_full_first_page_is_requested_again_with_all_rows() -> None:
    page, numrows = fetch(detail(50), detail(95))
    assert pages.count_recipients(page) == 95
    assert numrows == ["", str(pages.ALL_ROWS)]

    page, numrows = fetch(detail(50, "<p>Destinatari: 7000</p>"), detail(50))
    assert pages.count_recipients(page) == 50
    assert numrows == ["", "7000"]


def test_failed_expansion_keeps_the_first_page(caplog) -> None:
    page, numrows = fetch(detail(50), Response("", status=500))
    assert pages.count_recipients(page) == 50
    assert numrows == ["", str(pages.ALL_ROWS)]
    assert "richiesta di tutti i destinatari fallita" in caplog.text
    with pytest.raises(PostaOnlineTransientError):
        fetch(Response("", status=503))


def test_scrape_flags_truncated_details_without_dropping_them() -> None:
    class Client(PostaOnlineBrowserClient):
        async def fetch_contacts(self):
            return []

        async def fetch_detail_html(self, id_invio: str) -> str:
            return detail(50 if id_invio == "A" else 2)

        async def fetch_detail_page(self, id_invio: str, numrows: str) -> str:
            self.expanded = (id_invio, numrows)
            return detail(50)

    client = Client(PostaOnlineScrapeConfig(shipment_ids=["A", "B"]))
    stale = [{"scope": "truncated:A", "error": "old"}, {"scope": "truncated:B", "error": "old"}]
    payload = asyncio.run(client.scrape_registered_mails(resume_payload={"errors": stale}))

    assert client.expanded == ("A", str(pages.ALL_ROWS))
    first, second = payload["details"]
    assert (first["idInvio"], first["truncated"], first["recipients_read"]) == ("A", True, 50)
    assert second == {"idInvio": "B", "html": detail(2)}
    assert payload["errors"] == [
        {
            "scope": "truncated:A",
            "error": (
                "Poste Online detail A: destinatari letti 50, attesi non dichiarato; "
                "possibile paginazione del dettaglio non letta"
            ),
        }
    ]


def test_truncated_detail_completes_the_job_with_errors(monkeypatch) -> None:
    job = SimpleNamespace(result_json=None, requested_by_user_id=None)
    batch = SimpleNamespace(
        id=uuid4(),
        records_total=50,
        records_imported=50,
        records_matched=0,
        records_ambiguous=0,
        records_unmatched=50,
        records_errors=0,
    )
    monkeypatch.setattr(posta_online_sync, "_import_scraped_details", lambda *_args: [batch])
    monkeypatch.setattr(posta_online_sync, "mark_credential_used", lambda *_args: None)
    monkeypatch.setattr(posta_online_sync, "_delete_resume_checkpoint", lambda *_args: None)
    session = SimpleNamespace(get=lambda *_args: job, commit=lambda: None)

    class Session:
        def __enter__(self):
            return session

        def __exit__(self, *_args):
            return None

    item = {"idInvio": "A", "truncated": True, "recipients_read": 50, "recipients_expected": 95}
    result = posta_online_sync._persist_scrape_payload(
        session_factory=Session,
        job_id=1,
        credential_id=7,
        requested_payload={},
        scrape_payload={
            "archive_ids": ["A"],
            "details": [item],
            "errors": [{"scope": "truncated:A", "error": "x"}],
        },
        started_at=datetime.now(UTC),
    )

    assert job.status == "completed_with_errors"
    assert job.error_detail == "Dettagli Poste mancanti o anomalie di import"
    assert result["scrape_errors"] == [{"scope": "truncated:A", "error": "x"}]
    assert result["remaining_ids_count"] == 0
