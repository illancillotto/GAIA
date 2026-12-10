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

TEMPLATE_VERSION = "scarichi-3"
SIGNATURE = "{firma}"
# Institutional data printed on every page of the office letters, not legal wording.
FOOTER = (
    "Sede Legale: Via Cagliari, 170, 09170 - Oristano - Tel. 0783 3150 - C.F. 90022600952\\A "
    "www.bonificaoristanese.it ~ protocollo.cbo@pec.it"
)
# The same institutional data, in the creditor card of the ruolo notices.
CREDITOR = (
    ("Codice fiscale", "90022600952"),
    ("Sede", "Via Cagliari 170 - 09170 Oristano"),
    ("Telefono", "0783 3150"),
    ("Sito", "www.bonificaoristanese.it"),
    ("PEC", "protocollo.cbo@pec.it"),
)
MISSING = "[Testo da definire a cura dell'ufficio]"
UNCLASSIFIED = "[Contribuente da classificare come Comune, altro ente o privato]"
# Which office text each kind of recipient receives.
NOTICE_TEXTS = {
    "comune": "notice_text",
    "ente": "notice_text_ente",
    "privato": "notice_text_privato",
}
RECIPIENTS = {"comune": "per i Comuni", "ente": "per gli altri enti", "privato": "per i privati"}
# The look of the ruolo notices: masthead, title band, cards, amount box and tables.
CSS = (
    NOTICE_BRANDING_CSS
    + """
@page { size: A4; margin: 12mm 15mm 20mm 13mm;
  @bottom-center { content: "FOOTER"; white-space: pre-wrap; font: 7.5pt Arial, sans-serif;
    color: #5b6b80; border-top: .5pt solid #ccd7e5; vertical-align: top; padding-top: 1.5mm; } }
* { box-sizing: border-box; }
body { margin: 0; font: 9.6pt/1.26 Arial, Helvetica, sans-serif; color: #1c2633; }
.notice-title { margin: 3mm 0 3.5mm; padding: 2.5mm 4mm; border-radius: 2.5mm;
  background: linear-gradient(90deg, #2b5793, #3e72b3); color: white; font-weight: 800;
  text-align: center; font-size: 13.2pt; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 5mm; }
.card { border: 1pt solid #ccd7e5; border-radius: 3mm; overflow: hidden; background: #fff; }
.card h2, .section h2 { margin: 0; padding: 2mm 3mm; background: #eaf0f7; color: #2b5793;
  font-size: 10.2pt; text-transform: uppercase; letter-spacing: .4pt; }
.card .body { padding: 2.5mm; }
.kv { display: grid; grid-template-columns: 28mm 1fr; gap: .6mm 2mm; }
.kv b { color: #5b6b80; font-size: 8.9pt; }
.recipient { font-weight: 800; font-size: 11.3pt; }
.recipient-lines { margin-top: 1mm; }
.section { margin-top: 3.5mm; border: 1pt solid #ccd7e5; border-radius: 3mm; }
.section h2 { border-radius: 3mm 3mm 0 0; }
.section h3 { margin: 2.5mm 3mm 0; color: #2b5793; font-size: 9.6pt; }
.text { margin: 0; padding: 2.5mm 3mm; white-space: pre-wrap; text-align: justify; }
.pay-band { margin-top: 3.5mm; display: grid; grid-template-columns: 62mm 1fr; gap: 4mm;
  align-items: stretch; break-inside: avoid; }
.amount { background: #f2f6fa; border: 1.3pt solid #2b5793; border-radius: 3mm; padding: 3mm; }
.amount .label { text-transform: uppercase; color: #2b5793; font-size: 8.7pt; font-weight: 800;
  letter-spacing: .4pt; }
.amount .euro { font-size: 20pt; color: #2b5793; font-weight: 900; margin: 1mm 0; white-space: nowrap; }
table { width: 100%; border-collapse: collapse; font-size: 8.6pt; }
th { background: #f0f4f9; color: #2b5793; border: 1px solid #ccd7e5; padding: 1mm; text-align: left; }
td { border: 1px solid #ccd7e5; padding: 1mm; text-align: left; }
td.n, th.n { text-align: right; white-space: nowrap; }
.summary th, .summary td { text-align: center; }
.summary td:last-child { font-weight: 800; }
thead { display: table-header-group; } tr { break-inside: avoid; }
.signature { width: 78mm; margin: 6mm 0 0 auto; text-align: center; break-inside: avoid;
  font-family: Georgia, 'Times New Roman', serif; color: #1d2633; }
.signature .title { font-size: 8.4pt; font-weight: 700; letter-spacing: .25pt; text-transform: uppercase; }
.signature .name { font-size: 9pt; font-weight: 600; margin-top: .3mm; }
.annex { break-before: page; }
.annex-title { margin: 0 0 3mm; color: #2b5793; font: 800 14pt Arial, sans-serif;
  border-bottom: 1.2pt solid #2b5793; padding-bottom: 2mm; }
.annex table { font-size: 7.5pt; }
.document-id { margin-top: 3mm; font-size: 7.5pt; color: #5b6b80; }
.draft { position: fixed; top: 45%; left: 0; right: 0; text-align: center; font-size: 70pt;
  color: rgba(190, 30, 30, .16); transform: rotate(-30deg); }
""".replace("FOOTER", FOOTER)
)


class RecipientYear:
    """A year as one kind of recipient reads it: notice_text is the text meant for it."""

    def __init__(self, year, category: str | None):
        self._year = year
        self.notice_text = getattr(year, NOTICE_TEXTS[category]) if category else UNCLASSIFIED

    def __getattr__(self, name: str):
        return getattr(self._year, name)


def version(layout: str) -> str:
    return f"{TEMPLATE_VERSION}-{layout}"


def layout(notice) -> str:
    """The layout chosen for the notice, whatever graphics version it was drawn with."""
    return notice.template_version.rsplit("-", 1)[-1]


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
        f'<section class="annex"><h2 class="annex-title">Dettaglio delle superfici, anno {year.year}</h2>'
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
        "{numero_avviso}": notice.notice_number or "",
    }
    return re.sub("|".join(map(re.escape, values)), lambda match: values[match[0]], text)


def _texts(notice, pages, name: str) -> str:
    """Each distinct text once, labelled by year only when the years disagree."""
    groups: dict[str, list[str]] = {}
    for year, _, _ in pages:
        groups.setdefault(getattr(year, name) or MISSING, []).append(str(year.year))
    return "".join(
        (f"<h3>Anno {', '.join(years)}</h3>" if len(groups) > 1 else "")
        + _paragraphs(text, notice, pages)
        for text, years in groups.items()
    )


def _paragraphs(text: str, notice, pages) -> str:
    """What follows {firma} is the signature block: its first line is the office title."""
    body, _, signature = text.partition(SIGNATURE)
    result = f'<p class="text">{escape(_filled(body, notice, pages).strip())}</p>'
    lines = [line.strip() for line in _filled(signature, notice, pages).splitlines()]
    if lines := [line for line in lines if line]:
        names = "".join(f'<div class="name">{escape(line)}</div>' for line in lines[1:])
        result += f'<div class="signature"><div class="title">{escape(lines[0])}</div>{names}</div>'
    return result


def _title(notice, pages) -> str:
    number = f" N. {escape(notice.notice_number)}" if getattr(notice, "notice_number", None) else ""
    years = ", ".join(str(year.year) for year, _, _ in pages)
    label = "anno" if len(pages) == 1 else "anni"
    return (
        f'<div class="notice-title">CONCESSIONE SCARICHI E AVVISO DI ACCERTAMENTO{number}'
        f"<br>{label.upper()} {years}</div>"
    )


def _cards(notice, pages) -> str:
    recipient = pages[-1][2].recipient
    city = " - ".join(filter(None, (recipient["cap"], recipient["city"])))
    lines = [recipient["address"], city]
    if recipient["pec"]:
        lines.append(f"pec: {recipient['pec']}")
    lines.append(f"CF/P.IVA {notice.tax_code}")
    creditor = "".join(f"<b>{label}</b><span>{value}</span>" for label, value in CREDITOR)
    return (
        '<div class="grid-2">'
        f'<div class="card"><h2>Ente creditore</h2><div class="body kv">{creditor}</div></div>'
        '<div class="card"><h2>Destinatario avviso</h2><div class="body">'
        f'<div class="recipient">Spett.le {escape(notice.name)}</div>'
        f'<div class="recipient-lines">{"<br>".join(escape(line) for line in lines if line)}</div>'
        "</div></div></div>"
    )


def _amounts(notice, pages) -> str:
    """The total as in the ruolo amount box, beside the office row: surface, years, total."""
    surfaces = list(dict.fromkeys(italian(payer.surface, 0) for _, _, payer in pages))
    head = _row(
        "Superficie (mq)", *(f"{year.year} (€)" for year, _, _ in pages), "Tot (€)", tag="th"
    )
    row = _row(
        " / ".join(surfaces),
        *(italian(payer.amount) for _, _, payer in pages),
        italian(notice.total),
    )
    return (
        '<div class="pay-band"><div class="amount"><div class="label">Importo dovuto</div>'
        f'<div class="euro">€ {italian(notice.total)}</div></div>'
        f'<table class="summary"><thead>{head}</thead><tbody>{row}</tbody></table></div>'
    )


def html(notice, pages) -> str:
    annexes = "" if layout(notice) == "cumulative" else "".join(_annex(*page) for page in pages)
    draft = '<div class="draft">BOZZA</div>' if notice.status == "draft" else ""
    return (
        f'<!doctype html><html lang="it"><meta charset="utf-8"><style>{CSS}</style><body>{draft}'
        f"{notice_header_html()}{_title(notice, pages)}{_cards(notice, pages)}"
        f'<section class="section"><h2>Comunicazione</h2>{_texts(notice, pages, "notice_text")}'
        f"</section>{_amounts(notice, pages)}"
        f'<section class="section"><h2>Pagamento e informazioni</h2>'
        f"{_texts(notice, pages, 'payment_text')}</section>"
        f"{annexes}"
        f'<p class="document-id">Documento GAIA {notice.id}</p></body></html>'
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
