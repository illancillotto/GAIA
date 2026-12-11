"""Compare INAZ leave balances with the event summary the scraper stores in GAIA.

INAZ does not store the summary the self-service shows (ev_riepilogoeventi is
empty): it computes it. Institutes (ferie, ex festività, permessi) come from
ev_rapp_spettanzeist plus the variations in ev_rapp_varspett; the balance left
from previous years is the sum, year by year, of entitlement + variations -
used, except the permessi (CPO 10011, CPS 10012), which INAZ resets at year
end (event AZZPORD): their residue is always zero in GAIA. Counters (banca ore, ferie congelate) are the movements of
ev_rapp_movimenti: C carico, F fruito; a counter that carries its balance into
the new year with a carico of causale R is summed over the year only.

GAIA keeps saldo = residuo + spettante - fruito. Descriptions of GAIA events
can hold family members' names (congedo di paternità): they are never copied
into the report, events are named by code only.
"""

import re
from collections import Counter, defaultdict
from datetime import timedelta
from decimal import Decimal

from sqlalchemy import select

from app.modules.presenze.models import PresenzeEventSummary

FIELDS = ("residuo", "spettante", "fruito", "saldo")
GAIA_VALUES = {
    "residuo": "residuoprec",
    "spettante": "spettante",
    "fruito": "fruito",
    "saldo": "saldo",
}
CARRY = "R"
RESET_YEARLY = frozenset({"10011", "10012"})
MINUTES = "2"
TOLERANCE = Decimal("0.02")
ZERO = Decimal(0)
SAMPLE = 20
EMPTY = dict.fromkeys(FIELDS, ZERO)


def text(value):
    return " ".join(str(value or "").split())


def amount(value):
    """Days or hours: '1,500' and '24.0000' are numbers, '-01:39' is hours."""
    raw = text(value)
    sign = -1 if raw.startswith("-") else 1
    raw = raw.lstrip("-")
    try:
        if ":" in raw:
            hours, minutes = raw.split(":")
            return sign * (Decimal(int(hours)) + Decimal(int(minutes)) / 60)
        if "," in raw:
            raw = raw.replace(".", "").replace(",", ".")
        return sign * Decimal(raw)
    except (ArithmeticError, ValueError):
        return None


def number(value):
    return amount(value) or ZERO


def year_of(value):
    found = re.search(r"\d{4}", text(value))
    return int(found.group()) if found else None


def load_gaia_balances(db, start, end):
    """Summaries of the month's own period; the event description is kept only
    for rows without a code, where it names the counter."""
    rows = db.execute(
        select(PresenzeEventSummary).where(
            PresenzeEventSummary.period_start == start,
            PresenzeEventSummary.period_end == end - timedelta(days=1),
        )
    ).scalars()
    return [gaia_row(row) for row in rows]


def gaia_row(row):
    values = (row.raw_payload_json or {}).get("values") or {}
    code = text(row.event_code)
    return {
        "collaboratore": str(row.collaborator_id),
        "codice": code,
        "conto": "" if code else text(row.description).lower(),
    } | {field: text(values.get(source)) for field, source in GAIA_VALUES.items()}


def balance(residuo, spettante, fruito):
    return {
        "residuo": residuo,
        "spettante": spettante,
        "fruito": fruito,
        "saldo": residuo + spettante - fruito,
    }


def variations(rows):
    changes = defaultdict(Decimal)
    for row in rows:
        value = number(row["giorni"]) or number(row["minuti"]) / 60
        sign = -1 if text(row["segno"]) == "-" else 1
        changes[(text(row["rapporto"]), text(row["istituto"]), year_of(row["inizio"]))] += (
            sign * value
        )
    return changes


def institute_balances(spettanze, variazioni, year):
    years = defaultdict(dict)
    for row in spettanze:
        entitled = (
            number(row["spettanza_base"])
            + number(row["spettanza_aggiuntiva"])
            + number(row["spettanza_altra"])
            - number(row["decurtazione"])
        )
        item = (text(row["rapporto"]), text(row["istituto"]))
        years[item][year_of(row["anno"])] = (entitled, number(row["fruito"]))
    changes = variations(variazioni)
    result = {}
    for (rapporto, institute), by_year in years.items():
        residuo = sum(
            (
                entitled + changes[(rapporto, institute, when)] - used
                for when, (entitled, used) in by_year.items()
                if when < year and institute not in RESET_YEARLY
            ),
            ZERO,
        )
        entitled, used = by_year.get(year, (ZERO, ZERO))
        entitled += changes[(rapporto, institute, year)]
        result[(rapporto, f"istituto:{institute}")] = balance(residuo, entitled, used)
    return result


def counter_balances(movimenti, conti, year):
    codes = {text(c["id_contatore"]): text(c["codice"]) for c in conti}
    carried = {
        text(m["contatore"])
        for m in movimenti
        if text(m["tipo"]) == "C" and text(m["causale"]) == CARRY
    }
    sums = defaultdict(lambda: defaultdict(Decimal))
    for m in movimenti:
        rapporto, counter = text(m["rapporto"]), text(m["contatore"])
        if rapporto and counter and (counter not in carried or year_of(m["giorno"]) == year):
            kind, value = movement(m)
            sums[(rapporto, f"contatore:{codes.get(counter, counter)}")][kind] += value
    return {item: balance(s["CR"], s["C"], s["F"]) for item, s in sums.items()}


def movement(m):
    """Kind (C, CR for the carried balance, F, R) and quantity in days or hours."""
    kind = text(m["tipo"]) + (CARRY if text(m["causale"]) == CARRY else "")
    divisor = 60 if text(m["unita"]) == MINUTES else 1
    return kind, number(m["quantita"]) / divisor


def gaia_item(row, names):
    if row["codice"]:
        return f"istituto:{row['codice']}", row["codice"]
    counter = names.get(row["conto"])
    return (f"contatore:{counter}", counter) if counter else (None, "senza_codice")


class BalanceTally:
    def __init__(self):
        self.items, self.missing, self.skipped, self.sample = (
            defaultdict(Counter),
            Counter(),
            Counter(),
            [],
        )

    def add(self, rapporto, item, gaia, inaz):
        for field in FIELDS:
            value = number(gaia[field])
            same = abs(value - inaz[field]) <= TOLERANCE
            self.items[item][f"{field}:{'uguali' if same else 'diversi'}"] += 1
            if not same and len(self.sample) < SAMPLE:
                self.sample.append(
                    {
                        "rapporto": rapporto,
                        "voce": item,
                        "campo": field,
                        "gaia": str(value),
                        "inaz": str(inaz[field]),
                    }
                )


def compare_balances(gaia_rows, inaz, links, year):
    balances = institute_balances(inaz["spettanze"], inaz["variazioni_spettanza"], year)
    balances |= counter_balances(inaz["contatori"], inaz["conti"], year)
    names = {text(c["descrizione"]).lower(): text(c["codice"]) for c in inaz["conti"]}
    known = {item for _, item in balances}
    tally = BalanceTally()
    for row in gaia_rows:
        item, label = gaia_item(row, names)
        if item not in known:
            tally.skipped[label] += 1
        elif row["collaboratore"] not in links:
            tally.skipped["non_collegato"] += 1
        else:
            rapporto = links[row["collaboratore"]]
            if (rapporto, item) not in balances:
                tally.missing[item] += 1
            tally.add(rapporto, item, row, balances.get((rapporto, item), EMPTY))
    return {
        "voci": {
            item: dict(sorted(counts.items())) for item, counts in sorted(tally.items.items())
        },
        "assenti_inaz": dict(tally.missing),
        "non_confrontati": dict(sorted(tally.skipped.items())),
        "campione_diversi": tally.sample,
    }


def balance_lines(report):
    for item, counts in report["voci"].items():
        parts = (
            f"{field} {counts.get(f'{field}:uguali', 0)}/{counts.get(f'{field}:uguali', 0) + counts.get(f'{field}:diversi', 0)}"
            for field in FIELDS
        )
        yield f"saldi {item} " + " ".join(parts)
    yield f"saldi assenti in INAZ {report['assenti_inaz']}"
    yield f"saldi non confrontati {report['non_confrontati']}"
