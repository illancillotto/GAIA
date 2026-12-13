"""Characterization of ``_serialize_reading`` audit handling and SQL traffic (R767).

Pins, on a synthetic in-memory SQLite database, the exact sequence of SQL statements
issued while serializing a reading with and without audits, plus the audit display
names, so removing redundant guards around the audit user map is provably neutral.
"""

from __future__ import annotations

from collections.abc import Iterator
from datetime import UTC, datetime
from typing import Any
from uuid import UUID

import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.models.application_user import ApplicationUser
from app.models.catasto_phase1 import CatMeterReading, CatMeterReadingManualAudit
from app.modules.catasto.routes import meter_readings as routes

R_USERS = UUID("00000000-0000-0000-0000-000000000701")
R_ANONYMOUS = UUID("00000000-0000-0000-0000-000000000702")
R_EMPTY = UUID("00000000-0000-0000-0000-000000000703")
USERS_TABLE = "FROM application_users"
AUDITS_TABLE = "FROM catasto_meter_reading_manual_audits"


@pytest.fixture
def engine() -> Iterator[Engine]:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    tables = [
        ApplicationUser.__table__,
        CatMeterReading.__table__,
        CatMeterReadingManualAudit.__table__,
    ]
    ApplicationUser.metadata.create_all(engine, tables=tables)
    with Session(engine) as db:
        db.add(ApplicationUser(id=1, username="u1", email="u1@x.local", password_hash="x"))
        db.add_all(
            [
                _reading(R_USERS),
                _reading(R_ANONYMOUS),
                _reading(R_EMPTY),
                _audit(R_USERS, 1, "known", 1),
                _audit(R_USERS, None, "anonymous", 2),
                _audit(R_USERS, 99, "missing-user", 3),
                _audit(R_ANONYMOUS, None, "only-anonymous", 4),
            ]
        )
        db.commit()
    try:
        yield engine
    finally:
        engine.dispose()


def _reading(reading_id: UUID) -> CatMeterReading:
    return CatMeterReading(
        id=reading_id, anno=2025, punto_consegna=str(reading_id)[-3:], validation_status="valid"
    )


def _audit(
    reading_id: UUID, changed_by: int | None, note: str, month: int
) -> CatMeterReadingManualAudit:
    return CatMeterReadingManualAudit(
        meter_reading_id=reading_id,
        changed_by=changed_by,
        change_note=note,
        changed_at=datetime(2025, month, 1, tzinfo=UTC),
    )


def _serialize(engine: Engine, reading_id: UUID, include_audits: bool) -> tuple[Any, list[str]]:
    statements: list[str] = []

    def record(_conn: Any, _cursor: Any, statement: str, *_args: Any) -> None:
        statements.append(statement)

    factory = sessionmaker(bind=engine)
    with factory() as db:
        item = db.get(CatMeterReading, reading_id)
        event.listen(engine, "before_cursor_execute", record)
        try:
            result = routes._serialize_reading(db, item, "Name", include_audits=include_audits)
        finally:
            event.remove(engine, "before_cursor_execute", record)
    return result, statements


def _tables(statements: list[str]) -> list[str]:
    return [
        table
        for statement in statements
        for table in (USERS_TABLE, AUDITS_TABLE)
        if table in statement
    ]


@pytest.mark.parametrize(
    ("reading_id", "include_audits", "expected_tables", "expected_audits"),
    [
        (
            R_USERS,
            True,
            [AUDITS_TABLE, USERS_TABLE],
            [("missing-user", 99, None), ("anonymous", None, None), ("known", 1, "u1")],
        ),
        (R_ANONYMOUS, True, [AUDITS_TABLE], [("only-anonymous", None, None)]),
        (R_EMPTY, True, [AUDITS_TABLE], []),
        (R_USERS, False, [], []),
        (R_EMPTY, False, [], []),
    ],
)
def test_serialize_reading_audit_queries_and_display_names(
    engine: Engine,
    reading_id: UUID,
    include_audits: bool,
    expected_tables: list[str],
    expected_audits: list[tuple[str, int | None, str | None]],
) -> None:
    result, statements = _serialize(engine, reading_id, include_audits)

    assert len(statements) == len(expected_tables)
    assert _tables(statements) == expected_tables
    assert [
        (audit.change_note, audit.changed_by, audit.changed_by_display_name)
        for audit in result.manual_audits
    ] == expected_audits
    assert (result.id, result.subject_display_name) == (reading_id, "Name")
