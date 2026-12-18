"""Declaration signed at the office (artt. 46 and 47 D.P.R. 445/2000).

It follows the paper form used in 2024, with the repealed references replaced by the
current ones. What is not known yet is printed as a blank line to fill in by hand.
"""

from __future__ import annotations

from collections.abc import Sequence
from datetime import date

from app.modules.riordino.models import (
    RiordinoSurvey,
    RiordinoSurveyContact,
    RiordinoSurveyDeclaration,
    RiordinoSurveyParcel,
)
from app.modules.riordino.schemas.survey import DeclarationConfig
from app.modules.riordino.services.survey_pdf import html_to_pdf, page, text

PLAN_REFERENCE = (
    "Piano di Riordino Fondiario di Marrubiu, Terralba e Uras - "
    "P.A.C. n. 23/503 e P.A.C. n. 23/8099"
)
PRIVACY = (
    "Con la presente autorizzo il Consorzio di Bonifica dell\u2019Oristanese al trattamento dei dati "
    "personali ai sensi del Regolamento (UE) 2016/679 e del D.Lgs. 30 giugno 2003 n. 196, come "
    "modificato dal D.Lgs. 10 agosto 2018 n. 101, per le finalità per le quali i dati sono "
    "richiesti.\n"
    "Ai sensi dell\u2019art. 13 del Regolamento (UE) 2016/679, le informazioni indicate nella presente "
    "dichiarazione verranno utilizzate unicamente per le finalità per le quali sono state "
    "richieste."
)
MANDATE = (
    "La presente delega è comprensiva, ai sensi dell\u2019art. 1708 c.c., di tutti gli atti, nessuno "
    "escluso, che saranno necessari per portare a buon fine il mandato conferito."
)
# Room for parcels and provenance on the first page.
PAGE_LINES = 15
LINE_CHARS = 85
TWO_COLUMNS_FROM = 8

CSS = """
@page { size: A4; margin: 20mm 22mm 18mm; }
body { margin: 0; color: #000; font: 11pt/1.55 "Times New Roman", Times, serif;
  overflow-wrap: anywhere; }
h1 { margin: 0; padding-bottom: 2mm; border-bottom: .6pt solid #000; text-align: center;
  font-size: 15pt; line-height: 1.2; }
h2 { margin: 3mm 0; text-align: center; font-size: 11pt; }
p { margin: 0 0 3mm; text-align: justify; white-space: pre-line; }
.norm { margin-bottom: 6mm; text-align: center; font-size: 9pt; }
.fields { line-height: 2; text-align: left; white-space: normal; }
.value { font-weight: 700; }
.blank { display: inline-block; height: 1em; border-bottom: .6pt solid #000; }
.label { margin: 3mm 0 0; break-after: avoid; }
.entry { break-inside: avoid; border-bottom: .4pt solid #888; font-weight: 700; line-height: 1.5; }
.columns { columns: 2; column-gap: 8mm; font-size: 9.5pt; }
.line { height: 7mm; border-bottom: .6pt solid #000; break-inside: avoid; }
.second { break-before: page; }
.choice { position: relative; padding-left: 8mm; }
.box { position: absolute; left: 0; top: .8mm; width: 4mm; height: 4mm; border: 1pt solid #000;
  font: 700 11pt/3.6mm Arial, sans-serif; text-align: center; }
.signature { width: 76mm; margin: 9mm 0 6mm auto; border-top: .6pt solid #000; padding-top: 1mm;
  text-align: center; font-size: 10pt; line-height: 1.25; break-inside: avoid; }
.small { font-size: 9pt; line-height: 1.3; }
.keep { break-inside: avoid; }
"""


def default_declaration_config() -> dict:
    return DeclarationConfig(
        plan_reference=PLAN_REFERENCE,
        default_place="Oristano",
        privacy_text=PRIVACY,
        notes=MANDATE,
    ).model_dump(mode="json")


def _field(value: object, width_mm: int) -> str:
    written = text(value)
    if written:
        return f'<span class="value">{written}</span>'
    return f'<span class="blank" style="width: {width_mm}mm"></span>'


def _day(value: date | None, width_mm: int = 28) -> str:
    return _field(f"{value:%d/%m/%Y}" if value else "", width_mm)


def _street(address: str | None) -> str:
    """The registry keeps street and number together; the number is asked when missing."""
    if not text(address):
        return f"in via {_field('', 90)} n. {_field('', 15)}"
    number = "" if any(char.isdigit() for char in address) else f" n. {_field('', 15)}"
    return f"in {_field(address, 0)}{number}"


def _person(contact: RiordinoSurveyContact) -> str:
    return (
        f"Il/la Sottoscritto/a {_field(contact.display_name, 0)} C.F. "
        f"{_field(contact.tax_code, 50)}<br>nato/a a {_field(contact.birth_place, 60)} il "
        f"{_day(contact.birth_date)}<br>residente a {_field(contact.city, 60)} "
        f"({_field(contact.province, 8)})<br>{_street(contact.address)}<br>"
    )


def _representative(contact: RiordinoSurveyContact) -> str:
    """A company signs through a person the registry does not know."""
    return (
        f"Il/la Sottoscritto/a {_field('', 65)} C.F. {_field('', 50)}<br>nato/a a "
        f"{_field('', 60)} il {_day(None)}<br>residente a {_field('', 60)} ({_field('', 8)})<br>"
        f"{_street(None)}<br>legale rappresentante di {_field(contact.display_name, 0)} C.F. "
        f"{_field(contact.tax_code, 50)}<br>"
    )


def _declarant(contact: RiordinoSurveyContact) -> str:
    who = _representative(contact) if contact.kind == "PG" else _person(contact)
    return (
        f'<p class="fields">{who}rec. telefonico {_field(contact.phone, 45)} '
        f"e-mail {_field(contact.email, 70)}</p>"
    )


def _parcel_line(parcel: RiordinoSurveyParcel) -> str:
    parts = (
        (parcel.comune, ""),
        (parcel.sezione, "sez. "),
        (parcel.foglio, "foglio "),
        (parcel.particella, "part. "),
        (parcel.sub, "sub "),
        (parcel.riordino_code, "rif. "),
        (parcel.maglia, "maglia "),
        (parcel.lotto, "lotto "),
    )
    return " ".join(f"{label}{value}" for value, label in parts if value)


def _entries(lines: Sequence[str]) -> str:
    return "".join(f'<div class="entry">{text(line)}</div>' for line in lines)


def _printed_lines(lines: Sequence[str]) -> int:
    return sum(1 + len(line) // LINE_CHARS for line in lines)


def _written(value: str | None) -> list[str]:
    return [line for line in (value or "").splitlines() if line.strip()]


def _parcels_and_provenance(
    parcels: Sequence[RiordinoSurveyParcel], declaration: RiordinoSurveyDeclaration | None
) -> str:
    """Both lists, then blank lines to the end of the first page."""
    listed = _written(declaration and declaration.parcels_text) or [
        _parcel_line(parcel) for parcel in parcels
    ]
    provenance = _written(declaration and declaration.provenance)
    columns = len(listed) >= TWO_COLUMNS_FROM
    used = _printed_lines(listed) // (2 if columns else 1) + _printed_lines(provenance)
    blank = '<div class="line"></div>'
    return (
        '<p class="label">Identificativo catastale e/o Lotto assegnato:</p>'
        f'<div class="{"columns" if columns else ""}">{_entries(listed) or blank}</div>'
        '<p class="label">Indicare la provenienza del terreno:</p>'
        f"{_entries(provenance)}{blank * max(PAGE_LINES - used, 0 if provenance else 3)}"
    )


def _choice(checked: bool, wording: str) -> str:
    mark = "X" if checked else ""
    return f'<p class="choice"><span class="box">{mark}</span>{wording}</p>'


def _signature(caption: str) -> str:
    return f'<div class="signature">{caption}</div>'


def _attestation(
    contact: RiordinoSurveyContact,
    declaration: RiordinoSurveyDeclaration | None,
    default_place: str,
) -> str:
    declarant = "" if contact.kind == "PG" else contact.display_name
    place = (declaration and declaration.place) or default_place
    official = text(declaration and declaration.official_name)
    return (
        f'<div class="keep"><p>Si attesta che il dichiarante sig. {_field(declarant, 75)}, da me '
        "identificato agli effetti dell\u2019art. 38, comma 3, del D.P.R. 28 dicembre 2000 n. 445, ha "
        "resa e sottoscritta la sua estesa dichiarazione in mia presenza.</p>"
        f"<p>{_field(place, 40)}, {_day(declaration and declaration.signed_on, 35)}</p>"
        f"{_signature(f'Il funzionario incaricato<br>{official}')}</div>"
    )


def _first_part(
    contact: RiordinoSurveyContact,
    parcels: Sequence[RiordinoSurveyParcel],
    declaration: RiordinoSurveyDeclaration | None,
    plan: str,
) -> str:
    return (
        "<h1>Dichiarazione sostitutiva di certificazione e di atto di notorietà</h1>"
        '<p class="norm">(artt. 46 e 47 D.P.R. 28 dicembre 2000 n. 445)</p>'
        f"{_declarant(contact)}"
        "<p>consapevole che chiunque rilascia dichiarazioni mendaci è punito ai sensi del codice "
        "penale e delle leggi speciali in materia (art. 76 D.P.R. n. 445/2000) e decade dai "
        "benefici eventualmente conseguiti (art. 75 D.P.R. n. 445/2000), ai sensi e per gli "
        "effetti degli artt. 46 e 47 D.P.R. n. 445/2000</p><h2>DICHIARA</h2>"
        "<p>Ai fini di chiarire il proprio titolo di possesso dei terreni ricadenti entro il "
        f"territorio interessato al {plan} quanto segue:</p>"
        f"{_parcels_and_provenance(parcels, declaration)}"
    )


def _second_part(
    contact: RiordinoSurveyContact,
    declaration: RiordinoSurveyDeclaration | None,
    config: DeclarationConfig,
) -> str:
    plan = text(config.plan_reference)
    possession = bool(declaration and declaration.possession_over_20_years)
    merge = bool(declaration and declaration.authorizes_merge)
    signature = _signature("Firma del dichiarante<br>(per esteso e leggibile)")
    return (
        '<div class="second">'
        + _choice(
            possession,
            "di esercitare il possesso pubblico, pacifico ed ininterrotto da oltre 20 anni dei "
            f"terreni relativi ai lotti del {plan} sopra elencati.",
        )
        + _choice(
            merge,
            "di autorizzare il Consorzio di Bonifica dell\u2019Oristanese a procedere alle variazioni "
            "delle colture e dei singoli mappali che compongono il lotto al fine ultimo "
            "dell\u2019accorpamento degli stessi.",
        )
        + f"{signature}<p>Dichiara altresì di aver individuato il lotto/i di proprietà in seguito "
        "alla consultazione degli elaborati grafici e ortofoto presentati dai tecnici del "
        "Consorzio di Bonifica dell\u2019Oristanese e di sottoscriverne la planimetria allegata certo "
        f"della sua veridicità.</p><p>{text(config.privacy_text)}</p>{signature}"
        f'<p class="small">{text(config.notes)}</p>'
        "<p>Si allegano copia del documento di riconoscimento e codice fiscale.</p>"
        f"{_attestation(contact, declaration, config.default_place)}</div>"
    )


def render_declaration(
    survey: RiordinoSurvey,
    contact: RiordinoSurveyContact,
    parcels: Sequence[RiordinoSurveyParcel],
    declaration: RiordinoSurveyDeclaration | None,
) -> bytes:
    """Two pages; a long list of parcels goes on to further pages before the signatures."""
    config = DeclarationConfig.model_validate(
        default_declaration_config() | (survey.declaration_config or {})
    )
    plan = text(config.plan_reference)
    return html_to_pdf(
        page(
            CSS,
            _first_part(contact, parcels, declaration, plan)
            + _second_part(contact, declaration, config),
        )
    )
