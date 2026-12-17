"""INAZ event requests by day, in the shape of the time card's request grid.

``kRappeventi`` is the key the scraper stores too, so a request can be matched
one to one. Punch changes ("Var. Timbrature") are not events: see timbrature_richieste.sql.
"""

from collections import defaultdict
from datetime import date, timedelta

from .inaz_hr_reconciliation import parse_day, parse_number, text

# Cancelled and suspended events: the time card never showed one in November 2026.
HIDDEN_STATES = {"ANN", "STO"}


def clock(minutes):
    value = round(minutes)
    return f"{'-' if value < 0 else ''}{abs(value) // 60:02d}:{abs(value) % 60:02d}"


def request_days(row, month):
    """ISO days of the month covered by the request."""
    start, end = parse_day(row["inizio"]), parse_day(row["fine"])
    if start is None or end is None:
        return
    day = max(date.fromisoformat(start), date.fromisoformat(month + "-01"))
    while day.isoformat() <= end and day.isoformat().startswith(month):
        yield day
        day += timedelta(days=1)


def request_row(row, day):
    item = {
        "Kcausale": "E",
        "DescCausale": "Eventi",
        "KEvento": f"{text(row['codice'])} - {text(row['descrizione'])}",
        "Data": day.strftime("%d/%m/%Y"),
        "Stato": text(row["stato"]).upper(),
        "kRappeventi": text(row["id_evento"]),
        "kintEvento": text(row["id_tipo_evento"]),
        "Approvazione": text(row["approvazione"]).upper(),
    }
    start, end = parse_number(row["dalle"]), parse_number(row["alle"])
    if start is not None and end is not None and end > start:
        item |= {"Dalle": clock(start), "Alle": clock(end)}
    return item


def requests_by_day(rows, month):
    grouped = defaultdict(list)
    for row in rows:
        if text(row["stato"]).upper() in HIDDEN_STATES:
            continue
        for day in request_days(row, month):
            grouped[text(row["rapporto"]), day.isoformat()].append(request_row(row, day))
    return grouped
