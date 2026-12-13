"""Characterization of the subject audit-log payload (R822).

Synthetic data only, no database: fake sessions return transient ORM rows.
The same audit entries must serialize identically in the subject detail
(``_build_subject_detail``) and in the paginated audit-log endpoint
(``get_subject_audit_log``); the two queries keep their own shape (the
endpoint adds ``LIMIT``, the detail does not).
"""

import uuid
from datetime import UTC, datetime
from types import SimpleNamespace
from typing import Any

import pytest
from sqlalchemy.dialects import sqlite

from app.modules.utenze.models import (
    AnagraficaAuditLog,
    AnagraficaDocument,
    AnagraficaPersonSnapshot,
)
from app.modules.utenze.routes import subject_detail, subjects

SUBJECT_ID = uuid.UUID("00000000-0000-4000-8000-000000000822")
CHANGED = datetime(2026, 3, 4, 5, 6, 7, tzinfo=UTC)
EXPECTED_KEYS = ["id", "subject_id", "changed_by_user_id", "action", "diff_json", "changed_at"]
AUDIT_SQL = (
    "SELECT ana_audit_log.id, ana_audit_log.subject_id, ana_audit_log.changed_by_user_id, "
    "ana_audit_log.action, ana_audit_log.diff_json, ana_audit_log.changed_at \n"
    "FROM ana_audit_log \n"
    "WHERE ana_audit_log.subject_id = ? ORDER BY ana_audit_log.changed_at DESC"
)


def _entries() -> list[AnagraficaAuditLog]:
    return [
        AnagraficaAuditLog(
            id=uuid.UUID("00000000-0000-4000-8000-000000000001"),
            subject_id=SUBJECT_ID,
            changed_by_user_id=7,
            action="updated",
            diff_json={"status": {"old": "active", "new": "inactive"}},
            changed_at=CHANGED,
        ),
        AnagraficaAuditLog(
            id=uuid.UUID("00000000-0000-4000-8000-000000000002"),
            subject_id=SUBJECT_ID,
            changed_by_user_id=None,
            action="imported",
            diff_json=["a", 1],
            changed_at=CHANGED,
        ),
        AnagraficaAuditLog(
            id=uuid.UUID("00000000-0000-4000-8000-000000000003"),
            subject_id=SUBJECT_ID,
            changed_by_user_id=None,
            action="created",
            diff_json=None,
            changed_at=CHANGED,
        ),
    ]


EXPECTED = [
    {
        "id": "00000000-0000-4000-8000-000000000001",
        "subject_id": str(SUBJECT_ID),
        "changed_by_user_id": 7,
        "action": "updated",
        "diff_json": {"status": {"old": "active", "new": "inactive"}},
        "changed_at": CHANGED,
    },
    {
        "id": "00000000-0000-4000-8000-000000000002",
        "subject_id": str(SUBJECT_ID),
        "changed_by_user_id": None,
        "action": "imported",
        "diff_json": ["a", 1],
        "changed_at": CHANGED,
    },
    {
        "id": "00000000-0000-4000-8000-000000000003",
        "subject_id": str(SUBJECT_ID),
        "changed_by_user_id": None,
        "action": "created",
        "diff_json": None,
        "changed_at": CHANGED,
    },
]


class _FakeSession:
    def __init__(self, audit_entries: list[AnagraficaAuditLog]) -> None:
        self.audit_entries = audit_entries
        self.statements: list[Any] = []

    def get(self, _model: type, key: uuid.UUID) -> None:
        assert key == SUBJECT_ID

    def scalars(self, statement: Any) -> SimpleNamespace:
        self.statements.append(statement)
        entity = statement.column_descriptions[0]["entity"]
        rows = self.audit_entries if entity is AnagraficaAuditLog else []
        return SimpleNamespace(all=lambda: rows)


def _compiled(statement: Any) -> str:
    return str(statement.compile(dialect=sqlite.dialect()))


def _dump(items: list[Any]) -> list[dict[str, Any]]:
    dumped = [item.model_dump() for item in items]
    for item in dumped:
        assert list(item) == EXPECTED_KEYS
    return dumped


def test_subject_detail_audit_log_payload(monkeypatch: pytest.MonkeyPatch) -> None:
    db = _FakeSession(_entries())
    monkeypatch.setattr(
        subject_detail,
        "_require_subject_exists",
        lambda _db, _sid: SimpleNamespace(
            id=SUBJECT_ID,
            subject_type="person",
            status="active",
            source_system="synthetic",
            source_external_id=None,
            source_name_raw="Sintetico Raw",
            nas_folder_path=None,
            nas_folder_letter=None,
            requires_review=False,
            imported_at=None,
            created_at=CHANGED,
            updated_at=CHANGED,
        ),
    )
    monkeypatch.setattr(subject_detail, "_build_catasto_correlations", lambda _db, _person: [])

    response = subject_detail._build_subject_detail(db, SUBJECT_ID)

    assert _dump(response.audit_log) == EXPECTED
    entities = [stmt.column_descriptions[0]["entity"] for stmt in db.statements]
    assert entities == [AnagraficaDocument, AnagraficaAuditLog, AnagraficaPersonSnapshot]
    assert _compiled(db.statements[1]) == AUDIT_SQL


@pytest.mark.parametrize("limit", [1, 50, 200])
def test_audit_log_endpoint_payload(monkeypatch: pytest.MonkeyPatch, limit: int) -> None:
    db = _FakeSession(_entries())
    required: list[uuid.UUID] = []
    monkeypatch.setattr(subjects, "_require_subject_exists", lambda _db, sid: required.append(sid))
    user = SimpleNamespace(id=1)

    result = subjects.get_subject_audit_log(SUBJECT_ID, user, user, db, limit)

    assert required == [SUBJECT_ID]
    assert _dump(result) == EXPECTED
    (statement,) = db.statements
    assert _compiled(statement) == f"{AUDIT_SQL}\n LIMIT ? OFFSET ?"
    assert statement.compile().params["param_1"] == limit


def test_audit_log_endpoint_empty(monkeypatch: pytest.MonkeyPatch) -> None:
    db = _FakeSession([])
    monkeypatch.setattr(subjects, "_require_subject_exists", lambda _db, _sid: None)
    user = SimpleNamespace(id=1)

    assert subjects.get_subject_audit_log(SUBJECT_ID, user, user, db, 50) == []
