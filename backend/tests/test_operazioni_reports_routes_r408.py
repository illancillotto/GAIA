"""Characterization of the operazioni reports/cases route handlers (R408 full-file coverage)."""

import uuid
from collections.abc import Generator
from datetime import datetime
from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool
from starlette.routing import Match

import app.main  # noqa: F401 - registers every ORM model for create_all
from app.core.database import Base
from app.main import app as fastapi_app
from app.modules.operazioni.models.attachments import Attachment
from app.modules.operazioni.models.organizational import Team
from app.modules.operazioni.models.reports import (
    FieldReport,
    FieldReportAttachment,
    FieldReportCategory,
    FieldReportSeverity,
    InternalCase,
    InternalCaseAssignmentHistory,
    InternalCaseAttachment,
    InternalCaseEvent,
)
from app.modules.operazioni.models.vehicles import VehicleMaintenanceType
from app.modules.operazioni.routes import reports as routes
from app.modules.operazioni.routes import reports_dashboard

USER = SimpleNamespace(id=7)
T0 = datetime(2026, 4, 8, 9, 0, 0)
T1 = datetime(2026, 4, 9, 9, 0, 0)
T2 = datetime(2026, 4, 10, 9, 0, 0)


@pytest.fixture
def db() -> Generator[Session, None, None]:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(bind=engine)
    session = sessionmaker(bind=engine, autocommit=False, autoflush=False)()
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


def _lookups(db: Session) -> tuple[FieldReportCategory, FieldReportSeverity]:
    category = FieldReportCategory(code="CAT", name="Categoria", sort_order=1)
    severity = FieldReportSeverity(code="SEV", name="Alta", rank_order=1, color_hex="#f00")
    db.add_all([category, severity])
    db.flush()
    return category, severity


def _report(db: Session, number: str, lookups, **kw) -> FieldReport:
    category, severity = lookups
    values = {
        "reporter_user_id": 1,
        "title": f"Titolo {number}",
        "created_at": T0,
        **kw,
    }
    report = FieldReport(
        report_number=number, category_id=category.id, severity_id=severity.id, **values
    )
    db.add(report)
    db.flush()
    return report


def _case(db: Session, report: FieldReport, number: str, **kw) -> InternalCase:
    case = InternalCase(case_number=number, source_report_id=report.id, title=report.title, **kw)
    db.add(case)
    db.flush()
    return case


def _attachment(db: Session, name: str, *, deleted: bool = False) -> Attachment:
    attachment = Attachment(
        storage_path=f"/tmp/{name}",
        original_filename=name,
        mime_type="image/jpeg",
        attachment_type="image",
        file_size_bytes=10,
        source_context="report",
        is_deleted=deleted,
    )
    db.add(attachment)
    db.flush()
    return attachment


def _list_reports(db: Session, **kw) -> dict:
    params = {
        "reporter_user_id": None,
        "team_id": None,
        "vehicle_id": None,
        "category_id": None,
        "severity_id": None,
        "date_from": None,
        "date_to": None,
        "has_case": None,
        "search": None,
        "page": 1,
        "page_size": 25,
        **kw,
    }
    return routes.list_reports(current_user=USER, db=db, **params)


def _list_cases(db: Session, **kw) -> dict:
    params = {
        "status_filter": None,
        "assigned_to_user_id": None,
        "assigned_team_id": None,
        "severity_id": None,
        "category_id": None,
        "date_from": None,
        "date_to": None,
        "search": None,
        "page": 1,
        "page_size": 25,
        **kw,
    }
    return routes.list_cases(current_user=USER, db=db, **params)


def _numbers(payload: dict, key: str = "report_number") -> list[str]:
    return [item[key] for item in payload["items"]]


def test_dashboard_path_is_served_by_reports_dashboard_module() -> None:
    dashboard_paths = [
        route.path
        for route in fastapi_app.routes
        if getattr(route, "endpoint", None) is reports_dashboard.reports_dashboard
    ]
    assert len(dashboard_paths) == 1
    scope = {"type": "http", "method": "GET", "path": dashboard_paths[0]}
    first_full_match = next(
        route for route in fastapi_app.routes if route.matches(scope)[0] == Match.FULL
    )
    assert first_full_match.endpoint is reports_dashboard.reports_dashboard


def test_list_reports_filters_order_and_pagination(db: Session) -> None:
    lookups = _lookups(db)
    team, vehicle = uuid.uuid4(), uuid.uuid4()
    first = _report(
        db,
        "R-1",
        lookups,
        reporter_user_id=3,
        team_id=team,
        vehicle_id=vehicle,
        created_at=T0,
        area_code="Distr_24",
    )
    second = _report(db, "R-2", lookups, created_at=T1, description="perdita canale")
    third = _report(db, "R-3", lookups, created_at=T2)
    case = _case(db, third, "C-3")
    third.internal_case_id = case.id
    db.commit()

    payload = _list_reports(db)
    assert _numbers(payload) == ["R-3", "R-2", "R-1"]
    assert payload["total"] == 3
    assert payload["total_pages"] == 1
    assert payload["items"][0] == {
        "id": str(third.id),
        "external_code": None,
        "report_number": "R-3",
        "title": "Titolo R-3",
        "description": None,
        "status": "submitted",
        "created_at": third.created_at,
        "internal_case_id": str(case.id),
    }
    assert payload["items"][1]["internal_case_id"] is None

    assert _numbers(_list_reports(db, reporter_user_id=3)) == ["R-1"]
    assert _numbers(_list_reports(db, team_id=team)) == ["R-1"]
    assert _numbers(_list_reports(db, vehicle_id=vehicle)) == ["R-1"]
    category, severity = lookups
    assert len(_list_reports(db, category_id=category.id)["items"]) == 3
    assert _numbers(_list_reports(db, severity_id=uuid.uuid4())) == []
    assert len(_list_reports(db, severity_id=severity.id)["items"]) == 3
    assert _numbers(_list_reports(db, date_from="2026-04-09T00:00:00")) == ["R-3", "R-2"]
    assert _numbers(_list_reports(db, date_to="2026-04-09T12:00:00")) == ["R-2", "R-1"]
    assert _numbers(_list_reports(db, has_case=True)) == ["R-3"]
    assert _numbers(_list_reports(db, has_case=False)) == ["R-2", "R-1"]
    assert _numbers(_list_reports(db, search="  canale ")) == ["R-2"]
    assert _numbers(_list_reports(db, search="distr_24")) == ["R-1"]

    paged = _list_reports(db, page=2, page_size=2)
    assert _numbers(paged) == ["R-1"]
    assert (paged["total"], paged["page"], paged["page_size"], paged["total_pages"]) == (
        3,
        2,
        2,
        2,
    )
    assert second.internal_case_id is None and first.internal_case_id is None


def test_create_report_links_a_new_case_with_created_event(db: Session) -> None:
    category, severity = _lookups(db)
    year = datetime.now().strftime("%Y")

    payload = routes.create_report(
        data={
            "report_number": "IGNORED",
            "title": "Perdita",
            "description": "Tubo rotto",
            "category_id": category.id,
            "severity_id": severity.id,
        },
        current_user=USER,
        db=db,
    )

    report = db.scalar(select(FieldReport))
    case = db.scalar(select(InternalCase))
    event = db.scalar(select(InternalCaseEvent))
    assert payload == {
        "report": {
            "id": str(report.id),
            "report_number": f"REP-{year}-000001",
            "status": "linked",
        },
        "case": {"id": str(case.id), "case_number": f"CAS-{year}-000001", "status": "open"},
    }
    assert (report.reporter_user_id, report.created_by_user_id) == (7, 7)
    assert report.server_received_at is not None
    assert report.internal_case_id == case.id
    assert (case.source_report_id, case.title, case.description) == (
        report.id,
        "Perdita",
        "Tubo rotto",
    )
    assert (case.category_id, case.severity_id, case.created_by_user_id) == (
        category.id,
        severity.id,
        7,
    )
    assert (event.internal_case_id, event.event_type, event.actor_user_id) == (
        case.id,
        "created",
        7,
    )
    assert event.note == "Pratica creata automaticamente dalla segnalazione"


def test_get_report_payload_and_not_found(db: Session) -> None:
    lookups = _lookups(db)
    team, vehicle, activity = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    full = _report(
        db,
        "R-1",
        lookups,
        team_id=team,
        vehicle_id=vehicle,
        operator_activity_id=activity,
        latitude=39.9,
        longitude=8.6,
        gps_accuracy_meters=4.5,
    )
    case = _case(db, full, "C-1")
    full.internal_case_id = case.id
    bare = _report(db, "R-2", lookups)
    db.commit()

    payload = routes.get_report(report_id=full.id, current_user=USER, db=db)
    category, severity = lookups
    assert payload["id"] == str(full.id)
    assert payload["report_number"] == "R-1"
    assert (payload["team_id"], payload["vehicle_id"]) == (str(team), str(vehicle))
    assert payload["operator_activity_id"] == str(activity)
    assert (payload["category_id"], payload["severity_id"]) == (
        str(category.id),
        str(severity.id),
    )
    assert (payload["latitude"], payload["longitude"]) == (39.9, 8.6)
    assert payload["gps_accuracy_meters"] == 4.5
    assert payload["internal_case_id"] == str(case.id)
    assert list(payload) == [
        "id",
        "external_code",
        "report_number",
        "title",
        "description",
        "status",
        "reporter_name",
        "area_code",
        "reporter_user_id",
        "team_id",
        "vehicle_id",
        "operator_activity_id",
        "category_id",
        "severity_id",
        "latitude",
        "longitude",
        "gps_accuracy_meters",
        "gps_source",
        "assigned_responsibles",
        "completion_time_text",
        "completion_time_minutes",
        "source_system",
        "internal_case_id",
        "created_at",
        "updated_at",
        "server_received_at",
    ]

    empty = routes.get_report(report_id=bare.id, current_user=USER, db=db)
    for key in (
        "team_id",
        "vehicle_id",
        "operator_activity_id",
        "latitude",
        "longitude",
        "gps_accuracy_meters",
        "internal_case_id",
    ):
        assert empty[key] is None

    with pytest.raises(HTTPException) as exc:
        routes.get_report(report_id=uuid.uuid4(), current_user=USER, db=db)
    assert (exc.value.status_code, exc.value.detail) == (404, "Report not found")


def test_report_and_case_attachments_skip_deleted_and_order_desc(db: Session) -> None:
    report = _report(db, "R-1", _lookups(db))
    case = _case(db, report, "C-1")
    old, new, gone = (
        _attachment(db, "old.jpg"),
        _attachment(db, "new.jpg"),
        _attachment(db, "gone.jpg", deleted=True),
    )
    db.add_all(
        [
            FieldReportAttachment(field_report_id=report.id, attachment_id=old.id, created_at=T0),
            FieldReportAttachment(field_report_id=report.id, attachment_id=new.id, created_at=T1),
            FieldReportAttachment(field_report_id=report.id, attachment_id=gone.id, created_at=T2),
            InternalCaseAttachment(internal_case_id=case.id, attachment_id=old.id, created_at=T1),
            InternalCaseAttachment(internal_case_id=case.id, attachment_id=new.id, created_at=T0),
            InternalCaseAttachment(internal_case_id=case.id, attachment_id=gone.id, created_at=T2),
        ]
    )
    db.commit()

    report_items = routes.list_report_attachments(report_id=report.id, current_user=USER, db=db)
    assert [item["original_filename"] for item in report_items] == ["new.jpg", "old.jpg"]
    assert report_items[0] == {
        "id": str(new.id),
        "original_filename": "new.jpg",
        "mime_type": "image/jpeg",
        "attachment_type": "image",
        "file_size_bytes": 10,
        "created_at": new.created_at,
    }
    case_items = routes.list_case_attachments(case_id=case.id, current_user=USER, db=db)
    assert [item["original_filename"] for item in case_items] == ["old.jpg", "new.jpg"]

    with pytest.raises(HTTPException) as exc:
        routes.list_report_attachments(report_id=uuid.uuid4(), current_user=USER, db=db)
    assert (exc.value.status_code, exc.value.detail) == (404, "Report not found")
    with pytest.raises(HTTPException) as exc:
        routes.list_case_attachments(case_id=uuid.uuid4(), current_user=USER, db=db)
    assert (exc.value.status_code, exc.value.detail) == (404, "Case not found")


def test_list_cases_filters_order_and_pagination(db: Session) -> None:
    lookups = _lookups(db)
    category, severity = lookups
    team = uuid.uuid4()
    c1 = _case(
        db,
        _report(db, "R-1", lookups),
        "C-1",
        created_at=T0,
        assigned_to_user_id=4,
        assigned_team_id=team,
        severity_id=severity.id,
        category_id=category.id,
        resolution_note="sostituita valvola",
    )
    _case(db, _report(db, "R-2", lookups), "C-2", created_at=T1, status="closed")
    _case(db, _report(db, "R-3", lookups), "C-3", created_at=T2, description="Canale")
    db.commit()

    payload = _list_cases(db)
    assert _numbers(payload, "case_number") == ["C-3", "C-2", "C-1"]
    assert payload["items"][2] == {
        "id": str(c1.id),
        "case_number": "C-1",
        "title": "Titolo R-1",
        "description": None,
        "status": "open",
        "created_at": c1.created_at,
    }
    assert _numbers(_list_cases(db, status_filter="closed"), "case_number") == ["C-2"]
    assert _numbers(_list_cases(db, assigned_to_user_id=4), "case_number") == ["C-1"]
    assert _numbers(_list_cases(db, assigned_team_id=team), "case_number") == ["C-1"]
    assert _numbers(_list_cases(db, severity_id=severity.id), "case_number") == ["C-1"]
    assert _numbers(_list_cases(db, category_id=category.id), "case_number") == ["C-1"]
    assert _numbers(_list_cases(db, date_from="2026-04-09T00:00:00"), "case_number") == [
        "C-3",
        "C-2",
    ]
    assert _numbers(_list_cases(db, date_to="2026-04-09T12:00:00"), "case_number") == [
        "C-2",
        "C-1",
    ]
    assert _numbers(_list_cases(db, search=" canale "), "case_number") == ["C-3"]
    assert _numbers(_list_cases(db, search="valvola"), "case_number") == ["C-1"]

    paged = _list_cases(db, page=2, page_size=2)
    assert _numbers(paged, "case_number") == ["C-1"]
    assert (paged["total"], paged["page"], paged["page_size"], paged["total_pages"]) == (
        3,
        2,
        2,
        2,
    )


def test_get_case_with_lookups_events_and_not_found(db: Session) -> None:
    lookups = _lookups(db)
    category, severity = lookups
    report = _report(db, "R-1", lookups, status="linked")
    team = uuid.uuid4()
    full = _case(
        db, report, "C-1", category_id=category.id, severity_id=severity.id, assigned_team_id=team
    )
    bare = _case(db, _report(db, "R-2", lookups), "C-2")
    orphan = InternalCase(case_number="C-3", source_report_id=uuid.uuid4(), title="Orfana")
    db.add(orphan)
    db.add_all(
        [
            InternalCaseEvent(internal_case_id=full.id, event_type="late", event_at=T1),
            InternalCaseEvent(internal_case_id=full.id, event_type="early", event_at=T0, note="n"),
        ]
    )
    db.commit()

    payload = routes.get_case(case_id=full.id, current_user=USER, db=db)
    assert payload["assigned_team_id"] == str(team)
    assert payload["category"] == {"id": str(category.id), "name": "Categoria", "code": "CAT"}
    assert payload["severity"] == {
        "id": str(severity.id),
        "name": "Alta",
        "code": "SEV",
        "rank_order": 1,
    }
    assert payload["source_report"] == {
        "id": str(report.id),
        "report_number": "R-1",
        "title": "Titolo R-1",
        "status": "linked",
    }
    assert payload["events"] == [
        {"event_type": "early", "event_at": T0, "note": "n"},
        {"event_type": "late", "event_at": T1, "note": None},
    ]

    empty = routes.get_case(case_id=bare.id, current_user=USER, db=db)
    assert (empty["assigned_team_id"], empty["category"], empty["severity"]) == (None, None, None)
    assert empty["events"] == []
    assert routes.get_case(case_id=orphan.id, current_user=USER, db=db)["source_report"] is None

    with pytest.raises(HTTPException) as exc:
        routes.get_case(case_id=uuid.uuid4(), current_user=USER, db=db)
    assert (exc.value.status_code, exc.value.detail) == (404, "Case not found")


def _events(db: Session, case: InternalCase) -> list[tuple[str, int | None, str | None]]:
    rows = db.scalars(
        select(InternalCaseEvent)
        .where(InternalCaseEvent.internal_case_id == case.id)
        .order_by(InternalCaseEvent.created_at, InternalCaseEvent.event_type)
    ).all()
    return [(row.event_type, row.actor_user_id, row.note) for row in rows]


def test_assign_case_updates_status_history_and_event(db: Session) -> None:
    lookups = _lookups(db)
    team = uuid.uuid4()
    case = _case(db, _report(db, "R-1", lookups), "C-1")
    kept = _case(db, _report(db, "R-2", lookups), "C-2", status="in_progress")
    db.commit()

    result = routes.assign_case(
        case_id=case.id,
        data={"assigned_to_user_id": 5, "assigned_team_id": team, "note": "vai"},
        current_user=USER,
        db=db,
    )
    assert result == {"id": str(case.id), "status": "assigned"}
    assert (case.assigned_to_user_id, case.assigned_team_id) == (5, team)
    history = db.scalar(select(InternalCaseAssignmentHistory))
    assert (history.assigned_to_user_id, history.assigned_team_id) == (5, team)
    assert (history.assigned_by_user_id, history.note) == (7, "vai")
    assert history.assigned_at is not None
    assert _events(db, case) == [("assigned", 7, "vai")]

    result = routes.assign_case(case_id=kept.id, data={}, current_user=USER, db=db)
    assert result == {"id": str(kept.id), "status": "in_progress"}
    assert (kept.assigned_to_user_id, kept.assigned_team_id) == (None, None)
    assert _events(db, kept) == [("assigned", 7, None)]

    with pytest.raises(HTTPException) as exc:
        routes.assign_case(case_id=uuid.uuid4(), data={}, current_user=USER, db=db)
    assert (exc.value.status_code, exc.value.detail) == (404, "Case not found")


@pytest.mark.parametrize(
    ("handler", "event_type", "moving", "staying", "timestamp"),
    [
        (
            routes.acknowledge_case,
            "acknowledged",
            {"assigned": "acknowledged"},
            "open",
            "acknowledged_at",
        ),
        (
            routes.start_case,
            "started",
            {"acknowledged": "in_progress", "assigned": "in_progress"},
            "open",
            "started_at",
        ),
        (routes.resolve_case, "resolved", {"in_progress": "resolved"}, "open", "resolved_at"),
        (
            routes.close_case,
            "closed",
            {"resolved": "closed", "in_progress": "closed"},
            "open",
            "closed_at",
        ),
    ],
)
def test_case_transitions_move_status_and_record_event(
    db: Session, handler, event_type, moving, staying, timestamp
) -> None:
    lookups = _lookups(db)
    for index, (start, expected) in enumerate([*moving.items(), (staying, staying)]):
        case = _case(db, _report(db, f"R-{index}", lookups), f"C-{index}", status=start)
        db.commit()

        result = handler(case_id=case.id, data={"note": "nota"}, current_user=USER, db=db)

        assert result == {"id": str(case.id), "status": expected}
        assert getattr(case, timestamp) is not None
        note = None if event_type == "resolved" else "nota"
        assert _events(db, case) == [(event_type, 7, note)]

    with pytest.raises(HTTPException) as exc:
        handler(case_id=uuid.uuid4(), data={}, current_user=USER, db=db)
    assert (exc.value.status_code, exc.value.detail) == (404, "Case not found")


def test_resolve_and_close_store_resolution_note(db: Session) -> None:
    lookups = _lookups(db)
    resolved = _case(db, _report(db, "R-1", lookups), "C-1", status="in_progress")
    closed = _case(db, _report(db, "R-2", lookups), "C-2", resolution_note="prima")
    kept = _case(db, _report(db, "R-3", lookups), "C-3", resolution_note="prima")
    db.commit()

    routes.resolve_case(
        case_id=resolved.id, data={"resolution_note": "fatto"}, current_user=USER, db=db
    )
    assert resolved.resolution_note == "fatto"
    assert _events(db, resolved) == [("resolved", 7, "fatto")]

    routes.close_case(
        case_id=closed.id, data={"resolution_note": "chiuso"}, current_user=USER, db=db
    )
    assert (closed.resolution_note, closed.closed_by_user_id) == ("chiuso", 7)
    routes.close_case(case_id=kept.id, data={}, current_user=USER, db=db)
    assert kept.resolution_note == "prima"


def test_reopen_case_only_from_closed_or_resolved(db: Session) -> None:
    lookups = _lookups(db)
    closed = _case(db, _report(db, "R-1", lookups), "C-1", status="closed")
    resolved = _case(db, _report(db, "R-2", lookups), "C-2", status="resolved")
    open_case = _case(db, _report(db, "R-3", lookups), "C-3")
    db.commit()

    for case in (closed, resolved):
        result = routes.reopen_case(
            case_id=case.id, data={"note": "di nuovo"}, current_user=USER, db=db
        )
        assert result == {"id": str(case.id), "status": "reopened"}
        assert _events(db, case) == [("reopened", 7, "di nuovo")]

    with pytest.raises(HTTPException) as exc:
        routes.reopen_case(case_id=open_case.id, data={}, current_user=USER, db=db)
    assert (exc.value.status_code, exc.value.detail) == (
        409,
        "Case cannot be reopened from current status",
    )
    assert open_case.status == "open"
    with pytest.raises(HTTPException) as exc:
        routes.reopen_case(case_id=uuid.uuid4(), data={}, current_user=USER, db=db)
    assert (exc.value.status_code, exc.value.detail) == (404, "Case not found")


def test_get_case_events_ordered_by_event_at(db: Session) -> None:
    case = _case(db, _report(db, "R-1", _lookups(db)), "C-1")
    db.add_all(
        [
            InternalCaseEvent(
                internal_case_id=case.id, event_type="b", event_at=T1, actor_user_id=2
            ),
            InternalCaseEvent(internal_case_id=case.id, event_type="a", event_at=T0, note="x"),
        ]
    )
    db.commit()

    assert routes.get_case_events(case_id=case.id, current_user=USER, db=db) == [
        {"event_type": "a", "event_at": T0, "actor_user_id": None, "note": "x"},
        {"event_type": "b", "event_at": T1, "actor_user_id": 2, "note": None},
    ]
    assert routes.get_case_events(case_id=uuid.uuid4(), current_user=USER, db=db) == []


def test_lookups_return_active_entries_in_order(db: Session) -> None:
    second = FieldReportCategory(code="B", name="Bi", sort_order=2, description="d")
    first = FieldReportCategory(code="A", name="Ai", sort_order=1)
    hidden_cat = FieldReportCategory(code="Z", name="Zi", sort_order=0, is_active=False)
    low = FieldReportSeverity(code="LOW", name="Bassa", rank_order=2, color_hex="#0f0")
    high = FieldReportSeverity(code="HIGH", name="Alta", rank_order=1)
    hidden_sev = FieldReportSeverity(code="OFF", name="Off", rank_order=0, is_active=False)
    maintenance = VehicleMaintenanceType(code="M1", name="Tagliando")
    hidden_maintenance = VehicleMaintenanceType(code="M0", name="Vecchio", is_active=False)
    team_b, team_a = Team(code="TB", name="Beta"), Team(code="TA", name="Alfa")
    hidden_team = Team(code="T0", name="Aaa", is_active=False)
    db.add_all(
        [
            second,
            first,
            hidden_cat,
            low,
            high,
            hidden_sev,
            maintenance,
            hidden_maintenance,
            team_b,
            team_a,
            hidden_team,
        ]
    )
    db.commit()

    assert routes.get_report_categories(current_user=USER, db=db) == [
        {"id": str(first.id), "code": "A", "name": "Ai", "description": None},
        {"id": str(second.id), "code": "B", "name": "Bi", "description": "d"},
    ]
    assert routes.get_report_severities(current_user=USER, db=db) == [
        {"id": str(high.id), "code": "HIGH", "name": "Alta", "rank_order": 1, "color_hex": None},
        {"id": str(low.id), "code": "LOW", "name": "Bassa", "rank_order": 2, "color_hex": "#0f0"},
    ]
    assert routes.get_maintenance_types(current_user=USER, db=db) == [
        {"id": str(maintenance.id), "code": "M1", "name": "Tagliando"}
    ]
    assert routes.get_teams(current_user=USER, db=db) == [
        {"id": str(team_a.id), "code": "TA", "name": "Alfa"},
        {"id": str(team_b.id), "code": "TB", "name": "Beta"},
    ]
