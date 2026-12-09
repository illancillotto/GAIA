"""Compare INAZ day anomalies (pr_rapp_giornortp_stato) with those stored in GAIA.

The scraper reads the self-service time card, which hides the codes flagged
`nascondiss` in pr_anomaliegiornata (STRNA, ECCEV): those are counted apart.
INAZ gives the current state; GAIA keeps the card as the scraper saw it, so an
anomaly found only in GAIA was usually resolved later.
"""

from collections import Counter, defaultdict

from sqlalchemy import select

from app.modules.presenze.models import PresenzeDailyRecord

from .parser import extract_detail_payload

SAMPLE = 20
MIDNIGHT = "00:00"


def clock(minutes):
    """INAZ minutes after midnight; empty means 00:00 on the time card."""
    if minutes is None:
        return MIDNIGHT
    return f"{minutes // 60:02d}:{minutes % 60:02d}"


def gaia_code(item):
    return (item.get("anomaliagiornata") or "").split("-")[0].strip()


def load_gaia_anomalies(db, start, end):
    rows = db.execute(
        select(
            PresenzeDailyRecord.collaborator_id,
            PresenzeDailyRecord.work_date,
            PresenzeDailyRecord.raw_payload_json,
        ).where(PresenzeDailyRecord.work_date >= start, PresenzeDailyRecord.work_date < end)
    ).all()
    return [
        {
            "collaboratore": str(person),
            "giorno": day.isoformat(),
            "codice": gaia_code(item),
            "dalle": item.get("dalle") or MIDNIGHT,
            "alle": item.get("alle") or MIDNIGHT,
        }
        for person, day, raw in rows
        for item in extract_detail_payload(raw or {}).get("anomalies") or []
        if gaia_code(item)
    ]


def index_inaz(rows):
    """rows: (rapporto, giorno, codice, dalle, alle, nascosta) from INAZ."""
    visible, hidden, invalid = defaultdict(dict), Counter(), 0
    for rapporto, day, code, start, end, concealed in rows:
        if day is None or not code:
            invalid += 1
        elif concealed:
            hidden[code] += 1
        else:
            visible[(rapporto, day)][code] = (clock(start), clock(end))
    return visible, hidden, invalid


def index_gaia(rows, links):
    days = defaultdict(dict)
    for row in rows:
        if row["collaboratore"] in links:
            key = (links[row["collaboratore"]], row["giorno"])
            days[key][row["codice"]] = (row["dalle"], row["alle"])
    return days


class AnomalyTally:
    def __init__(self):
        self.codes, self.intervals, self.days, self.sample = Counter(), Counter(), Counter(), []

    def add(self, key, inaz, gaia):
        for code in sorted(inaz.keys() | gaia.keys()):
            if code in inaz and code in gaia:
                self.codes[f"{code}:entrambi"] += 1
                self.intervals["uguali" if inaz[code] == gaia[code] else "diversi"] += 1
            else:
                self.codes[f"{code}:{'solo_inaz' if code in inaz else 'solo_gaia'}"] += 1
        same = inaz == gaia
        self.days["uguali" if same else "diversi"] += 1
        if not same and len(self.sample) < SAMPLE:
            self.sample.append({"rapporto": key[0], "giorno": key[1], "inaz": inaz, "gaia": gaia})


def compare_anomalies(rows, gaia_rows, links, gaia_days):
    inaz, hidden, invalid = index_inaz(rows)
    gaia = index_gaia(gaia_rows, links)
    linked = set(links.values())
    missing, tally = Counter(), AnomalyTally()
    for key in sorted(inaz.keys() | gaia.keys()):
        if key in gaia_days:
            tally.add(key, inaz.get(key, {}), gaia.get(key, {}))
        else:
            missing["collegato" if key[0] in linked else "non_collegato"] += 1
    return {
        "giorni": dict(tally.days),
        "codici": dict(sorted(tally.codes.items())),
        "intervalli": dict(tally.intervals),
        "nascoste_self_service": dict(hidden),
        "righe_non_valide": invalid,
        "giorni_inaz_senza_giornaliera": dict(missing),
        "campione_giorni_diversi": tally.sample,
    }
