"""Build scraper-format day rows from the INAZ HR SQL datasets (shadow mode).

The rows have the shape of the portal scraper's ``DailyRow``, so the GAIA
import and the comparison read both sources with the same parser. The day
summary is keyed by causale description, as on the time card.
"""

from collections import defaultdict
from datetime import date

from .inaz_hr_punch_match import collapse
from .inaz_hr_reconciliation import anomaly_rows, index_inaz, punch_stamps, text
from .inaz_hr_requests import clock, requests_by_day

SOURCE = "inaz_sql"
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


def card_punches(stamps):
    """Assigned direction wins; repeated reads collapse as on the card."""
    reads = [
        (minute, assigned or verso, kind)
        for minute, verso, assigned, kind in stamps
        if minute is not None
    ]
    return collapse(reads)[0]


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
    return [
        {"anomaliagiornata": code, "dalle": clock(start or 0), "alle": clock(end or 0)}
        for code, start, end, _hidden in sorted(anomalies, key=lambda a: (a[1] or 0, a[0]))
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
        "timbrature": by_day(punch_stamps(data["timbrature"])),
        "anomalie": by_day(anomaly_rows(data["anomalie"])),
        "richieste": requests_by_day(data["richieste"], month),
    }
    return {key: day_row(key, day, moves.get(key, {}), catalog, found) for key, day in days.items()}
