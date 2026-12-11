"""Compare INAZ punches (pr_rapp_timbrature) with the punches stored in GAIA.

INAZ keeps every badge read. The time card shows only the first of two
consecutive reads with the same direction less than DUPLICATE_WINDOW minutes
apart, and so does GAIA. `orario` is minutes after midnight.
"""

from collections import Counter, defaultdict

from sqlalchemy import select

from app.modules.presenze.models import PresenzeDailyPunch, PresenzeDailyRecord

DUPLICATE_WINDOW = 5
TOLERANCE = 1
SAMPLE = 20


def minute_of(value):
    return None if value is None else value.hour * 60 + value.minute


def load_gaia_punches(db, start, end):
    rows = db.execute(
        select(
            PresenzeDailyRecord.collaborator_id,
            PresenzeDailyRecord.work_date,
            PresenzeDailyPunch.entry_time,
            PresenzeDailyPunch.exit_time,
        )
        .join(PresenzeDailyPunch, PresenzeDailyPunch.daily_record_id == PresenzeDailyRecord.id)
        .where(PresenzeDailyRecord.work_date >= start, PresenzeDailyRecord.work_date < end)
    ).all()
    return [
        {
            "collaboratore": str(person),
            "giorno": day.isoformat(),
            "entrata": minute_of(entry),
            "uscita": minute_of(exit_),
        }
        for person, day, entry, exit_ in rows
    ]


def collapse(stamps):
    """Keep the first of consecutive reads with the same direction inside the window."""
    kept, dropped = [], 0
    for stamp in sorted(stamps):
        if kept and kept[-1][1] == stamp[1] and stamp[0] - kept[-1][0] < DUPLICATE_WINDOW:
            dropped += 1
            continue
        kept.append(stamp)
    return kept, dropped


def take(pool, minute, verso):
    for item in pool:
        if item[1] == verso and abs(item[0] - minute) <= TOLERANCE:
            pool.remove(item)
            return True
    return False


def match_day(kept, gaia):
    pool, outcome = list(gaia), Counter()
    for minute, verso, assigned, kind in kept:
        if take(pool, minute, verso):
            outcome["uguali"] += 1
        elif assigned and assigned != verso and take(pool, minute, assigned):
            outcome["verso_assegnato"] += 1
        else:
            outcome[f"mancanti_in_gaia_{kind or 'senza_tipo'}"] += 1
    outcome["solo_gaia"] += len(pool)
    return +outcome


def gaia_by_day(rows, links):
    days = defaultdict(list)
    for row in rows:
        if row["collaboratore"] not in links:
            continue
        key = (links[row["collaboratore"]], row["giorno"])
        for verso, field in (("E", "entrata"), ("U", "uscita")):
            if row[field] is not None:
                days[key].append((row[field], verso))
    return days


def index_stamps(stamps):
    inaz, invalid = defaultdict(list), 0
    for rapporto, day, minute, verso, assigned, kind in stamps:
        if day is None or minute is None:
            invalid += 1
            continue
        inaz[(rapporto, day)].append((minute, verso, assigned, kind))
    return inaz, invalid


class DayTally:
    def __init__(self):
        self.totals, self.days, self.dropped, self.sample = Counter(), Counter(), 0, []

    def add(self, key, stamps, gaia):
        kept, removed = collapse(stamps)
        self.dropped += removed
        outcome = match_day(kept, gaia)
        self.totals += outcome
        same = set(outcome) == {"uguali"}
        self.days["uguali" if same else "diversi"] += 1
        if not same and len(self.sample) < SAMPLE:
            self.sample.append(
                {
                    "rapporto": key[0],
                    "giorno": key[1],
                    "inaz": [stamp[:2] for stamp in kept],
                    "gaia": sorted(gaia),
                }
            )


def compare_punches(stamps, gaia_rows, links, gaia_days):
    """stamps: (rapporto, giorno, minuto, verso, verso_assegnato, tipo) from INAZ."""
    inaz, invalid = index_stamps(stamps)
    gaia = gaia_by_day(gaia_rows, links)
    linked = set(links.values())
    missing_days, tally = Counter(), DayTally()
    for key in sorted(inaz.keys() | gaia.keys()):
        if key in gaia_days:
            tally.add(key, inaz.get(key, []), gaia.get(key, []))
        else:
            missing_days["collegato" if key[0] in linked else "non_collegato"] += 1
    counted = sum(tally.totals.values())
    return {
        "giorni": dict(tally.days),
        "timbrature": dict(tally.totals),
        "quota": round(tally.totals["uguali"] / counted, 4) if counted else 0.0,
        "doppioni_scartati": tally.dropped,
        "righe_non_valide": invalid,
        "giorni_inaz_senza_giornaliera": dict(missing_days),
        "campione_giorni_diversi": tally.sample,
    }
