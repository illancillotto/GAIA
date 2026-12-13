"""Characterization of ``list_activities`` totals and pagination bounds (R916)."""

import uuid
from collections.abc import Generator
from datetime import datetime
from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

import app.main  # noqa: F401 - registers every ORM model for create_all
from app.api.deps import require_active_user
from app.core.database import Base, get_db
from app.models.catasto_phase1 import CatMeterReading
from app.modules.operazioni.models.activities import ActivityCatalog, OperatorActivity
from app.modules.operazioni.routes import activities as routes

USER = SimpleNamespace(id=7)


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


def _seed(db: Session, count: int) -> None:
    catalog = ActivityCatalog(code="A", name="Irrigazione", category="cat")
    db.add(catalog)
    db.flush()
    for index in range(count):
        activity = OperatorActivity(
            activity_catalog_id=catalog.id,
            operator_user_id=1,
            status="submitted",
            started_at=datetime(2026, 4, 1 + index, 9, 0, 0),
            text_note=f"nota-{index + 1}",
        )
        db.add(activity)
    db.commit()


def _list_activities(db: Session, **kw) -> dict:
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


@pytest.mark.parametrize(
    ("seeded", "filters", "expected"),
    [
        (0, {}, (0, 0, [])),
        (3, {"search": "nessuna-corrispondenza"}, (0, 0, [])),
        (3, {"operator_user_id": 99}, (0, 0, [])),
        (3, {"team_id": uuid.uuid4()}, (0, 0, [])),
        (3, {"status_filter": "draft"}, (0, 0, [])),
        (3, {"mobile_meter_only": True}, (0, 0, [])),
        (3, {}, (3, 1, ["nota-3", "nota-2", "nota-1"])),
        (3, {"page_size": 1}, (3, 3, ["nota-3"])),
        (3, {"page": 3, "page_size": 1}, (3, 3, ["nota-1"])),
        (3, {"page": 4, "page_size": 1}, (3, 3, [])),
        (5, {"page": 2, "page_size": 2}, (5, 3, ["nota-3", "nota-2"])),
        (3, {"page_size": 100}, (3, 1, ["nota-3", "nota-2", "nota-1"])),
        (3, {"date_from": "2026-04-02T00:00:00", "page_size": 1}, (2, 2, ["nota-3"])),
        (3, {"search": "nota-2"}, (1, 1, ["nota-2"])),
    ],
)
def test_list_activities_total_and_total_pages(
    db: Session, seeded: int, filters: dict, expected: tuple[int, int, list[str]]
) -> None:
    _seed(db, seeded)

    payload = _list_activities(db, **filters)

    total, total_pages, notes = expected
    assert type(payload["total"]) is int
    assert type(payload["total_pages"]) is int
    assert payload["total"] == total
    assert payload["total_pages"] == total_pages
    assert [item["text_note"] for item in payload["items"]] == notes
    assert payload["page"] == filters.get("page", 1)
    assert payload["page_size"] == filters.get("page_size", 25)


def test_list_activities_mobile_meter_only_counts_linked_activity(db: Session) -> None:
    _seed(db, 2)
    linked = db.query(OperatorActivity).filter_by(text_note="nota-1").one()
    db.add(
        CatMeterReading(
            anno=2026,
            punto_consegna="PC1",
            mobile_session_id=str(linked.id),
            source="mobile",
            record_kind="meter_reading",
        )
    )
    db.commit()

    payload = _list_activities(db, mobile_meter_only=True, page_size=1)

    assert payload["total"] == 1
    assert payload["total_pages"] == 1
    assert [item["text_note"] for item in payload["items"]] == ["nota-1"]


@pytest.fixture
def client(db: Session) -> Generator[TestClient, None, None]:
    api = FastAPI()
    api.include_router(routes.router)
    api.dependency_overrides[require_active_user] = lambda: USER
    api.dependency_overrides[get_db] = lambda: db
    with TestClient(api) as test_client:
        yield test_client


@pytest.mark.parametrize(
    ("query", "status_code", "total_pages"),
    [
        ("page_size=0", 422, None),
        ("page_size=-1", 422, None),
        ("page_size=101", 422, None),
        ("page=0", 422, None),
        ("page=-1", 422, None),
        ("page_size=abc", 422, None),
        ("page_size=1", 200, 2),
        ("page_size=100", 200, 1),
        ("page=2&page_size=1", 200, 2),
        ("", 200, 1),
    ],
)
def test_list_activities_http_rejects_out_of_range_pagination(
    db: Session, client: TestClient, query: str, status_code: int, total_pages: int | None
) -> None:
    _seed(db, 2)

    response = client.get(f"/activities?{query}")

    assert response.status_code == status_code
    if status_code == 200:
        body = response.json()
        assert body["total"] == 2
        assert body["total_pages"] == total_pages
