"""Night shifts on their start day and afternoon avventizi (user decisions of 18/12/2026)."""

from datetime import date, time
from types import SimpleNamespace

import pytest
from test_presenze_api import (  # noqa: F401 - shared isolated API database fixture
    TestingSessionLocal,
    _create_user,
    setup_database,
)

from app.modules.presenze.models import (
    PresenzeCollaborator,
    PresenzeDailyPunch,
    PresenzeDailyRecord,
)
from app.modules.presenze.services.afternoon_shift_voucher import afternoon_avventizio_shift
from app.modules.presenze.services.meal_vouchers import meal_voucher_values
from app.modules.presenze.services.overnight_shift import (
    overnight_payload_values,
    overnight_shift_punches,
    overnight_shift_values,
)

NO_EXTRA = SimpleNamespace(extra_minutes=0, ordinary_minutes=420)


def punch(entry, exit_):
    return SimpleNamespace(
        entry_time=time.fromisoformat(entry) if entry else None,
        exit_time=time.fromisoformat(exit_) if exit_ else None,
    )


def day(punches, previous=(), following=(), kind="telecontrollo", **extra):
    return SimpleNamespace(
        shift_worker_type=kind,
        shift_punches=list(punches),
        previous_day_punches=list(previous),
        next_day_punches=list(following),
        schedule_code="TELEC_3",
        work_date=date(2026, 10, 1),
        meal_voucher_manual=False,
        **extra,
    )


def spans(rows):
    return [(row.entry_time.strftime("%H:%M"), row.exit_time.strftime("%H:%M")) for row in rows]


def test_first_night_is_closed_with_the_next_morning_exit():
    """CADDEU 28/08: E 22:00, the exit is the next day's 06:00."""
    record = day([punch("22:00", None)], following=[punch(None, "06:00"), punch("22:00", None)])
    assert spans(overnight_shift_punches(record, record.shift_punches)) == [("22:00", "06:00")]
    assert overnight_shift_values(record, record.shift_punches) == {
        "shift_overnight_exit_time": "06:00",
        "shift_previous_night_exit": False,
    }
    assert meal_voucher_values(record, NO_EXTRA)["meal_voucher_sources"] == ["shift"]


def test_middle_night_leaves_last_night_exit_to_the_day_before():
    """U 06:01 E 21:55 is one 21:55-06:00 shift, not 06:01-21:55."""
    record = day(
        [punch(None, "06:01"), punch("21:55", None)],
        previous=[punch("22:00", None)],
        following=[punch(None, "05:49")],
    )
    assert spans(overnight_shift_punches(record, record.shift_punches)) == [("21:55", "05:49")]
    assert overnight_shift_values(record, record.shift_punches)["shift_previous_night_exit"] is True
    assert meal_voucher_values(record, NO_EXTRA)["meal_voucher_sources"] == ["shift"]
    record.next_day_punches = [punch(None, "04:50")]  # 6:55 worked: no voucher
    assert meal_voucher_values(record, NO_EXTRA)["meal_voucher_count"] == 0


def test_smonto_day_has_no_shift_and_no_voucher():
    record = day([punch(None, "06:00")], previous=[punch("22:00", None)])
    record.schedule_code = "SMONTO"
    assert overnight_shift_punches(record, record.shift_punches) == []
    assert meal_voucher_values(record, NO_EXTRA)["meal_voucher_count"] == 0


@pytest.mark.parametrize(
    "punches,previous,following",
    [
        ([punch("14:00", "22:00")], [punch("22:00", None)], [punch(None, "06:00")]),
        ([punch(None, "06:00"), punch("13:00", "20:00")], [punch("14:00", "22:00")], []),
        ([punch("22:00", None)], [], [punch("06:00", "13:00")]),
        ([], [], []),
    ],
)
def test_days_without_the_night_pattern_keep_their_punches(punches, previous, following):
    record = day(punches, previous, following)
    assert overnight_shift_punches(record, punches) == punches
    assert overnight_shift_values(record, punches) == {
        "shift_overnight_exit_time": None,
        "shift_previous_night_exit": False,
    }


def test_payload_values_are_read_only_for_relevant_days():
    record = day([punch("22:00", None)], following=[punch(None, "06:00")])
    assert overnight_payload_values(record, False) == {
        "shift_overnight_exit_time": None,
        "shift_previous_night_exit": False,
    }
    assert overnight_payload_values(record, True)["shift_overnight_exit_time"] == "06:00"
    assert meal_voucher_values(record, NO_EXTRA)["shift_overnight_exit_time"] == "06:00"


def avventizio(punches, code="IRRSEA", relationship="avventizio"):
    period = SimpleNamespace(
        valid_from=date(2026, 1, 1),
        valid_to=date(2026, 12, 31),
        employment_relationship=relationship,
        source_document_sha256="x",
    )
    record = day(punches, kind="none", employment_periods=[period])
    record.schedule_code = code
    return record


@pytest.mark.parametrize(
    "punches,code,relationship,afternoon,sources",
    [
        ([punch("12:50", "20:00")], "IRRSEA", "avventizio", True, ["shift"]),
        ([punch("11:56", "19:01")], "add_9", "avventizio", True, ["shift"]),
        ([punch("13:00", "19:59")], "IRRSEA", "avventizio", True, []),
        ([punch("10:59", "18:00")], "ADD_9", "avventizio", False, []),
        ([punch("13:00", "20:00")], "OPE0613", "avventizio", False, []),
        ([punch("13:00", "20:00")], "IRRSEA", "fisso", False, []),
        ([punch(None, "20:00")], "IRRSEA", "avventizio", False, []),
    ],
)
def test_afternoon_avventizio_shift(punches, code, relationship, afternoon, sources):
    record = avventizio(punches, code, relationship)
    assert afternoon_avventizio_shift(record) is afternoon
    assert meal_voucher_values(record, NO_EXTRA)["meal_voucher_sources"] == sources


def test_afternoon_avventizio_keeps_two_extra_hours_and_travel_rules():
    short = avventizio([punch("13:00", "19:00")])
    assert meal_voucher_values(short, SimpleNamespace(extra_minutes=120, ordinary_minutes=240))[
        "meal_voucher_sources"
    ] == ["automatic"]
    travel = avventizio([punch("13:00", "20:00")])
    travel.trasferta_minutes = 60
    assert meal_voucher_values(travel, NO_EXTRA)["meal_voucher_count"] == 0
    early = avventizio([punch("13:00", "20:00")])
    early.work_date = date(2026, 8, 25)
    assert meal_voucher_values(early, NO_EXTRA)["meal_voucher_count"] == 0


def test_stored_days_read_the_adjacent_punches():
    owner = _create_user("notte")
    with TestingSessionLocal() as db:
        person = PresenzeCollaborator(
            owner_user_id=owner.id,
            employee_code="1305",
            name="Persona test",
            contract_kind="operaio",
            operai_group="impianti",
        )
        db.add(person)
        db.flush()
        rows = {}
        for offset, punches in enumerate(
            [[(time(22), None)], [(None, time(6)), (time(22), None)], [(None, time(6))]]
        ):
            record = PresenzeDailyRecord(
                collaborator_id=person.id,
                owner_user_id=owner.id,
                work_date=date(2026, 8, 28 + offset),
                schedule_code="TELEC_3",
                reperibilita_unit="none",
                validation_status="pending",
            )
            db.add(record)
            db.flush()
            for sequence, (entry, exit_) in enumerate(punches, start=1):
                db.add(
                    PresenzeDailyPunch(
                        daily_record_id=record.id,
                        sequence=sequence,
                        entry_time=entry,
                        exit_time=exit_,
                    )
                )
            rows[offset] = record
        db.flush()
        middle = rows[1]
        stored = (
            db.query(PresenzeDailyPunch)
            .filter_by(daily_record_id=middle.id)
            .order_by(PresenzeDailyPunch.sequence)
            .all()
        )
        assert overnight_shift_values(middle, stored) == {
            "shift_overnight_exit_time": "06:00",
            "shift_previous_night_exit": True,
        }
        assert spans(overnight_shift_punches(middle, stored)) == [("22:00", "06:00")]
