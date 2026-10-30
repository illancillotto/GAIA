"""Characterization of the activity GPS viewer payload (R1048)."""

import uuid
from collections.abc import Generator
from datetime import datetime
from decimal import Decimal
from types import SimpleNamespace

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

import app.main  # noqa: F401 - registers every ORM model for create_all
from app.core.database import Base
from app.modules.operazioni.models.activities import ActivityCatalog, OperatorActivity
from app.modules.operazioni.models.gps import GpsTrackSummary
from app.modules.operazioni.routes import activities as routes

USER = SimpleNamespace(id=7)
T0 = datetime(2026, 4, 9, 8, 0, 0)
T1 = datetime(2026, 4, 9, 8, 45, 0)
START = {"start_latitude": Decimal("39.5"), "start_longitude": Decimal("8.5")}
END = {"end_latitude": Decimal("39.75"), "end_longitude": Decimal("8.25")}
START_POINT = {"latitude": 39.5, "longitude": 8.5, "timestamp": T0.isoformat()}
END_POINT = {"latitude": 39.75, "longitude": 8.25, "timestamp": T1.isoformat()}
NO_BOUNDS = {
    "min_latitude": None,
    "max_latitude": None,
    "min_longitude": None,
    "max_longitude": None,
}
ENDPOINT_BOUNDS = {
    "min_latitude": 39.5,
    "max_latitude": 39.75,
    "min_longitude": 8.25,
    "max_longitude": 8.5,
}
RAW_TRACK = {
    "track": [
        {"lat": "2", "lng": 7, "timestamp": "t1"},
        {"latitude": 1, "longitude": 9, "timestamp": "t2"},
        {"lat": 3, "lng": 8},
    ]
}
RAW_TRACK_POINTS = [
    {"latitude": 2.0, "longitude": 7.0, "timestamp": "t1"},
    {"latitude": 1.0, "longitude": 9.0, "timestamp": "t2"},
    {"latitude": 3.0, "longitude": 8.0, "timestamp": None},
]
RAW_TRACK_BOUNDS = {
    "min_latitude": 1.0,
    "max_latitude": 3.0,
    "min_longitude": 7.0,
    "max_longitude": 9.0,
}
RAW_PAIR = [{"lat": 5, "lng": 6}, {"lat": 5, "lng": 6}, {"lat": 4, "lng": 6}]
RAW_PAIR_POINTS = [
    {"latitude": 5.0, "longitude": 6.0, "timestamp": None},
    {"latitude": 4.0, "longitude": 6.0, "timestamp": None},
]
RAW_PAIR_BOUNDS = {
    "min_latitude": 4.0,
    "max_latitude": 5.0,
    "min_longitude": 6.0,
    "max_longitude": 6.0,
}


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


@pytest.mark.parametrize(
    ("summary_kw", "points", "bounds", "mode", "uses_raw"),
    [
        ({"raw_payload_json": RAW_TRACK}, RAW_TRACK_POINTS, RAW_TRACK_BOUNDS, "track", True),
        (
            {"raw_payload_json": RAW_TRACK, "ended_at": T1, **START, **END},
            RAW_TRACK_POINTS,
            RAW_TRACK_BOUNDS,
            "track",
            True,
        ),
        (
            {"raw_payload_json": RAW_PAIR, "ended_at": T1, **START, **END},
            RAW_PAIR_POINTS,
            RAW_PAIR_BOUNDS,
            "segment",
            False,
        ),
        (
            {"raw_payload_json": {"meta": "no coordinates"}, "ended_at": T1, **START, **END},
            [START_POINT, END_POINT],
            ENDPOINT_BOUNDS,
            "segment",
            False,
        ),
        (
            {"raw_payload_json": "opaque", "ended_at": T1, **START, **END},
            [START_POINT, END_POINT],
            ENDPOINT_BOUNDS,
            "segment",
            False,
        ),
        (
            {"raw_payload_json": None, **START, **END},
            [START_POINT, {**END_POINT, "timestamp": None}],
            ENDPOINT_BOUNDS,
            "segment",
            False,
        ),
        (
            {"ended_at": T1, "start_latitude": Decimal("39.5"), **END},
            [END_POINT],
            {
                "min_latitude": 39.75,
                "max_latitude": 39.75,
                "min_longitude": 8.25,
                "max_longitude": 8.25,
            },
            "segment",
            False,
        ),
        (
            {"ended_at": T1, **START, "end_longitude": Decimal("8.25")},
            [START_POINT],
            {
                "min_latitude": 39.5,
                "max_latitude": 39.5,
                "min_longitude": 8.5,
                "max_longitude": 8.5,
            },
            "segment",
            False,
        ),
        ({"raw_payload_json": [], "ended_at": T1}, [], NO_BOUNDS, "segment", False),
        ({"raw_payload_json": {"x": [1, "a"]}}, [], NO_BOUNDS, "segment", False),
    ],
)
def test_gps_viewer_payload(
    db: Session,
    summary_kw: dict,
    points: list[dict],
    bounds: dict,
    mode: str,
    uses_raw: bool,
) -> None:
    catalog = ActivityCatalog(code=f"C{uuid.uuid4().hex[:6]}", name="Name", category="cat")
    db.add(catalog)
    db.flush()
    summary = GpsTrackSummary(source_type="provider_import", started_at=T0, **summary_kw)
    db.add(summary)
    db.flush()
    activity = OperatorActivity(
        activity_catalog_id=catalog.id,
        operator_user_id=1,
        started_at=T0,
        status="submitted",
        gps_track_summary_id=summary.id,
    )
    db.add(activity)
    db.commit()

    result = routes.get_activity_gps_viewer(activity_id=activity.id, current_user=USER, db=db)

    assert list(result) == [
        "summary",
        "points",
        "bounds",
        "viewer_mode",
        "point_count",
        "uses_raw_payload",
    ]
    assert result["summary"] == routes._build_gps_summary_payload(summary)
    assert result["points"] == points
    assert list(result["bounds"]) == list(NO_BOUNDS)
    assert result["bounds"] == bounds
    assert result["viewer_mode"] == mode
    assert result["point_count"] == len(points)
    assert result["uses_raw_payload"] is uses_raw
