"""Absences beside worked hours: Fara's days of November 2026, decided on 9/12/2026."""

from datetime import date, time
from types import SimpleNamespace

import pytest

from app.modules.presenze.models import (
    PresenzeCollaborator,
    PresenzeDailyPunch,
    PresenzeDailyRecord,
)
from app.modules.presenze.services.absence_ordinary_cap import cap_ordinary_beside_absence
from app.modules.presenze.services.operational_quality import build_daily_operational_quality
from app.modules.presenze.services.parser import resolve_absence_cause, resolve_request_code
from app.modules.presenze.services.schedule_engine import classify_daily_record
from app.modules.presenze.services.union_requests import absence_request_row

WORKER = PresenzeCollaborator(contract_kind="operaio", operai_group="agrario")
OVERTIME = {"KEvento": "STR - Straordinario autorizzato", "Dalle": "06:30", "Alle": "07:00", "Stato": "FRU", "richiestacanc": "NO"}
EXFEST = {"KEvento": "EXFEST_HH - Ex Festività / Ferie trasformate in Ore", "Stato": "FRU", "richiestacanc": "NO"}
ASSEMBLY = {"KEvento": "ASS.SIN - Assemblea sindacale", "Stato": "FRU", "richiestacanc": "NO"}
FARA_19 = (
    {"KEvento": "Cancellazione - 14:22 E", "Stato": "ACC", "richiestacanc": "NO"},
    {"KEvento": "Cambio verso - 16:46 U", "Stato": "ACC", "richiestacanc": "NO"},
    OVERTIME,
    {"KEvento": "STR - Straordinario autorizzato", "Stato": "NFR", "richiestacanc": "NO"},
    ASSEMBLY,
)


def day(requests, *, ordinary, justified, cause, work_date=date(2026, 11, 5), code="OPE0714", teo=420):
    return PresenzeDailyRecord(
        work_date=work_date, schedule_code=code, teo_minutes=teo, ordinary_minutes=ordinary,
        absence_minutes=teo, justified_minutes=justified, resolved_absence_cause=cause,
        request_description=requests[0]["KEvento"], request_status=requests[0]["Stato"],
        raw_payload_json={"detail_requests": list(requests), "detail_schedule_type": "Rigido"},
    )


def punches(*pairs):
    return [PresenzeDailyPunch(entry_time=time.fromisoformat(a), exit_time=time.fromisoformat(b)) for a, b in pairs]


def evaluate(record, rows):
    result = classify_daily_record(WORKER, record, rows, None)
    quality = build_daily_operational_quality(WORKER, record, rows, classification=result)
    return result, quality


@pytest.mark.parametrize("requests,expected", [
    ((OVERTIME, EXFEST), EXFEST),
    ((OVERTIME, {**EXFEST, "Stato": "NFR"}), OVERTIME),
    ((OVERTIME, {**EXFEST, "richiestacanc": "SI"}), OVERTIME),
    ((EXFEST, ASSEMBLY), EXFEST),
    ((OVERTIME,), OVERTIME),
    ((), None),
])
def test_approved_absence_after_other_requests(requests, expected):
    assert absence_request_row(requests) == expected


def test_holiday_hours_after_overtime_request_become_the_cause():
    raw = {"detail_requests": [OVERTIME, EXFEST]}
    assert resolve_request_code(raw) == "EXFEST_HH"
    assert resolve_absence_cause(raw) == "ferie"
    assert resolve_absence_cause({"detail_requests": [OVERTIME]}) is None


@pytest.mark.parametrize("work_date,code,teo,ordinary,justified,pair", [
    (date(2026, 11, 5), "OPE0714", 420, 384, 36, ("06:20", "13:19")),
    (date(2026, 11, 12), "OPE0714", 420, 335, 85, ("06:34", "12:30")),
])
def test_fara_holiday_hours_close_the_day(work_date, code, teo, ordinary, justified, pair):
    record = day((OVERTIME, EXFEST), ordinary=ordinary, justified=justified, cause="ferie", work_date=work_date, code=code, teo=teo)
    result, quality = evaluate(record, punches(pair))
    assert quality.missing_minutes == 0
    assert quality.status != "blocking"
    assert result.ordinary_minutes + justified <= teo


def test_fara_assembly_work_completes_seven_hours_then_overtime():
    record = day(FARA_19, ordinary=318, justified=102, cause="permesso_sindacale", work_date=date(2026, 11, 19))
    result, quality = evaluate(record, punches(("05:43", "12:13"), ("14:21", "16:46")))
    assert result.ordinary_minutes == 318
    assert result.ordinary_minutes + 102 == 420
    assert quality.missing_minutes == 0
    assert result.extra_minutes == quality.mpe_minutes > 0


def recognized(ordinary=420, overtime=10, night=0):
    return SimpleNamespace(ordinary_minutes=ordinary, overtime_minutes=overtime, ordinary_night_minutes=night,
                           missing_minutes=0, excluded_early_minutes=0, excluded_break_minutes=0, excluded_overtime_minutes=0)


@pytest.mark.parametrize("value,covered,expected", [(None, 100, 420), (recognized(), 0, 420), (recognized(), 100, 0)])
def test_cap_leaves_days_without_absence_or_theory(value, covered, expected):
    assert cap_ordinary_beside_absence(value, SimpleNamespace(justified_minutes=100), expected, covered) is value


def test_cap_moves_the_excess_to_overtime_and_uses_justified_minutes():
    from dataclasses import dataclass

    @dataclass(frozen=True)
    class Minutes:
        ordinary_minutes: int
        overtime_minutes: int
        ordinary_night_minutes: int

    capped = cap_ordinary_beside_absence(Minutes(420, 10, 420), SimpleNamespace(justified_minutes=102), 420, 420)
    assert capped == Minutes(318, 112, 318)
    full = Minutes(300, 0, 0)
    assert cap_ordinary_beside_absence(full, SimpleNamespace(justified_minutes=None), 420, 120) is full
    assert cap_ordinary_beside_absence(Minutes(400, 0, 0), SimpleNamespace(justified_minutes=None), 420, 120) == Minutes(300, 100, 0)
    # Choice B: below 15 minutes the day stops at the theory and the extra minutes do not count.
    assert cap_ordinary_beside_absence(Minutes(377, 0, 0), SimpleNamespace(justified_minutes=52), 420, 52) == Minutes(368, 0, 0)
    assert cap_ordinary_beside_absence(Minutes(320, 5, 0), SimpleNamespace(justified_minutes=114), 420, 114) == Minutes(306, 5, 0)
    assert cap_ordinary_beside_absence(Minutes(321, 0, 0), SimpleNamespace(justified_minutes=114), 420, 114) == Minutes(306, 15, 0)
