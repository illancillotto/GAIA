"""Union assembly days, modelled on the cases of 19 November 2026."""

from datetime import date, time

import pytest

from app.modules.presenze.models import (
    PresenzeCollaborator,
    PresenzeDailyPunch,
    PresenzeDailyRecord,
)
from app.modules.presenze.services.inaz_absences import union_leave_code, union_leave_minutes
from app.modules.presenze.services.operational_quality import build_daily_operational_quality
from app.modules.presenze.services.parser import resolve_absence_cause, resolve_request_type
from app.modules.presenze.services.schedule_engine import classify_daily_record
from app.modules.presenze.services.union_assembly import union_shift_minutes
from app.modules.presenze.services.xlsm_export import resolve_export_absence_code

ASSEMBLY = {"KEvento": "ASS.SIN - Assemblea sindacale", "Stato": "FRU", "richiestacanc": "NO"}
PENDING_PUNCH = {"KEvento": "Inserimento - 06:30 E", "Stato": "RIC"}
WORKER = PresenzeCollaborator(contract_kind="operaio", operai_group="agrario")


def day(ordinary, justified, *, requests=(ASSEMBLY,), shift=None, kind="Flessibile", mpe=None):
    record = PresenzeDailyRecord(
        work_date=date(2026, 11, 19),
        schedule_code="OPE0714",
        teo_minutes=420,
        ordinary_minutes=ordinary,
        absence_minutes=420,
        justified_minutes=justified,
        mpe_minutes=mpe,
        request_description=requests[0]["KEvento"],
        request_status=requests[0]["Stato"],
        raw_payload_json={
            "detail_requests": list(requests),
            "detail_schedule_type": kind,
            "detail_time_slots": "07:00 - 14:00",
            "detail_anomalies": [{"anomaliagiornata": "TMBE-Manca timbratura di entrata"}],
        },
    )
    if shift:
        record.shift_worker_type = shift
    return record


def rows(*pairs):
    return [
        PresenzeDailyPunch(
            entry_time=time.fromisoformat(entry) if entry else None,
            exit_time=time.fromisoformat(exit_) if exit_ else None,
        )
        for entry, exit_ in pairs
    ]


def evaluate(record, punches):
    result = classify_daily_record(WORKER, record, punches, None)
    quality = build_daily_operational_quality(WORKER, record, punches, classification=result)
    return result.ordinary_minutes, quality


@pytest.mark.parametrize("shift", [None, "acquaiolo"])
@pytest.mark.parametrize("punches", [[("06:55", "12:07"), (None, "14:01")], [("06:55", "12:07")]])
def test_assembly_day_matches_inaz_with_or_without_the_final_exit(shift, punches):
    ordinary, quality = evaluate(day(312, 108, shift=shift), rows(*punches))
    assert quality.formula_code == ("TURNISTA_7H" if shift else "OPE0714")
    assert (ordinary, quality.worked_minutes) == (312, 312)
    # The exit swiped after the assembly is a punch error: the operaio day stays red.
    rebuilt = shift is None and len(punches) == 2
    assert (quality.missing_minutes, quality.status) == (0, "blocking" if rebuilt else "ok")


def test_unpaired_exit_does_not_pay_early_minutes():
    ordinary, _ = evaluate(day(312, 108), rows(("06:42", "12:07"), (None, "14:01")))
    assert ordinary == 312


def test_unpaired_punch_without_union_leave_is_unchanged():
    permit = {"KEvento": "ASSG - Assenza giustificata", "Stato": "FRU"}
    ordinary, _ = evaluate(
        day(312, 108, requests=(permit,)), rows(("06:42", "12:07"), (None, "14:01"))
    )
    # The lone exit is left out (punch_time_order.py); the operaio rules count from 07:00.
    assert ordinary == 312


def test_shift_rules_still_apply_to_other_schedules_extra_time_and_missing_payload():
    assert union_shift_minutes(day(312, 108, kind="Libero")) is None
    assert union_shift_minutes(day(312, 108, mpe=145)) is None
    assert union_shift_minutes(day(None, 108)) is None
    assert union_shift_minutes(day(100, 108)) is None
    record = day(312, 108)
    record.raw_payload_json = None
    assert union_shift_minutes(record) is None


@pytest.mark.parametrize(
    "first",
    [
        PENDING_PUNCH,
        {"KEvento": "Cancellazione - 14:22 E", "Stato": "ACC"},
        {"KEvento": "STR - Straordinario autorizzato", "Stato": "FRU"},
    ],
)
def test_assembly_is_found_after_requests_that_are_not_absences(first):
    record = day(None, 116, requests=(first, ASSEMBLY))
    assert union_leave_code(record) == "ASS.SIN"
    assert union_leave_minutes(record) == 116
    assert resolve_absence_cause(record.raw_payload_json) == "permesso_sindacale"
    assert resolve_export_absence_code(record) == "PS"
    _, quality = evaluate(record, rows(("06:30", "12:04")))
    assert quality.missing_minutes == 0


@pytest.mark.parametrize(
    "requests",
    [
        (PENDING_PUNCH, ASSEMBLY | {"Stato": "RIC"}),
        (PENDING_PUNCH, ASSEMBLY | {"richiestacanc": "SI"}),
        ({"KEvento": "P. ORD - Permesso ordinario", "Stato": "FRU"}, ASSEMBLY),
        ({"KEvento": "FERIE - Ferie", "Stato": "FRU"}, ASSEMBLY),
    ],
)
def test_unapproved_cancelled_or_second_absence_does_not_replace_the_first(requests):
    record = day(None, 116, requests=requests)
    assert union_leave_minutes(record) is None
    assert resolve_absence_cause(record.raw_payload_json) != "permesso_sindacale"


# A rebuilt wrong-direction day stays red (punch_time_order.py).
@pytest.mark.parametrize("ordinary,status", [(117, "blocking"), (None, "blocking")])
def test_assembly_longer_than_four_hours_needs_review(ordinary, status):
    punches = [("06:45", None), ("12:03", "14:01")] if ordinary else [("06:45", None)]
    _, quality = evaluate(day(ordinary, 303), rows(*punches))
    assert quality.status == status
    assert "Assemblea sindacale di 303 minuti" in quality.notes[-1]


def test_whole_day_union_permit_is_not_reviewed():
    permit = {"KEvento": "PSIRSA - Permesso sindacale", "Stato": "FRU"}
    _, quality = evaluate(day(None, 420, requests=(permit,)), [])
    assert quality.status == "ok"


def test_request_type_skips_empty_rows():
    assert resolve_request_type({"detail_requests": [{}, {"Tipo": "Eventi"}]}) == "Eventi"
