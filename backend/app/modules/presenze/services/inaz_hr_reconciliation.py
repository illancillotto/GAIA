"""Compare one INAZ HR month read by SQL with the scraper data stored in GAIA.

The report stays in the worker's private directory: it contains INAZ keys and
employee codes. Standard output carries aggregate counts only. The comparison
is INAZ-to-INAZ (rapporto key and employee code captured by the scraper) and
never reads or changes the GAIA user mapping.
"""

import argparse
import json
import sys
import tempfile
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta
from functools import partial
from pathlib import Path

from sqlalchemy import select

from app.modules.presenze.models import PresenzeCollaborator, PresenzeDailyRecord

from .inaz_hr_anomaly_match import compare_anomalies, load_gaia_anomalies
from .inaz_hr_balance_match import balance_lines, compare_balances, load_gaia_balances
from .inaz_hr_causal_fit import fit_field, formula
from .inaz_hr_month import CATALOGS, month_bounds, read_dataset
from .inaz_hr_punch_match import compare_punches, load_gaia_punches

DATASETS = ("rapporti", "giornate", "movimenti")
FIELDS = (
    "teo_minutes",
    "ordinary_minutes",
    "absence_minutes",
    "justified_minutes",
    "maggiorazione_minutes",
    "mpe_minutes",
    "straordinario_minutes",
    "trasferta_minutes",
)
DAY_FORMATS = ("%Y-%m-%d", "%Y-%m-%d %H:%M:%S", "%d/%m/%Y", "%d/%m/%Y %H:%M:%S", "%Y%m%d")
SAMPLE = 20


def text(value):
    return " ".join(str(value or "").split())


def parse_day(value):
    raw = text(value).split(".")[0]
    for fmt in DAY_FORMATS:
        try:
            return datetime.strptime(raw, fmt).date().isoformat()
        except ValueError:
            continue
    return None


def parse_number(value):
    raw = text(value).replace(" ", "")
    if "," in raw:
        raw = raw.replace(".", "").replace(",", ".")
    try:
        return float(raw)
    except ValueError:
        return None


async def collect_inaz(service, month):
    bounds = month_bounds(month)
    data = {name: await read_dataset(service, name, bounds) for name in DATASETS}
    for name in CATALOGS:
        data[name] = await read_dataset(service, name, bounds)
    return data


def load_gaia(db, month):
    start = date.fromisoformat(month + "-01")
    end = (start.replace(day=28) + timedelta(days=4)).replace(day=1)
    people = db.execute(select(PresenzeCollaborator)).scalars().all()
    rows = db.execute(
        select(PresenzeCollaborator.id, PresenzeDailyRecord)
        .join(PresenzeDailyRecord, PresenzeDailyRecord.collaborator_id == PresenzeCollaborator.id)
        .where(PresenzeDailyRecord.work_date >= start, PresenzeDailyRecord.work_date < end)
    ).all()
    return {
        "collaboratori": [collaborator_row(person) for person in people],
        "giornaliere": [record_row(person_id, record) for person_id, record in rows],
        "timbrature": load_gaia_punches(db, start, end),
        "anomalie": load_gaia_anomalies(db, start, end),
        "saldi": load_gaia_balances(db, start, end),
    }


def collaborator_row(person):
    return {
        "id": str(person.id),
        "kint": text(person.kint),
        "matricola": text(person.employee_code),
        "azienda": text(person.company_code),
        "attivo": bool(person.is_active),
    }


def record_row(person_id, record):
    row = {
        "collaboratore": str(person_id),
        "giorno": record.work_date.isoformat(),
        "stato": text(record.stato),
        "orario": text(record.schedule_code),
    }
    return row | {field: getattr(record, field) for field in FIELDS}


def punch_stamps(rows):
    for row in rows:
        minute = parse_number(row["minuto"])
        yield (
            text(row["rapporto"]),
            parse_day(row["giorno"]),
            None if minute is None else int(minute),
            text(row["verso"]).upper(),
            text(row["verso_assegnato"]).upper(),
            text(row["tipo"]).upper(),
        )


def anomaly_rows(rows):
    for row in rows:
        start, end = parse_number(row["dalle"]), parse_number(row["alle"])
        yield (
            text(row["rapporto"]),
            parse_day(row["giorno"]),
            text(row["codice"]).upper(),
            None if start is None else int(start),
            None if end is None else int(end),
            text(row["nascosta_self_service"]).upper() == "SI",
        )


def link_people(rapporti, collaboratori):
    """Link GAIA collaborators to INAZ rapporti by key, then by unique code."""
    by_key = {text(r["rapporto"]): r for r in rapporti}
    by_code = defaultdict(list)
    for r in rapporti:
        by_code[text(r["matricola"])].append(text(r["rapporto"]))
    links, methods = {}, Counter()
    conflicts = []
    for person in collaboratori:
        coded = by_code.get(person["matricola"], [])
        if person["kint"] in by_key:
            links[person["id"]] = person["kint"]
            methods["kint"] += 1
            if coded and person["kint"] not in coded:
                conflicts.append(
                    {"collaboratore": person["id"], "kint": person["kint"], "matricola": coded}
                )
        elif len(coded) == 1:
            links[person["id"]] = coded[0]
            methods["matricola"] += 1
        else:
            methods["multipla" if coded else "assente"] += 1
    return links, methods, conflicts


def index_inaz(data):
    orari = {text(o["id_orario"]): text(o["codice"]) for o in data["orari"]}
    days, duplicates = {}, 0
    for g in data["giornate"]:
        key = (text(g["rapporto"]), parse_day(g["giorno"]))
        duplicates += key in days
        days[key] = {
            "stato": text(g["stato"]),
            "programmato": orari.get(text(g["orario_programmato"]), text(g["orario_programmato"])),
            "effettivo": orari.get(text(g["orario_effettivo"]), text(g["orario_effettivo"])),
            "id_programmato": text(g["orario_programmato"]),
            "id_effettivo": text(g["orario_effettivo"]),
        }
    moves = defaultdict(lambda: defaultdict(float))
    for m in data["movimenti"]:
        key = (text(m["rapporto"]), parse_day(m["giorno"]))
        moves[key][text(m["causale"])] += parse_number(m["quantita"]) or 0.0
    return days, moves, duplicates


def causale_profile(data):
    names = {text(c["codice"]): text(c["descrizione"]) for c in data["causali"]}
    profile = defaultdict(
        lambda: {"unita": Counter(), "divisore": Counter(), "forzatura": Counter()}
    )
    for m in data["movimenti"]:
        item = profile[text(m["causale"])]
        for column, counts in item.items():
            counts[text(m[column])] += 1
    return {
        code: {
            "descrizione": names.get(code, ""),
            "righe": sum(item["unita"].values()),
        }
        | {column: dict(counts) for column, counts in item.items()}
        for code, item in sorted(profile.items())
    }


def compare_days(days, gaia_days):
    shared = sorted(days.keys() & gaia_days.keys())
    states = Counter((days[k]["stato"], gaia_days[k]["stato"]) for k in shared)
    schedule = Counter()
    mismatches = []
    for k in shared:
        target = gaia_days[k]["orario"]
        matches = {
            name
            for name in ("effettivo", "programmato", "id_effettivo", "id_programmato")
            if days[k][name] == target
        }
        schedule.update(matches or {"nessuno"})
        if not matches and len(mismatches) < SAMPLE:
            mismatches.append({"rapporto": k[0], "giorno": k[1], "gaia": target, "inaz": days[k]})
    return shared, {
        "giorni_entrambi": len(shared),
        "solo_inaz": len(days.keys() - gaia_days.keys()),
        "solo_gaia": len(gaia_days.keys() - days.keys()),
        "stati": state_mapping(states),
        "orario": dict(schedule),
        "orario_differenze_campione": mismatches,
    }


def state_mapping(states):
    by_inaz = defaultdict(Counter)
    for (inaz, gaia), count in states.items():
        by_inaz[inaz][gaia] += count
    result = {}
    for inaz, targets in sorted(by_inaz.items()):
        gaia, count = targets.most_common(1)[0]
        total = sum(targets.values())
        result[inaz] = {
            "gaia_prevalente": gaia,
            "quota": round(count / total, 4),
            "giorni": total,
            "dettaglio": dict(targets),
        }
    return result


def reconcile(month, inaz, gaia):
    links, methods, conflicts = link_people(inaz["rapporti"], gaia["collaboratori"])
    days, moves, duplicates = index_inaz(inaz)
    gaia_days, unlinked = {}, 0
    for row in gaia["giornaliere"]:
        if row["collaboratore"] not in links:
            unlinked += 1
            continue
        gaia_days[(links[row["collaboratore"]], row["giorno"])] = row
    shared, day_report = compare_days(days, gaia_days)
    return {
        "month": month,
        "identita": identity_report(inaz, gaia, links, methods, conflicts),
        "giornate": day_report
        | {"giornate_inaz_duplicate": duplicates, "giornaliere_gaia_non_collegate": unlinked},
        "campi": {field: fit_field(field, shared, moves, gaia_days) for field in FIELDS},
        "causali": causale_profile(inaz),
        "timbrature": compare_punches(
            punch_stamps(inaz["timbrature"]), gaia["timbrature"], links, gaia_days
        ),
        "anomalie": compare_anomalies(
            anomaly_rows(inaz["anomalie"]), gaia["anomalie"], links, gaia_days
        ),
        "saldi": compare_balances(gaia["saldi"], inaz, links, int(month[:4])),
    }


def identity_report(inaz, gaia, links, methods, conflicts):
    with_days = {row["collaboratore"] for row in gaia["giornaliere"]}
    rapporti_days = {text(g["rapporto"]) for g in inaz["giornate"]}
    linked = set(links.values())
    silent = [
        {
            "collaboratore": p["id"],
            "matricola": p["matricola"],
            "rapporto": links.get(p["id"]),
            "giornate_inaz": links.get(p["id"]) in rapporti_days,
        }
        for p in gaia["collaboratori"]
        if p["attivo"] and p["id"] not in with_days
    ]
    return {
        "rapporti_inaz": len(inaz["rapporti"]),
        "collaboratori_gaia": len(gaia["collaboratori"]),
        "collegamenti": dict(methods),
        "conflitti_kint_matricola": conflicts,
        "rapporti_senza_collaboratore": sorted(
            {text(r["rapporto"]) for r in inaz["rapporti"]} - linked
        ),
        "attivi_senza_giornaliere": silent,
    }


def save_report(private, report):
    destination = private / f"hr-riconciliazione-{report['month']}.json"
    with tempfile.TemporaryDirectory(dir=private) as temp:
        path = Path(temp) / destination.name
        path.touch(mode=0o600)
        path.write_text(json.dumps(report, ensure_ascii=False, indent=1))
        path.replace(destination)
    return destination


def summary_lines(report):
    identity, days = report["identita"], report["giornate"]
    yield f"{report['month']} rapporti INAZ {identity['rapporti_inaz']} collaboratori GAIA {identity['collaboratori_gaia']}"
    yield f"collegamenti {identity['collegamenti']} conflitti {len(identity['conflitti_kint_matricola'])}"
    yield f"attivi senza giornaliere {len(identity['attivi_senza_giornaliere'])}"
    yield f"giorni entrambi {days['giorni_entrambi']} solo INAZ {days['solo_inaz']} solo GAIA {days['solo_gaia']}"
    yield f"orario {days['orario']}"
    for field, fit in report["campi"].items():
        yield f"{field} giorni {fit['giorni_con_valore']} = {formula(fit)}"
    punches = report["timbrature"]
    yield f"timbrature quota {punches['quota']} giorni {punches['giorni']}"
    yield f"timbrature esiti {punches['timbrature']} doppioni {punches['doppioni_scartati']}"
    yield f"timbrature senza giornaliera {punches['giorni_inaz_senza_giornaliera']}"
    anomalies = report["anomalie"]
    yield f"anomalie giorni {anomalies['giorni']} intervalli {anomalies['intervalli']}"
    yield f"anomalie codici {anomalies['codici']}"
    yield f"anomalie nascoste nel self-service {anomalies['nascoste_self_service']}"
    yield f"anomalie senza giornaliera {anomalies['giorni_inaz_senza_giornaliera']}"
    yield from balance_lines(report["saldi"])


def reconciler(month, session_factory):
    month_bounds(month)

    async def collect(service):
        inaz = await collect_inaz(service, month)
        with session_factory() as db:
            gaia = load_gaia(db, month)
        report = reconcile(month, inaz, gaia)
        save_report(service.private, report)
        for line in summary_lines(report):
            print(line)

    return collect


def cli(argv=None):
    from app.core.database import SessionLocal

    from .inaz_hr_query_worker import execute_command, run_monthly

    parser = argparse.ArgumentParser()
    parser.add_argument("--month", required=True)
    args = parser.parse_args(argv)
    try:
        collect = reconciler(args.month, SessionLocal)
    except ValueError as exc:
        print(exc, file=sys.stderr)
        return 2
    return execute_command(partial(run_monthly, collect))


if __name__ == "__main__":
    raise SystemExit(cli())
