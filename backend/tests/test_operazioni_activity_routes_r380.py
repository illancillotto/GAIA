"""Characterization of the operazioni activity route handlers (R380 full-file coverage)."""

import uuid
from collections.abc import Generator
from datetime import date, datetime
from decimal import Decimal
from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

import app.main  # noqa: F401 - registers every ORM model for create_all
from app.core.database import Base
from app.models.catasto_phase1 import CatMeterReading
from app.modules.operazioni.models.activities import (
    ActivityApproval,
    ActivityCatalog,
    OperatorActivity,
    OperatorActivityAttachment,
    OperatorActivityEvent,
)
from app.modules.operazioni.models.attachments import Attachment
from app.modules.operazioni.models.gps import GpsTrackSummary
from app.modules.operazioni.routes import activities as routes

USER = SimpleNamespace(id=7)
T0 = datetime(2026, 4, 9, 8, 0, 0)
T1 = datetime(2026, 4, 9, 8, 45, 0)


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


def _catalog(db: Session, code: str, *, name: str | None = None, **kw) -> ActivityCatalog:
    catalog = ActivityCatalog(code=code, name=name or f"Name {code}", category="cat", **kw)
    db.add(catalog)
    db.flush()
    return catalog


def _activity(db: Session, catalog: ActivityCatalog, **kw) -> OperatorActivity:
    values = {"operator_user_id": 1, "started_at": T0, "status": "submitted", **kw}
    activity = OperatorActivity(activity_catalog_id=catalog.id, **values)
    db.add(activity)
    db.flush()
    return activity


def _reading(db: Session, session_id: str | None, **kw) -> CatMeterReading:
    values = {"source": "mobile", "record_kind": "meter_reading", **kw}
    reading = CatMeterReading(
        anno=2026, punto_consegna="PC1", mobile_session_id=session_id, **values
    )
    db.add(reading)
    db.flush()
    return reading


def _list(db: Session, **kw) -> dict:
    params = {
        "operator_user_id": None,
        "team_id": None,
        "vehicle_id": None,
        "status_filter": None,
        "catalog_id": None,
        "date_from": None,
        "date_to": None,
        "search": None,
        "mobile_meter_only": False,
        "page": 1,
        "page_size": 25,
        **kw,
    }
    return routes.list_activities(current_user=USER, db=db, **params)


def _ids(payload: dict) -> list[str]:
    return [item["id"] for item in payload["items"]]


def test_catalog_lists_only_active_entries_by_sort_order(db: Session) -> None:
    _catalog(db, "B", sort_order=2)
    first = _catalog(db, "A", sort_order=1, requires_vehicle=True)
    _catalog(db, "Z", sort_order=0, is_active=False)
    db.commit()

    items = routes.get_activity_catalog(current_user=USER, db=db)

    assert [item["code"] for item in items] == ["A", "B"]
    assert items[0] == {
        "id": str(first.id),
        "code": "A",
        "name": "Name A",
        "category": "cat",
        "requires_vehicle": True,
        "requires_note": first.requires_note,
        "sort_order": 1,
        "is_active": True,
    }


def test_list_activities_filters_paginate_and_link_meter_readings(db: Session) -> None:
    team, vehicle = uuid.uuid4(), uuid.uuid4()
    cat_a = _catalog(db, "A", name="Irrigazione", description="canale")
    cat_b = _catalog(db, "B", name="Pulizia")
    a1 = _activity(db, cat_a, started_at=datetime(2026, 1, 1), text_note="nota alfa")
    a2 = _activity(
        db,
        cat_b,
        operator_user_id=2,
        team_id=team,
        vehicle_id=vehicle,
        status="draft",
        started_at=datetime(2026, 2, 1),
        review_note="beta",
    )
    a3 = _activity(db, cat_b, started_at=datetime(2026, 3, 1))
    _reading(db, str(a1.id), matricola="OLD", lettura_finale=Decimal("1.500"))
    newest = _reading(db, str(a1.id), matricola="NEW", data_lettura=date(2026, 1, 2))
    db.commit()
    newest.updated_at = datetime(2030, 1, 1)
    db.commit()

    full = _list(db)
    assert full["total"] == 3 and full["total_pages"] == 1
    assert _ids(full) == [str(a3.id), str(a2.id), str(a1.id)]
    first_item = full["items"][2]
    assert first_item["catalog_name"] == "Irrigazione"
    assert first_item["text_note"] == "nota alfa"
    assert first_item["linked_meter_reading"]["matricola"] == "NEW"
    assert first_item["linked_meter_reading"]["data_lettura"] == "2026-01-02"
    assert first_item["linked_meter_reading"]["lettura_finale"] is None
    assert full["items"][0]["linked_meter_reading"] is None

    assert _ids(_list(db, operator_user_id=2)) == [str(a2.id)]
    assert _ids(_list(db, team_id=team)) == [str(a2.id)]
    assert _ids(_list(db, vehicle_id=vehicle)) == [str(a2.id)]
    assert _ids(_list(db, status_filter="draft")) == [str(a2.id)]
    assert _ids(_list(db, catalog_id=cat_a.id)) == [str(a1.id)]
    assert _ids(_list(db, date_from="2026-01-15")) == [str(a3.id), str(a2.id)]
    assert _ids(_list(db, date_to="2026-01-15")) == [str(a1.id)]
    assert _ids(_list(db, search="  canale ")) == [str(a1.id)]
    assert _ids(_list(db, search="beta")) == [str(a2.id)]

    paged = _list(db, page=2, page_size=2)
    assert paged["total_pages"] == 2 and paged["page"] == 2 and paged["page_size"] == 2
    assert _ids(paged) == [str(a1.id)]

    empty = _list(db, operator_user_id=99)
    assert empty == {"items": [], "total": 0, "page": 1, "page_size": 25, "total_pages": 0}


def test_list_activities_mobile_meter_only(db: Session) -> None:
    catalog = _catalog(db, "A")
    linked = _activity(db, catalog)
    _activity(db, catalog)
    _reading(db, "not-a-uuid")
    _reading(db, None)
    _reading(db, str(uuid.uuid4()), source="excel")
    db.commit()

    assert _list(db, mobile_meter_only=True)["total"] == 0

    _reading(db, str(linked.id), lettura_finale=Decimal("12.250"))
    db.commit()
    result = _list(db, mobile_meter_only=True)
    assert _ids(result) == [str(linked.id)]
    assert result["items"][0]["linked_meter_reading"]["lettura_finale"] == "12.250"


def test_start_activity_creates_activity_and_event(db: Session) -> None:
    catalog = _catalog(db, "A")
    db.commit()

    result = routes.start_activity(
        data={"activity_catalog_id": catalog.id, "operator_user_id": 3, "started_at": T0},
        current_user=USER,
        db=db,
    )

    assert result["status"] == "in_progress" and result["started_at"] == T0
    activity = db.get(OperatorActivity, uuid.UUID(result["id"]))
    assert activity.created_by_user_id == USER.id
    event = db.scalars(select(OperatorActivityEvent)).one()
    assert (event.event_type, event.event_at, event.actor_user_id) == ("started", T0, USER.id)


def test_stop_activity_paths(db: Session) -> None:
    catalog = _catalog(db, "A")
    done = _activity(db, catalog, status="draft")
    running = _activity(db, catalog, status="in_progress")
    open_ended = _activity(db, catalog, status="in_progress")
    db.commit()

    with pytest.raises(HTTPException) as missing:
        routes.stop_activity(activity_id=uuid.uuid4(), data={}, current_user=USER, db=db)
    assert (missing.value.status_code, missing.value.detail) == (404, "Activity not found")
    with pytest.raises(HTTPException) as conflict:
        routes.stop_activity(activity_id=done.id, data={}, current_user=USER, db=db)
    assert (conflict.value.status_code, conflict.value.detail) == (
        409,
        "Activity is not in progress",
    )

    submitted = routes.stop_activity(
        activity_id=running.id,
        data={"ended_at": T1, "submit_for_review": True},
        current_user=USER,
        db=db,
    )
    assert submitted == {"id": str(running.id), "status": "submitted", "ended_at": T1}
    assert running.duration_minutes_calculated == 45

    draft = routes.stop_activity(
        activity_id=open_ended.id, data={"text_note": "x"}, current_user=USER, db=db
    )
    assert draft == {"id": str(open_ended.id), "status": "draft", "ended_at": None}
    assert open_ended.duration_minutes_calculated is None
    events = db.scalars(
        select(OperatorActivityEvent).order_by(OperatorActivityEvent.event_at)
    ).all()
    assert [event.event_type for event in events] == ["stopped", "stopped"]
    assert events[0].event_at == T1


def test_get_activity_detail(db: Session) -> None:
    catalog = _catalog(db, "A", name="Dettaglio")
    bare = _activity(db, catalog)
    team, vehicle, gps, audio = (uuid.uuid4() for _ in range(4))
    rich = _activity(
        db,
        catalog,
        team_id=team,
        vehicle_id=vehicle,
        gps_track_summary_id=gps,
        audio_note_attachment_id=audio,
    )
    _reading(db, str(rich.id), matricola="M1")
    db.commit()

    with pytest.raises(HTTPException) as missing:
        routes.get_activity(activity_id=uuid.uuid4(), current_user=USER, db=db)
    assert missing.value.status_code == 404

    plain = routes.get_activity(activity_id=bare.id, current_user=USER, db=db)
    assert plain["catalog_name"] == "Dettaglio"
    assert plain["activity_catalog_id"] == str(catalog.id)
    assert [plain[k] for k in ("team_id", "vehicle_id", "gps_track_summary_id")] == [None] * 3
    assert plain["audio_note_attachment_id"] is None
    assert plain["linked_meter_reading"] is None

    detail = routes.get_activity(activity_id=rich.id, current_user=USER, db=db)
    assert detail["team_id"] == str(team) and detail["vehicle_id"] == str(vehicle)
    assert detail["gps_track_summary_id"] == str(gps)
    assert detail["audio_note_attachment_id"] == str(audio)
    assert detail["linked_meter_reading"]["matricola"] == "M1"


def test_list_activity_attachments_excludes_deleted(db: Session) -> None:
    catalog = _catalog(db, "A")
    activity = _activity(db, catalog)
    kept = Attachment(
        storage_path="/tmp/r380-kept.txt",
        original_filename="kept.txt",
        mime_type="text/plain",
        attachment_type="note",
        file_size_bytes=3,
        source_context="operator_activity",
    )
    gone = Attachment(
        storage_path="/tmp/r380-gone.txt",
        original_filename="gone.txt",
        mime_type="text/plain",
        attachment_type="note",
        file_size_bytes=4,
        source_context="operator_activity",
        is_deleted=True,
    )
    db.add_all([kept, gone])
    db.flush()
    for attachment in (kept, gone):
        db.add(
            OperatorActivityAttachment(
                operator_activity_id=activity.id, attachment_id=attachment.id
            )
        )
    db.commit()

    with pytest.raises(HTTPException) as missing:
        routes.list_activity_attachments(activity_id=uuid.uuid4(), current_user=USER, db=db)
    assert missing.value.status_code == 404

    rows = routes.list_activity_attachments(activity_id=activity.id, current_user=USER, db=db)
    assert rows == [
        {
            "id": str(kept.id),
            "original_filename": "kept.txt",
            "mime_type": "text/plain",
            "attachment_type": "note",
            "file_size_bytes": 3,
            "created_at": kept.created_at,
        }
    ]


def _summary(db: Session, **kw) -> GpsTrackSummary:
    summary = GpsTrackSummary(source_type="provider_import", **{"started_at": T0, **kw})
    db.add(summary)
    db.flush()
    return summary


@pytest.mark.parametrize("handler", ["get_activity_gps_summary", "get_activity_gps_viewer"])
def test_gps_handlers_missing_links(db: Session, handler: str) -> None:
    catalog = _catalog(db, "A")
    unlinked = _activity(db, catalog)
    dangling = _activity(db, catalog, gps_track_summary_id=uuid.uuid4())
    db.commit()
    call = getattr(routes, handler)

    with pytest.raises(HTTPException) as missing:
        call(activity_id=uuid.uuid4(), current_user=USER, db=db)
    assert (missing.value.status_code, missing.value.detail) == (404, "Activity not found")
    assert call(activity_id=unlinked.id, current_user=USER, db=db) is None
    assert call(activity_id=dangling.id, current_user=USER, db=db) is None


def test_gps_summary_payload(db: Session) -> None:
    catalog = _catalog(db, "A")
    full = _summary(
        db,
        provider_name="prov",
        provider_track_id="T1",
        started_at=T0,
        ended_at=T1,
        start_latitude=Decimal("39.5"),
        start_longitude=Decimal("8.5"),
        end_latitude=Decimal("39.75"),
        end_longitude=Decimal("8.75"),
        total_distance_km=Decimal("6.250"),
        total_duration_seconds=2700,
    )
    empty = _summary(db)
    with_full = _activity(db, catalog, gps_track_summary_id=full.id)
    with_empty = _activity(db, catalog, gps_track_summary_id=empty.id)
    db.commit()

    assert routes.get_activity_gps_summary(activity_id=with_full.id, current_user=USER, db=db) == {
        "id": str(full.id),
        "source_type": "provider_import",
        "provider_name": "prov",
        "provider_track_id": "T1",
        "started_at": T0,
        "ended_at": T1,
        "start_latitude": 39.5,
        "start_longitude": 8.5,
        "end_latitude": 39.75,
        "end_longitude": 8.75,
        "total_distance_km": 6.25,
        "total_duration_seconds": 2700,
    }
    blank = routes.get_activity_gps_summary(activity_id=with_empty.id, current_user=USER, db=db)
    assert [blank[k] for k in ("start_latitude", "end_longitude", "total_distance_km")] == [
        None
    ] * 3


def _viewer(db: Session, **summary_kw) -> dict:
    catalog = _catalog(db, f"C{uuid.uuid4().hex[:6]}")
    summary = _summary(db, **summary_kw)
    activity = _activity(db, catalog, gps_track_summary_id=summary.id)
    db.commit()
    return routes.get_activity_gps_viewer(activity_id=activity.id, current_user=USER, db=db)


def test_gps_viewer_uses_raw_track_points(db: Session) -> None:
    raw = {"points": [{"lat": 1, "lng": 5}, {"lat": 3, "lng": 4}, {"lat": 2, "lng": 6}]}
    result = _viewer(db, raw_payload_json=raw)
    assert result["point_count"] == 3
    assert result["viewer_mode"] == "track" and result["uses_raw_payload"] is True
    assert result["bounds"] == {
        "min_latitude": 1.0,
        "max_latitude": 3.0,
        "min_longitude": 4.0,
        "max_longitude": 6.0,
    }
    assert result["summary"]["source_type"] == "provider_import"


def test_gps_viewer_short_raw_track_is_a_segment(db: Session) -> None:
    result = _viewer(db, raw_payload_json=[{"lat": 1, "lng": 5}, {"lat": 3, "lng": 4}])
    assert result["viewer_mode"] == "segment" and result["uses_raw_payload"] is False
    assert result["points"] == [
        {"latitude": 1.0, "longitude": 5.0, "timestamp": None},
        {"latitude": 3.0, "longitude": 4.0, "timestamp": None},
    ]


def test_gps_viewer_falls_back_to_summary_endpoints(db: Session) -> None:
    result = _viewer(
        db,
        raw_payload_json={"no": "points"},
        started_at=T0,
        ended_at=T1,
        start_latitude=Decimal("39.5"),
        start_longitude=Decimal("8.5"),
        end_latitude=Decimal("39.75"),
        end_longitude=Decimal("8.75"),
    )
    assert result["points"] == [
        {"latitude": 39.5, "longitude": 8.5, "timestamp": T0.isoformat()},
        {"latitude": 39.75, "longitude": 8.75, "timestamp": T1.isoformat()},
    ]
    assert result["viewer_mode"] == "segment" and result["uses_raw_payload"] is False

    open_ended = _viewer(
        db,
        start_latitude=Decimal("1"),
        start_longitude=Decimal("2"),
        end_latitude=Decimal("3"),
        end_longitude=Decimal("4"),
    )
    assert [p["timestamp"] for p in open_ended["points"]] == [T0.isoformat(), None]

    partial = _viewer(db, start_latitude=Decimal("1"), end_longitude=Decimal("4"))
    assert partial["points"] == [] and partial["point_count"] == 0
    assert partial["bounds"] == {
        "min_latitude": None,
        "max_latitude": None,
        "min_longitude": None,
        "max_longitude": None,
    }
    assert partial["uses_raw_payload"] is False


@pytest.mark.parametrize(
    ("summary_kw", "expected_points"),
    [
        (
            {"start_latitude": Decimal("1"), "start_longitude": Decimal("2")},
            [{"latitude": 1.0, "longitude": 2.0, "timestamp": T0.isoformat()}],
        ),
        (
            {"ended_at": T1, "end_latitude": Decimal("3"), "end_longitude": Decimal("4")},
            [{"latitude": 3.0, "longitude": 4.0, "timestamp": T1.isoformat()}],
        ),
    ],
)
def test_gps_viewer_single_summary_endpoint(
    db: Session, summary_kw: dict, expected_points: list[dict]
) -> None:
    result = _viewer(db, raw_payload_json=[], **summary_kw)
    assert result["points"] == expected_points
    assert (result["point_count"], result["viewer_mode"], result["uses_raw_payload"]) == (
        1,
        "segment",
        False,
    )
    point = expected_points[0]
    assert result["bounds"] == {
        "min_latitude": point["latitude"],
        "max_latitude": point["latitude"],
        "min_longitude": point["longitude"],
        "max_longitude": point["longitude"],
    }


def test_gps_handlers_share_the_same_summary_payload(db: Session) -> None:
    catalog = _catalog(db, "A")
    summary = _summary(db, provider_name="prov", total_duration_seconds=60)
    activity = _activity(db, catalog, gps_track_summary_id=summary.id)
    db.commit()

    plain = routes.get_activity_gps_summary(activity_id=activity.id, current_user=USER, db=db)
    viewer = routes.get_activity_gps_viewer(activity_id=activity.id, current_user=USER, db=db)
    assert plain["id"] == str(summary.id) and plain["provider_name"] == "prov"
    assert viewer["summary"] == plain


@pytest.mark.parametrize(
    ("data", "expected_status", "decision"),
    [
        ({}, "approved", "approved"),
        ({"decision": "approved", "note": "ok"}, "approved", "approved"),
        ({"decision": "rejected", "note": "no"}, "rejected", "rejected"),
        ({"decision": "needs_integration"}, "under_review", "needs_integration"),
        ({"decision": "other"}, "submitted", "other"),
    ],
)
def test_approve_activity_decisions(
    db: Session, data: dict, expected_status: str, decision: str
) -> None:
    catalog = _catalog(db, "A")
    activity = _activity(db, catalog)
    db.commit()

    result = routes.approve_activity(activity_id=activity.id, data=data, current_user=USER, db=db)

    assert result == {"id": str(activity.id), "status": expected_status, "review_outcome": decision}
    assert activity.reviewed_by_user_id == USER.id and activity.review_note == data.get("note")
    approval = db.scalars(select(ActivityApproval)).one()
    assert (approval.decision, approval.reviewer_user_id, approval.note) == (
        decision,
        USER.id,
        data.get("note"),
    )
    event = db.scalars(select(OperatorActivityEvent)).one()
    assert event.event_type == f"approval_{decision}"
    assert event.payload_json == {"decision": decision, "note": data.get("note")}


def test_approve_activity_missing(db: Session) -> None:
    with pytest.raises(HTTPException) as missing:
        routes.approve_activity(activity_id=uuid.uuid4(), data={}, current_user=USER, db=db)
    assert (missing.value.status_code, missing.value.detail) == (404, "Activity not found")
