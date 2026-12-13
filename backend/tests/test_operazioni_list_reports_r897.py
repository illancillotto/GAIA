"""Characterization of ``list_reports`` totals and pagination bounds (R897)."""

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
from app.modules.operazioni.models.reports import (
    FieldReport,
    FieldReportCategory,
    FieldReportSeverity,
)
from app.modules.operazioni.routes import reports as routes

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
    category = FieldReportCategory(code="CAT", name="Categoria", sort_order=1)
    severity = FieldReportSeverity(code="SEV", name="Alta", rank_order=1, color_hex="#f00")
    db.add_all([category, severity])
    db.flush()
    for index in range(count):
        db.add(
            FieldReport(
                report_number=f"R-{index + 1}",
                reporter_user_id=1,
                title=f"Titolo {index + 1}",
                category_id=category.id,
                severity_id=severity.id,
                created_at=datetime(2026, 4, 1 + index, 9, 0, 0),
            )
        )
    db.commit()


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


@pytest.mark.parametrize(
    ("seeded", "filters", "expected"),
    [
        (0, {}, (0, 0, [])),
        (3, {"search": "nessuna-corrispondenza"}, (0, 0, [])),
        (3, {"reporter_user_id": 99}, (0, 0, [])),
        (3, {"team_id": uuid.uuid4()}, (0, 0, [])),
        (3, {}, (3, 1, ["R-3", "R-2", "R-1"])),
        (3, {"page_size": 1}, (3, 3, ["R-3"])),
        (3, {"page": 3, "page_size": 1}, (3, 3, ["R-1"])),
        (3, {"page": 4, "page_size": 1}, (3, 3, [])),
        (5, {"page": 2, "page_size": 2}, (5, 3, ["R-3", "R-2"])),
        (3, {"page_size": 100}, (3, 1, ["R-3", "R-2", "R-1"])),
        (3, {"has_case": False, "page_size": 2}, (3, 2, ["R-3", "R-2"])),
        (3, {"has_case": True}, (0, 0, [])),
    ],
)
def test_list_reports_total_and_total_pages(
    db: Session, seeded: int, filters: dict, expected: tuple[int, int, list[str]]
) -> None:
    _seed(db, seeded)

    payload = _list_reports(db, **filters)

    total, total_pages, numbers = expected
    assert type(payload["total"]) is int
    assert type(payload["total_pages"]) is int
    assert payload["total"] == total
    assert payload["total_pages"] == total_pages
    assert [item["report_number"] for item in payload["items"]] == numbers
    assert payload["page"] == filters.get("page", 1)
    assert payload["page_size"] == filters.get("page_size", 25)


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
        ("page_size=1", 200, 2),
        ("page_size=100", 200, 1),
        ("", 200, 1),
    ],
)
def test_list_reports_http_rejects_out_of_range_pagination(
    db: Session, client: TestClient, query: str, status_code: int, total_pages: int | None
) -> None:
    _seed(db, 2)

    response = client.get(f"/reports?{query}")

    assert response.status_code == status_code
    if status_code == 200:
        body = response.json()
        assert body["total"] == 2
        assert body["total_pages"] == total_pages
