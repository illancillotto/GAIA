"""Build scraper-format day rows from the INAZ HR SQL datasets (shadow mode).

The rows have the shape of the portal scraper's ``DailyRow``, so the GAIA
import and the comparison read both sources with the same parser. The day
summary is keyed by causale description, as on the time card.
"""

from collections import defaultdict
from datetime import date
from itertools import groupby

from .inaz_hr_punch_match import collapse
from .inaz_hr_reconciliation import anomaly_rows, index_inaz, parse_day, punch_stamps, text
from .inaz_hr_requests import clock, requests_by_day

SOURCE = "inaz_sql"
REQUESTED = "RIC"
WEEKDAYS = "LMMGVSD"
GROUP = "CARTELLINO Gruppo Ore "
# Causali of each card group, by code or by catalog description. They reproduce the card
# totals on all 4,111 days of November 2026 with data; Maggiorazione was always zero.
CARD_GROUPS = {
    "Teoriche": ("ORETEO",),
    "Ordinarie": ("ORD",),
    "Assenza": ("Assenza da Giustificare",),
    "Assenza Giustificate": (
        "Aspettativa personale NON retribuita",
        "Assemblea retribuita",
        "Assenza giustificata",
        "Congedo paternità obbligatorio L.92/12 e D.Lgs151/",
        "Donazione sangue",
        "Ex-festività",
        "Ferie",
        "Infortunio",
        "Malattia",
        "Malattia ricovero ospedaliero",
        "Permesso Banca Ore",
        "Permesso L.104 familiari",
        "Permesso L.104 familiari (gg)",
        "Permesso ordinario",
        "Permesso per servizio",
        "Permesso sindacale GG - Direttivo Sindacato",
        "Permesso sindacale HH RSA",
        "Riposi giornalieri lavoratore L.104 A.33C6 (hh)",
        "Sciopero",
    ),
    "Maggior Presenza": ("MPR", "EXT"),
    "Straordinario": ("STRd", "STRn", "STRs"),
}


def by_day(rows):
    grouped = defaultdict(list)
    for row in rows:
        grouped[row[:2]].append(row[2:])
    return grouped


def schedule_label(day, kind, descriptions):
    code = day[kind]
    label = descriptions.get(day["id_" + kind])
    return f"{code} - {label}" if code and label else code or None


def pairs(kept):
    """Pair entries and exits in time order, as the time card grid does."""
    result = []
    for minute, verso, _kind in kept:
        if verso == "U" and result and result[-1]["exit"] is None:
            result[-1]["exit"] = clock(minute)
        else:
            entry = verso != "U"
            result.append(
                {
                    "entry": clock(minute) if entry else None,
                    "exit": None if entry else clock(minute),
                }
            )
    return result


def punch_changes(rows):
    """Punches inserted and cancelled by request: INAZ keeps them apart, with the time as HH:MM."""
    changes = {"INS": [], "CANC": []}
    for row in rows:
        hours, _, minutes = text(row["ora"]).partition(":")
        if hours.isdigit() and minutes.isdigit():
            minute = int(hours) * 60 + int(minutes)
            stamp = (text(row["rapporto"]), parse_day(row["giorno"]), minute)
            changes[row["tipo"]].append((*stamp, text(row["verso"]).upper(), "", REQUESTED))
    return changes["INS"], {stamp[:4] for stamp in changes["CANC"]}


def month_stamps(data):
    """Badge reads without the cancelled ones, plus the inserted punches."""
    inserted, cancelled = punch_changes(data["timbrature_richieste"])
    reads = [s for s in punch_stamps(data["timbrature"]) if (*s[:3], s[4] or s[3]) not in cancelled]
    return reads + inserted


def card_order(reads):
    """In the same minute the exit that closes an open entry comes first."""
    ordered = []
    for _minute, group in groupby(reads, key=lambda read: read[0]):
        inside = bool(ordered) and ordered[-1][1] != "U"
        ordered += sorted(group, key=lambda read: (read[1] == "U") != inside)
    return ordered


def card_punches(stamps):
    """Assigned direction wins; repeated reads collapse as on the card."""
    reads = [
        (minute, assigned or verso, kind)
        for minute, verso, assigned, kind in stamps
        if minute is not None
    ]
    return card_order(collapse(reads)[0])


def day_summary(moves, names):
    """Keyed by causale description, as on the time card; zero quantities are not shown."""
    return {
        names.get(code) or code: clock(quantity)
        for code, quantity in sorted(moves.items())
        if round(quantity)
    }


def card_groups(code, names):
    """Card groups the causale adds to; an empty result means it is not on the totals."""
    labels = {code, names.get(code)}
    return [name for name, members in CARD_GROUPS.items() if labels & set(members)]


def card_totals(moves, names):
    totals = dict.fromkeys(CARD_GROUPS, 0)
    for code, quantity in moves.items():
        for name in card_groups(code, names):
            totals[name] += quantity
    return {GROUP + name: clock(quantity) for name, quantity in totals.items()}


def day_anomalies(anomalies):
    """INAZ hides some codes (STRNA, ECCEV) from the time card the scraper reads."""
    return [
        {"anomaliagiornata": code, "dalle": clock(start or 0), "alle": clock(end or 0)}
        for code, start, end, hidden in sorted(anomalies, key=lambda a: (a[1] or 0, a[0]))
        if not hidden
    ]


def day_row(key, day, moves, catalog, found):
    work = date.fromisoformat(key[1])
    kept = card_punches(found["timbrature"].get(key, []))
    return {
        "source": SOURCE,
        "work_date": work.strftime("%d/%m/%Y"),
        "raw_weekday": WEEKDAYS[work.weekday()],
        "schedule_code": day["effettivo"] or None,
        "detail_programmed_schedule": schedule_label(day, "programmato", catalog["orari"]),
        "detail_effective_schedule": schedule_label(day, "effettivo", catalog["orari"]),
        "teo": clock(moves.get("ORETEO", 0)),
        "detail_day_summary": day_summary(moves, catalog["causali"]),
        "detail_day_totals": card_totals(moves, catalog["causali"]),
        "punches": pairs(kept),
        "detail_punch_rows": [
            {"Orario": clock(m), "Verso": v, "TipoTimbratura": k} for m, v, k in kept
        ],
        "detail_anomalies": day_anomalies(found["anomalie"].get(key, [])),
        "detail_requests": found["richieste"].get(key, []),
    }


def build_rows(data, month):
    """Map (rapporto, ISO day) to a scraper-format row for every INAZ day of the month."""
    days, moves, _duplicates = index_inaz(data)
    catalog = {
        "orari": {text(o["id_orario"]): text(o["descrizione"]) for o in data["orari"]},
        "causali": {text(c["codice"]): text(c["descrizione"]) for c in data["causali"]},
    }
    found = {
        "timbrature": by_day(month_stamps(data)),
        "anomalie": by_day(anomaly_rows(data["anomalie"])),
        "richieste": requests_by_day(data["richieste"], month),
    }
    return {key: day_row(key, day, moves.get(key, {}), catalog, found) for key, day in days.items()}
