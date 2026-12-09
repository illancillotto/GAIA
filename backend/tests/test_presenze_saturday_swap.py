"""Catasto workers who swap a scheduled Saturday with a rest Saturday of the same month."""

import uuid
from datetime import date, time

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.modules.presenze.models import (
    PresenzeCollaborator,
    PresenzeCollaboratorScheduleAssignment,
    PresenzeDailyPunch,
    PresenzeDailyRecord,
    PresenzeScheduleRule,
    PresenzeScheduleTemplate,
)
from app.modules.presenze.router import _build_classification_map, _build_operational_quality_map
from app.modules.presenze.services.operational_quality import OperaiOperationalQuality
from app.modules.presenze.services.saturday_swap import (
    SaturdaySwap,
    load_saturday_swaps,
    pair_saturday_swaps,
    review_saturday_swap,
)

engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
Session = sessionmaker(bind=engine, autocommit=False, autoflush=False)
NOVEMBER = {7: ("SAB", None), 14: ("OPESAC", (time(6, 48), time(13))), 21: ("OPESAB", None),
            28: ("SAB", (time(6, 41), time(12)))}


@pytest.fixture
def db():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    session = Session()
    yield session
    session.close()


def add_worker(db, group="catasto_magazzino", saturdays=NOVEMBER, contract="operaio"):
    worker = PresenzeCollaborator(
        id=uuid.uuid4(), employee_code=uuid.uuid4().hex[:6], name="Operaio",
        contract_kind=contract, operai_group=group,
    )
    db.add(worker)
    db.add(PresenzeScheduleTemplate(id=1, code="OPE0714_1E3SAB", label="1 e 3 sabato", is_active=True))
    for ordinal in (1, 3):
        db.add(PresenzeScheduleRule(
            template_id=1, weekday=5, recurrence_kind="nth_weekday_of_month", week_of_month=ordinal,
            start_time=time(7), end_time=time(13),
        ))
    db.add(PresenzeCollaboratorScheduleAssignment(
        collaborator_id=worker.id, template_id=1, valid_from=date(2026, 1, 1)
    ))
    records = []
    for day, (code, pair) in saturdays.items():
        record = PresenzeDailyRecord(
            id=uuid.uuid4(), collaborator_id=worker.id, work_date=date(2026, 11, day),
            schedule_code=code, raw_payload_json={},
        )
        db.add(record)
        records.append(record)
        if pair:
            db.add(PresenzeDailyPunch(
                daily_record_id=record.id, sequence=1, entry_time=pair[0], exit_time=pair[1]
            ))
    db.commit()
    return worker, records


def evaluate(db, records):
    classifications = _build_classification_map(db, records)
    qualities = _build_operational_quality_map(db, records, classifications=classifications)
    return {r.work_date.day: (classifications[r.id], qualities[r.id]) for r in records}


def test_cannea_november_swaps_the_third_saturday_with_the_fourth(db):
    _, records = add_worker(db)
    days = evaluate(db, records)
    _, skipped_quality = days[21]
    assert skipped_quality.status == "in_analysis"
    assert skipped_quality.expected_minutes == 0
    assert skipped_quality.missing_minutes == 0
    assert skipped_quality.notes[-1] == (
        "Sabato scambiato con il 28/11: registrare il cambio orario in INAZ"
    )
    worked, worked_quality = days[28]
    # Before 07:00 does not count; without the 12:00-13:00 permission the hour still blocks the day.
    assert worked_quality.status == "blocking"
    assert worked_quality.expected_minutes == 360
    assert worked_quality.missing_minutes == 60
    assert worked_quality.mpe_minutes == 0
    assert worked.ordinary_minutes == 300
    assert worked.extra_minutes == 0
    assert "Sabato scambiato con il 21/11" in worked_quality.notes[-1]
    assert not any("scambiato" in note for note in days[14][1].notes)


def test_a_full_swapped_saturday_is_ordinary_and_under_review(db):
    saturdays = {**NOVEMBER, 28: ("SAB", (time(6, 55), time(13, 30)))}
    _, records = add_worker(db, saturdays=saturdays)
    worked, quality = evaluate(db, records)[28]
    assert quality.status == "in_analysis"
    assert worked.ordinary_minutes == 360
    assert worked.extra_minutes == quality.mpe_minutes


def test_without_a_missed_saturday_the_rest_saturday_stays_overtime(db):
    _, records = add_worker(db, saturdays={21: ("OPESAB", (time(7), time(13))), 28: NOVEMBER[28]})
    worked, quality = evaluate(db, records)[28]
    assert worked.ordinary_minutes == 0
    assert worked.extra_minutes == 319
    assert not any("scambiato" in note for note in quality.notes)


@pytest.mark.parametrize("group", ["agrario", None])
def test_other_groups_keep_the_existing_rule(db, group):
    _, records = add_worker(db, group=group)
    worked, quality = evaluate(db, records)[28]
    assert worked.ordinary_minutes == 0
    assert not any("scambiato" in note for note in quality.notes)


def test_load_ignores_non_catasto_workers(db):
    worker, _ = add_worker(db, contract="impiegato")
    assert load_saturday_swaps(db, [worker.id], date(2026, 11, 1), date(2026, 11, 30)) == {}
    assert load_saturday_swaps(db, [], date(2026, 11, 1), date(2026, 11, 30)) == {}


def test_pairing_stays_within_the_month_and_skips_justified_days():
    who = uuid.uuid4()
    swaps = pair_saturday_swaps([
        (who, date(2026, 10, 31), "OPESAB", False, False),
        (who, date(2026, 11, 7), "SAB", True, False),
        (who, date(2026, 11, 14), "OPESAB", False, True),
        (who, date(2026, 11, 21), "OPESAB", False, False),
        (who, date(2026, 11, 28), "RIPTURN", True, False),
        (who, date(2026, 12, 5), None, False, False),
    ])
    assert swaps == {
        (who, date(2026, 11, 21)): SaturdaySwap(False, date(2026, 11, 7)),
        (who, date(2026, 11, 7)): SaturdaySwap(True, date(2026, 11, 21)),
    }


def test_pairing_uses_the_nearest_missed_saturday_and_the_earlier_on_ties():
    who = uuid.uuid4()
    days = [7, 14, 21, 28]
    murru = pair_saturday_swaps([
        (who, date(2026, 11, 7), "OPESAB", False, False),
        (who, date(2026, 11, 21), "OPESAB", False, False),
        (who, date(2026, 11, 28), "SAB", True, False),
    ])
    assert murru[(who, date(2026, 11, 28))] == SaturdaySwap(True, date(2026, 11, 21))
    assert (who, date(2026, 11, 7)) not in murru
    zancudi = pair_saturday_swaps(
        (who, date(2026, 11, day), "SAB" if day in (14, 28) else "OPESAB", day in (14, 28), False)
        for day in days
    )
    assert zancudi[(who, date(2026, 11, 14))] == SaturdaySwap(True, date(2026, 11, 7))
    assert zancudi[(who, date(2026, 11, 28))] == SaturdaySwap(True, date(2026, 11, 21))


def test_review_keeps_blocking_status_and_ignores_days_without_swap():
    quality = OperaiOperationalQuality(
        status="blocking", formula_code="OPESAB", expected_minutes=0, worked_minutes=None,
        missing_minutes=0, mpe_minutes=0, notes=(),
    )
    assert review_saturday_swap(quality, None) is quality
    policy = type("Policy", (), {"saturday_swap": SaturdaySwap(True, date(2026, 11, 21))})()
    assert review_saturday_swap(quality, policy).status == "blocking"
