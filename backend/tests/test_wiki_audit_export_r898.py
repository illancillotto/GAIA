"""Caratterizzazione R898: export CSV di ``/wiki/audit/tool-calls/export``.

Fissa byte per byte il contenuto dell'export (intestazione, ordine righe e
colonne, escaping CSV, serializzazione di nullable e contatori), gli header
della risposta, il tetto di 1000 righe e il gating per ruolo.
"""

from __future__ import annotations

from collections.abc import Generator
from datetime import datetime

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import get_db
from app.core.security import hash_password
from app.db.base import Base
from app.main import app
from app.models.application_user import ApplicationUser
from app.modules.wiki.models import WikiToolAuditLog

engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)
client = TestClient(app)

_EXPORT = "/wiki/audit/tool-calls/export"
_HEADER = (
    "created_at,username,role,intent,mode,tool_name,module_key,question_hash,question_preview,"
    "entity_key,entity_label,fallback_reason,success,found,latency_ms,docs_source_count,evidence_count\r\n"
)
_BASE_ROW = {
    "username": "audit_user",
    "role": "admin",
    "intent": "live_data",
    "mode": "live",
    "tool_name": "find_share_by_name",
    "question_hash": "hash-1",
    "question_preview": "domanda",
    "latency_ms": 42,
    "docs_source_count": 3,
    "evidence_count": 2,
    "created_at": datetime(2026, 10, 1, 9, 30, 15, 123456),
}


def _override_get_db() -> Generator[Session, None, None]:
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


@pytest.fixture(autouse=True)
def _database() -> Generator[None, None, None]:
    app.dependency_overrides[get_db] = _override_get_db
    Base.metadata.create_all(engine)
    yield
    app.dependency_overrides.clear()
    Base.metadata.drop_all(engine)


def _token(username: str, role: str) -> dict[str, str]:
    db = TestingSessionLocal()
    db.add(
        ApplicationUser(
            username=username,
            email=f"{username}@test.local",
            password_hash=hash_password("pass123"),
            role=role,
            is_active=True,
        )
    )
    db.commit()
    db.close()
    response = client.post("/auth/login", json={"username": username, "password": "pass123"})
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def _seed(*rows: dict[str, object]) -> None:
    db = TestingSessionLocal()
    for row in rows:
        db.add(WikiToolAuditLog(**row))
    db.commit()
    db.close()


def _export(headers: dict[str, str], **params: str):
    response = client.get(_EXPORT, params=params, headers=headers)
    assert response.status_code == 200
    assert response.headers["content-type"] == "text/csv; charset=utf-8"
    assert (
        response.headers["content-disposition"]
        == 'attachment; filename="wiki-audit-tool-calls.csv"'
    )
    return response


_ROW_CASES = [
    pytest.param(
        {
            "module_key": "accessi",
            "entity_key": "share:42",
            "entity_label": "Share Contabilita",
            "fallback_reason": "no_match",
            "success": 1,
            "found": 1,
        },
        "2026-10-01T09:30:15.123456,audit_user,admin,live_data,live,find_share_by_name,accessi,hash-1,"
        "domanda,share:42,Share Contabilita,no_match,1,1,42,3,2\r\n",
        id="all-optionals-set",
    ),
    pytest.param(
        {
            "module_key": None,
            "entity_key": None,
            "entity_label": None,
            "fallback_reason": None,
            "success": 0,
            "found": 0,
        },
        "2026-10-01T09:30:15.123456,audit_user,admin,live_data,live,find_share_by_name,,hash-1,"
        "domanda,,,,0,0,42,3,2\r\n",
        id="nullable-optionals-and-zero-flags",
    ),
    pytest.param(
        {
            "module_key": "",
            "entity_key": "",
            "entity_label": "",
            "fallback_reason": "",
            "success": 2,
            "found": 7,
        },
        "2026-10-01T09:30:15.123456,audit_user,admin,live_data,live,find_share_by_name,,hash-1,"
        "domanda,,,,2,7,42,3,2\r\n",
        id="empty-strings-and-non-binary-flags",
    ),
    pytest.param(
        {
            "question_preview": 'riga "uno", due\nseconda',
            "entity_label": "a,b",
            "created_at": datetime(2026, 1, 2, 3, 4, 5),
            "success": 1,
            "found": 0,
        },
        "2026-01-02T03:04:05,audit_user,admin,live_data,live,find_share_by_name,,hash-1,"
        '"riga ""uno"", due\nseconda",,"a,b",,1,0,42,3,2\r\n',
        id="csv-escaping-and-whole-second-timestamp",
    ),
]


@pytest.mark.parametrize(("overrides", "expected_line"), _ROW_CASES)
def test_export_row_serialization_is_byte_exact(
    overrides: dict[str, object], expected_line: str
) -> None:
    headers = _token("export_admin", "admin")
    _seed(dict(_BASE_ROW, **overrides))

    assert _export(headers).content == (_HEADER + expected_line).encode("utf-8")


def test_export_without_rows_returns_only_header() -> None:
    headers = _token("export_empty", "admin")

    assert _export(headers).content == _HEADER.encode("utf-8")


def test_export_orders_rows_by_created_at_desc_and_applies_filters() -> None:
    headers = _token("export_order", "admin")
    _seed(
        dict(
            _BASE_ROW,
            question_hash="old",
            created_at=datetime(2026, 10, 1, 8, 0),
            success=1,
            found=1,
        ),
        dict(
            _BASE_ROW,
            question_hash="new",
            created_at=datetime(2026, 10, 3, 8, 0),
            success=1,
            found=1,
        ),
        dict(
            _BASE_ROW,
            question_hash="mid",
            created_at=datetime(2026, 10, 2, 8, 0),
            success=0,
            found=1,
        ),
    )

    lines = _export(headers).text.split("\r\n")
    assert [line.split(",")[7] for line in lines[1:-1]] == ["new", "mid", "old"]
    assert lines[-1] == ""

    filtered = _export(headers, success="false").text.split("\r\n")
    assert [line.split(",")[7] for line in filtered[1:-1]] == ["mid"]


def test_export_is_capped_to_the_newest_1000_rows() -> None:
    headers = _token("export_cap", "admin")
    _seed(
        *(
            dict(
                _BASE_ROW,
                question_hash=f"h{index:04d}",
                created_at=datetime(2026, 1, 1).replace(
                    second=index % 60, minute=(index // 60) % 60, hour=index // 3600
                ),
                success=1,
                found=1,
            )
            for index in range(1001)
        )
    )

    lines = _export(headers).text.split("\r\n")[1:-1]
    assert len(lines) == 1000
    assert lines[0].split(",")[7] == "h1000"
    assert lines[-1].split(",")[7] == "h0001"


@pytest.mark.parametrize(
    ("role", "expected_status"),
    [
        pytest.param("super_admin", 200, id="super_admin"),
        pytest.param("admin", 200, id="admin"),
        pytest.param("reviewer", 403, id="reviewer"),
        pytest.param("viewer", 403, id="viewer"),
    ],
)
def test_export_role_gating(role: str, expected_status: int) -> None:
    headers = _token(f"export_role_{role}", role)

    response = client.get(_EXPORT, headers=headers)

    assert response.status_code == expected_status
    if expected_status == 403:
        assert response.json() == {"detail": "Insufficient role"}


def test_export_requires_authentication() -> None:
    response = client.get(_EXPORT)

    assert response.status_code == 401
