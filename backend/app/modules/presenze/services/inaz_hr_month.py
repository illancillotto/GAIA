"""Read complete HR datasets for one month. Raw HR values stay on the worker."""

import json
import re
import tempfile
from collections import Counter
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

import httpx

from app.core.config import settings

from .ended_employments import employment_bounds, rome_today, store_ended_employments
from .inaz_roster_registration import register_new_workers, with_previous_codes

SQL = Path(__file__).with_name("inaz_hr_sql")
COLUMNS = {
    "rapporti": "rapporto azienda matricola nome cognome periodi_qualifica qualifiche_risolte qualifica_min qualifica_max",
    "avventizi": "rapporto",
    "giornate": "id_riga rapporto giorno stato orario_programmato orario_effettivo",
    "movimenti": "id_riga rapporto giorno id_causale causale quantita unita divisore forzatura",
}
# Datasets read only by the reconciliation, not by the monthly snapshot.
CATALOGS = {
    "orari": "id_orario codice descrizione",
    "causali": "id_causale codice descrizione codice_inaz",
    "timbrature": "id_riga rapporto giorno minuto verso verso_assegnato tipo",
    "anomalie": "id_riga rapporto giorno codice dalle alle nascosta_self_service",
    "spettanze": "id_riga rapporto anno mese istituto spettanza_base spettanza_aggiuntiva spettanza_altra decurtazione fruito",
    "variazioni_spettanza": "id_riga rapporto istituto inizio segno minuti giorni",
    "contatori": "id_riga rapporto contatore tipo causale giorno quantita unita",
    "conti": "id_contatore codice descrizione",
}
# Read once per day, whatever the month, to know who no longer works here.
ROSTER = {"fine_rapporto": "rapporto azienda matricola fine_rapporto"}
GROUPS = {
    "I": "impiegati",
    "Q": "impiegati",
    "O": "operai",
    "OS": "operai",
    "c": "collaboratori",
    "D": "dirigenti",
}


def month_bounds(month):
    if not re.fullmatch(r"[1-9]\d{3}-(?:0[1-9]|1[0-2])", month):
        raise ValueError("Mese INAZ non valido")
    start = date.fromisoformat(month + "-01")
    end = (start.replace(day=28) + timedelta(days=4)).replace(day=1)
    return dict(
        inizio=start.strftime("%Y%m%d"),
        fine=end.strftime("%Y%m%d"),
        anno=start.year,
        mese=start.month,
    )


async def read_dataset(service, dataset, bounds):
    columns = (COLUMNS | CATALOGS | ROSTER)[dataset].split()
    template = (SQL / f"{dataset}.sql").read_text()
    last = 0
    values = []
    while True:
        plan = service.preview({"sql": template.format(**bounds, ultimo=last)})
        result = await service.execute(plan["plan_id"], "select")
        if [c.lower().removesuffix("clear") for c in result["columns"]] != columns:
            raise ValueError("Intestazioni INAZ inattese")
        for cells in result["rows"]:
            key = int(cells[0])
            if key <= last:
                raise ValueError("Chiavi INAZ fuori ordine")
            last = key
            values.append(dict(zip(columns, cells, strict=True)))
        if len(result["rows"]) < 100:
            return values


def category(row):
    if (
        row["qualifica_min"] != row["qualifica_max"]
        or row["periodi_qualifica"] != row["qualifiche_risolte"]
    ):
        return "altri"
    return GROUPS.get(row["qualifica_min"], "altri")


def employment_identity(row):
    return {key: row[key] for key in ("rapporto", "azienda", "matricola", "nome", "cognome")}


def summarize(month, started, data):
    roster = {r["rapporto"]: category(r) for r in data["rapporti"]}
    seasonal = {r["rapporto"] for r in data["avventizi"]}
    if not seasonal.issubset(roster):
        raise ValueError("Contratti INAZ fuori organico")
    counts = Counter(roster.values())
    days = Counter(row["rapporto"] for row in data["giornate"])
    movements = Counter(row["rapporto"] for row in data["movimenti"])
    people = [
        {
            **employment_identity(row),
            "categoria": roster[row["rapporto"]],
            "avventizio": row["rapporto"] in seasonal,
            "giornate": days[row["rapporto"]],
            "movimenti": movements[row["rapporto"]],
        }
        for row in data["rapporti"]
    ]
    return {
        "personale": people,
        "month": month,
        "acquired_at": started,
        "rapporti": len(roster),
        **{
            name: counts[name]
            for name in ("impiegati", "operai", "collaboratori", "dirigenti", "altri")
        },
        "avventizi": len(seasonal),
        "avventizi_operai": sum(roster[k] == "operai" for k in seasonal),
        "giornate": len(data["giornate"]),
        "movimenti": len(data["movimenti"]),
        "rapporti_fuori_organico": len((days.keys() | movements.keys()) - roster.keys()),
    }


def save_snapshot(private, month, snapshot):
    destination = private / f"hr-personale-{month}.json"
    with tempfile.TemporaryDirectory(dir=private) as temp:
        path = Path(temp) / destination.name
        path.touch(mode=0o600)
        path.write_text(json.dumps(snapshot, ensure_ascii=False))
        path.replace(destination)


async def publish_summary(summary):
    base = settings.gate_mobile_gateway_base_url.rstrip("/")
    token = settings.gate_mobile_connector_token
    if not base or not token:
        raise ValueError("Gateway GaTe non configurato")
    async with httpx.AsyncClient(timeout=settings.gate_mobile_sync_timeout_seconds) as client:
        response = await client.post(
            base + "/api/mobile/connector/presenze/hr/snapshot",
            json=summary,
            headers={"Authorization": f"Bearer {token}"},
        )
        response.raise_for_status()


def print_counts(summary):
    print(
        summary["month"],
        "rapporti",
        summary["rapporti"],
        "giornate",
        summary["giornate"],
        "movimenti",
        summary["movimenti"],
    )


def collector(month, publish):
    bounds = month_bounds(month)

    async def collect(service):
        started = datetime.now(UTC).isoformat(timespec="milliseconds")
        datasets = {name: await read_dataset(service, name, bounds) for name in COLUMNS}
        summary = with_previous_codes(summarize(month, started, datasets))
        save_snapshot(service.private, month, {"summary": summary, "datasets": datasets})
        if publish:
            await publish_summary(summary)
        print_counts(summary)
        return summary

    return collect


async def align_roster(service, summary):
    """Add the new workers and record who no longer works here."""
    register_new_workers(summary)
    today = rome_today()
    rows = await read_dataset(service, "fine_rapporto", employment_bounds(today))
    store_ended_employments(rows, today)


def recent_collector(publish):
    today = datetime.now(ZoneInfo("Europe/Rome")).date()
    previous = today.replace(day=1) - timedelta(days=1)
    jobs = [collector(day.strftime("%Y-%m"), publish) for day in (previous, today)]

    async def collect(service):
        summaries = [await job(service) for job in jobs]
        await align_roster(service, summaries[-1])

    return collect
