"""Avventizi paid by the hour: past three hours missing minutes become a notice, same as GATE."""

from datetime import date, time
from types import SimpleNamespace

from test_presenze_api import (  # noqa: F401
    TestingSessionLocal,
    _create_user,
    _login,
    client,
    setup_database,
)
from test_presenze_meal_vouchers import _record

from app.modules.presenze.employment_models import PresenzeEmploymentPeriod
from app.modules.presenze.models import PresenzeDailyPunch, PresenzeDailyRecord
from app.modules.presenze.services import avventizio_hours_notice as hours_notice
from app.modules.presenze.services import dashboard_projection
from app.modules.presenze.services.avventizio_hours_notice import (
    avventizio_hours_notice,
    hourly_leave_cause,
    record_hours_notice,
)

OREM = {"anomaliagiornata": "OREM - Ore mancanti"}
LABEL = "Personale avventizio · ore lavorate 4:37 su 6:30"


def punch(start, end):
    return SimpleNamespace(entry_time=start, exit_time=end)


def permit(**overrides):
    row = {"KEvento": "PERMBO - Banca ore", "Stato": "ACC", "Dalle": "11:30", "Alle": "13:30"}
    return row | overrides


def day(**overrides):
    fields = dict(
        employment_relationship="avventizio",
        special_day=False,
        detail_requests=[],
        request_type=None,
        request_description=None,
        request_status=None,
        request_authorized_by=None,
        resolved_absence_cause=None,
        justified_minutes=0,
        detail_anomalies=[OREM],
        detail_error=None,
        detail_status="Giornata anomala",
        stato=None,
        operational_status="blocking",
        operational_expected_minutes=390,
        operational_worked_minutes=272,
        operational_missing_minutes=3,
        punches=[punch(time(6, 50), time(11, 27))],
    )
    return SimpleNamespace(**(fields | overrides))


def test_carboni_day_with_approved_bank_hours_permit_gets_label_and_inaz_notice():
    leave = day(
        detail_requests=[permit()],
        request_description="PERMBO - Banca ore",
        request_status="RIC",
        request_authorized_by="Responsabile",
        resolved_absence_cause="permesso",
    )
    assert avventizio_hours_notice(leave) == (LABEL, True)
    assert avventizio_hours_notice(day()) == (LABEL, True)


def test_inaz_regular_day_gets_only_the_label():
    regular = day(detail_anomalies=[], detail_status="Giornata regolare")
    assert avventizio_hours_notice(regular) == (LABEL, False)
    regular_ok = day(detail_anomalies=[], detail_status=None, stato="ok", operational_status="ok")
    assert avventizio_hours_notice(regular_ok) == (None, False)


def test_ok_status_with_only_orem_is_accepted():
    assert avventizio_hours_notice(day(operational_status="ok", operational_missing_minutes=0)) == (
        LABEL,
        True,
    )


def test_other_people_and_other_evidence_stay_flagged():
    cases = [
        day(employment_relationship="fisso"),
        day(special_day=True),
        day(request_description="Cambio timbratura"),
        day(request_status="RIC"),
        day(resolved_absence_cause="malattia"),
        day(justified_minutes=30),
        day(detail_requests=[permit()], resolved_absence_cause="permesso", request_status="RIC"),
        day(
            detail_requests=[permit(Stato="RIC")],
            resolved_absence_cause="permesso",
            request_status="ACC",
        ),
        day(
            detail_requests=[permit(richiestacanc="SI")],
            resolved_absence_cause="permesso",
            request_status="ACC",
        ),
        day(
            detail_requests=[permit(KEvento="Cambio orario")],
            resolved_absence_cause="permesso",
            request_status="ACC",
        ),
        day(
            detail_requests=[permit(Alle="10:00")],
            resolved_absence_cause="permesso",
            request_status="ACC",
        ),
        day(
            detail_requests=[permit(Alle="")],
            resolved_absence_cause="permesso",
            request_status="ACC",
        ),
        day(detail_requests=[permit()], resolved_absence_cause="ferie", request_status="ACC"),
    ]
    assert all(avventizio_hours_notice(item) == (None, False) for item in cases)


def test_hourly_ferie_and_ordinary_permit_codes():
    assert hourly_leave_cause("P. ORD - Permesso") == "permesso"
    assert hourly_leave_cause("EXFEST_HH - Ex festività") == "ferie"
    assert hourly_leave_cause(None) is None
    ferie = day(
        detail_requests=[permit(KEvento="EXFEST_HH - Ex festività")],
        request_description="EXFEST_HH - Ex festività",
        request_status="ACC",
        resolved_absence_cause="ferie",
    )
    assert avventizio_hours_notice(ferie) == (LABEL, True)


def test_other_inaz_diagnostics_or_errors_stay_flagged():
    cases = [
        day(detail_anomalies=[{"anomaliagiornata": "TMBE - Timbratura mancante"}]),
        day(detail_error="parse"),
        day(detail_anomalies=[], detail_status="Giornata anomala"),
        day(detail_anomalies=[], detail_status=None, operational_status="blocking"),
    ]
    assert all(avventizio_hours_notice(item) == (None, False) for item in cases)


def test_punches_must_be_complete_and_time_recognized():
    cases = [
        day(punches=[]),
        day(punches=[punch(time(6, 50), None)]),
        day(punches=[punch(time(11, 0), time(6, 50))]),
        day(punches=[punch(time(8), time(11))]),
        day(operational_expected_minutes=None),
        day(operational_expected_minutes=0),
        day(operational_worked_minutes=180),
        day(operational_worked_minutes=None),
        day(operational_worked_minutes=200),
        day(operational_missing_minutes=0),
        day(operational_status="in_analysis"),
    ]
    assert all(avventizio_hours_notice(item) == (None, False) for item in cases)
    split = day(punches=[punch(time(6, 50), time(9)), punch(time(9, 30), time(11, 57))])
    assert avventizio_hours_notice(split) == (LABEL, True)


def _avventizio_record(user):
    rid, cid = _record(user.id)
    with TestingSessionLocal() as db:
        record = db.get(PresenzeDailyRecord, rid)
        record.work_date = date(2026, 11, 7)
        record.ordinary_minutes = 272
        record.raw_payload_json = {"detail_anomalies": [OREM], "detail_status": "Giornata anomala"}
        db.query(PresenzeDailyPunch).filter_by(daily_record_id=rid).delete()
        db.add(
            PresenzeDailyPunch(
                daily_record_id=rid, sequence=1, entry_time=time(6, 50), exit_time=time(11, 27)
            )
        )
        db.add(
            PresenzeEmploymentPeriod(
                collaborator_id=cid,
                valid_from=date(2026, 1, 1),
                valid_to=date(2026, 12, 31),
                employment_relationship="avventizio",
                source_document_sha256="d" * 64,
                source_note="Synthetic HR attestation",
                actor_user_id=user.id,
            )
        )
        db.commit()
    return rid


def test_record_notice_and_dashboard_review_case():
    user = _create_user("avventizio-hours-admin")
    rid = _avventizio_record(user)
    with TestingSessionLocal() as db:
        record = db.get(PresenzeDailyRecord, rid)
        quality = SimpleNamespace(
            status="blocking", expected_minutes=390, worked_minutes=272, missing_minutes=3
        )
        detail = {"anomalies": [OREM], "status": "Giornata anomala"}
        assert record_hours_notice(record, quality, None, detail) == (LABEL, True)
        assert record_hours_notice(record, quality, SimpleNamespace(special_day=True), detail) == (
            None,
            False,
        )
        db.query(PresenzeEmploymentPeriod).delete()
        db.flush()
        db.info.pop("presenze_employment_periods", None)
        assert record_hours_notice(record, quality, None, detail) == (None, False)
        db.rollback()


def test_api_response_carries_label_and_dashboard_skips_accepted_day(monkeypatch):
    user = _create_user("avventizio-hours-api")
    rid = _avventizio_record(user)
    response = client.get(
        f"/presenze/giornaliere/{rid}", headers={"Authorization": "Bearer " + _login(user.username)}
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["operational_status"] == "blocking"
    assert body["avventizio_hours_label"] == "Personale avventizio · ore lavorate 4:37 su 7:00"
    assert body["avventizio_inaz_anomaly"] is True

    def review(notice):
        monkeypatch.setattr(hours_notice, "record_hours_notice", lambda *args: notice)
        with TestingSessionLocal() as db:
            return dashboard_projection.build_dashboard_review_cases(
                db,
                period_start=date(2026, 11, 7),
                period_end=date(2026, 11, 7),
                record_filter=PresenzeDailyRecord.id == rid,
            )

    accepted, flagged = review((LABEL, True)), review((None, False))
    assert accepted == []
    assert [case.record_id for case in flagged] == [rid]
