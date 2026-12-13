"""Caratterizzazione delle route Wiki requests non coperte da test_wiki_requests_api.py.

Copre i rami di serializzazione (payload JSON di eventi e artifact, assegnatario e caso canonico
mancanti), la creazione con artifact da form multipart, elenco e download degli artifact e il
ramo di make-canonical su un caso gia canonico. Solo SQLite sintetico e file in ``tmp_path``.
"""

from __future__ import annotations

import json
import uuid
from collections.abc import Generator
from datetime import datetime
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import settings
from app.core.database import get_db
from app.core.security import hash_password
from app.db.base import Base
from app.main import app
from app.models.application_user import ApplicationUser
from app.modules.wiki.models import WikiRequest, WikiRequestArtifact, WikiRequestEvent

engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)
client = TestClient(app)


def override_get_db() -> Generator[Session, None, None]:
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


@pytest.fixture(autouse=True)
def setup_database() -> Generator[None, None, None]:
    app.dependency_overrides[get_db] = override_get_db
    Base.metadata.create_all(engine)
    yield
    app.dependency_overrides.clear()
    Base.metadata.drop_all(engine)


def _create_user(username: str, role: str = "viewer", full_name: str | None = None) -> None:
    db = TestingSessionLocal()
    db.add(
        ApplicationUser(
            username=username,
            email=f"{username}@test.local",
            full_name=full_name,
            password_hash=hash_password("pass123"),
            role=role,
            is_active=True,
        )
    )
    db.commit()
    db.close()


def _auth(username: str) -> dict[str, str]:
    resp = client.post("/auth/login", json={"username": username, "password": "pass123"})
    assert resp.status_code == 200, resp.text
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


def _add_request(
    *,
    question: str = "Richiesta sintetica",
    created_by: str = "owner",
    status: str = "new",
    assigned_to: str | None = None,
    canonical_request_id: uuid.UUID | None = None,
    created_at: datetime | None = None,
    module_key: str | None = None,
    page_path: str | None = None,
) -> uuid.UUID:
    request_id = uuid.uuid4()
    db = TestingSessionLocal()
    db.add(
        WikiRequest(
            id=request_id,
            user_question=question,
            category="bug_report",
            request_type="bug_report",
            status=status,
            priority="medium",
            severity="medium",
            created_by=created_by,
            assigned_to=assigned_to,
            canonical_request_id=canonical_request_id,
            created_at=created_at,
            module_key=module_key,
            page_path=page_path,
        )
    )
    db.commit()
    db.close()
    return request_id


def _add_artifact(request_id: uuid.UUID, **fields: object) -> uuid.UUID:
    artifact_id = uuid.uuid4()
    db = TestingSessionLocal()
    db.add(WikiRequestArtifact(id=artifact_id, request_id=request_id, **fields))
    db.commit()
    db.close()
    return artifact_id


# ── _serialize_request_event: payload_json ─────────────────────────────────────


@pytest.mark.parametrize(
    ("payload_json", "expected_payload"),
    [
        ('{"note": "ok", "count": 2}', {"note": "ok", "count": 2}),
        ("[1, 2]", None),
        ("non-json{", None),
        ("", None),
        (None, None),
    ],
)
def test_request_event_payload_is_exposed_only_for_json_objects(
    payload_json: str | None, expected_payload: dict[str, object] | None
) -> None:
    _create_user("admin_events", "admin")
    request_id = _add_request()
    db = TestingSessionLocal()
    db.add(
        WikiRequestEvent(
            request_id=request_id,
            event_type="note_added",
            actor_username="admin_events",
            payload_json=payload_json,
        )
    )
    db.commit()
    db.close()

    resp = client.get(f"/wiki/requests/{request_id}/events", headers=_auth("admin_events"))

    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert len(data) == 1
    assert data[0]["event_type"] == "note_added"
    assert data[0]["payload"] == expected_payload


# ── _serialize_wiki_request_read: assegnatario e caso canonico ─────────────────


@pytest.mark.parametrize(
    ("assigned_to", "assignee_full_name", "expected_name"),
    [
        (None, None, None),
        ("tecnico_noto", "Tecnico Noto", "Tecnico Noto"),
        ("tecnico_senza_nome", None, "tecnico_senza_nome"),
        ("tecnico_inesistente", None, "tecnico_inesistente"),
    ],
)
def test_request_read_resolves_assignee_display_name(
    assigned_to: str | None, assignee_full_name: str | None, expected_name: str | None
) -> None:
    _create_user("admin_assignee", "admin")
    if assigned_to is not None and assigned_to != "tecnico_inesistente":
        _create_user(assigned_to, "admin", full_name=assignee_full_name)
    request_id = _add_request(assigned_to=assigned_to)

    resp = client.get(f"/wiki/requests/{request_id}", headers=_auth("admin_assignee"))

    assert resp.status_code == 200, resp.text
    assert resp.json()["assigned_to"] == assigned_to
    assert resp.json()["assigned_to_name"] == expected_name


def test_request_read_with_missing_canonical_leaves_canonical_fields_empty() -> None:
    _create_user("admin_missing_canonical", "admin")
    missing_canonical_id = uuid.uuid4()
    request_id = _add_request(status="duplicate", canonical_request_id=missing_canonical_id)

    resp = client.get(f"/wiki/requests/{request_id}", headers=_auth("admin_missing_canonical"))

    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["canonical_request_id"] == str(missing_canonical_id)
    assert data["canonical_request_question"] is None
    assert data["canonical_request_status"] is None


def test_request_read_with_existing_canonical_exposes_question_and_workflow_status() -> None:
    _create_user("admin_canonical", "admin")
    canonical_id = _add_request(question="Caso canonico", status="investigating")
    request_id = _add_request(status="duplicate", canonical_request_id=canonical_id)

    resp = client.get(f"/wiki/requests/{request_id}", headers=_auth("admin_canonical"))

    assert resp.status_code == 200, resp.text
    assert resp.json()["canonical_request_question"] == "Caso canonico"
    assert resp.json()["canonical_request_status"] == "investigating"


# ── _require_request_access ────────────────────────────────────────────────────


@pytest.mark.parametrize(
    ("method", "suffix"),
    [
        ("get", ""),
        ("get", "/artifacts"),
        ("get", f"/artifacts/{uuid.UUID(int=1)}/download"),
        ("post", "/mark-viewed"),
    ],
)
def test_viewer_cannot_access_request_created_by_someone_else(method: str, suffix: str) -> None:
    _create_user("intruder", "viewer")
    request_id = _add_request(created_by="owner")

    resp = getattr(client, method)(
        f"/wiki/requests/{request_id}{suffix}", headers=_auth("intruder")
    )

    assert resp.status_code == 403
    assert resp.json()["detail"] == "Accesso negato."


# ── /duplicates: caso canonico gia associato e assegnatari ─────────────────────


def test_duplicates_list_puts_existing_canonical_first_and_skips_it_among_candidates() -> None:
    _create_user("admin_dup_canonical", "admin")
    _create_user("tecnico_dup", "admin", full_name="Tecnico Duplicati")
    canonical_id = _add_request(
        question="Caso canonico senza parole in comune",
        status="investigating",
        assigned_to="tecnico_dup",
        created_at=datetime(2026, 1, 1, 8, 0, 0),
    )
    source_id = _add_request(
        question="La pagina rete non si apre e mostra un errore 500",
        status="duplicate",
        canonical_request_id=canonical_id,
        module_key="rete",
        page_path="/network/devices",
        created_at=datetime(2026, 1, 2, 8, 0, 0),
    )
    similar_id = _add_request(
        question="Errore 500 nella pagina rete dispositivi",
        status="triaged",
        assigned_to="tecnico_sconosciuto",
        module_key="rete",
        page_path="/network/devices",
        created_at=datetime(2026, 1, 3, 8, 0, 0),
    )

    resp = client.get(
        f"/wiki/requests/{source_id}/duplicates", headers=_auth("admin_dup_canonical")
    )

    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert [item["id"] for item in data] == [str(canonical_id), str(similar_id)]
    assert data[0]["similarity_score"] == 1.0
    assert data[0]["match_reason"] == "caso canonico già associato"
    assert data[0]["assigned_to_name"] == "Tecnico Duplicati"
    assert data[1]["similarity_score"] >= 0.45
    assert data[1]["assigned_to_name"] == "tecnico_sconosciuto"


def test_duplicates_list_ignores_missing_canonical_reference() -> None:
    _create_user("admin_dup_missing", "admin")
    source_id = _add_request(
        question="Richiesta isolata", status="duplicate", canonical_request_id=uuid.uuid4()
    )

    resp = client.get(f"/wiki/requests/{source_id}/duplicates", headers=_auth("admin_dup_missing"))

    assert resp.status_code == 200, resp.text
    assert resp.json() == []


# ── POST /requests/with-artifacts: validazione form ────────────────────────────


@pytest.mark.parametrize(
    ("form", "expected_detail"),
    [
        ({"payload_json": "non-json{"}, "Payload richiesta non valido."),
        ({"payload_json": "[1, 2]"}, "Payload richiesta non valido."),
        (
            {
                "payload_json": json.dumps({"user_question": "Q", "category": "question"}),
                "screenshot_meta_json": "{rotto",
            },
            "Formato JSON non valido per screenshot_meta_json.",
        ),
        (
            {
                "payload_json": json.dumps({"user_question": "Q", "category": "question"}),
                "ui_snapshot_json": '"testo"',
            },
            "ui_snapshot_json deve essere un oggetto JSON.",
        ),
    ],
)
def test_create_with_artifacts_rejects_invalid_form_json(
    form: dict[str, str], expected_detail: str
) -> None:
    _create_user("form_user")

    resp = client.post("/wiki/requests/with-artifacts", headers=_auth("form_user"), data=form)

    assert resp.status_code == 422
    assert resp.json()["detail"] == expected_detail
    db = TestingSessionLocal()
    assert db.query(WikiRequest).count() == 0
    db.close()


def test_create_with_artifacts_treats_blank_json_fields_as_absent() -> None:
    _create_user("blank_form_user")

    resp = client.post(
        "/wiki/requests/with-artifacts",
        headers=_auth("blank_form_user"),
        data={
            "payload_json": json.dumps({"user_question": "Solo testo", "category": "question"}),
            "screenshot_meta_json": "   ",
            "ui_snapshot_json": "\n",
        },
    )

    assert resp.status_code == 201, resp.text
    assert resp.json()["created_by"] == "blank_form_user"
    db = TestingSessionLocal()
    assert db.query(WikiRequestArtifact).count() == 0
    db.close()


# ── GET /requests/{id}/artifacts ───────────────────────────────────────────────


def test_owner_lists_artifacts_with_payload_only_for_json_objects() -> None:
    _create_user("artifact_owner")
    request_id = _add_request(created_by="artifact_owner")
    other_request_id = _add_request(created_by="artifact_owner")
    cases = {
        "object": ('{"width": 1440}', {"width": 1440}),
        "list": ("[1]", None),
        "broken": ("{rotto", None),
        "empty": (None, None),
    }
    for artifact_type, (payload_json, _expected) in cases.items():
        _add_artifact(
            request_id,
            artifact_type=artifact_type,
            payload_json=payload_json,
            mime_type="application/json",
            created_by="artifact_owner",
        )
    _add_artifact(other_request_id, artifact_type="foreign", created_by="artifact_owner")

    resp = client.get(f"/wiki/requests/{request_id}/artifacts", headers=_auth("artifact_owner"))

    assert resp.status_code == 200, resp.text
    payload_by_type = {item["artifact_type"]: item["payload"] for item in resp.json()}
    assert payload_by_type == {
        artifact_type: expected for artifact_type, (_raw, expected) in cases.items()
    }
    assert {item["request_id"] for item in resp.json()} == {str(request_id)}


def test_list_artifacts_for_missing_request_returns_404() -> None:
    _create_user("artifact_admin", "admin")

    resp = client.get(f"/wiki/requests/{uuid.uuid4()}/artifacts", headers=_auth("artifact_admin"))

    assert resp.status_code == 404
    assert resp.json()["detail"] == "Richiesta non trovata."


# ── GET /requests/{id}/artifacts/{artifact_id}/download ────────────────────────


def test_download_artifact_not_found_cases(tmp_path: Path) -> None:
    _create_user("download_owner")
    request_id = _add_request(created_by="download_owner")
    other_request_id = _add_request(created_by="download_owner")
    foreign_artifact = _add_artifact(
        other_request_id, artifact_type="screenshot", storage_path=str(tmp_path / "x.jpg")
    )
    no_binary_artifact = _add_artifact(request_id, artifact_type="ui_snapshot", storage_path=None)
    missing_file_artifact = _add_artifact(
        request_id, artifact_type="screenshot", storage_path=str(tmp_path / "assente.jpg")
    )
    headers = _auth("download_owner")

    cases = [
        (uuid.uuid4(), "Artifact richiesta non trovato."),
        (foreign_artifact, "Artifact richiesta non trovato."),
        (no_binary_artifact, "Artifact binario non disponibile."),
        (missing_file_artifact, "File artifact non trovato."),
    ]
    for artifact_id, expected_detail in cases:
        resp = client.get(
            f"/wiki/requests/{request_id}/artifacts/{artifact_id}/download", headers=headers
        )
        assert resp.status_code == 404, artifact_id
        assert resp.json()["detail"] == expected_detail


@pytest.mark.parametrize(
    ("filename", "mime_type", "expected_filename", "expected_media_type"),
    [
        ("schermata.png", "image/png", "schermata.png", "image/png"),
        (None, None, "stored-artifact.bin", "application/octet-stream"),
    ],
)
def test_download_artifact_streams_stored_file(
    tmp_path: Path,
    filename: str | None,
    mime_type: str | None,
    expected_filename: str,
    expected_media_type: str,
) -> None:
    _create_user("download_ok")
    request_id = _add_request(created_by="download_ok")
    stored_file = tmp_path / "stored-artifact.bin"
    stored_file.write_bytes(b"synthetic-bytes")
    artifact_id = _add_artifact(
        request_id,
        artifact_type="screenshot",
        filename=filename,
        mime_type=mime_type,
        storage_path=str(stored_file),
    )

    resp = client.get(
        f"/wiki/requests/{request_id}/artifacts/{artifact_id}/download",
        headers=_auth("download_ok"),
    )

    assert resp.status_code == 200, resp.text
    assert resp.content == b"synthetic-bytes"
    assert resp.headers["content-type"].startswith(expected_media_type)
    assert f'filename="{expected_filename}"' in resp.headers["content-disposition"]


def test_download_artifact_uploaded_via_form_round_trips(tmp_path: Path) -> None:
    _create_user("roundtrip_user")
    headers = _auth("roundtrip_user")
    previous_path = settings.wiki_request_artifacts_path
    settings.wiki_request_artifacts_path = str(tmp_path)
    try:
        created = client.post(
            "/wiki/requests/with-artifacts",
            headers=headers,
            data={
                "payload_json": json.dumps(
                    {"user_question": "Screenshot allegato", "category": "bug_report"}
                )
            },
            files={"screenshot": ("pagina.jpg", b"jpeg-sintetico", "image/jpeg")},
        )
    finally:
        settings.wiki_request_artifacts_path = previous_path
    assert created.status_code == 201, created.text
    request_id = created.json()["id"]
    artifacts = client.get(f"/wiki/requests/{request_id}/artifacts", headers=headers).json()
    assert [(item["artifact_type"], item["filename"], item["payload"]) for item in artifacts] == [
        ("screenshot", "pagina.jpg", None)
    ]

    resp = client.get(
        f"/wiki/requests/{request_id}/artifacts/{artifacts[0]['id']}/download", headers=headers
    )

    assert resp.status_code == 200, resp.text
    assert resp.content == b"jpeg-sintetico"
    assert resp.headers["content-type"] == "image/jpeg"


# ── POST /requests/{id}/make-canonical su caso gia canonico ────────────────────


def test_make_canonical_on_existing_canonical_returns_family_without_changes() -> None:
    _create_user("admin_already_canonical", "admin")
    canonical_id = _add_request(question="Gia canonico", status="investigating", created_by="alice")
    duplicate_id = _add_request(
        status="duplicate", canonical_request_id=canonical_id, created_by="mario"
    )

    resp = client.post(
        f"/wiki/requests/{canonical_id}/make-canonical",
        headers=_auth("admin_already_canonical"),
        json={"admin_notes": "Nessun cambio atteso."},
    )

    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["canonical_request"]["id"] == str(canonical_id)
    assert data["canonical_request"]["status"] == "investigating"
    assert [item["id"] for item in data["linked_duplicates"]] == [str(duplicate_id)]
    assert data["family_size"] == 2
    assert data["affected_users"] == 2
    db = TestingSessionLocal()
    assert db.query(WikiRequestEvent).count() == 0
    canonical = db.query(WikiRequest).filter(WikiRequest.id == canonical_id).one()
    assert canonical.status == "investigating"
    assert canonical.admin_notes is None
    db.close()
