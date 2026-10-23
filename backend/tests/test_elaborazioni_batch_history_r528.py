from __future__ import annotations

from collections import defaultdict
from datetime import UTC, datetime, timedelta, timezone
from uuid import uuid4

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.modules.elaborazioni.telemetry_models import SisterPortalEvent
from app.services.elaborazioni_batch_statistics import _load_execution_history

BASE = datetime(2026, 8, 27, 12, 0, tzinfo=UTC)


class _RecordingResult:
    def __init__(self, rows: list[tuple[object, object, object]]) -> None:
        self.rows = rows

    def all(self) -> list[tuple[object, object, object]]:
        return self.rows


class _RecordingDb:
    def __init__(self, rows: list[tuple[object, object, object]]) -> None:
        self.rows = rows
        self.statements: list[object] = []

    def execute(self, statement: object) -> _RecordingResult:
        self.statements.append(statement)
        return _RecordingResult(self.rows)


def _event(
    batch_id, *, occurred_at, credential_id=None, request_id=None, event_type="execution_start"
):
    return SisterPortalEvent(
        id=uuid4(),
        occurred_at=occurred_at,
        batch_id=batch_id,
        request_id=request_id,
        credential_id=credential_id,
        session_id=uuid4(),
        event_type=event_type,
        step="run",
        outcome="ok",
        severity="info",
    )


def test_load_execution_history_from_synthetic_sqlite_db() -> None:
    engine = create_engine("sqlite://")
    SisterPortalEvent.__table__.create(engine)
    batch_id, other_batch_id = uuid4(), uuid4()
    first, second = uuid4(), uuid4()
    request_a, request_b = uuid4(), uuid4()
    with Session(engine) as db:
        db.add_all(
            [
                _event(batch_id, occurred_at=BASE, credential_id=first, request_id=request_a),
                _event(
                    batch_id,
                    occurred_at=BASE - timedelta(hours=1),
                    credential_id=first,
                    request_id=request_a,
                ),
                _event(
                    batch_id,
                    occurred_at=BASE + timedelta(hours=1),
                    credential_id=first,
                    request_id=request_b,
                ),
                _event(batch_id, occurred_at=BASE - timedelta(minutes=5), credential_id=second),
                _event(batch_id, occurred_at=BASE - timedelta(hours=2)),
                _event(
                    batch_id,
                    occurred_at=BASE - timedelta(hours=9),
                    credential_id=first,
                    event_type="login",
                ),
                _event(other_batch_id, occurred_at=BASE - timedelta(hours=9), credential_id=second),
            ]
        )
        db.commit()

        first_at, counts, request_ids = _load_execution_history(db, batch_id)
        empty_first_at, empty_counts, empty_request_ids = _load_execution_history(db, uuid4())

    assert first_at == BASE - timedelta(hours=2)
    assert first_at.tzinfo is UTC
    assert isinstance(counts, defaultdict)
    assert isinstance(request_ids, defaultdict)
    assert dict(counts) == {first: 3, second: 1}
    assert dict(request_ids) == {first: {request_a, request_b}}
    assert request_ids[second] == set()
    assert empty_first_at is None
    assert dict(empty_counts) == {}
    assert dict(empty_request_ids) == {}
    assert isinstance(empty_counts, defaultdict)
    assert isinstance(empty_request_ids, defaultdict)


def test_load_execution_history_query_and_in_memory_aggregation() -> None:
    batch_id = uuid4()
    credential, request_id = uuid4(), uuid4()
    rome = timezone(timedelta(hours=2))
    earliest_aware = (BASE - timedelta(hours=3)).astimezone(rome)
    tie = BASE - timedelta(hours=3)
    db = _RecordingDb(
        [
            (credential, request_id, None),
            (None, None, BASE.replace(tzinfo=None)),
            (credential, None, earliest_aware),
            (credential, request_id, tie),
            (None, request_id, None),
        ]
    )

    first_at, counts, request_ids = _load_execution_history(db, batch_id)

    assert first_at == BASE - timedelta(hours=3)
    assert first_at.tzinfo is UTC
    assert dict(counts) == {credential: 3}
    assert dict(request_ids) == {credential: {request_id}}
    (statement,) = db.statements
    assert (
        str(statement).split()
        == (
            "SELECT sister_portal_events.credential_id, sister_portal_events.request_id, "
            "sister_portal_events.occurred_at FROM sister_portal_events "
            "WHERE sister_portal_events.batch_id = :batch_id_1 "
            "AND sister_portal_events.event_type = :event_type_1"
        ).split()
    )
    params = statement.compile().params
    assert params == {"batch_id_1": batch_id, "event_type_1": "execution_start"}


def test_load_execution_history_only_none_timestamps_returns_none() -> None:
    credential = uuid4()
    db = _RecordingDb([(credential, None, None)])

    first_at, counts, request_ids = _load_execution_history(db, uuid4())

    assert first_at is None
    assert dict(counts) == {credential: 1}
    assert dict(request_ids) == {}
