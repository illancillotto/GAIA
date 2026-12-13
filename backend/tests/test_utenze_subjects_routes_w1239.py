"""Characterization of the Utenze subject routes not covered by test_anagrafica_api."""

import asyncio
import uuid
from collections.abc import Generator
from datetime import UTC, datetime, timedelta
from io import BytesIO
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest
from fastapi import HTTPException, UploadFile
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core import database
from app.core.database import get_db
from app.core.security import hash_password
from app.db.base import Base
from app.main import app
from app.models.application_user import ApplicationUser, ApplicationUserRole
from app.modules.utenze.models import (
    AnagraficaAuditLog,
    AnagraficaSubject,
    AnagraficaXlsxImportBatch,
)
from app.modules.utenze.routes import subjects
from app.services.nas_connector import NasConnectorError

engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)
client = TestClient(app)
USER = ApplicationUser(id=7, username="direct-call")
BASE_TIME = datetime(2026, 1, 1, tzinfo=UTC)


def override_get_db() -> Generator[Session, None, None]:
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


@pytest.fixture(autouse=True)
def setup_database() -> Generator[None, None, None]:
    app.dependency_overrides[get_db] = override_get_db
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)


def auth_headers(role: str = ApplicationUserRole.ADMIN.value) -> dict[str, str]:
    with TestingSessionLocal() as db:
        db.add(
            ApplicationUser(
                username="utenze-user",
                email="utenze-user@example.local",
                password_hash=hash_password("secret123"),
                role=role,
                is_active=True,
                module_accessi=True,
                module_utenze=True,
            )
        )
        db.commit()
    response = client.post("/auth/login", json={"username": "utenze-user", "password": "secret123"})
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def create_subject_row() -> uuid.UUID:
    with TestingSessionLocal() as db:
        subject = AnagraficaSubject(subject_type="person", source_name_raw="Rossi_Mario")
        db.add(subject)
        db.commit()
        return subject.id


def upload(filename: str | None, content: bytes = b"content") -> UploadFile:
    return UploadFile(file=BytesIO(content), filename=filename)


def raiser(error: Exception):
    def _raise(*_args: object, **_kwargs: object) -> None:
        raise error

    return _raise


@pytest.mark.parametrize(
    ("letter", "external_id", "expected_letter", "expected_external_id"),
    [
        (" r ", "  EXT-1  ", "R", "EXT-1"),
        ("B", "EXT-2", "B", "EXT-2"),
        ("   ", "   ", None, None),
        ("", "", None, None),
        (None, None, None, None),
    ],
)
def test_create_subject_normalizes_letter_and_external_id(
    monkeypatch: pytest.MonkeyPatch,
    letter: str | None,
    external_id: str | None,
    expected_letter: str | None,
    expected_external_id: str | None,
) -> None:
    calls: list[dict[str, str | None]] = []

    def fake_path(**kwargs: str | None) -> str:
        calls.append(kwargs)
        return "/archive/computed"

    monkeypatch.setattr(subjects, "canonical_subject_nas_folder_path", fake_path)
    response = client.post(
        "/utenze/subjects",
        headers=auth_headers(),
        json={
            "subject_type": "person",
            "source_name_raw": "Rossi_Mario",
            "source_external_id": external_id,
            "nas_folder_letter": letter,
            "person": {"cognome": "Rossi", "nome": "Mario", "codice_fiscale": "RSSMRA80A01H501Z"},
        },
    )

    assert response.status_code == 201
    assert calls == [{"source_name_raw": "Rossi_Mario", "nas_folder_letter": expected_letter}]
    with TestingSessionLocal() as db:
        subject = db.scalars(select(AnagraficaSubject)).one()
    assert subject.nas_folder_letter == expected_letter
    assert subject.source_external_id == expected_external_id
    assert subject.nas_folder_path == "/archive/computed"


@pytest.mark.parametrize("filename", [None, "", "dati.csv", "DATI.CSV"])
def test_import_csv_accepts_csv_or_missing_filename(
    monkeypatch: pytest.MonkeyPatch, filename: str | None
) -> None:
    result = SimpleNamespace(
        total_rows=2,
        created_subjects=1,
        updated_subjects=0,
        skipped_rows=1,
        errors=[SimpleNamespace(row_number=2, message="bad", codice_fiscale="X")],
    )
    monkeypatch.setattr(subjects, "import_subjects_from_csv", lambda *_a, **_k: result)

    response = asyncio.run(subjects.import_subjects_csv(upload(filename), USER, USER, MagicMock()))

    assert response.total_rows == 2
    assert response.errors[0].row_number == 2


@pytest.mark.parametrize(
    ("filename", "content", "detail"),
    [
        ("dati.txt", b"", "Il file deve essere un CSV"),
        ("dati.csv ", b"content", "Il file deve essere un CSV"),
        ("filecsv", b"content", "Il file deve essere un CSV"),
        ("dati.csv", b"", "File CSV vuoto"),
        (None, b"", "File CSV vuoto"),
    ],
)
def test_import_csv_rejects_invalid_files(
    filename: str | None, content: bytes, detail: str
) -> None:
    with pytest.raises(HTTPException) as exc_info:
        asyncio.run(
            subjects.import_subjects_csv(upload(filename, content), USER, USER, MagicMock())
        )

    assert exc_info.value.status_code == 422
    assert exc_info.value.detail == detail


def test_import_csv_rolls_back_on_value_error(monkeypatch: pytest.MonkeyPatch) -> None:
    db = MagicMock()
    monkeypatch.setattr(subjects, "import_subjects_from_csv", raiser(ValueError("riga errata")))

    with pytest.raises(HTTPException) as exc_info:
        asyncio.run(subjects.import_subjects_csv(upload("dati.csv"), USER, USER, db))

    assert (exc_info.value.status_code, exc_info.value.detail) == (422, "riga errata")
    db.rollback.assert_called_once_with()


@pytest.mark.parametrize(
    ("filename", "content", "detail"),
    [
        ("dati.csv", b"", "Il file deve essere un Excel (.xlsx)"),
        ("dati.xlsx", b"", "File Excel vuoto"),
    ],
)
def test_import_xlsx_rejects_invalid_files(filename: str, content: bytes, detail: str) -> None:
    response = client.post(
        "/utenze/subjects/import-xlsx",
        headers=auth_headers(),
        files={"file": (filename, content)},
    )

    assert response.status_code == 422
    assert response.json()["detail"] == detail


def test_import_xlsx_creates_batch_and_schedules_worker(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[tuple[object, uuid.UUID, bytes, object]] = []

    monkeypatch.setattr(database, "SessionLocal", TestingSessionLocal)
    monkeypatch.setattr(subjects, "run_xlsx_import", lambda *args: calls.append(args))

    response = client.post(
        "/utenze/subjects/import-xlsx",
        headers=auth_headers(),
        files={"file": (" Dati.XLS ", b"excel")},
    )

    assert response.status_code == 202
    body = response.json()
    assert body["status"] == "pending"
    assert body["message"] == (
        "Import avviato per il file 'Dati.XLS'. Usa batch_id per monitorare l'avanzamento."
    )
    with TestingSessionLocal() as db:
        batch = db.scalars(select(AnagraficaXlsxImportBatch)).one()
    assert batch.filename == "Dati.XLS"
    assert str(batch.id) == body["batch_id"]
    assert len(calls) == 1
    assert calls[0][1:3] == (batch.id, b"excel")
    assert isinstance(calls[0][3], ApplicationUser)


def test_xlsx_batches_are_limited_and_sorted_by_creation() -> None:
    headers = auth_headers()
    with TestingSessionLocal() as db:
        db.add_all(
            AnagraficaXlsxImportBatch(
                filename=f"file-{index}.xlsx",
                created_at=BASE_TIME + timedelta(minutes=index),
            )
            for index in range(21)
        )
        db.commit()

    response = client.get("/utenze/xlsx-import-batches", headers=headers)

    assert response.status_code == 200
    names = [item["filename"] for item in response.json()]
    assert names == [f"file-{index}.xlsx" for index in range(20, 0, -1)]


def test_get_xlsx_batch_returns_row_or_404() -> None:
    headers = auth_headers()
    with TestingSessionLocal() as db:
        batch = AnagraficaXlsxImportBatch(filename="file.xlsx")
        db.add(batch)
        db.commit()
        batch_id = batch.id

    found = client.get(f"/utenze/xlsx-import-batches/{batch_id}", headers=headers)
    missing = client.get(f"/utenze/xlsx-import-batches/{uuid.uuid4()}", headers=headers)

    assert (found.status_code, found.json()["id"]) == (200, str(batch_id))
    assert (missing.status_code, missing.json()["detail"]) == (404, "Batch non trovato")


def test_audit_log_applies_limit_and_descending_order() -> None:
    headers = auth_headers()
    subject_id = create_subject_row()
    with TestingSessionLocal() as db:
        db.add_all(
            AnagraficaAuditLog(
                subject_id=subject_id,
                action=f"action-{index}",
                changed_at=BASE_TIME + timedelta(minutes=index),
            )
            for index in range(3)
        )
        db.commit()

    response = client.get(f"/utenze/subjects/{subject_id}/audit-log?limit=2", headers=headers)
    missing = client.get(f"/utenze/subjects/{uuid.uuid4()}/audit-log", headers=headers)

    assert [item["action"] for item in response.json()] == ["action-2", "action-1"]
    assert missing.status_code == 404


@pytest.mark.parametrize(
    ("error", "status_code", "detail"),
    [
        (ValueError("Subject NOT FOUND"), 404, "Subject NOT FOUND"),
        (ValueError("cartella ambigua"), 422, "cartella ambigua"),
        (NasConnectorError("NAS giu"), 503, "NAS giu"),
    ],
)
def test_import_from_nas_maps_errors_and_rolls_back(
    monkeypatch: pytest.MonkeyPatch, error: Exception, status_code: int, detail: str
) -> None:
    db = MagicMock()
    monkeypatch.setattr(subjects, "import_subject_from_existing_registry", raiser(error))

    with pytest.raises(HTTPException) as exc_info:
        subjects.post_import_subject_from_nas(uuid.uuid4(), USER, USER, db, MagicMock())

    assert (exc_info.value.status_code, exc_info.value.detail) == (status_code, detail)
    db.rollback.assert_called_once_with()


@pytest.mark.parametrize(
    ("method", "route"),
    [
        ("get_subject_import_status", subjects.get_subject_nas_import_status),
        ("list_existing_subject_folder_candidates", subjects.get_subject_nas_candidates),
    ],
)
def test_nas_read_routes_map_connector_error_and_close_service(method: str, route) -> None:
    close = MagicMock()
    service = SimpleNamespace(
        connector=SimpleNamespace(close=close),
        **{method: raiser(NasConnectorError("NAS giu"))},
    )
    arguments = (uuid.uuid4(), USER, USER, MagicMock(), service)
    extra = (5,) if method == "list_existing_subject_folder_candidates" else ()

    with pytest.raises(HTTPException) as exc_info:
        route(*arguments, *extra)

    assert (exc_info.value.status_code, exc_info.value.detail) == (503, "NAS giu")
    close.assert_called_once_with()


def test_deactivate_missing_subject_returns_404() -> None:
    db = MagicMock()
    db.get.return_value = None

    with pytest.raises(HTTPException) as exc_info:
        subjects.deactivate_subject(uuid.uuid4(), USER, USER, db)

    assert (exc_info.value.status_code, exc_info.value.detail) == (404, "Subject not found")
    db.commit.assert_not_called()


@pytest.mark.parametrize(
    ("filename", "content", "detail"),
    [
        (None, b"content", "Nome file mancante"),
        ("   ", b"content", "Nome file mancante"),
        ("doc.pdf", b"", "File vuoto"),
    ],
)
def test_upload_document_rejects_invalid_files(
    filename: str | None, content: bytes, detail: str
) -> None:
    with pytest.raises(HTTPException) as exc_info:
        asyncio.run(
            subjects.upload_subject_document(
                uuid.uuid4(), upload(filename, content), "altro", None, USER, USER, MagicMock()
            )
        )

    assert (exc_info.value.status_code, exc_info.value.detail) == (422, detail)


@pytest.mark.parametrize(
    ("error", "status_code"),
    [(ValueError("Subject not found"), 404), (NasConnectorError("NAS giu"), 503)],
)
def test_upload_document_maps_errors_and_rolls_back(
    monkeypatch: pytest.MonkeyPatch, error: Exception, status_code: int
) -> None:
    db = MagicMock()
    monkeypatch.setattr(subjects, "create_manual_document", raiser(error))

    with pytest.raises(HTTPException) as exc_info:
        asyncio.run(
            subjects.upload_subject_document(
                uuid.uuid4(), upload("doc.pdf"), "altro", None, USER, USER, db
            )
        )

    assert (exc_info.value.status_code, exc_info.value.detail) == (status_code, str(error))
    db.rollback.assert_called_once_with()
