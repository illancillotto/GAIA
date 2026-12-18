"""People who leave without a new employment stop on their last day everywhere."""

import sqlite3
from datetime import date, time
from pathlib import Path

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from alembic.util import load_python_file
from sqlalchemy import create_engine, inspect
from test_presenze_api import (  # noqa: F401 - shared isolated database fixture
    TestingSessionLocal,
    _create_user,
    setup_database,
)

from app.modules.presenze.ended_employment_models import PresenzeEndedEmployment
from app.modules.presenze.models import (
    PresenzeCollaborator,
    PresenzeCredential,
    PresenzeDailyPunch,
    PresenzeDailyRecord,
    PresenzeEventSummary,
)
from app.modules.presenze.previous_employment_models import PresenzePreviousEmployment
from app.modules.presenze.services import auto_sync
from app.modules.presenze.services import ended_employments as service
from app.modules.presenze.services import inaz_hr_month as hr
from app.modules.presenze.services.event_summary_export import load_export_records
from app.modules.presenze.services.gate_collaborator_refresh import _scoped_snapshots
from app.modules.presenze.services.gate_employment_records import build_employment_record_items
from app.modules.presenze.services.punch_reminder_job import load_reminder_inputs

TODAY = date(2026, 12, 18)
LAST_DAY = date(2026, 11, 30)


def _row(code, end, company="53"):
    return {"rapporto": "1", "azienda": company, "matricola": code, "fine_rapporto": end}


@pytest.fixture
def people(monkeypatch):
    monkeypatch.setattr(service, "SessionLocal", TestingSessionLocal)
    retired_user = _create_user("retired", role="viewer")
    with TestingSessionLocal() as db:
        retired = PresenzeCollaborator(
            employee_code="1774",
            company_code="53",
            name="ROSSI ADA",
            application_user_id=retired_user.id,
            contract_kind="operaio",
        )
        working = PresenzeCollaborator(employee_code="1800", company_code="53", name="VERDI UGO")
        db.add_all([retired, working])
        db.flush()
        for person in (retired, working):
            for day in (LAST_DAY, date(2026, 12, 1)):
                record = PresenzeDailyRecord(
                    collaborator_id=person.id,
                    application_user_id=person.application_user_id,
                    work_date=day,
                    reperibilita_unit="none",
                    validation_status="pending",
                )
                db.add(record)
                db.flush()
                db.add(
                    PresenzeDailyPunch(daily_record_id=record.id, sequence=1, entry_time=time(7))
                )
            for month in (11, 12):
                db.add(
                    PresenzeEventSummary(
                        collaborator_id=person.id,
                        period_start=date(2026, month, 1),
                        period_end=date(2026, month, 30),
                        description="Ferie",
                    )
                )
        db.commit()
        return retired.id, working.id


def _ends():
    with TestingSessionLocal() as db:
        return {row.collaborator_id: row.ended_on for row in db.query(PresenzeEndedEmployment)}


def _gate_days(db, month):
    start = date.fromisoformat(month + "-01")
    records = [
        row
        for row in db.query(PresenzeDailyRecord).order_by(PresenzeDailyRecord.work_date)
        if (row.work_date.year, row.work_date.month) == (start.year, start.month)
    ]
    items, _ = build_employment_record_items(db, month=month, records=records)
    return {item["employee_code"]: item.get("employment_ended_on") for item in items}


def test_retired_without_new_employment_stops_everywhere_after_the_last_day(people):
    retired, _working = people
    with TestingSessionLocal() as db:
        assert set(_gate_days(db, "2026-12")) == {"1774", "1800"}
    service.store_ended_employments([_row("1774", "30/11/2026"), _row("1800", "")], TODAY)
    with TestingSessionLocal() as db:
        # GATE: the last month stays, marked as ended; nothing is sent afterwards.
        assert _gate_days(db, "2026-11") == {"1774": "2026-11-30", "1800": None}
        assert _gate_days(db, "2026-12") == {"1800": None}
        person = db.get(PresenzeCollaborator, retired)
        for month, days in (("2026-11", 1), ("2026-12", 0)):
            snapshot, anomalies = _scoped_snapshots(db, person, month)
            assert len(snapshot["giornaliere"]) == days
            assert len(anomalies["anomalie"]) <= days
        # INAZ reader: the closing month can still be corrected, the next is not read.
        codes = ["1774", "1800"]
        assert service.still_employed_codes(db, codes, on=date(2026, 11, 1)) == codes
        assert service.still_employed_codes(db, codes, on=date(2026, 12, 1)) == ["1800"]
        reminders = load_reminder_inputs(db, LAST_DAY, TODAY)
        assert sorted((item.collaborator_name, item.work_date) for item in reminders) == [
            ("ROSSI ADA", LAST_DAY),
            ("VERDI UGO", LAST_DAY),
            ("VERDI UGO", date(2026, 12, 1)),
        ]
        exported = load_export_records(db, active_only=True)
        assert [(c.employee_code, s.period_start.month) for c, s in exported] == [
            ("1774", 11),
            ("1800", 11),
            ("1800", 12),
        ]
        assert len(load_export_records(db)) == 4


def test_end_is_updated_removed_on_renewal_and_kept_when_not_listed(people, capsys):
    retired, working = people
    service.store_ended_employments([_row("1774", "30/11/2026")], TODAY)
    service.store_ended_employments([_row("1774", "20261115"), _row("404", "")], TODAY)
    assert _ends() == {retired: date(2026, 11, 15)}
    # Employments ended long ago leave the query: the stored end stays.
    service.store_ended_employments([], TODAY)
    assert _ends() == {retired: date(2026, 11, 15)}
    # The last day is still a working day; a future end is an ordinary fixed term.
    service.store_ended_employments(
        [_row("1774", "18/12/2026"), _row("1800", "31/12/2026"), _row("1800", "", "999")], TODAY
    )
    assert _ends() == {}
    service.store_ended_employments([_row("1800", "17/12/2026")], TODAY)
    assert _ends() == {working: date(2026, 12, 17)}
    assert "cessati nuovi 1 riaperti 0" in capsys.readouterr().out


def test_same_code_with_more_employments_follows_the_latest():
    assert service.last_days(
        [
            _row("1", "31/10/2026"),
            _row("1", ""),
            _row("1", "15/11/2026"),
            _row("2", "15/11/2026"),
            _row("2", "31/10/2026"),
        ]
    ) == {("53", "1"): None, ("53", "2"): date(2026, 11, 15)}
    with pytest.raises(ValueError, match="fine rapporto"):
        service.last_days([_row("1", "ieri")])


def test_end_confirmed_for_two_codes_wins_over_the_roster(people):
    retired, working = people
    with TestingSessionLocal() as db:
        user_id = db.get(PresenzeCollaborator, retired).application_user_id
        db.add(
            PresenzePreviousEmployment(
                collaborator_id=retired,
                successor_collaborator_id=working,
                application_user_id=user_id,
                ended_on=LAST_DAY,
                successor_started_on=date(2026, 12, 1),
                reason="Confermato da HR",
                changed_by_user_id=user_id,
            )
        )
        db.add(PresenzeEndedEmployment(collaborator_id=retired, ended_on=date(2026, 12, 5)))
        db.commit()
        assert _gate_days(db, "2026-11")["1774"] == "2026-11-30"
        assert "1774" not in _gate_days(db, "2026-12")


def test_query_reads_open_and_recent_ends():
    with sqlite3.connect(":memory:") as db:
        db.executescript("""
            ATTACH ':memory:' AS UserhrCBO;
            CREATE TABLE UserhrCBO.rapp_lavoro_ris(
              kint, codice_azienda, codice_dipendente, dini, dend);
            INSERT INTO UserhrCBO.rapp_lavoro_ris VALUES
              (1,'53','1','20200101',NULL), (2,'53','2','20200101','20261130'),
              (3,'53','3','20200101','20251216'), (4,'53','4','20261219',NULL);
        """)
        sql = (hr.SQL / "fine_rapporto.sql").read_text()
        bounds = service.employment_bounds(TODAY)
        cursor = db.execute(sql.format(**bounds, ultimo=0).replace("TOP 100 ", ""))
        assert [c[0] for c in cursor.description] == hr.ROSTER["fine_rapporto"].split()
        assert [row[2] for row in cursor] == ["1", "2"]
    assert isinstance(service.rome_today(), date)


def test_migration_creates_and_drops_the_table_once():
    migration = load_python_file(
        str(Path(__file__).parents[1] / "alembic/versions"),
        "20261218_0900_presenze_ended_employments.py",
    )
    engine = create_engine("sqlite://")
    with engine.begin() as conn:
        with Operations.context(MigrationContext.configure(conn)):
            for step, present in (
                (migration.upgrade, True),
                (migration.upgrade, True),
                (migration.downgrade, False),
                (migration.downgrade, False),
            ):
                step()
                assert ("presenze_ended_employments" in inspect(conn).get_table_names()) is present


def test_automatic_sync_does_not_queue_the_retired_person(people, monkeypatch):
    service.store_ended_employments([_row("1774", "30/11/2026")], TODAY)
    monkeypatch.setattr(auto_sync.settings, "presenze_auto_sync_parallel_enabled", True)
    monkeypatch.setattr(
        auto_sync,
        "_resolve_auto_sync_period",
        lambda _now: (
            date(2026, 12, 1),
            date(2026, 12, 31),
            ["2026-12"],
            "current_month_only",
        ),
    )
    with TestingSessionLocal() as db:
        owner = _create_user("sync-owner")
        credential = PresenzeCredential(
            application_user_id=owner.id,
            label="Test",
            username="test",
            password_encrypted="encrypted",
            active=True,
        )
        db.add(credential)
        db.flush()
        config = auto_sync.get_auto_sync_config(db)
        config.job_enabled, config.credential_id = True, credential.id
        config.updated_by_user_id = owner.id
        db.commit()
        job = auto_sync.trigger_auto_sync_job(db)
        assert job.params_json["employee_codes"] == ["1800"]
