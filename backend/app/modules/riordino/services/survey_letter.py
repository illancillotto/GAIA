"""Summons letter of the Indagine, one A4 page per person on the office letterhead."""

from __future__ import annotations

import base64
from collections.abc import Sequence
from functools import cache
from pathlib import Path

from fastapi import HTTPException, status

from app.modules.riordino.models import RiordinoSurvey, RiordinoSurveyContact
from app.modules.riordino.schemas.survey import LetterConfig, LetterTable
from app.modules.riordino.services.survey_pdf import html_to_pdf, joined, page, page_count, text
from app.modules.ruolo.services import notice_branding

_ANBI_LOGO = Path(__file__).resolve().parents[1] / "assets" / "letterhead-anbi-logo.jpeg"
_CBO_LOGO = Path(notice_branding.__file__).resolve().parents[1] / "assets" / "notice-cbo-logo.png"

# A run is killed after 90 seconds: on a busy server 425 letters take almost as long.
LETTERS_PER_RUN = 100
TOO_LONG = "La lettera non entra in una pagina: accorciare i testi dell'indagine."

SUBJECT = (
    "“COMPLETAMENTO DEL RIORDINO FONDIARIO DEL I DISTRETTO IRRIGUO TERRALBA” \u2013 "
    "Prog. 355/AG. (I Distretto - II Lotto)"
)
INTRO = (
    "L\u2019Ufficio Riordino Fondiario dovrà procedere alla stesura e conseguente pubblicazione degli "
    "atti ed elaborati del piano di RIORDINO FONDIARIO nelle zone ricadenti in località Su Spizzu "
    "e Ruinas ricadenti nel Comune di Marrubiu nei fogli catastali 30 e 31; Sinnicraxiu, S\u2019isca "
    "Manna, Ischixedda, Mulinu Mannu e Marchioni ricadenti nel Comune di Terralba nei fogli "
    "catastali 8 e 9; Ponti Pedra, Pisaniscus, Corongieddu, Bau Zinniga, Muracedda, Roia is "
    "Piras, Ingrona, Gruxi Zinniga, Zirva, Gianefisi, Corti Santa e S\u2019Ischixedda, ricadenti nel "
    "Comune di Uras nei fogli catastali 8, 9, 10, 11, 13, 14, 15, 20, 21, fase propedeutica al "
    "completamento del Riordino Fondiario, (per l\u2019assegnazione del titolo di proprietà)."
)
REQUEST = (
    "Al fine quindi di accelerare l\u2019iter in questione, è di fondamentale importanza la "
    "collaborazione degli interessati per aggiornare e/o completare, con le informazioni in loro "
    "possesso (scritture private, atti, successioni, documento di identità e codice fiscale), gli "
    "atti che dovranno essere predisposti da questo Consorzio."
)
RECEPTION = (
    "Per facilitare le suddette operazioni i nostri tecnici riceveranno gli utenti interessati "
    "presso la sede del Consorzio di Bonifica dell\u2019Oristanese in via Cagliari 170 a Oristano i "
    "seguenti giorni:"
)
CONTACTS = "Per qualsiasi informazione la SV. può contattare i tecnici del Consorzio al numero 0783/3150210"
CLOSING = "Si confida nella sua fattiva collaborazione.\n\nDistinti saluti."
_HOURS = ("08:00 \u2013 13:00", "15:00 \u2013 17:00")
TABLE = LetterTable(
    headers=["Giorno", "Date Gennaio 2027", "Date Febbraio 2027", "Mattina", "Pomeriggio"],
    rows=[
        ["Martedì", "12, 19, 26", "2, 16, 23", *_HOURS],
        ["Mercoledì", "13, 20, 27", "3, 10, 17, 24", *_HOURS],
        ["Venerdì", "15, 22, 29", "5, 12, 19, 26", *_HOURS],
    ],
)

CSS = """
@page { size: A4; margin: 0; }
* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; color: #222; font-family: "Segoe UI", "Noto Sans", Arial, sans-serif; }
.letter { --k: 1; width: 210mm; height: 296.5mm; padding: 9.5mm 19mm 10mm 20mm; overflow: hidden;
  display: flex; flex-direction: column; break-after: page; break-inside: avoid;
  font-size: calc(10pt * var(--k)); line-height: 1.36; overflow-wrap: anywhere; }
.letter > * { flex: none; }
.letter:last-of-type { break-after: auto; }
.letter p { margin: 0 0 calc(4.8mm * var(--k)); text-align: justify; white-space: pre-line; }
.head { position: relative; margin: 0 -3mm; text-align: center; }
.head h1 { margin: 0; padding-top: 1.5mm; color: #0b3c5d; font-size: 15.6pt; letter-spacing: .4pt;
  line-height: 1.4; white-space: nowrap; }
.head .decree { color: #555; font-size: 8pt; letter-spacing: .3pt; }
.head .area { width: 120mm; margin: 1.5mm auto 0; padding: 1mm 0 1.5mm;
  border: solid #5b9bd5; border-width: .9pt 0; font-weight: 700; font-size: 8pt; color: #333;
  white-space: nowrap; }
.head .area b { display: block; color: #1f78b4; }
.logo { position: absolute; top: 0; height: 9.5mm; background: center / contain no-repeat; }
.logo.cbo { left: 0; width: 20.5mm; }
.logo.anbi { right: 0; width: 19mm; }
.protocol { margin-top: 5mm; padding: .2mm 0; background: #f0f4f8; color: #0b3c5d;
  font: 700 9pt/1.3 "Courier New", monospace; }
.recipient { width: 62mm; min-height: 21mm; margin: calc(5mm * var(--k)) 0 calc(4mm * var(--k)) auto;
  color: #0b3c5d; font-size: calc(10.5pt * var(--k)); line-height: 1.3; }
.recipient .name { font-weight: 700; }
.letter p.subject { margin: 0 0 calc(5mm * var(--k)) -2.5mm; padding-left: 2.5mm;
  text-indent: -2.5mm; text-align: left; background: #f7fafc; color: #111; font-weight: 700; }
.subject span { color: #0b3c5d; }
.letter p.intro { text-indent: 12.5mm; }
table { width: calc(100% + 3mm); margin: 0 -1.5mm calc(5mm * var(--k)); border-collapse: collapse; }
th, td { border: .6pt solid #c5d0dc; padding: calc(2.6mm * var(--k)) 2mm; text-align: left; }
tr:nth-child(even) td { background: #f7fafc; }
td:first-child { font-weight: 700; }
.signature { width: 62mm; margin-left: auto; text-align: center; color: #000; white-space: pre-line; }
.letter p.closing { margin-bottom: 0; }
.internal { margin-top: 3mm; color: #aaa; font-size: 8pt; white-space: pre-line; }
.foot { margin-top: auto; padding-top: 1mm; border-top: .9pt solid #5b9bd5; display: flex;
  justify-content: space-between; font-size: 7.7pt; white-space: nowrap; line-height: 1.45; }
.foot u { color: #00c; }
.foot .page-number { color: #aaa; }
"""

# An unusually long recipient or text is printed slightly smaller to stay on its page.
FIT_SCRIPT = """<script>
for (const letter of document.querySelectorAll(".letter"))
  for (let k = 1; letter.scrollHeight > letter.clientHeight && k > 0.75; k -= 0.02)
    letter.style.setProperty("--k", k - 0.02);
for (const letter of document.querySelectorAll(".letter"))
  if (letter.scrollHeight > letter.clientHeight)
    letter.insertAdjacentHTML("afterend", '<div style="break-after: page">.</div>');
</script>"""

HEAD = (
    '<header class="head"><div class="logo cbo"></div><div class="logo anbi"></div>'
    "<h1>CONSORZIO DI BONIFICA DELL'ORISTANESE</h1>"
    '<div class="decree">D.P.G.R.S. N° 239 del 04.12.96</div>'
    '<div class="area"><b>AREA AMMINISTRATIVA</b>UFFICIO CATASTO • TRIBUTI • RETI • IMPIANTI • '
    "BONIFICA • RIORDINO FONDIARIO • SIT</div></header>"
)
FOOT = (
    '<footer class="foot"><div><b>Sede Legale:</b> Via Cagliari, 170 — 09170 Oristano (OR)<br>'
    "<b>Codice Fiscale:</b> 90022600952 • <b>Centralino:</b> 0783 3150</div>"
    "<div><b>E-mail:</b> <u>protocollo1.cbo@gmail.com</u><br><b>PEC:</b> "
    "<u>protocollo.cbo@pec.it</u> • <b>Web:</b> <u>www.bonificaoristanese.it</u></div>"
    '<div class="page-number">Pag. 1 di 1</div></footer>'
)


def default_letter_config() -> dict:
    """Texts of the office model. Names of people are left for the office to fill in."""
    return LetterConfig(
        subject=SUBJECT,
        intro=INTRO,
        request=REQUEST,
        reception=RECEPTION,
        table=TABLE,
        contacts=CONTACTS,
        closing=CLOSING,
        signatory_title="Il responsabile del procedimento",
    ).model_dump(mode="json")


@cache
def _css() -> str:
    # One rule per logo: the images are stored once however many letters are printed.
    cbo, anbi = (
        base64.b64encode(path.read_bytes()).decode("ascii") for path in (_CBO_LOGO, _ANBI_LOGO)
    )
    return (
        f"{CSS}.logo.cbo {{ background-image: url(data:image/png;base64,{cbo}); }}"
        f".logo.anbi {{ background-image: url(data:image/jpeg;base64,{anbi}); }}"
    )


def _paragraph(value: str, css_class: str = "") -> str:
    return f'<p class="{css_class}">{text(value)}</p>' if value.strip() else ""


def _protocol(config: LetterConfig) -> str:
    on = f" del {config.protocol_date:%d/%m/%Y}" if config.protocol_date else ""
    return f'<div class="protocol">N° Prot. {text(config.protocol_number)}{on}</div>'


def _recipient(contact: RiordinoSurveyContact | None) -> str:
    lines = ""
    if contact is not None:
        province = f"({contact.province})" if contact.province else ""
        town = " ".join(filter(None, (contact.cap, contact.city, province)))
        lines = f'<div class="name">{text(contact.display_name)}</div>' + "".join(
            f"<div>{text(line)}</div>" for line in (contact.address, town) if line
        )
    return f'<div class="recipient"><div>Spett.le ditta</div>{lines}</div>'


def _table(table: LetterTable) -> str:
    if not table.headers and not table.rows:
        return ""
    head = "".join(f"<th>{text(cell)}</th>" for cell in table.headers)
    rows = "".join(
        "<tr>" + "".join(f"<td>{text(cell)}</td>" for cell in row) + "</tr>" for row in table.rows
    )
    return f"<table><thead><tr>{head}</tr></thead><tbody>{rows}</tbody></table>"


def _letter(config: LetterConfig, contact: RiordinoSurveyContact | None) -> str:
    return (
        f'<section class="letter">{HEAD}{_protocol(config)}{_recipient(contact)}'
        f'<p class="subject"><span>OGGETTO:</span> {text(config.subject)}</p>'
        f"<p>Gentile Utente,</p>{_paragraph(config.intro, 'intro')}{_paragraph(config.request)}"
        f"{_paragraph(config.reception)}{_table(config.table)}{_paragraph(config.contacts)}"
        f"{_paragraph(config.closing, 'closing')}"
        f'<div class="signature">{text(config.signatory_title)}\n{text(config.signatory)}</div>'
        f'<div class="internal">{text(config.internal_note)}</div>{FOOT}</section>'
    )


def _render(survey: RiordinoSurvey, contacts: Sequence[RiordinoSurveyContact | None]) -> bytes:
    config = LetterConfig.model_validate(default_letter_config() | (survey.letter_config or {}))
    parts = []
    for start in range(0, len(contacts), LETTERS_PER_RUN):
        batch = contacts[start : start + LETTERS_PER_RUN]
        letters = "".join(_letter(config, contact) for contact in batch)
        pdf = html_to_pdf(page(_css(), letters + FIT_SCRIPT))
        if page_count(pdf) != len(batch):
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, TOO_LONG)
        parts.append(pdf)
    return joined(parts)


def render_letter(survey: RiordinoSurvey, contact: RiordinoSurveyContact | None) -> bytes:
    """The letter of one person; without a contact the recipient is left blank."""
    return _render(survey, [contact])


def render_letters(survey: RiordinoSurvey, contacts: Sequence[RiordinoSurveyContact]) -> bytes:
    """All the letters in one PDF, printed by few Chromium runs."""
    return _render(survey, contacts)
