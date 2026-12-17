"""Compare the day rows built from INAZ SQL with the scraper rows stored in GAIA.

Shadow mode: both sources go through the same GAIA parser, so a difference is
a difference the import would see. The SQL rows and the report stay in the
worker's private directory; standard output carries counts and causale codes
only. People are linked INAZ-to-INAZ, as in the monthly reconciliation.
"""

import argparse
import json
import sys
import tempfile
from collections import Counter
from datetime import date, timedelta
from functools import partial
from pathlib import Path

from sqlalchemy import select

from app.modules.presenze.models import PresenzeCollaborator, PresenzeDailyRecord

from . import parser
from .inaz_hr_causal_fit import fit_field, formula
from .inaz_hr_day_rows import CARD_GROUPS, GROUP, build_rows, card_groups
from .inaz_hr_day_voucher import employee_contracts, voucher_lines, voucher_report
from .inaz_hr_month import month_bounds, read_dataset
from .inaz_hr_reconciliation import collaborator_row, index_inaz, link_people, text

DATASETS = (
    "rapporti",
    "giornate",
    "movimenti",
    "orari",
    "causali",
    "timbrature",
    "timbrature_richieste",
    "anomalie",
    "richieste",
)
GROUPS = (
    "Teoriche",
    "Ordinarie",
    "Assenza",
    "Assenza Giustificate",
    "Maggiorazione",
    "Maggior Presenza",
    "Straordinario",
)
MINUTES = {
    "teo": parser.resolve_teo_minutes,
    "ordinarie": parser.resolve_ordinary_minutes,
    "assenza": parser.resolve_absence_minutes,
    "giustificate": parser.resolve_justified_minutes,
    "maggiorazione": parser.resolve_maggiorazione_minutes,
    "maggior_presenza": parser.resolve_mpe_minutes,
    "straordinario": parser.resolve_straordinario_minutes,
    "trasferta": parser.resolve_trasferta_minutes,
}
SAMPLE = 20


def card_total(row, name):
    return (
        parser.duration_to_minutes(
            parser.extract_detail_payload(row)["day_totals"].get(GROUP + name)
        )
        or 0
    )


def punches(row):
    """Empty grid pairs carry no punch."""
    pairs = [[p.get("entry") or None, p.get("exit") or None] for p in row.get("punches") or []]
    return [pair for pair in pairs if pair != [None, None]]


def anomaly_codes(row):
    return sorted(
        {(a.get("anomaliagiornata") or "").split("-")[0] for a in row.get("detail_anomalies") or []}
    )


def event_requests(row):
    """Event key and state; descriptions may name relatives and never reach the report."""
    return sorted(
        [r.get("kRappeventi", ""), r.get("Stato", "")]
        for r in row.get("detail_requests") or []
        if r.get("Kcausale") == "E"
    )


def ungrouped(moves, causali):
    """Days per causale outside every card group: a new absence code would show up here."""
    names = {text(c["codice"]): text(c["descrizione"]) for c in causali}
    codes = Counter(code for day in moves.values() for code, quantity in day.items() if quantity)
    return {code: days for code, days in sorted(codes.items()) if not card_groups(code, names)}


def views():
    """One comparable value per field; empty minutes count as zero."""
    result = {
        name: partial(lambda resolve, row: resolve(row) or 0, resolve)
        for name, resolve in MINUTES.items()
    }
    result |= {"totale_" + name.lower(): partial(card_total, name=name) for name in CARD_GROUPS}
    return result | {
        "orario": parser.resolve_schedule_code,
        "riepilogo": lambda row: parser.extract_detail_payload(row)["day_summary"],
        "timbrature": punches,
        "anomalie": anomaly_codes,
        "richieste": event_requests,
    }


def tally(view, shared, sql_rows, scraper_rows):
    hits, samples = 0, []
    for key in shared:
        ours, theirs = view(sql_rows[key]), view(scraper_rows[key])
        hits += ours == theirs
        if ours != theirs and len(samples) < SAMPLE:
            samples.append({"rapporto": key[0], "giorno": key[1], "sql": ours, "scraper": theirs})
    return {"uguali": hits, "diversi": len(shared) - hits, "campione": samples}


def fit_groups(shared, moves, scraper_rows):
    """Search, for each card group, the causali whose sum reproduces it."""
    detailed = [k for k in shared if parser.extract_detail_payload(scraper_rows[k])["day_totals"]]
    targets = {k: {name: card_total(scraper_rows[k], name) for name in GROUPS} for k in detailed}
    return {name: fit_field(name, detailed, moves, targets) for name in GROUPS}


def load_scraper(db, month):
    start = date.fromisoformat(month + "-01")
    end = (start.replace(day=28) + timedelta(days=4)).replace(day=1)
    people = [
        collaborator_row(person) | {"contratto": person.contract_kind}
        for person in db.scalars(select(PresenzeCollaborator))
    ]
    rows = db.execute(
        select(
            PresenzeDailyRecord.collaborator_id,
            PresenzeDailyRecord.work_date,
            PresenzeDailyRecord.raw_payload_json,
        ).where(PresenzeDailyRecord.work_date >= start, PresenzeDailyRecord.work_date < end)
    ).all()
    return people, [(str(person), day.isoformat(), raw or {}) for person, day, raw in rows]


def report_month(month, inaz, people, rows):
    sql_rows = build_rows(inaz, month)
    links = link_people(inaz["rapporti"], people)[0]
    scraper_rows = {(links[person], day): raw for person, day, raw in rows if person in links}
    shared = sorted(sql_rows.keys() & scraper_rows.keys())
    moves = index_inaz(inaz)[1]
    report = {
        "month": month,
        "giorni": {
            "sql": len(sql_rows),
            "scraper": len(scraper_rows),
            "entrambi": len(shared),
            "solo_sql": len(sql_rows.keys() - scraper_rows.keys()),
            "solo_scraper": len(scraper_rows.keys() - sql_rows.keys()),
        },
        "campi": {
            name: tally(view, shared, sql_rows, scraper_rows) for name, view in views().items()
        },
        "gruppi": fit_groups(shared, moves, scraper_rows),
        "causali_senza_gruppo": ungrouped(moves, inaz["causali"]),
        "buoni": voucher_report(
            employee_contracts(inaz["rapporti"], people, links), sql_rows, scraper_rows
        ),
    }
    return sql_rows, report


def save_private(private, name, payload):
    destination = private / name
    with tempfile.TemporaryDirectory(dir=private) as temp:
        path = Path(temp) / name
        path.touch(mode=0o600)
        path.write_text(json.dumps(payload, ensure_ascii=False))
        path.replace(destination)
    return destination


def summary_lines(report):
    days = report["giorni"]
    yield (
        f"{report['month']} giorni SQL {days['sql']} scraper {days['scraper']} "
        f"entrambi {days['entrambi']} solo SQL {days['solo_sql']} solo scraper {days['solo_scraper']}"
    )
    for name, outcome in report["campi"].items():
        yield f"{name} uguali {outcome['uguali']} diversi {outcome['diversi']}"
    for name, fit in report["gruppi"].items():
        yield f"gruppo {name} giorni {fit['giorni_con_valore']} = {formula(fit)}"
    yield f"causali senza gruppo {report['causali_senza_gruppo']}"
    yield from voucher_lines(report["buoni"])


def comparer(month, session_factory):
    bounds = month_bounds(month)

    async def collect(service):
        inaz = {name: await read_dataset(service, name, bounds) for name in DATASETS}
        with session_factory() as db:
            people, rows = load_scraper(db, month)
        sql_rows, report = report_month(month, inaz, people, rows)
        save_private(
            service.private,
            f"hr-giornaliere-sql-{month}.json",
            {"|".join(k): r for k, r in sql_rows.items()},
        )
        save_private(service.private, f"hr-giornaliere-confronto-{month}.json", report)
        for line in summary_lines(report):
            print(line)

    return collect


def cli(argv=None):
    from app.core.database import SessionLocal

    from .inaz_hr_query_worker import execute_command, run_monthly

    args = argparse.ArgumentParser()
    args.add_argument("--month", required=True)
    month = args.parse_args(argv).month
    try:
        collect = comparer(month, SessionLocal)
    except ValueError as exc:
        print(exc, file=sys.stderr)
        return 2
    return execute_command(partial(run_monthly, collect))


if __name__ == "__main__":
    raise SystemExit(cli())
