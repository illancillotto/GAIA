"""Lettura degli export inCASS «Ricerca avvisi» e «Avvisi Minuta»."""

import re
from collections import Counter
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path

from openpyxl import load_workbook

from app.modules.ruolo.services.incass_read_model import notice_amount

ZERO = Decimal("0.00")
# Colonna Excel -> campo di ana_payment_notices. In inCASS il riscosso è negativo.
AMOUNTS = {
    "Carico": "importo_carico",
    "Sgravio": "importo_sgravio",
    "Riscosso": "importo_riscosso",
    "Differenza": "importo_residuo",
    "Riporto": "importo_riporto",
    "Annullato": "importo_annullato",
    "Rateizzato": "importo_rateizzato",
}
NOTICE_HEADERS = {
    *AMOUNTS,
    "Avviso",
    "Anno",
    "Cod.Fiscale",
    "Denominazione",
    "Data Scad.",
    "Data Pagamento",
    "Tipo Anag.",
    "Tipo Invio",
    "IDLista",
    "Indirizzo",
    "Civico",
    "Sub Civico",
    "CAP",
    "Citta`",
    "Provincia",
}
BREAKDOWN_HEADERS = {"Avviso", "T648", "T668", "T985"}
NUMBER = re.compile(r"\d{15}")


@dataclass(frozen=True)
class NoticeRow:
    avviso: str
    anno: str
    codice_fiscale: str
    denominazione: str
    amounts: dict[str, Decimal]
    data_scadenza: date | None
    data_pagamento: date | None
    tipo_anagrafica: str
    ultimo_invio: str
    lista_id: str
    indirizzo: str
    cap: str
    citta: str
    provincia: str


@dataclass(frozen=True)
class Snapshot:
    notices: dict[str, NoticeRow]
    breakdowns: dict[str, tuple[Decimal, Decimal, Decimal]]
    duplicates: list[str]
    broken: list[str]


def clean(value: object) -> str:
    return " ".join(str(value).split()) if value is not None else ""


def money(value: object) -> Decimal:
    raw = clean(value)
    if not raw:
        return ZERO
    amount = notice_amount(raw)
    if amount is None:
        raise ValueError("Importo non leggibile nell'export inCASS")
    return amount


def day(value: object) -> date | None:
    if isinstance(value, datetime):
        return value.date()
    raw = clean(value)
    return datetime.strptime(raw, "%d/%m/%Y").date() if raw else None


def read_rows(path: Path, required: set[str]) -> list[dict[str, object]]:
    book = load_workbook(path, read_only=True, data_only=True)
    try:
        iterator = book.active.iter_rows(values_only=True)
        headers = [clean(value) for value in next(iterator, ())]
        if missing := required - set(headers):
            raise ValueError(f"{path.name}: colonne mancanti {sorted(missing)}")
        # «Indirizzo» compare due volte: vale l'ultima, quella del recapito.
        rows = [dict(zip(headers, values, strict=False)) for values in iterator]
    finally:
        book.close()
    return [row for row in rows if clean(row["Avviso"])]


def is_notice(row: dict[str, object]) -> bool:
    return NUMBER.fullmatch(clean(row["Avviso"])) is not None


def broken_notice(row: dict[str, object]) -> str:
    """Un a capo nell'indirizzo spezza la riga: il numero finisce nella colonna «Anno»."""
    return clean(row["Anno"])


def notice_row(row: dict[str, object]) -> NoticeRow:
    return NoticeRow(
        avviso=clean(row["Avviso"]),
        anno=clean(row["Anno"]),
        codice_fiscale=clean(row["Cod.Fiscale"]).upper(),
        denominazione=clean(row["Denominazione"]),
        amounts={field: money(row[header]) for header, field in AMOUNTS.items()},
        data_scadenza=day(row["Data Scad."]),
        data_pagamento=day(row["Data Pagamento"]),
        tipo_anagrafica=clean(row["Tipo Anag."]),
        ultimo_invio=clean(row["Tipo Invio"]),
        lista_id=clean(row["IDLista"]),
        indirizzo=" ".join(
            part for key in ("Indirizzo", "Civico", "Sub Civico") if (part := clean(row[key]))
        ),
        cap=clean(row["CAP"]),
        citta=clean(row["Citta`"]),
        provincia=clean(row["Provincia"]),
    )


def read_snapshot(folder: Path) -> Snapshot:
    """Un avviso ripetuto è ambiguo: resta fuori da entrambe le letture."""
    raw = [
        row
        for path in sorted(folder.glob("incass_ricerca_avvisi_*.xlsx"))
        for row in read_rows(path, NOTICE_HEADERS)
    ]
    rows = [notice_row(row) for row in raw if is_notice(row)]
    if not rows:
        raise ValueError("Nessun export «Ricerca avvisi» nella cartella")
    seen = Counter(row.avviso for row in rows)
    breakdowns = [
        (clean(row["Avviso"]), (money(row["T648"]), money(row["T668"]), money(row["T985"])))
        for path in sorted(folder.glob("incass_avvisi_minuta_*.xlsx"))
        for row in read_rows(path, BREAKDOWN_HEADERS)
        if is_notice(row)
    ]
    repeated = Counter(avviso for avviso, _ in breakdowns)
    return Snapshot(
        notices={row.avviso: row for row in rows if seen[row.avviso] == 1},
        breakdowns={avviso: values for avviso, values in breakdowns if repeated[avviso] == 1},
        duplicates=sorted(avviso for avviso, total in seen.items() if total > 1),
        broken=sorted(broken_notice(row) for row in raw if not is_notice(row)),
    )
