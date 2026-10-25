"""Characterization of the White Company reports GIS layer counts and payload."""

from __future__ import annotations

import uuid
from collections.abc import Generator
from datetime import datetime
from decimal import Decimal

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base
from app.models.application_user import ApplicationUser, ApplicationUserRole
from app.modules.catasto.services.gis_service import get_whitecompany_reports_layer
from app.modules.operazioni.models.reports import (
    FieldReport,
    FieldReportCategory,
    FieldReportSeverity,
)

engine = create_engine(
    "sqlite://",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)

CASE_ID = uuid.uuid4()
REPORTS = [
    ("REP-R-1", Decimal("39.9"), Decimal("8.6"), CASE_ID, datetime(2026, 7, 12, 8, 0)),
    ("REP-R-2", Decimal("39.8"), Decimal("8.5"), None, datetime(2026, 7, 11, 8, 0)),
    ("REP-R-3", Decimal("95.0"), Decimal("8.5"), None, datetime(2026, 7, 13, 8, 0)),
    ("REP-R-4", Decimal("39.7"), Decimal("-181.0"), None, datetime(2026, 7, 14, 8, 0)),
    ("REP-R-5", None, Decimal("8.4"), None, datetime(2026, 7, 15, 8, 0)),
    ("REP-R-6", Decimal("-90"), Decimal("180"), None, datetime(2026, 7, 10, 8, 0)),
]


@pytest.fixture(autouse=True)
def setup_database() -> Generator[None, None, None]:
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield
    Base.metadata.drop_all(bind=engine)


def _seed_reports() -> None:
    db = TestingSessionLocal()
    try:
        user = ApplicationUser(
            username="catasto-gis-wc-range",
            email="catasto-gis-wc-range@example.local",
            password_hash="hash",
            role=ApplicationUserRole.ADMIN.value,
            is_active=True,
            module_catasto=True,
        )
        category = FieldReportCategory(code="guasto", name="Guasto", is_active=True)
        severity = FieldReportSeverity(code="normal", name="Normale", rank_order=10, is_active=True)
        db.add_all([user, category, severity])
        db.flush()
        db.add_all(
            [
                FieldReport(
                    id=uuid.uuid4(),
                    report_number=number,
                    reporter_user_id=user.id,
                    category_id=category.id,
                    severity_id=severity.id,
                    title=number,
                    reporter_name="Anna Bianchi",
                    latitude=lat,
                    longitude=lon,
                    internal_case_id=internal_case_id,
                    source_system="white",
                    status="open",
                    created_at=created_at,
                )
                for number, lat, lon, internal_case_id, created_at in REPORTS
            ]
        )
        db.commit()
    finally:
        db.close()


@pytest.mark.parametrize(
    ("limit", "expected_numbers", "expected_truncated"),
    [
        (1, ["REP-R-1"], True),
        (3, ["REP-R-1", "REP-R-2", "REP-R-6"], False),
        (10, ["REP-R-1", "REP-R-2", "REP-R-6"], False),
    ],
)
def test_whitecompany_layer_counts_only_valid_coordinates(
    limit: int, expected_numbers: list[str], expected_truncated: bool
) -> None:
    _seed_reports()
    db = TestingSessionLocal()
    try:
        result = get_whitecompany_reports_layer(db, limit=limit)
    finally:
        db.close()

    assert result.stats.total == 6
    assert result.stats.mapped == 3
    assert result.stats.unmapped == 3
    assert result.stats.truncated is expected_truncated
    assert result.tipologie == ["Guasto"]
    assert result.operatori == ["Anna Bianchi"]
    features = result.geojson["features"]
    assert [feature["properties"]["report_number"] for feature in features] == expected_numbers


def test_whitecompany_layer_feature_payload_for_mapped_reports() -> None:
    _seed_reports()
    db = TestingSessionLocal()
    try:
        result = get_whitecompany_reports_layer(db, limit=10)
    finally:
        db.close()

    first, second, edge = result.geojson["features"]
    assert first["geometry"] == {"type": "Point", "coordinates": [8.6, 39.9]}
    assert first["properties"]["case_id"] == str(CASE_ID)
    assert first["properties"]["created_at"] == "2026-07-12T08:00:00"
    assert first["properties"]["source_system"] == "white"
    assert second["properties"]["case_id"] is None
    assert edge["geometry"] == {"type": "Point", "coordinates": [180.0, -90.0]}
