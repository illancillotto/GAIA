"""Pure parsing and network guard for the Posta Online draft pages.

The guard is the last line of defence of a hard rule: INVIA is pressed only by
an operator. Requests that would send, pay or alter the archive are aborted in
every phase, and each phase allows only the writes it needs.
"""

from __future__ import annotations

import html
import re
from dataclasses import dataclass
from datetime import UTC, datetime
from decimal import Decimal
from zoneinfo import ZoneInfo

from app.modules.ruolo.services.poste_dispatch_work import DraftRow

# inserisciInvii.do is the Poste INVIA. Nothing in GAIA may reach it.
ALWAYS_DENY = re.compile(
    r"inserisciInvii|paga|carrello|cancellaArchivio|modifica\.do|hideInvii", re.IGNORECASE
)
_BASE_POSTS = (
    "gestioneLocalitaProvincia",
    "gestioneListeContatti",
    "incorso",
    "archivio",
    "dettaglio",
)
PHASE_POSTS = {
    "addresses": (*_BASE_POSTS, "autocomplete"),
    "draft": (*_BASE_POSTS, "autocomplete", "gestioneCap", "invioDestinatari"),
    "delete": _BASE_POSTS,
    "reconcile": _BASE_POSTS,
}
_READ_ONLY_DWR = {
    "ConfigurationHelper",
    "UtilHelper",
    "DestinatarioForm",
    "RicevutaFormHelper",
    "ListeView",
}
PHASE_DWR = {"delete": {("InviiColHelper", "eliminaInvio")}}
_DWR_CALL_RE = re.compile(r"c(\d+)-scriptName=([A-Za-z]+)\s+c\1-methodName=([A-Za-z]+)")
_TABLE_RE = re.compile(
    r'<table\b[^>]*id=["\']col_invio_dett["\'][^>]*>(.*?)</table>', re.IGNORECASE | re.DOTALL
)
_ROW_RE = re.compile(r"<tr\b[^>]*>(.*?)</tr>", re.IGNORECASE | re.DOTALL)
_CELL_RE = re.compile(r"<td\b[^>]*>(.*?)</td>", re.IGNORECASE | re.DOTALL)
ROME = ZoneInfo("Europe/Rome")
_PRICE_RE = re.compile(r"(\d+(?:\.\d{3})*,\d{2})")


def _post_endpoint(url: str) -> str:
    match = re.search(r"/col/([A-Za-z]+)\.do", url)
    return match.group(1) if match else ""


def dwr_calls(body: str) -> list[tuple[str, str]]:
    return [(script, method) for _, script, method in _DWR_CALL_RE.findall(body)]


def allows_request(phase: str, method: str, url: str, body: str) -> bool:
    """Decide on one browser request to Poste after login."""
    if ALWAYS_DENY.search(url):
        return False
    if method in ("GET", "HEAD") or phase == "login":
        return True
    if "/dwr/" in url:
        calls = dwr_calls(body)
        extra = PHASE_DWR.get(phase, set())
        return bool(calls) and all(
            script in _READ_ONLY_DWR or (script, name) in extra for script, name in calls
        )
    return _post_endpoint(url) in PHASE_POSTS.get(phase, ())


def _text(fragment: str) -> str:
    return " ".join(html.unescape(re.sub(r"<[^>]+>", " ", fragment)).split())


def parse_price(text: str) -> Decimal | None:
    match = _PRICE_RE.search(text)
    if match is None:
        return None
    return Decimal(match.group(1).replace(".", "").replace(",", "."))


def _rows(page_html: str) -> list[list[str]]:
    table = _TABLE_RE.search(page_html)
    if table is None:
        return []
    return [
        [_text(cell) for cell in _CELL_RE.findall(row)] for row in _ROW_RE.findall(table.group(1))
    ]


def _draft_row(cells: list[str]) -> DraftRow | None:
    if len(cells) < 6:
        return None
    if not cells[1].isdigit() and (
        cells[1] != "-" or cells[4].upper() != "IN ATTESA DI LAVORAZIONE" or not cells[2]
    ):
        return None
    return DraftRow(
        draft_id=None if cells[1] == "-" else cells[1],
        name=cells[2],
        status=cells[4].upper(),
        price=parse_price(cells[5]),
    )


def parse_draft_rows(page_html: str) -> list[DraftRow]:
    """Rows of "Verifica e invia": checkbox, id, name, date, status, price, preview, edit, delete."""
    return [
        row
        for cells in _rows(page_html)
        if (row := _draft_row(cells)) is not None
    ]


@dataclass(frozen=True)
class ArchiveRow:
    shipment_id: str
    name: str
    archived_at: datetime | None
    price: Decimal | None


def parse_archive_date(text: str) -> datetime | None:
    """Poste shows the Italian wall clock."""
    try:
        local = datetime.strptime(text, "%d/%m/%Y %H:%M")
    except ValueError:
        return None
    return local.replace(tzinfo=ROME).astimezone(UTC)


def _archive_row(cells: list[str]) -> ArchiveRow | None:
    if len(cells) < 4 or not cells[0].isdigit():
        return None
    return ArchiveRow(cells[0], cells[1], parse_archive_date(cells[2]), parse_price(cells[3]))


def parse_archive_rows(page_html: str) -> list[ArchiveRow]:
    """Rows of the archive: id, shipment name, date, price, delete."""
    return [row for cells in _rows(page_html) if (row := _archive_row(cells)) is not None]


def shipments_by_name(rows: list[ArchiveRow]) -> dict[str, list[str]]:
    index: dict[str, list[str]] = {}
    for row in rows:
        index.setdefault(row.name, []).append(row.shipment_id)
    return index


def shipments_by_id(rows: list[ArchiveRow]) -> dict[str, ArchiveRow]:
    return {row.shipment_id: row for row in rows}
