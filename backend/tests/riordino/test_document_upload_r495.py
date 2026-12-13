"""Characterization of riordino ``upload_document`` (R495).

A shared trace records, in order, repository calls, phase/step lookups, the
event and the flush. Storage lives under ``tmp_path`` and the UUID used for
the stored filename is fixed, so the saved path and name are pinned exactly.
"""

from __future__ import annotations

import io
from pathlib import Path
from types import SimpleNamespace
from typing import Any
from unittest.mock import patch
from uuid import UUID

import pytest
from fastapi import HTTPException

from app.modules.riordino.enums import EventType
from app.modules.riordino.models import RiordinoPhase, RiordinoStep
from app.modules.riordino.services import document_service as svc

MODULE = "app.modules.riordino.services.document_service"
PRACTICE_ID = UUID(int=1)
PHASE_ID = UUID(int=2)
STEP_ID = UUID(int=3)
FILE_UUID = UUID(int=99)
USER = SimpleNamespace(id=7)


class Recorder:
    def __init__(self, *, practice: Any = True, entities: dict | None = None) -> None:
        self.trace: list[tuple] = []
        self.practice = SimpleNamespace(id=PRACTICE_ID) if practice else None
        self.entities = entities or {}

    def get(self, model: Any, entity_id: Any) -> Any:
        self.trace.append(("db.get", model.__name__, entity_id))
        return self.entities.get(model)

    def flush(self) -> None:
        self.trace.append(("flush",))


def run(
    rec: Recorder,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    *,
    filename: str | None = "atto.pdf",
    content_type: str = "application/pdf",
    content: bytes = b"%PDF-data",
    **kwargs: Any,
) -> Any:
    monkeypatch.setenv("GAIA_RIORDINO_STORAGE_ROOT", str(tmp_path / "store"))
    upload = SimpleNamespace(filename=filename, content_type=content_type, file=io.BytesIO(content))

    def practice_repo(db: Any) -> SimpleNamespace:
        assert db is rec

        def get(practice_id: Any) -> Any:
            rec.trace.append(("practice.get", practice_id))
            return rec.practice

        return SimpleNamespace(get=get)

    def document_repo(db: Any) -> SimpleNamespace:
        assert db is rec

        def next_version(*args: Any) -> int:
            rec.trace.append(("next_version", *args))
            return 4

        def add(document: Any) -> None:
            rec.trace.append(("add", document))

        return SimpleNamespace(next_version=next_version, add=add)

    def create_event(db: Any, **event: Any) -> None:
        assert db is rec
        rec.trace.append(("event", event))

    with (
        patch(f"{MODULE}.PracticeRepository", practice_repo),
        patch(f"{MODULE}.DocumentRepository", document_repo),
        patch(f"{MODULE}.create_event", create_event),
        patch(f"{MODULE}.uuid.uuid4", return_value=FILE_UUID),
    ):
        return svc.upload_document(
            rec, PRACTICE_ID, USER, upload, document_type="decreto", **kwargs
        )


def stored_files(tmp_path: Path) -> list[Path]:
    root = tmp_path / "store"
    return sorted(p for p in root.rglob("*") if p.is_file()) if root.exists() else []


def test_missing_practice_is_404_without_side_effects(tmp_path, monkeypatch):
    rec = Recorder(practice=False)
    with pytest.raises(HTTPException) as exc:
        run(rec, tmp_path, monkeypatch, phase_id=PHASE_ID)
    assert (exc.value.status_code, exc.value.detail) == (404, "Practice not found")
    assert rec.trace == [("practice.get", PRACTICE_ID)]
    assert stored_files(tmp_path) == []


def test_unsupported_mime_is_422(tmp_path, monkeypatch):
    rec = Recorder()
    with pytest.raises(HTTPException) as exc:
        run(rec, tmp_path, monkeypatch, content_type="text/html")
    assert (exc.value.status_code, exc.value.detail) == (422, "Unsupported MIME type")
    assert rec.trace == [("practice.get", PRACTICE_ID)]
    assert stored_files(tmp_path) == []


def test_oversized_file_is_422_but_exact_limit_passes(tmp_path, monkeypatch):
    monkeypatch.setattr(svc, "MAX_FILE_SIZE", 4)
    rec = Recorder()
    with pytest.raises(HTTPException) as exc:
        run(rec, tmp_path, monkeypatch, content=b"12345")
    assert (exc.value.status_code, exc.value.detail) == (422, "File too large")
    assert rec.trace == [("practice.get", PRACTICE_ID)]
    assert stored_files(tmp_path) == []

    document = run(Recorder(), tmp_path, monkeypatch, content=b"1234")
    assert document.file_size_bytes == 4


def test_upload_with_phase_and_step_codes(tmp_path, monkeypatch):
    rec = Recorder(
        entities={
            RiordinoPhase: SimpleNamespace(phase_code="phase_2"),
            RiordinoStep: SimpleNamespace(code="F2_STEP"),
        }
    )
    appeal_id, issue_id = UUID(int=11), UUID(int=12)
    document = run(
        rec,
        tmp_path,
        monkeypatch,
        phase_id=PHASE_ID,
        step_id=STEP_ID,
        appeal_id=appeal_id,
        issue_id=issue_id,
        notes="nota",
    )

    expected = tmp_path / "store" / str(PRACTICE_ID) / "phase_2" / "F2_STEP" / f"{FILE_UUID}.pdf"
    assert stored_files(tmp_path) == [expected]
    assert expected.read_bytes() == b"%PDF-data"
    assert rec.trace == [
        ("practice.get", PRACTICE_ID),
        ("db.get", "RiordinoPhase", PHASE_ID),
        ("db.get", "RiordinoStep", STEP_ID),
        ("next_version", PRACTICE_ID, STEP_ID, "atto.pdf"),
        ("add", document),
        (
            "event",
            {
                "practice_id": PRACTICE_ID,
                "phase_id": PHASE_ID,
                "step_id": STEP_ID,
                "created_by": 7,
                "event_type": EventType.document_uploaded,
                "payload_json": {"document_id": str(document.id)},
            },
        ),
        ("flush",),
    ]
    assert (
        document.practice_id,
        document.phase_id,
        document.step_id,
        document.issue_id,
        document.appeal_id,
        document.document_type,
        document.version_no,
        document.storage_path,
        document.original_filename,
        document.mime_type,
        document.file_size_bytes,
        document.uploaded_by,
        document.notes,
    ) == (
        PRACTICE_ID,
        PHASE_ID,
        STEP_ID,
        issue_id,
        appeal_id,
        "decreto",
        4,
        str(expected),
        "atto.pdf",
        "application/pdf",
        9,
        7,
        "nota",
    )


def test_unknown_phase_and_step_fall_back_to_general(tmp_path, monkeypatch):
    rec = Recorder()
    document = run(
        rec, tmp_path, monkeypatch, filename="scheda", phase_id=PHASE_ID, step_id=STEP_ID
    )

    expected = tmp_path / "store" / str(PRACTICE_ID) / "_general" / "_general" / f"{FILE_UUID}.bin"
    assert stored_files(tmp_path) == [expected]
    assert rec.trace[:4] == [
        ("practice.get", PRACTICE_ID),
        ("db.get", "RiordinoPhase", PHASE_ID),
        ("db.get", "RiordinoStep", STEP_ID),
        ("next_version", PRACTICE_ID, STEP_ID, "scheda"),
    ]
    assert (document.storage_path, document.original_filename) == (str(expected), "scheda")


def test_empty_phase_code_is_kept_and_not_replaced(tmp_path, monkeypatch):
    rec = Recorder(entities={RiordinoPhase: SimpleNamespace(phase_code="")})
    document = run(rec, tmp_path, monkeypatch, phase_id=PHASE_ID)

    expected = tmp_path / "store" / str(PRACTICE_ID) / "_general" / f"{FILE_UUID}.pdf"
    assert document.storage_path == str(expected)
    assert stored_files(tmp_path) == [expected]


def test_upload_without_filename_or_ids(tmp_path, monkeypatch):
    rec = Recorder()
    document = run(rec, tmp_path, monkeypatch, filename=None, content_type="image/png")

    expected = tmp_path / "store" / str(PRACTICE_ID) / "_general" / "_general" / f"{FILE_UUID}.bin"
    assert stored_files(tmp_path) == [expected]
    assert [entry[0] for entry in rec.trace] == [
        "practice.get",
        "next_version",
        "add",
        "event",
        "flush",
    ]
    assert rec.trace[1] == ("next_version", PRACTICE_ID, None, f"{FILE_UUID}.bin")
    assert rec.trace[3][1]["phase_id"] is None
    assert rec.trace[3][1]["step_id"] is None
    assert (
        document.original_filename,
        document.mime_type,
        document.phase_id,
        document.step_id,
    ) == (
        f"{FILE_UUID}.bin",
        "image/png",
        None,
        None,
    )


def test_existing_target_directory_is_reused(tmp_path, monkeypatch):
    target = tmp_path / "store" / str(PRACTICE_ID) / "_general" / "_general"
    target.mkdir(parents=True)
    document = run(Recorder(), tmp_path, monkeypatch, filename="a.docx")
    assert document.storage_path == str(target / f"{FILE_UUID}.docx")
