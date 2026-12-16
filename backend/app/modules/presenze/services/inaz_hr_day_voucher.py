"""Employee meal vouchers on day rows, whichever source built them.

The entitlement is the rule already used by GAIA and GATE, applied to an unsaved
record. The notices explain a missing voucher and never change the count.
"""

from collections import Counter
from datetime import date, time
from types import SimpleNamespace

from app.modules.presenze.models import PRESENZE_CONTRACT_KIND_IMPIEGATO, PresenzeDailyRecord

from . import parser
from .inaz_hr_month import category
from .inaz_hr_reconciliation import text
from .meal_vouchers import automatic_meal_voucher_source

THRESHOLD = 120
OVERTIME = "STR"
WAITING = "straordinario_in_attesa"
APPROVED = "straordinario_approvato_non_a_cartellino"
SAMPLE = 20


def employee_contracts(rapporti, people, links):
    """The contract set in GAIA wins; people unknown to GAIA follow the INAZ qualification."""
    contracts = {
        text(r["rapporto"]): PRESENZE_CONTRACT_KIND_IMPIEGATO
        for r in rapporti
        if category(r) == "impiegati"
    }
    contracts |= {
        links[p["id"]]: p["contratto"] for p in people if p["id"] in links and p["contratto"]
    }
    return {key for key, kind in contracts.items() if kind == PRESENZE_CONTRACT_KIND_IMPIEGATO}


def punch_spans(row):
    spans = [
        (parser.parse_clock(p.get("entry")), parser.parse_clock(p.get("exit")))
        for p in row.get("punches") or []
    ]
    return tuple(sorted(spans, key=lambda span: span[0] or span[1] or time.max))


def has_voucher(row, day):
    record = PresenzeDailyRecord(
        work_date=date.fromisoformat(day),
        schedule_code=parser.resolve_schedule_code(row),
        raw_payload_json=row,
    )
    classification = SimpleNamespace(
        contract_kind=PRESENZE_CONTRACT_KIND_IMPIEGATO,
        ordinary_minutes=parser.resolve_ordinary_minutes(row),
        punch_spans=punch_spans(row),
    )
    return automatic_meal_voucher_source(record, classification) is not None


def request_minutes(request):
    start, end = (parser.duration_to_minutes(request.get(side)) for side in ("Dalle", "Alle"))
    return 0 if start is None or end is None else end - start


def overtime_notice(row):
    """Overtime requested but not on the card that would reach the threshold with ordinary work."""
    waiting = [
        r
        for r in row["detail_requests"]
        if r["Stato"] == "RIC" and r["KEvento"].split(" - ")[0] == OVERTIME
    ]
    extra = parser.minutes_from_detail_maps(row, "Extra orario") or 0
    recognized = parser.resolve_straordinario_minutes(row) or 0

    def reaches(requests):
        return recognized + min(extra, sum(map(request_minutes, requests))) >= THRESHOLD

    if not waiting or not parser.resolve_ordinary_minutes(row) or not reaches(waiting):
        return None
    return APPROVED if reaches([r for r in waiting if r["Approvazione"] == "ACC"]) else WAITING


def voucher_report(employees, sql_rows, scraper_rows):
    """Compare both sources on shared days and list the vouchers only the query can see."""
    sql = {key: has_voucher(row, key[1]) for key, row in sql_rows.items() if key[0] in employees}
    scraper = {key: has_voucher(scraper_rows[key], key[1]) for key in sql.keys() & scraper_rows}
    different = [key for key in sorted(scraper) if sql[key] != scraper[key]]
    unseen = {key for key in sql if key not in scraper}
    notices = {
        key: notice
        for key in sorted(sql)
        if not sql[key] and (notice := overtime_notice(sql_rows[key]))
    }
    return {
        "impiegati": len({person for person, _day in sql}),
        "giorni_entrambi": len(scraper),
        "buoni_sql": sum(sql[key] for key in scraper),
        "buoni_scraper": sum(scraper.values()),
        "diversi": len(different),
        "campione": [
            {"rapporto": k[0], "giorno": k[1], "sql": sql[k], "scraper": scraper[k]}
            for k in different[:SAMPLE]
        ],
        "solo_sql": [{"rapporto": k[0], "giorno": k[1]} for k in sorted(unseen) if sql[k]],
        "avvisi": [{"rapporto": k[0], "giorno": k[1], "avviso": n} for k, n in notices.items()],
    }


def voucher_lines(report):
    yield (
        f"buoni impiegati {report['impiegati']} giorni {report['giorni_entrambi']} "
        f"SQL {report['buoni_sql']} scraper {report['buoni_scraper']} diversi {report['diversi']}"
    )
    yield f"buoni solo SQL {len(report['solo_sql'])}"
    yield f"avvisi buono {dict(Counter(n['avviso'] for n in report['avvisi']))}"
