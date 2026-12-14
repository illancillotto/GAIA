"""Build scraper-format day rows from the INAZ HR SQL datasets (shadow mode).

The rows have the shape of the portal scraper's ``DailyRow``, so the GAIA
import and the comparison read both sources with the same parser. The day
summary is keyed by causale description, as on the time card. Only the time
card groups whose causali are confirmed against the card are filled in.
"""

from collections import defaultdict
from datetime import date

from .inaz_hr_punch_match import collapse
from .inaz_hr_reconciliation import anomaly_rows, index_inaz, punch_stamps, text

SOURCE = "inaz_sql"
WEEKDAYS = "LMMGVSD"
GROUP = "CARTELLINO Gruppo Ore "
# Confirmed on November 2026: card Straordinario equals STRd+STRn+STRs in 532 of 533 days.
CARD_GROUPS = {
    "Teoriche": ("ORETEO",),
    "Ordinarie": ("ORD",),
    "Straordinario": ("STRd", "STRn", "STRs"),
}


def clock(minutes):
    value = round(minutes)
    return f"{'-' if value < 0 else ''}{abs(value) // 60:02d}:{abs(value) % 60:02d}"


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


def card_totals(moves):
    return {
        GROUP + name: clock(sum(moves.get(code, 0) for code in codes))
        for name, codes in CARD_GROUPS.items()
    }


def day_anomalies(anomalies):
    return [
        {"anomaliagiornata": code, "dalle": clock(start or 0), "alle": clock(end or 0)}
        for code, start, end, _hidden in sorted(anomalies, key=lambda a: (a[1] or 0, a[0]))
    ]


def day_row(key, day, moves, catalog, stamps, anomalies):
    work = date.fromisoformat(key[1])
    kept = card_punches(stamps)
    return {
        "source": SOURCE,
        "work_date": work.strftime("%d/%m/%Y"),
        "raw_weekday": WEEKDAYS[work.weekday()],
        "schedule_code": day["effettivo"] or None,
        "detail_programmed_schedule": schedule_label(day, "programmato", catalog["orari"]),
        "detail_effective_schedule": schedule_label(day, "effettivo", catalog["orari"]),
        "teo": clock(moves.get("ORETEO", 0)),
        "detail_day_summary": day_summary(moves, catalog["causali"]),
        "detail_day_totals": card_totals(moves),
        "punches": pairs(kept),
        "detail_punch_rows": [
            {"Orario": clock(m), "Verso": v, "TipoTimbratura": k} for m, v, k in kept
        ],
        "detail_anomalies": day_anomalies(anomalies),
    }


def build_rows(data):
    """Map (rapporto, ISO day) to a scraper-format row for every INAZ day of the month."""
    days, moves, _duplicates = index_inaz(data)
    catalog = {
        "orari": {text(o["id_orario"]): text(o["descrizione"]) for o in data["orari"]},
        "causali": {text(c["codice"]): text(c["descrizione"]) for c in data["causali"]},
    }
    punches = by_day(punch_stamps(data["timbrature"]))
    anomalies = by_day(anomaly_rows(data["anomalie"]))
    return {
        key: day_row(
            key, day, moves.get(key, {}), catalog, punches.get(key, []), anomalies.get(key, [])
        )
        for key, day in days.items()
    }
