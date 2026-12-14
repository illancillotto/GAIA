"""Completeness of the recipient table returned by Poste Online ``dettaglio.do``.

Production evidence (2026-12-14): GAIA never stored more than 50 recipients for
one shipment, while 27 Riordino shipments have 2,559 accepted mails and only
1,258 rows. With ``numrows=""`` the detail page therefore returns the first page
of 50 recipients. The pager markup of the detail page is not documented in the
repository and must not be probed on the live portal, so the client asks again
with an explicit ``numrows`` and these helpers flag any detail that still looks
partial instead of letting it pass as complete.
"""

from __future__ import annotations

import html
import logging
import re
from typing import Any

DETAIL_PAGE_SIZE = 50
ALL_ROWS = 5000
TRUNCATED_SCOPE = "truncated:"

logger = logging.getLogger(__name__)
_TABLE = re.compile(
    r'<table\b[^>]*id=["\']destinatario["\'][^>]*>.*?</table>', re.IGNORECASE | re.DOTALL
)
_ROW = re.compile(r"<tr\b[^>]*>(.*?)</tr>", re.IGNORECASE | re.DOTALL)
_CELL = re.compile(r"<t[dh]\b[^>]*>(.*?)</t[dh]>", re.IGNORECASE | re.DOTALL)
_TAG = re.compile(r"<[^>]+>")
_SCRIPT = re.compile(r"<(script|style)\b.*?</\1>", re.IGNORECASE | re.DOTALL)
_DECLARED = (
    re.compile(r"\bdestinatari\b(?:\s+totali)?\s*[:(]?\s*(\d{1,6})\b", re.IGNORECASE),
    re.compile(r"\b(\d{1,6})\s+destinatari\b", re.IGNORECASE),
    re.compile(r"\b\d{1,6}\s*-\s*\d{1,6}\s+di\s+(\d{1,6})\b", re.IGNORECASE),
)
_PAGER = re.compile(
    r"\bpagination\b|&rsaquo;|\u203a|successiv|pagina\s+\d+\s+di\s+\d+", re.IGNORECASE
)


def _cells(row: str) -> list[str]:
    return [html.unescape(_TAG.sub(" ", cell)).strip() for cell in _CELL.findall(row)]


def count_recipients(page: str) -> int:
    """Rows with service, name and address: the same rule as the backend parser."""
    table = _TABLE.search(page)
    rows = [_cells(row) for row in _ROW.findall(table.group(0))] if table else []
    return sum(
        1
        for cells in rows
        if len(cells) >= 4 and cells[1].lower() != "servizio" and cells[2] and cells[3]
    )


def _outside_table(page: str) -> str:
    return _SCRIPT.sub(" ", _TABLE.sub(" ", page))


def declared_total(page: str) -> int | None:
    """Recipient total printed outside the table, when the page declares one."""
    text = " ".join(html.unescape(_TAG.sub(" ", _outside_table(page))).split())
    values = [int(match.group(1)) for pattern in _DECLARED for match in pattern.finditer(text)]
    return max(values, default=None)


def completeness(page: str) -> dict[str, Any]:
    read = count_recipients(page)
    expected = declared_total(page)
    if expected is not None:
        truncated = read < expected
    else:
        truncated = read == DETAIL_PAGE_SIZE or (
            read > DETAIL_PAGE_SIZE and bool(_PAGER.search(_outside_table(page)))
        )
    return {"recipients_read": read, "recipients_expected": expected, "truncated": truncated}


def numrows_for(page: str) -> str:
    return str(max(declared_total(page) or 0, ALL_ROWS))


async def fetch_complete(client: Any, id_invio: str) -> str:
    """First page as before; a page that looks full is asked again with all rows."""
    page = await client.fetch_detail_html(id_invio)
    if not completeness(page)["truncated"]:
        return page
    try:
        expanded = await client.fetch_detail_page(id_invio, numrows_for(page))
    except RuntimeError as exc:
        logger.warning(
            "Poste Online detail %s: richiesta di tutti i destinatari fallita: %s", id_invio, exc
        )
        return page
    return expanded if count_recipients(expanded) > count_recipients(page) else page


def detail_item(id_invio: str, page: str, errors: list[dict[str, str]]) -> dict[str, Any]:
    """Detail kept for import; a partial table is also reported as a scrape error."""
    check = completeness(page)
    scope = f"{TRUNCATED_SCOPE}{id_invio}"
    errors[:] = [item for item in errors if item.get("scope") != scope]
    if not check["truncated"]:
        return {"idInvio": id_invio, "html": page}
    expected = check["recipients_expected"] or "non dichiarato"
    errors.append(
        {
            "scope": scope,
            "error": (
                f"Poste Online detail {id_invio}: destinatari letti {check['recipients_read']}, "
                f"attesi {expected}; possibile paginazione del dettaglio non letta"
            ),
        }
    )
    return {"idInvio": id_invio, "html": page, **check}
