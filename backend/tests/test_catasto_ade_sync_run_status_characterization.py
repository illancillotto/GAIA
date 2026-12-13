"""Characterization of the AdE sync run status payloads (``ade_wfs``).

``get_ade_sync_run_status`` and ``get_latest_ade_sync_run_status`` must return
the same payload for the same run, for every status/phase and counter shape,
and keep issuing the same queries. SQLite only, no WFS call.
"""

from __future__ import annotations

from collections.abc import Generator
from datetime import UTC, datetime
from typing import Any

import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.models.catasto_phase1 import CatAdeSyncRun
from app.modules.catasto.services import ade_wfs

engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)

BBOX = {"min_lon": 8.5, "min_lat": 39.8, "max_lon": 8.52, "max_lat": 39.82}
STARTED = datetime(2026, 3, 1, 8, 0, tzinfo=UTC)
COMPLETED = datetime(2026, 3, 1, 9, 30, tzinfo=UTC)

# (case id, column overrides, in-memory overrides after load, expected payload without run_id)
CASES: list[tuple[str, dict[str, Any], dict[str, Any], dict[str, Any]]] = [
    (
        "queued_no_tiles",
        {"status": "queued", "progress_phase": "queued", "tiles": 0, "tiles_completed": 0},
        {},
        {
            "status": "queued",
            "progress_phase": "queued",
            "progress_message": None,
            "tiles": 0,
            "tiles_completed": 0,
            "progress_percent": 0.0,
            "features": 0,
            "upserted": 0,
            "with_geometry": 0,
            "error": None,
            "completed_at": None,
        },
    ),
    (
        "completed_no_tiles",
        {
            "status": "completed",
            "progress_phase": "completed",
            "tiles": 0,
            "completed_at": COMPLETED,
        },
        {},
        {
            "status": "completed",
            "progress_phase": "completed",
            "progress_message": None,
            "tiles": 0,
            "tiles_completed": 0,
            "progress_percent": 100.0,
            "features": 0,
            "upserted": 0,
            "with_geometry": 0,
            "error": None,
            "completed_at": COMPLETED,
        },
    ),
    (
        "fetching_partial",
        {
            "status": "processing",
            "progress_phase": "fetching",
            "progress_message": "Tile 1/3",
            "tiles": 3,
            "tiles_completed": 1,
            "features": 12,
            "upserted": 5,
            "with_geometry": 4,
        },
        {},
        {
            "status": "processing",
            "progress_phase": "fetching",
            "progress_message": "Tile 1/3",
            "tiles": 3,
            "tiles_completed": 1,
            "progress_percent": 33.3,
            "features": 12,
            "upserted": 5,
            "with_geometry": 4,
            "error": None,
            "completed_at": None,
        },
    ),
    (
        "fetching_all_tiles_capped",
        {"status": "processing", "progress_phase": "fetching", "tiles": 2, "tiles_completed": 2},
        {},
        {
            "status": "processing",
            "progress_phase": "fetching",
            "progress_message": None,
            "tiles": 2,
            "tiles_completed": 2,
            "progress_percent": 99.0,
            "features": 0,
            "upserted": 0,
            "with_geometry": 0,
            "error": None,
            "completed_at": None,
        },
    ),
    (
        "persisting",
        {"status": "processing", "progress_phase": "persisting", "tiles": 4, "tiles_completed": 1},
        {},
        {
            "status": "processing",
            "progress_phase": "persisting",
            "progress_message": None,
            "tiles": 4,
            "tiles_completed": 1,
            "progress_percent": 99.0,
            "features": 0,
            "upserted": 0,
            "with_geometry": 0,
            "error": None,
            "completed_at": None,
        },
    ),
    (
        "completed_with_tiles",
        {
            "status": "completed",
            "progress_phase": "completed",
            "tiles": 5,
            "tiles_completed": 5,
            "features": 40,
            "upserted": 38,
            "with_geometry": 37,
            "completed_at": COMPLETED,
        },
        {},
        {
            "status": "completed",
            "progress_phase": "completed",
            "progress_message": None,
            "tiles": 5,
            "tiles_completed": 5,
            "progress_percent": 100.0,
            "features": 40,
            "upserted": 38,
            "with_geometry": 37,
            "error": None,
            "completed_at": COMPLETED,
        },
    ),
    (
        "failed_with_error",
        {
            "status": "failed",
            "progress_phase": "failed",
            "progress_message": "Interrotto",
            "tiles": 4,
            "tiles_completed": 1,
            "error": "timeout WFS",
            "completed_at": COMPLETED,
        },
        {},
        {
            "status": "failed",
            "progress_phase": "failed",
            "progress_message": "Interrotto",
            "tiles": 4,
            "tiles_completed": 1,
            "progress_percent": 25.0,
            "features": 0,
            "upserted": 0,
            "with_geometry": 0,
            "error": "timeout WFS",
            "completed_at": COMPLETED,
        },
    ),
    (
        "counters_none_in_memory",
        {"status": "processing", "progress_phase": "fetching", "tiles": 3, "tiles_completed": 2},
        {
            "tiles": None,
            "tiles_completed": None,
            "features": None,
            "upserted": None,
            "with_geometry": None,
        },
        {
            "status": "processing",
            "progress_phase": "fetching",
            "progress_message": None,
            "tiles": 0,
            "tiles_completed": 0,
            "progress_percent": 0.0,
            "features": 0,
            "upserted": 0,
            "with_geometry": 0,
            "error": None,
            "completed_at": None,
        },
    ),
    (
        "completed_none_tiles_in_memory",
        {"status": "completed", "progress_phase": "completed", "tiles": 3, "tiles_completed": 3},
        {"tiles": None, "tiles_completed": None},
        {
            "status": "completed",
            "progress_phase": "completed",
            "progress_message": None,
            "tiles": 0,
            "tiles_completed": 0,
            "progress_percent": 100.0,
            "features": 0,
            "upserted": 0,
            "with_geometry": 0,
            "error": None,
            "completed_at": None,
        },
    ),
]

EXPECTED_KEYS = [
    "run_id",
    "status",
    "progress_phase",
    "progress_message",
    "requested_bbox",
    "tiles",
    "tiles_completed",
    "progress_percent",
    "features",
    "upserted",
    "with_geometry",
    "error",
    "started_at",
    "completed_at",
]


@pytest.fixture
def db() -> Generator[Session, None, None]:
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)


@pytest.fixture
def statements() -> Generator[list[str], None, None]:
    captured: list[str] = []

    def _record(_conn: Any, _cursor: Any, statement: str, *_args: Any) -> None:
        captured.append(" ".join(statement.split()))

    event.listen(engine, "before_cursor_execute", _record)
    try:
        yield captured
    finally:
        event.remove(engine, "before_cursor_execute", _record)


def _make_run(db: Session, columns: dict[str, Any], in_memory: dict[str, Any]) -> CatAdeSyncRun:
    values: dict[str, Any] = {"request_bbox_json": dict(BBOX), "started_at": STARTED, **columns}
    run = CatAdeSyncRun(**values)
    db.add(run)
    db.commit()
    db.refresh(run)
    for name, value in in_memory.items():
        setattr(run, name, value)
    return run


def _normalize_datetimes(payload: dict[str, Any]) -> dict[str, Any]:
    # SQLite drops tzinfo on DateTime(timezone=True): compare on naive UTC values.
    return {
        key: value.replace(tzinfo=None) if isinstance(value, datetime) else value
        for key, value in payload.items()
    }


@pytest.mark.parametrize(
    ("columns", "in_memory", "expected"), [case[1:] for case in CASES], ids=[c[0] for c in CASES]
)
def test_run_status_payload_is_identical_by_id_and_latest(
    db: Session, columns: dict[str, Any], in_memory: dict[str, Any], expected: dict[str, Any]
) -> None:
    run = _make_run(db, columns, in_memory)

    by_id = ade_wfs.get_ade_sync_run_status(db, str(run.id))
    latest = ade_wfs.get_latest_ade_sync_run_status(db)

    assert list(by_id) == EXPECTED_KEYS
    assert list(latest) == EXPECTED_KEYS
    assert by_id == latest
    full_expected = {
        "run_id": str(run.id),
        "requested_bbox": BBOX,
        "started_at": STARTED,
        **expected,
    }
    assert _normalize_datetimes(by_id) == _normalize_datetimes(full_expected)
    for key in ("tiles", "tiles_completed", "features", "upserted", "with_geometry"):
        assert type(by_id[key]) is int
    assert type(by_id["progress_percent"]) is float


def test_status_queries_are_unchanged(db: Session, statements: list[str]) -> None:
    older = _make_run(db, {"status": "completed", "progress_phase": "completed"}, {})
    newer = _make_run(
        db,
        {
            "status": "processing",
            "progress_phase": "fetching",
            "started_at": datetime(2026, 4, 1, tzinfo=UTC),
        },
        {},
    )
    db.expire_all()
    statements.clear()

    latest = ade_wfs.get_latest_ade_sync_run_status(db)
    assert latest["run_id"] == str(newer.id)
    assert len(statements) == 1
    assert statements[0].startswith("SELECT cat_ade_sync_runs.id AS cat_ade_sync_runs_id,")
    assert statements[0].endswith(
        "FROM cat_ade_sync_runs ORDER BY cat_ade_sync_runs.started_at DESC, cat_ade_sync_runs.id DESC LIMIT ? OFFSET ?"
    )

    db.expire_all()
    statements.clear()
    by_id = ade_wfs.get_ade_sync_run_status(db, str(older.id))
    assert by_id["run_id"] == str(older.id)
    assert len(statements) == 1
    assert statements[0].startswith("SELECT cat_ade_sync_runs.id AS cat_ade_sync_runs_id,")
    assert statements[0].endswith("FROM cat_ade_sync_runs WHERE cat_ade_sync_runs.id = ?")


@pytest.mark.parametrize(
    ("call", "message"),
    [
        (lambda db: ade_wfs.get_ade_sync_run_status(db, "not-a-uuid"), "Run AdE non valido."),
        (
            lambda db: ade_wfs.get_ade_sync_run_status(db, "00000000-0000-0000-0000-000000000001"),
            "Run AdE non trovato.",
        ),
        (ade_wfs.get_latest_ade_sync_run_status, "Nessun run AdE disponibile."),
    ],
    ids=["invalid_id", "missing_id", "no_runs"],
)
def test_run_status_errors(db: Session, call: Any, message: str) -> None:
    with pytest.raises(ValueError) as exc_info:
        call(db)
    assert str(exc_info.value) == message
