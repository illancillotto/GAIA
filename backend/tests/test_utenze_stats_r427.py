import uuid
from collections.abc import Generator
from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.dialects import sqlite
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool
from sqlalchemy.sql.expression import Executable

from app.core.config import settings
from app.core.database import get_db
from app.core.security import hash_password
from app.db.base import Base
from app.main import app
from app.models.application_user import ApplicationUser, ApplicationUserRole
from app.modules.utenze import router as router_facade
from app.modules.utenze.anpr.models import AnprCheckLog
from app.modules.utenze.models import AnagraficaDocument, AnagraficaSubject

engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)
client = TestClient(app)
FIXED_NOW = datetime(2026, 10, 23, 10, 0, tzinfo=UTC)
ZERO_PAYLOAD = {
    "total_subjects": 0,
    "total_persons": 0,
    "total_companies": 0,
    "total_unknown": 0,
    "total_documents": 0,
    "requires_review": 0,
    "active_subjects": 0,
    "inactive_subjects": 0,
    "documents_unclassified": 0,
    "deceased_updates_last_24h": 0,
    "deceased_updates_current_month": 0,
    "deceased_updates_current_year": 0,
    "by_letter": {},
}


class _FixedDatetime(datetime):
    @classmethod
    def now(cls, tz=None):
        return FIXED_NOW.astimezone(tz)


def _override_get_db() -> Generator[Session, None, None]:
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


@pytest.fixture(autouse=True)
def _database(monkeypatch: pytest.MonkeyPatch) -> Generator[None, None, None]:
    monkeypatch.setattr(router_facade, "datetime", _FixedDatetime)
    monkeypatch.setattr(settings, "anpr_job_timezone", "Europe/Rome")
    app.dependency_overrides[get_db] = _override_get_db
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)


def _headers(username: str, *, module_utenze: bool = True) -> dict[str, str]:
    with TestingSessionLocal() as db:
        db.add(
            ApplicationUser(
                username=username,
                email=f"{username}@example.local",
                password_hash=hash_password("secret123"),
                role=ApplicationUserRole.ADMIN.value,
                is_active=True,
                module_accessi=True,
                module_utenze=module_utenze,
            )
        )
        db.commit()
    response = client.post("/auth/login", json={"username": username, "password": "secret123"})
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def _subject(
    db: Session, subject_type: str, status: str, letter: str | None, *, review: bool = False
) -> uuid.UUID:
    subject = AnagraficaSubject(
        subject_type=subject_type,
        status=status,
        source_name_raw=f"{subject_type}-{uuid.uuid4()}",
        nas_folder_letter=letter,
        requires_review=review,
    )
    db.add(subject)
    db.flush()
    return subject.id


def _check(
    db: Session,
    subject_id: uuid.UUID,
    created_at: datetime,
    *,
    call_type: str = "C004",
    esito: str = "deceased",
) -> None:
    db.add(
        AnprCheckLog(
            subject_id=subject_id,
            call_type=call_type,
            id_operazione_client=str(uuid.uuid4()),
            esito=esito,
            triggered_by="test",
            created_at=created_at,
        )
    )


def _seed() -> None:
    with TestingSessionLocal() as db:
        s1 = _subject(db, "person", "active", "R", review=True)
        s2 = _subject(db, "person", "inactive", "R")
        s3 = _subject(db, "company", "active", "B")
        s4 = _subject(db, "unknown", "active", None)
        s5 = _subject(db, "company", "active", "B")
        s6 = _subject(db, "person", "active", None)
        db.add_all(
            [
                AnagraficaDocument(subject_id=s1, doc_type="altro", filename="a.pdf"),
                AnagraficaDocument(subject_id=s1, doc_type="altro", filename=" Thumbs.DB "),
                AnagraficaDocument(subject_id=s2, doc_type="visura", filename="v.pdf"),
            ]
        )
        _check(db, s1, datetime(2026, 10, 23, 9, 0, tzinfo=UTC))
        _check(db, s1, datetime(2026, 10, 23, 8, 0, tzinfo=UTC))
        _check(db, s2, datetime(2026, 10, 5, 12, 0, tzinfo=UTC))
        _check(db, s3, datetime(2026, 3, 1, 12, 0, tzinfo=UTC))
        _check(db, s4, datetime(2025, 12, 31, 23, 30, tzinfo=UTC))
        _check(db, s4, datetime(2025, 12, 31, 22, 30, tzinfo=UTC))
        _check(db, s5, datetime(2025, 12, 31, 22, 30, tzinfo=UTC))
        _check(db, s5, datetime(2026, 10, 23, 9, 30, tzinfo=UTC), esito="alive")
        _check(db, s6, datetime(2026, 10, 23, 9, 30, tzinfo=UTC), call_type="C001")
        db.commit()


def test_stats_returns_exact_payload_for_seeded_data() -> None:
    headers = _headers("stats-admin")
    _seed()

    response = client.get("/utenze/stats", headers=headers)

    assert response.status_code == 200
    payload = response.json()
    assert payload == {
        "total_subjects": 6,
        "total_persons": 3,
        "total_companies": 2,
        "total_unknown": 1,
        "total_documents": 2,
        "requires_review": 1,
        "active_subjects": 5,
        "inactive_subjects": 1,
        "documents_unclassified": 1,
        "deceased_updates_last_24h": 1,
        "deceased_updates_current_month": 2,
        "deceased_updates_current_year": 4,
        "by_letter": {"?": 2, "B": 2, "R": 2},
    }
    assert list(payload["by_letter"]) == ["?", "B", "R"]
    assert all(type(value) is int for key, value in payload.items() if key != "by_letter")


def test_stats_returns_integer_zeros_for_empty_tables() -> None:
    headers = _headers("stats-empty")

    response = client.get("/utenze/stats", headers=headers)

    assert response.status_code == 200
    payload = response.json()
    assert payload == ZERO_PAYLOAD
    assert all(type(value) is int for key, value in payload.items() if key != "by_letter")


def test_stats_requires_authentication_and_utenze_module() -> None:
    assert client.get("/utenze/stats").status_code == 401
    headers = _headers("stats-no-module", module_utenze=False)
    assert client.get("/utenze/stats", headers=headers).status_code == 403


class _RecordingDb:
    def __init__(self) -> None:
        self.calls: list[tuple[str, str]] = []
        self._next = 0

    def _record(self, kind: str, statement: Executable) -> None:
        compiled = statement.compile(
            dialect=sqlite.dialect(), compile_kwargs={"literal_binds": True}
        )
        self.calls.append((kind, " ".join(str(compiled).split())))

    def scalar(self, statement: Executable) -> int:
        self._next += 1
        self._record("scalar", statement)
        return self._next

    def execute(self, statement: Executable) -> "_RecordingDb":
        self._record("execute", statement)
        return self

    def all(self) -> list[tuple[str | None, int]]:
        return [(None, 7), ("A", 8)]


def test_stats_issues_queries_in_order_and_maps_each_result() -> None:
    db = _RecordingDb()

    response = router_facade.get_stats(object(), object(), db)  # type: ignore[arg-type]

    assert response.model_dump() == {
        "total_subjects": 1,
        "total_persons": 2,
        "total_companies": 3,
        "total_unknown": 4,
        "total_documents": 5,
        "requires_review": 6,
        "active_subjects": 7,
        "inactive_subjects": 8,
        "documents_unclassified": 9,
        "deceased_updates_last_24h": 10,
        "deceased_updates_current_month": 11,
        "deceased_updates_current_year": 12,
        "by_letter": {"?": 7, "A": 8},
    }
    subjects = "SELECT count(*) AS count_1 FROM ana_subjects"
    documents = "SELECT count(*) AS count_1 FROM ana_documents WHERE "
    visible = "lower(trim(ana_documents.filename)) != 'thumbs.db'"
    deceased = (
        "SELECT count(distinct(anpr_check_log.subject_id)) AS count_1 FROM anpr_check_log "
        "WHERE anpr_check_log.call_type = 'C004' AND anpr_check_log.esito = 'deceased' "
        "AND anpr_check_log.created_at >= "
    )
    assert db.calls == [
        ("scalar", subjects),
        ("scalar", f"{subjects} WHERE ana_subjects.subject_type = 'person'"),
        ("scalar", f"{subjects} WHERE ana_subjects.subject_type = 'company'"),
        ("scalar", f"{subjects} WHERE ana_subjects.subject_type = 'unknown'"),
        ("scalar", f"{documents}{visible}"),
        ("scalar", f"{subjects} WHERE ana_subjects.requires_review IS 1"),
        ("scalar", f"{subjects} WHERE ana_subjects.status = 'active'"),
        ("scalar", f"{subjects} WHERE ana_subjects.status = 'inactive'"),
        ("scalar", f"{documents}ana_documents.doc_type = 'altro' AND {visible}"),
        ("scalar", f"{deceased}'2026-10-22 10:00:00.000000'"),
        ("scalar", f"{deceased}'2026-09-30 22:00:00.000000'"),
        ("scalar", f"{deceased}'2025-12-31 23:00:00.000000'"),
        (
            "execute",
            "SELECT ana_subjects.nas_folder_letter, count(*) AS count_1 FROM ana_subjects "
            "GROUP BY ana_subjects.nas_folder_letter ORDER BY ana_subjects.nas_folder_letter ASC",
        ),
    ]
