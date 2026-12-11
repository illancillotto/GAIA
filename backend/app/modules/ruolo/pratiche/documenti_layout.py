"""Impaginazione comune dei documenti della pratica, come quella dell'app dell'ufficio."""

from collections.abc import Iterable, Sequence
from datetime import date
from decimal import Decimal
from html import escape

from app.modules.ruolo.pratiche.euribor_series import it_date, round2
from app.modules.ruolo.services.notice_branding import _image

VUOTO = "&nbsp;"
_PUNTEGGIATURA = str.maketrans(",.", ".,")
_FILIGRANE = {"bozza": "BOZZA", "annullata": "ANNULLATA"}

CSS = """
@page { size: A4; margin: 12mm 14mm; }
* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; color: #111; font: 10pt/1.35 Arial, Helvetica, sans-serif; }
h1 { font-size: 14pt; text-align: center; margin: 0; }
h2 { font-size: 11.5pt; text-align: center; margin: 4mm 0 2mm; }
.c { text-align: center; }
.s { font-size: 8.5pt; color: #333; }
.row { margin: 2mm 0; }
table { border-collapse: collapse; width: 100%; margin: 2mm 0; }
tr { break-inside: avoid; }
th, td { border: 1px solid #888; padding: .7mm 1.5mm; font-size: 8.5pt; vertical-align: middle; }
th { background: #e8eef0; text-align: center; }
td.n { text-align: right; white-space: nowrap; }
.tot td { font-weight: bold; background: #f1f4f4; }
.hd { display: grid; grid-template-columns: 1fr 52mm; gap: 6mm; align-items: start;
  border-bottom: 2px solid #0d4f54; padding-bottom: 4mm; }
.hd .ente b { font-size: 13pt; color: #0d4f54; }
.hd .ente div { font-size: 8.5pt; color: #333; }
.hd.loghi { grid-template-columns: 30mm 1fr 28mm; align-items: center; }
.hd.loghi .ente { text-align: center; }
.hd.loghi img { display: block; max-width: 100%; max-height: 16mm; margin: 0 auto; }
.prot { border: 1px solid #888; padding: 2mm 3mm; font-size: 8.5pt; line-height: 1.9; }
.prot span { display: inline-block; border-bottom: 1px solid #777; min-width: 26mm; }
.tit { margin: 4mm 0 3mm; text-align: center; font-size: 13pt; font-weight: bold;
  letter-spacing: .12em; }
.sec { margin-top: 3mm; break-inside: avoid; }
.lab { font-size: 8pt; font-weight: bold; letter-spacing: .08em; text-transform: uppercase;
  color: #0d4f54; border-bottom: 1px solid #0d4f54; margin-bottom: 2mm; padding-bottom: 1mm; }
.k { display: block; font-size: 7pt; color: #555; text-transform: uppercase; }
table.dati td { height: 9mm; vertical-align: top; }
table.dati .val { font-size: 10pt; }
.riquadro { border: 1px solid #0d4f54; padding: 3mm 4mm; margin-top: 4mm; break-inside: avoid; }
.chiede { background: #f2f7f7; }
.chiede .big { font-size: 12pt; }
.iban .code { font: bold 11pt "Courier New", monospace; }
ul.dich { margin: 0; padding-left: 5mm; }
ul.dich li { margin: 1.5mm 0; }
.firme { display: grid; grid-template-columns: 1fr 1fr; gap: 10mm; margin-top: 4mm;
  break-inside: avoid; }
.firma .line { border-bottom: 1px solid #333; height: 11mm; padding-top: 5mm; }
.firma .cap { font-size: 8.5pt; text-align: center; margin-top: 1mm; }
.uff { border: 1.5px dashed #555; padding: 3mm 4mm; margin-top: 5mm; break-inside: avoid; }
.uff .lab { border: 0; margin: 0 0 1mm; }
.uff .gr { display: grid; grid-template-columns: 1fr 1fr; gap: 2mm 8mm; }
.uff .gr > div { border-bottom: 1px solid #777; min-height: 9mm; padding-top: 1mm; }
.uff .gr > .intera { grid-column: 1 / -1; }
.chk { display: inline-block; width: 3.4mm; height: 3.4mm; border: 1px solid #222;
  text-align: center; font: bold 8pt/3.2mm Arial, sans-serif; margin: 0 1.5mm -.5mm 4mm; }
.foot { margin-top: 5mm; border-top: 1px solid #999; padding-top: 2mm; text-align: center;
  font-size: 8pt; color: #333; }
.filigrana { position: fixed; top: 42%; left: 0; right: 0; text-align: center; font-size: 70pt;
  color: rgba(190, 30, 30, .16); transform: rotate(-30deg); }
"""

_ENTE = (
    '<div class="ente"><b>CONSORZIO DI BONIFICA DELL\'ORISTANESE</b>'
    "<div>DPGRS N° 239 del 04.12.96</div>"
    "<div>Via Cagliari, 170 - 09170 Oristano · Tel. 0783 3150 · C.F. 90022600952</div>"
    "<div>pec: protocollo.cbo@pec.it · email: protocollo1.cbo@gmail.com</div></div>"
)
PIEDE = (
    '<div class="foot">Consorzio di Bonifica dell\'Oristanese · Sede Legale: Via Cagliari, 170 - '
    "09170 Oristano · Tel. 0783 3150 · C.F. 90022600952 · pec: protocollo.cbo@pec.it · "
    "www.bonificaoristanese.it</div>"
)


def euro(valore: Decimal) -> str:
    return f"€ {numero(valore)}"


def numero(valore: Decimal, decimali: int = 2) -> str:
    """Formato italiano; ai centesimi, metà lontano dallo zero come nel calcolo."""
    esatto = round2(valore) if decimali == 2 else valore
    return f"{esatto:,.{decimali}f}".translate(_PUNTEGGIATURA)


def euro_o_trattino(valore: Decimal) -> str:
    return euro(valore) if round2(valore) else "-"


def percento(valore: Decimal | None, decimali: int = 3) -> str:
    return "-" if valore is None else f"{numero(valore * 100, decimali)}%"


def giorno(valore: date | str | None) -> str:
    if not valore:
        return ""
    return it_date(date.fromisoformat(valore) if isinstance(valore, str) else valore)


def testo(valore: object) -> str:
    """Testo sicuro per l'HTML; se manca resta lo spazio da compilare a penna."""
    return escape(str(valore)) if valore else VUOTO


def pagina(titolo: str, stato: str, corpo: str) -> str:
    filigrana = _FILIGRANE.get(stato)
    sfondo = f'<div class="filigrana">{filigrana}</div>' if filigrana else ""
    return (
        f'<!doctype html><html lang="it"><head><meta charset="utf-8"><title>{escape(titolo)}'
        f"</title><style>{CSS}</style></head><body>{sfondo}{corpo}</body></html>"
    )


def testata_protocollo() -> str:
    protocollo = '<div class="prot">Prot. n. <span></span><br>del <span></span></div>'
    return f'<div class="hd">{_ENTE}{protocollo}</div>'


def testata_loghi() -> str:
    cbo = _image("notice-cbo-logo.png", "Logo Consorzio di Bonifica dell'Oristanese", "logo")
    anbi = _image("notice-anbi-logo.png", "Logo ANBI", "logo")
    return f'<div class="hd loghi"><div>{cbo}</div>{_ENTE}<div>{anbi}</div></div>'


def sezione(titolo: str, corpo: str) -> str:
    return f'<div class="sec"><div class="lab">{titolo}</div>{corpo}</div>'


def campo(etichetta: str, valore: object, colonne: int = 1) -> str:
    return (
        f'<td colspan="{colonne}"><span class="k">{etichetta}</span>'
        f'<span class="val">{testo(valore)}</span></td>'
    )


def dati(*righe: str) -> str:
    corpo = "".join(f"<tr>{riga}</tr>" for riga in righe)
    return f'<table class="dati"><tbody>{corpo}</tbody></table>'


def tabella(intestazioni: Sequence[str], righe: Iterable[str]) -> str:
    testa = "".join(f"<th>{i}</th>" for i in intestazioni)
    return f"<table><thead><tr>{testa}</tr></thead><tbody>{''.join(righe)}</tbody></table>"


def riga(*celle: str, importi_da: int, classe: str = "") -> str:
    """Celle già in HTML; da `importi_da` in poi sono importi, allineati a destra."""
    corpo = "".join(
        f'<td class="n">{c}</td>' if i >= importi_da else f"<td>{c}</td>"
        for i, c in enumerate(celle)
    )
    return f'<tr class="{classe}">{corpo}</tr>'


def riga_totale(etichetta: str, importo: Decimal, colonne: int, classe: str = "") -> str:
    return (
        f'<tr class="{classe}"><td colspan="{colonne}">{etichetta}</td>'
        f'<td class="n">{euro(importo)}</td></tr>'
    )


def firma(didascalia: str, sopra: str = "") -> str:
    return (
        f'<div class="firma"><div class="line">{sopra}</div>'
        f'<div class="cap">{didascalia}</div></div>'
    )


def firme(*blocchi: str) -> str:
    return f'<div class="firme">{"".join(blocchi)}</div>'


def casella(segnata: bool = False) -> str:
    return f'<span class="chk">{"X" if segnata else ""}</span>'
