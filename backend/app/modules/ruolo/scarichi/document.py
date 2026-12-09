"""Notice layout. Wording and payment instructions come only from the office texts."""

import re
import tempfile
from decimal import Decimal
from html import escape
from pathlib import Path

from app.modules.ruolo.services.notice_branding import NOTICE_BRANDING_CSS, notice_header_html
from app.modules.ruolo.services.notice_html_pdf import _render_gaia_html_to_pdf
from app.modules.ruolo.services.tributi_reminder_service import (
    _chromium_accessible_temp_parent,
    _find_chromium_binary,
)

TEMPLATE_VERSION = "scarichi-1"
MISSING = "[Testo da definire a cura dell'ufficio]"
CSS = (
    NOTICE_BRANDING_CSS
    + """
@page { size: A4; margin: 14mm; }
body { font: 10pt Arial, sans-serif; color: #172033; }
table { width: 100%; border-collapse: collapse; margin: 4mm 0; }
th, td { border-bottom: .5pt solid #ccd7e5; padding: 1.2mm; text-align: left; }
td.n, th.n { text-align: right; white-space: nowrap; }
thead { display: table-header-group; } tr { break-inside: avoid; }
.recipient { margin: 8mm 0 8mm 95mm; } .text { white-space: pre-wrap; }
.annex { break-before: page; } .annex table { font-size: 7.5pt; }
.draft { position: fixed; top: 45%; left: 0; right: 0; text-align: center; font-size: 70pt;
  color: rgba(190, 30, 30, .16); transform: rotate(-30deg); }
"""
)


def version(layout: str) -> str:
    return f"{TEMPLATE_VERSION}-{layout}"


def italian(value, places: int = 2) -> str:
    text = f"{Decimal(value):,.{places}f}"
    return text.translate(str.maketrans(",.", ".,"))


def _row(*cells, tag="td", numeric=()) -> str:
    return (
        "<tr>"
        + "".join(
            f"<{tag}{' class=n' if i in numeric else ''}>{escape(str(cell or ''))}</{tag}>"
            for i, cell in enumerate(cells)
        )
        + "</tr>"
    )


def _annex(year, run, payer) -> str:
    numeric = (4, 5, 6, 7)
    head = _row(
        "Tipologia",
        "Descrizione",
        "Comune / foglio",
        "Bacino",
        "Superficie mq",
        "Ind. tipo",
        "Ind. bacino",
        "Quota €",
        tag="th",
        numeric=numeric,
    )
    rows = "".join(
        _row(
            line["category"],
            line["name"],
            " / ".join(filter(None, (line["municipality"], line.get("sheet")))),
            line["basin"],
            italian(line["surface"], 0),
            line["category_index"].replace(".", ","),
            line["basin_index"].replace(".", ","),
            italian(line["amount"]),
            numeric=numeric,
        )
        for line in sorted(payer.lines, key=lambda line: (line["category"], line["name"]))
    )
    return (
        f'<section class="annex"><h2>Dettaglio delle superfici, anno {year.year}</h2>'
        f"<p>Riparto versione {run.version}. Importo ripartito € {italian(run.amount)}, "
        f"superficie ponderata totale {italian(run.weighted_total, 3)}. "
        "Le quote di riga sono indicative: l'importo dovuto è arrotondato sul totale.</p>"
        f"<table><thead>{head}</thead><tbody>{rows}</tbody></table></section>"
    )


def _filled(text: str, notice, pages) -> str:
    """Single pass, so a recipient name is never read as a placeholder."""
    values = {
        "{nome}": notice.name,
        "{codice_fiscale}": notice.tax_code,
        "{anni}": ", ".join(str(year.year) for year, _, _ in pages),
        "{totale}": italian(notice.total),
        "{numero_avviso}": getattr(notice, "notice_number", None) or "",
    }
    return re.sub("|".join(map(re.escape, values)), lambda match: values[match[0]], text)


def _texts(notice, pages, name: str) -> str:
    """Each distinct text once, labelled by year only when the years disagree."""
    groups: dict[str, list[str]] = {}
    for year, _, _ in pages:
        groups.setdefault(getattr(year, name) or MISSING, []).append(str(year.year))
    return "".join(
        (f"<h3>Anno {', '.join(years)}</h3>" if len(groups) > 1 else "")
        + f'<p class="text">{escape(_filled(text, notice, pages))}</p>'
        for text, years in groups.items()
    )


def _number(notice) -> str:
    if not getattr(notice, "notice_number", None):
        return ""
    return f"<p><strong>Avviso n. {escape(notice.notice_number)}</strong></p>"


def html(notice, pages) -> str:
    recipient = pages[-1][2].recipient
    city = " ".join(filter(None, (recipient["cap"], recipient["city"])))
    address = (notice.name, recipient["address"], city, recipient["pec"])
    summary = "".join(
        _row(
            year.year,
            year.act_reference,
            italian(payer.surface, 0),
            italian(payer.amount),
            numeric=(2, 3),
        )
        for year, _, payer in pages
    )
    years = ", ".join(str(year.year) for year, _, _ in pages)
    annexes = (
        ""
        if notice.template_version == version("cumulative")
        else "".join(_annex(*page) for page in pages)
    )
    draft = '<div class="draft">BOZZA</div>' if notice.status == "draft" else ""
    return (
        f'<!doctype html><html lang="it"><meta charset="utf-8"><style>{CSS}</style><body>{draft}'
        f"{notice_header_html()}"
        f'<div class="recipient">{"<br>".join(escape(line) for line in address if line)}<br>'
        f"CF/P.IVA {escape(notice.tax_code)}</div>"
        f"<h2>Contributi per scarichi su canali consortili, anno {years}</h2>"
        f"{_number(notice)}"
        f"{_texts(notice, pages, 'notice_text')}"
        f"<table><thead>{_row('Anno', 'Atto', 'Superficie mq', 'Importo €', tag='th', numeric=(2, 3))}"
        f"</thead><tbody>{summary}</tbody></table>"
        f"<p><strong>Totale € {italian(notice.total)}</strong></p>"
        f"{_texts(notice, pages, 'payment_text')}{annexes}"
        f"<p><small>Documento GAIA {notice.id}</small></p></body></html>"
    )


def render(notice, pages) -> bytes:
    binary = _find_chromium_binary()
    if not binary:
        raise ValueError("Chromium non disponibile: impossibile generare il PDF")
    with tempfile.TemporaryDirectory(
        prefix="gaia_scarichi_", dir=_chromium_accessible_temp_parent(binary)
    ) as folder:
        path = _render_gaia_html_to_pdf(
            html(notice, pages), chromium_binary=binary, working_dir=Path(folder), stem="avviso"
        )
        return path.read_bytes()
