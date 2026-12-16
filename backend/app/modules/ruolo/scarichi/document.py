"""Notice layout. Wording and payment instructions come only from the office texts."""

import re
import tempfile
from dataclasses import dataclass
from decimal import Decimal
from html import escape
from pathlib import Path

from app.modules.ruolo.services.notice_branding import (
    NOTICE_BRANDING_CSS,
    WHATSAPP_CHANNEL_URL,
    _image,
    notice_header_html,
)
from app.modules.ruolo.services.notice_html_pdf import _render_gaia_html_to_pdf
from app.modules.ruolo.services.tributi_reminder_service import (
    _chromium_accessible_temp_parent,
    _find_chromium_binary,
)

TEMPLATE_VERSION = "scarichi-10"
SIGNATURE = "{firma}"
# Printed under every signature block, with the wording of the ruolo notices.
SIGNATURE_NOTE = (
    "Sottoscrizione originale sostituita da firma a stampa",
    "ex art. 3 D. Lgs. n. 39 del 12.02.1993 - Giusta Det. DG n. 01/2022",
)
# Institutional data of the creditor card, as in the ruolo notices; not legal wording.
CREDITOR = (
    ("Codice fiscale", "90022600952"),
    ("Sede", "Via Cagliari 170 - 09170 Oristano"),
    ("Telefono", "0783 3150"),
    ("Sito", "www.bonificaoristanese.it"),
    ("PEC", "protocollo.cbo@pec.it"),
)
# Front page notes of the ruolo notices, given by the office for the scarichi notices too.
CONTACT_NOTE = (
    "Per maggiori chiarimenti contattare l'Ente o recarsi presso la sede nei seguenti giorni: "
    "Lunedi e giovedì 11.00 - 13.00, - tel. 0783 3150214. È possibile consultare il sito "
    "internet www.bonificaoristanese.it per una migliore individuazione delle proprietà "
    "assoggettate a tributo, degli indici applicati nel calcolo, e la normativa inerente "
    "l\u2019attività istituzionale dell\u2019Ente."
)
PRIVACY_NOTE = (
    "lo scrivente Consorzio, titolare del trattamento dei dati personali, li utilizza "
    "esclusivamente per le finalità istituzionali previste dalla legge, anche quando comunicate "
    "a terzi. Il trattamento dei Suoi dati avviene anche mediante l'utilizzo di strumenti "
    "elettronici, con logistiche strettamente correlate alle predette finalità nel rispetto del "
    "D.LGS n. 196/2003."
)
# A short lead such as "Modalità di pagamento." opens a paragraph and is printed in bold.
LEAD = re.compile(r"^([A-ZÀ-Ý][\wÀ-ÿ\u2019']*(?: [\wÀ-ÿ\u2019']+){1,7}[.:])(\s)")
MISSING = "[Testo da definire a cura dell'ufficio]"
UNCLASSIFIED = "[Contribuente da classificare come Comune, altro ente o privato]"
# Which office text each kind of recipient receives.
NOTICE_TEXTS = {
    "comune": "notice_text",
    "ente": "notice_text_ente",
    "privato": "notice_text_privato",
}
RECIPIENTS = {"comune": "per i Comuni", "ente": "per gli altri enti", "privato": "per i privati"}
# The page logic of the ruolo notices: a summary front page, the communication to the
# taxpayer with the signature, then the detail pages. Same measures and colours.
CSS = (
    NOTICE_BRANDING_CSS
    + """
@page { size: A4; margin: 0; }
* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; color: #1c2633; font: 10.2pt/1.28 Arial, Helvetica, sans-serif; }
.page { width: 210mm; min-height: 297mm; break-after: page; position: relative;
  padding: 12mm 18mm 12mm 13mm; }
.page:last-child { break-after: auto; }
.front { line-height: 1.24; padding-top: 10mm; padding-bottom: 10mm; }
.notice-title { margin: 3mm 0 3.5mm; padding: 2.5mm 4mm; border-radius: 2.5mm;
  background: linear-gradient(90deg, #2b5793, #3e72b3); color: white; font-weight: 800;
  text-align: center; font-size: 13.2pt; }
.grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 5mm; }
.card { border: 1pt solid #ccd7e5; border-radius: 3mm; overflow: hidden; background: #fff; }
.card h2 { margin: 0; padding: 2mm 3mm; background: #eaf0f7; color: #2b5793; font-size: 10.2pt;
  text-transform: uppercase; letter-spacing: .4pt; }
.body { padding: 2.5mm; }
.kv { display: grid; grid-template-columns: 28mm 1fr; gap: .6mm 2mm; }
.kv span, .grid-2 .body { overflow-wrap: anywhere; }
.kv b { color: #5b6b80; font-size: 8.9pt; }
.recipient { font-weight: 800; font-size: 11.3pt; }
.qualification { font-style: italic; margin-bottom: .8mm; }
.also { margin-top: 1mm; font-size: 9pt; }
.gap { height: 2.5mm; }
.holder-of { margin-top: 1mm; padding-top: 1mm; border-top: 1px solid #ccd7e5; font-size: 9pt; }
.pay-band { margin-top: 3mm; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
.amount { background: #f2f6fa; border: 1.3pt solid #2b5793; border-radius: 3mm; padding: 3mm;
  margin-right: 4mm; }
.amount .label { text-transform: uppercase; color: #2b5793; font-size: 8.7pt; font-weight: 800;
  letter-spacing: .4pt; }
.amount .euro { font-size: 20pt; color: #2b5793; font-weight: 900; margin: 1mm 0;
  white-space: nowrap; }
.instructions { border-left: 3pt solid #2b5793; padding-left: 4mm; min-width: 0;
  overflow-wrap: anywhere; font-size: 9.2pt; line-height: 1.16; }
.instructions h2 { margin: 0 0 2mm; color: #2b5793; font-size: 13pt; }
.instructions p { margin: 1mm 0; white-space: pre-wrap; }
table { width: 100%; border-collapse: collapse; }
.summary { margin-top: 3mm; font-size: 8.05pt; }
.summary th { background: #f0f4f9; color: #2b5793; border: 1px solid #ccd7e5;
  padding: 1mm .75mm; text-align: left; }
.summary td { border: 1px solid #ccd7e5; padding: .75mm; text-align: right; }
.summary td:first-child { text-align: left; font-weight: 800; }
.front .summary th:first-child { width: 20%; } .front .summary th { text-align: right; }
.front .summary th:first-child { text-align: left; }
.legal h2 { text-align: center; margin: 0 0 2.5mm; font-size: 12pt; font-weight: 800;
  color: #2b5793; }
.legal-copy { font-size: 8.9pt; line-height: 1.24; }
.legal-copy p { margin: 0 0 1.2mm; text-align: justify; }
.legal-copy p.item { margin: 0 0 .8mm 5mm; text-indent: -3mm; text-align: left; }
.legal-copy p b { color: #2b5793; }
.legal-copy .summary { margin: 1.5mm 0 2.5mm; font-size: 8.6pt; }
/* A page that runs over keeps its top and bottom margins on the next sheet. */
.page { -webkit-box-decoration-break: clone; box-decoration-break: clone; }
.front > .note { margin-top: 3mm; padding-top: 2mm; border-top: 1px solid #ccd7e5;
  font-size: 9.15pt; line-height: 1.16; color: #344154; text-align: justify; }
.notice-footer .privacy { font-size: 7.8pt; }
.notice-services { grid-template-columns: 1fr; width: 50%; }
.surfaces { margin-top: 3mm; }
.surfaces table { font-size: 8.05pt; }
.surfaces th { background: #f0f4f9; color: #2b5793; border: 1px solid #ccd7e5;
  padding: 1mm .75mm; text-align: right; }
.surfaces td { border: 1px solid #ccd7e5; padding: .75mm; text-align: right; }
.surfaces th:first-child, .surfaces td:first-child { text-align: left; }
.surfaces tr.total td { font-weight: 800; }
.surfaces p { margin: 0 0 1.5mm; font-size: 8.5pt; }
.signature { width: 78mm; margin: 4mm 12mm 0 auto; text-align: center; break-inside: avoid;
  font-family: Georgia, 'Times New Roman', serif; color: #1d2633; }
.signature .title { font-size: 7.8pt; font-weight: 700; letter-spacing: .25pt;
  text-transform: uppercase; }
.signature .name { font-size: 8.4pt; font-weight: 600; margin-top: .3mm; }
.signature .rule { width: 38mm; border-top: .7pt solid #8797ad; margin: 1mm auto .75mm; }
.signature .note { font-size: 5.9pt; line-height: 1.05; color: #3f4b5d; }
.annex-title { margin: 0 0 3mm; color: #2b5793; font: 800 14pt Arial, sans-serif;
  border-bottom: 1.2pt solid #2b5793; padding-bottom: 2mm; }
.annex p { font-size: 8.5pt; }
.annex table { font-size: 7.5pt; }
.annex th, .annex td { border: 1px solid #ccd7e5; padding: .75mm; text-align: left; }
.annex th { background: #f0f4f9; color: #2b5793; }
.annex .n { text-align: right; white-space: nowrap; }
thead { display: table-header-group; } tr { break-inside: avoid; }
.rev { position: absolute; bottom: 4mm; left: 13mm; font-size: 7.5pt; color: #5b6b80; }
.protocol { position: absolute; bottom: 4mm; right: 18mm; font-size: 7.5pt; color: #5b6b80; }
.draft { position: fixed; top: 45%; left: 0; right: 0; text-align: center; font-size: 70pt;
  color: rgba(190, 30, 30, .16); transform: rotate(-30deg); }
"""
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
        f'<section class="page annex"><h2 class="annex-title">Dettaglio delle superfici, anno {year.year}</h2>'
        f"<p>Riparto versione {run.version}. Importo ripartito € {italian(run.amount)}, "
        f"superficie ponderata totale {italian(run.weighted_total, 3)}. "
        "Le quote di riga sono indicative: l'importo dovuto è arrotondato sul totale.</p>"
        f"<table><thead>{head}</thead><tbody>{rows}</tbody></table></section>"
    )


def _values(notice, pages) -> dict[str, str]:
    """{nome} and {codice_fiscale} are the taxpayer's; {destinatario} and {qualifica}
    name the holder of a notice addressed to one, else the taxpayer."""
    return {
        "{nome}": notice.name,
        "{codice_fiscale}": notice.tax_code,
        "{anni}": ", ".join(str(year.year) for year, _, _ in pages),
        "{totale}": italian(notice.total),
        "{numero_avviso}": notice.notice_number or "",
        "{destinatario}": getattr(notice, "recipient_name", None) or notice.name,
        "{qualifica}": getattr(notice, "qualification", None) or "",
    }


def _filled(text: str, notice, pages) -> str:
    """Single pass, so a recipient name is never read as a placeholder."""
    values = _values(notice, pages)
    return re.sub("|".join(map(re.escape, values)), lambda match: values[match[0]], text)


def _texts(notice, pages, name: str) -> str:
    """One office text per notice, as in the ruolo notices: the one of its latest year."""
    year = pages[-1][0]
    return _paragraphs(getattr(year, name) or MISSING, notice, pages)


def _line(line: str) -> str:
    """One paragraph of the office text: a list item, or a paragraph with its bold lead."""
    if line.startswith("- "):
        return f'<p class="item">{escape(line)}</p>'
    if lead := LEAD.match(line):
        rest = line[lead.end(1) :]
        return f"<p><b>{escape(lead[1])}</b>{escape(rest)}</p>"
    return f"<p>{escape(line)}</p>"


def _paragraphs(text: str, notice, pages) -> str:
    """What follows {firma} is the signature block: its first line is the office title."""
    body, _, signature = text.partition(SIGNATURE)
    lines = [line.strip() for line in _filled(body, notice, pages).splitlines()]
    result = "".join(_line(line) for line in lines if line)
    lines = [line.strip() for line in _filled(signature, notice, pages).splitlines()]
    if lines := [line for line in lines if line]:
        names = "".join(f'<div class="name">{escape(line)}</div>' for line in lines[1:])
        result += (
            f'<div class="signature"><div class="title">{escape(lines[0])}</div>{names}'
            f'<div class="rule"></div><div class="note">{"<br>".join(SIGNATURE_NOTE)}</div></div>'
        )
    return result


def _protocol(notice) -> str:
    """Recorded after the notice is final, so drafts and new finals have none."""
    reference = getattr(notice, "protocol_reference", None)
    return f'<div class="protocol">Prot. n. {escape(reference)}</div>' if reference else ""


def _title(notice, pages) -> str:
    number = f" N. {escape(notice.notice_number)}" if getattr(notice, "notice_number", None) else ""
    years = ", ".join(str(year.year) for year, _, _ in pages)
    label = "anno" if len(pages) == 1 else "anni"
    return (
        f'<div class="notice-title">AVVISO DI ACCERTAMENTO{number}'
        f"<br>Concessione scarichi {label} {years}</div>"
    )


def _holder(notice) -> tuple[str, str, list, list, str]:
    """A notice addressed to a holder prints the holder and names the taxpayer below."""
    printed = notice.recipient
    town = " ".join(filter(None, (printed["city"], printed["province"])))
    lines = [printed["address"], " - ".join(filter(None, (printed["cap"], town)))]
    details = [("Codice fiscale", notice.recipient_tax_code)]
    if printed["pec"]:
        details.append(("PEC", printed["pec"]))
    owner = f"Intestatario: {notice.name} \u2013 CF {notice.tax_code}"
    return notice.recipient_name, notice.qualification, lines, details, owner


@dataclass(frozen=True)
class Other:
    """Who else receives the notice: the second address of the payer card with its PEC."""

    name: str
    postal: str
    pec: str | None


class Addressed:
    """A notice as it is drawn: the notice itself, with who else receives it."""

    def __init__(self, notice, others, box=()):
        self._notice = notice
        self.others = tuple(others)
        self.box = tuple(box)

    def __getattr__(self, name: str):
        return getattr(self._notice, name)


# The second address of a company in liquidation names its liquidator «NAME (liquidatore)».
_LIQUIDATOR = re.compile(r"\s*\(liquidatore\)\s*$", re.IGNORECASE)


def _contact(other: Other) -> str:
    return " \u2013 ".join(filter(None, (other.postal, f"PEC {other.pec}" if other.pec else "")))


def _others(others) -> tuple[str, list[str]]:
    """The liquidator speaks for the company («in persona del …»); the others are «e p.c.»."""
    qualification, rows = "", []
    for other in others:
        name = _LIQUIDATOR.sub("", other.name)
        contact = _contact(other)
        if name != other.name and not qualification:
            qualification = f"in persona del liquidatore pro tempore {name}"
            rows.append(f"Recapito del liquidatore: {contact}")
        else:
            rows.append(" \u2013 ".join(filter(None, (f"e p.c.: {name}", contact))))
    return qualification, rows


def _addressee(notice, pages) -> tuple[str, str, list, list, str]:
    """Name, qualification, postal lines, details and taxpayer line of the recipient box."""
    if getattr(notice, "recipient", None):
        return _holder(notice)
    recipient = pages[-1][2].recipient
    lines = [recipient["address"], " - ".join(filter(None, (recipient["cap"], recipient["city"])))]
    details = [("Codice fiscale", notice.tax_code)]
    if recipient["pec"]:
        details.append(("PEC", recipient["pec"]))
    return notice.name, "", lines, details, ""


def _written(box) -> str:
    """The lines written by the office: the first one is the name, a blank one a space."""
    first, *rest = box
    rows = "".join(f"<div>{escape(line)}</div>" if line else '<div class="gap"></div>' for line in rest)
    return f'<div class="recipient">{escape(first)}</div>{rows}'


def _recipient(notice, pages) -> str:
    """The body of the «Destinatario avviso» box: the office lines, or the card data."""
    if box := getattr(notice, "box", ()):
        return _written(box)
    name, qualification, lines, details, owner = _addressee(notice, pages)
    liquidator, rows = _others(getattr(notice, "others", ()))
    qualification = qualification or liquidator
    also = "".join(f'<div class="also">{escape(row)}</div>' for row in rows)
    postal = "<br>".join(escape(line) for line in lines if line)
    extra = f'<div class="qualification">{escape(qualification)}</div>' if qualification else ""
    holder = f'<div class="holder-of">{escape(owner)}</div>' if owner else ""
    return (
        f'<div class="recipient">{escape(name)}</div>{extra}<div>{postal}</div><div class="kv">'
        + "".join(f"<b>{label}</b><span>{escape(value)}</span>" for label, value in details)
        + f"</div>{also}{holder}"
    )


def _cards(notice, pages) -> str:
    return (
        '<div class="grid-2"><div class="card"><h2>Ente creditore</h2><div class="body kv">'
        + "".join(f"<b>{label}</b><span>{value}</span>" for label, value in CREDITOR)
        + '</div></div><div class="card"><h2>Destinatario avviso</h2><div class="body">'
        + f"{_recipient(notice, pages)}</div></div></div>"
    )


def _how_to_pay(notice, pages) -> str:
    """The first paragraph of the office payment text: the payment instructions."""
    year = pages[-1][0]
    text = _filled(year.payment_text or MISSING, notice, pages).partition(SIGNATURE)[0]
    return escape(text.strip().split("\n", 1)[0])


def _pay_band(notice, pages) -> str:
    years = ", ".join(str(year.year) for year, _, _ in pages)
    return (
        '<div class="pay-band"><div class="amount"><div class="label">Quanto pagare</div>'
        f'<div class="euro">€. {italian(notice.total)}</div>'
        f"<div>Totale {'anno' if len(pages) == 1 else 'anni'} {years}</div></div>"
        f'<div class="instructions"><h2>Come pagare</h2><p>{_how_to_pay(notice, pages)}</p>'
        "</div></div>"
    )


def _summary(notice, pages) -> str:
    """One row per year, as the ruolo summary: surface and amount, then the total."""
    head = _row("Anno", "Superficie (mq)", "Importo (€)", tag="th")
    rows = "".join(
        _row(year.year, italian(payer.surface, 0), italian(payer.amount))
        for year, _, payer in pages
    )
    total = _row("Totale", "", italian(notice.total))
    return f'<table class="summary"><thead>{head}</thead><tbody>{rows}{total}</tbody></table>'


def _area(count: int, surface) -> str:
    return f"{italian(surface, 0)} ({count} {'area' if count == 1 else 'aree'})"


def _surfaces(pages) -> str:
    """The surveyed areas of the approved run by kind and year, detailed in the annexes."""
    kinds: dict[str, dict[int, list]] = {}
    for year, _, payer in pages:
        for line in payer.lines:
            cell = kinds.setdefault(line["category"], {}).setdefault(year.year, [0, Decimal(0)])
            cell[0] += 1
            cell[1] += Decimal(str(line["surface"]))
    head = _row("Tipologia", *(f"{year.year} mq" for year, _, _ in pages), tag="th")
    rows = "".join(
        _row(
            kind,
            *(_area(*by_year[year.year]) if year.year in by_year else "—" for year, _, _ in pages),
        )
        for kind, by_year in sorted(kinds.items())
    )
    total = _row(
        "Totale", *(_area(len(payer.lines), payer.surface) for _, _, payer in pages)
    ).replace("<tr>", '<tr class="total">', 1)
    return (
        '<div class="card surfaces"><h2>Superfici censite</h2><div class="body">'
        "<p>Le aree che scaricano nei canali consortili sono indicate nella planimetria "
        "(Allegato 1) e nel dettaglio delle superfici (Allegato 2).</p>"
        f"<table><thead>{head}</thead><tbody>{rows}{total}</tbody></table></div></div>"
    )


def _whatsapp() -> str:
    qr = _image("notice-whatsapp-qr.png", "QR del canale WhatsApp del Consorzio", "qr")
    return (
        '<div class="notice-services"><div class="notice-service whatsapp">'
        f'<a href="{WHATSAPP_CHANNEL_URL}" aria-label="Canale WhatsApp del Consorzio">{qr}</a>'
        "<div><h2>Canale WhatsApp del Consorzio</h2><p>Comunicazioni e aggiornamenti sulle "
        "attività del Consorzio. Inquadra il QR per accedere.</p></div></div></div>"
    )


def _amounts(notice, pages) -> str:
    """The office row of the letters: surface, one column per year, total."""
    surfaces = list(dict.fromkeys(italian(payer.surface, 0) for _, _, payer in pages))
    head = _row(
        "Superficie (mq)", *(f"{year.year} (€)" for year, _, _ in pages), "Tot (€)", tag="th"
    )
    row = _row(
        " / ".join(surfaces),
        *(italian(payer.amount) for _, _, payer in pages),
        italian(notice.total),
    )
    return f'<table class="summary"><thead>{head}</thead><tbody>{row}</tbody></table>'


def html(notice, pages) -> str:
    annexes = "" if layout(notice) == "cumulative" else "".join(_annex(*page) for page in pages)
    draft = '<div class="draft">BOZZA</div>' if notice.status == "draft" else ""
    return (
        f'<!doctype html><html lang="it"><meta charset="utf-8"><style>{CSS}</style><body>{draft}'
        f'<section class="page front">{notice_header_html()}{_title(notice, pages)}'
        f"{_cards(notice, pages)}{_pay_band(notice, pages)}{_summary(notice, pages)}"
        f"{_surfaces(pages)}"
        f'<div class="note">{escape(CONTACT_NOTE)}</div><div class="notice-footer">{_whatsapp()}'
        '<div class="privacy"><strong>INFORMATIVA SUL TRATTAMENTO DEI DATI PERSONALI:</strong> '
        f"{escape(PRIVACY_NOTE)}</div></div>"
        f'<div class="rev">Documento GAIA {notice.id}</div>{_protocol(notice)}</section>'
        f'<section class="page legal"><h2>Comunicazioni per il Contribuente</h2>'
        f'<div class="legal-copy">{_texts(notice, pages, "notice_text")}'
        f"{_amounts(notice, pages)}{_texts(notice, pages, 'payment_text')}</div></section>"
        f"{annexes}</body></html>"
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
