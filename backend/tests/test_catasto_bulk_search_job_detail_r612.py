"""Characterization of the bulk search job detail/export routes on synthetic SQLite."""

from __future__ import annotations

import asyncio
from collections.abc import Generator
from uuid import UUID, uuid4

import pytest
from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base
from app.models.application_user import ApplicationUser
from app.models.catasto import CatastoElaborazioniMassiveJob
from app.modules.catasto.routes.anagrafica import job_routes
from app.modules.catasto.routes.anagrafica.uploads import _bulk_job_detail_from_model
from app.schemas.catasto_phase1 import (
    CatAnagraficaBulkSearchResponse,
    CatAnagraficaBulkSearchRowResult,
)

INTESTATARI = "COMUNE_FOGLIO_PARTICELLA_INTESTATARI"
SUMMARY = {"total": 1, "found": 1, "notFound": 0, "multiple": 0, "invalid": 0, "error": 0}
PAYLOAD_ROWS = [{"row_index": 1, "comune": "Arborea", "foglio": "1", "particella": "2"}]
STORED_RESULT = {"row_index": 1, "esito": "FOUND", "message": "stored"}
REFRESHED_RESULT = {"row_index": 1, "esito": "NOT_FOUND", "message": "refreshed"}
PARTICELLA_ID = "11111111-1111-1111-1111-111111111111"


def _stale_live_result() -> dict[str, object]:
    return {
        "row_index": 1,
        "esito": "FOUND",
        "message": "stale",
        "match": {
            "particella_id": PARTICELLA_ID,
            "foglio": "1",
            "particella": "2",
            "utenza_latest": {"id": PARTICELLA_ID, "cco": "CCO1"},
            "cert_com": "C",
            "cert_pvc": None,
            "cert_fra": "F",
        },
    }


@pytest.fixture
def db() -> Generator[Session, None, None]:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    tables = [ApplicationUser.__table__, CatastoElaborazioniMassiveJob.__table__]
    Base.metadata.create_all(bind=engine, tables=tables)
    session = sessionmaker(bind=engine, autocommit=False, autoflush=False)()
    session.info["statements"] = []

    @event.listens_for(engine, "before_cursor_execute")
    def _record(conn, cursor, statement, parameters, context, executemany):
        session.info["statements"].append(" ".join(statement.split()))

    for username in ("owner", "other"):
        session.add(
            ApplicationUser(
                username=username,
                email=f"{username}@example.local",
                password_hash="x",
                role="admin",
                is_active=True,
            )
        )
    session.commit()
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


def _user(db: Session, username: str = "owner") -> ApplicationUser:
    return db.query(ApplicationUser).filter_by(username=username).one()


def _add_job(db: Session, **overrides: object) -> UUID:
    values: dict[str, object] = {
        "user_id": _user(db).id,
        "kind": INTESTATARI,
        "status": "completed",
        "total_rows": 1,
        "processed_rows": 1,
        "payload_json": {"include_capacitas_live": True, "rows": PAYLOAD_ROWS},
        "results_json": {"results": [STORED_RESULT]},
        "summary_json": SUMMARY,
    }
    values.update(overrides)
    job = CatastoElaborazioniMassiveJob(**values)
    db.add(job)
    db.commit()
    db.info["statements"].clear()
    return job.id


@pytest.fixture
def live_calls(monkeypatch: pytest.MonkeyPatch) -> list[dict[str, object]]:
    calls: list[dict[str, object]] = []

    async def _fake_execute(payload: object, db: object) -> CatAnagraficaBulkSearchResponse:
        calls.append(payload.model_dump(mode="json"))  # type: ignore[attr-defined]
        return CatAnagraficaBulkSearchResponse(
            results=[CatAnagraficaBulkSearchRowResult.model_validate(REFRESHED_RESULT)]
        )

    monkeypatch.setattr(job_routes, "execute_bulk_search_payload", _fake_execute)
    return calls


def _get(db: Session, job_id: UUID, username: str = "owner"):
    user = _user(db, username)
    db.info["statements"].clear()
    return asyncio.run(job_routes.get_bulk_search_job(job_id, db=db, user=user))


def _messages(detail) -> list[str]:
    return [row.message for row in detail.results]


@pytest.mark.parametrize("owner", ["missing", "other"])
def test_get_job_not_found_for_missing_or_foreign_job(
    db: Session, owner: str, live_calls: list
) -> None:
    job_id = uuid4() if owner == "missing" else _add_job(db, user_id=_user(db, "other").id)
    with pytest.raises(HTTPException) as exc:
        _get(db, job_id)
    assert (exc.value.status_code, exc.value.detail) == (404, "Job non trovato")
    assert live_calls == []


@pytest.mark.parametrize(
    "results_json",
    [[STORED_RESULT], {"other": 1}, {"results": None}, {"results": []}],
)
def test_get_job_without_stored_results_returns_empty_list(
    db: Session, results_json: object, live_calls: list
) -> None:
    job_id = _add_job(db, kind="CF_PIVA_PARTICELLE", results_json=results_json)
    detail = _get(db, job_id)
    assert detail.results == []
    assert detail.summary.total == 1
    assert live_calls == []


@pytest.mark.parametrize(
    "overrides",
    [
        {"status": "processing"},
        {"processed_rows": 0},
        {"kind": "CF_PIVA_PARTICELLE", "payload_json": {"rows": PAYLOAD_ROWS}},
        {},
    ],
    ids=["not-completed", "not-all-processed", "other-kind", "live-and-fresh"],
)
def test_get_job_returns_stored_results_without_refresh(
    db: Session, overrides: dict, live_calls: list
) -> None:
    job_id = _add_job(db, **overrides)
    detail = _get(db, job_id)
    assert _messages(detail) == ["stored"]
    assert live_calls == []
    statements = db.info["statements"]
    assert len(statements) == 1  # job lookup only, no UPDATE
    assert statements[0].startswith("SELECT catasto_elaborazioni_massive_jobs.id")
    assert statements[0].endswith(
        "WHERE catasto_elaborazioni_massive_jobs.id = ? AND catasto_elaborazioni_massive_jobs.user_id = ? LIMIT ? OFFSET ?"
    )


@pytest.mark.parametrize(
    ("payload_json", "results_json"),
    [
        ({"rows": PAYLOAD_ROWS}, {"results": [STORED_RESULT]}),
        ({"include_capacitas_live": False, "rows": PAYLOAD_ROWS}, {"results": [STORED_RESULT]}),
        (
            {"include_capacitas_live": True, "rows": PAYLOAD_ROWS},
            {"results": [_stale_live_result()]},
        ),
    ],
    ids=["live-missing", "live-false", "live-stale"],
)
def test_get_job_refreshes_and_persists_live_results(
    db: Session, payload_json: dict, results_json: dict, live_calls: list
) -> None:
    job_id = _add_job(db, payload_json=payload_json, results_json=results_json)
    detail = _get(db, job_id)
    assert _messages(detail) == ["refreshed"]
    assert detail.summary.notFound == 1 and detail.summary.found == 0
    assert live_calls == [
        {
            "kind": INTESTATARI,
            "include_capacitas_live": True,
            "rows": [
                {
                    **PAYLOAD_ROWS[0],
                    "sezione": None,
                    "sub": None,
                    "codice_fiscale": None,
                    "partita_iva": None,
                }
            ],
        }
    ]
    db.expire_all()
    job = db.get(CatastoElaborazioniMassiveJob, job_id)
    assert job.payload_json == live_calls[0]
    assert job.results_json["results"][0]["message"] == "refreshed"
    assert job.summary_json == {
        "total": 1,
        "found": 0,
        "notFound": 1,
        "multiple": 0,
        "invalid": 0,
        "error": 0,
    }


def test_get_job_validates_stored_results_before_refresh(db: Session, live_calls: list) -> None:
    job_id = _add_job(
        db, payload_json={"rows": PAYLOAD_ROWS}, results_json={"results": [{"row_index": 1}]}
    )
    with pytest.raises(ValidationError):
        _get(db, job_id)
    assert live_calls == []


def test_get_job_with_non_dict_payload_and_refresh_conditions_fails_validation(
    db: Session, live_calls: list
) -> None:
    job_id = _add_job(db, payload_json=["not", "a", "dict"])
    with pytest.raises(ValidationError):
        _get(db, job_id)
    assert live_calls == []


def test_get_job_with_non_dict_payload_outside_refresh_returns_stored(
    db: Session, live_calls: list
) -> None:
    job_id = _add_job(db, kind="CF_PIVA_PARTICELLE", payload_json=["not", "a", "dict"])
    assert _messages(_get(db, job_id)) == ["stored"]
    assert live_calls == []


@pytest.mark.parametrize(
    ("results_json", "expected"),
    [({"results": [STORED_RESULT]}, ["stored"]), ([STORED_RESULT], []), ({"results": None}, [])],
)
def test_export_passes_stored_results_to_row_builder(
    db: Session, monkeypatch: pytest.MonkeyPatch, results_json: object, expected: list[str]
) -> None:
    captured: list[object] = []
    monkeypatch.setattr(
        job_routes,
        "_build_bulk_export_rows",
        lambda kind, results: captured.append((kind, [r.message for r in results])) or [],
    )
    monkeypatch.setattr(job_routes, "_attach_sister_data", lambda db, rows: None)
    job_id = _add_job(db, kind="CF_PIVA_PARTICELLE", results_json=results_json)
    response = asyncio.run(
        job_routes.download_bulk_search_job_export(job_id, format="csv", db=db, user=_user(db))
    )
    assert response.media_type.startswith("text/csv")
    assert captured == [("CF_PIVA_PARTICELLE", expected)]


@pytest.mark.parametrize(("job_status", "code"), [("processing", 409), (None, 404)])
def test_export_rejects_missing_or_incomplete_job(
    db: Session, job_status: str | None, code: int
) -> None:
    job_id = uuid4() if job_status is None else _add_job(db, status=job_status)
    with pytest.raises(HTTPException) as exc:
        asyncio.run(
            job_routes.download_bulk_search_job_export(job_id, format="xlsx", db=db, user=_user(db))
        )
    assert exc.value.status_code == code


def test_detail_from_model_prefers_explicit_results(db: Session) -> None:
    job_id = _add_job(db, results_json=[STORED_RESULT])
    job = db.get(CatastoElaborazioniMassiveJob, job_id)
    explicit = [CatAnagraficaBulkSearchRowResult.model_validate(REFRESHED_RESULT)]
    assert _bulk_job_detail_from_model(job).results == []
    assert _messages(_bulk_job_detail_from_model(job, results=explicit)) == ["refreshed"]
    assert _messages(_bulk_job_detail_from_model(job, results=[])) == []
    job.results_json = {"results": [STORED_RESULT]}
    assert _messages(_bulk_job_detail_from_model(job)) == ["stored"]
