"""Characterization of the batch progress websocket (slice R942).

The websocket polls the batch on a synthetic SQLite database; ``asyncio.sleep``
is replaced by a scripted step that records the polling interval and applies the
next database mutation, so every test records the complete message sequence.
Each step keeps the batch counters aligned with its requests, as the worker does:
a counter fix-up committed by ``sync_batch_counters`` expires the polled requests.
"""

from collections.abc import Callable, Generator
from datetime import UTC, datetime
from types import SimpleNamespace
from uuid import UUID, uuid4

import anyio
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool
from starlette.websockets import WebSocketDisconnect

from app.core.config import settings
from app.core.database import get_db
from app.core.security import create_access_token, hash_password
from app.db.base import Base
from app.main import app
from app.models.application_user import ApplicationUser, ApplicationUserRole
from app.models.catasto import CatastoBatch, CatastoDocument, CatastoVisuraRequest
from app.modules.elaborazioni import runtime_routes

engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)
client = TestClient(app)

Step = Callable[[Session], None]


class SessionTracker:
    def __init__(self) -> None:
        self.opened = 0
        self.closed = 0

    def override(self) -> Generator[Session, None, None]:
        self.opened += 1
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()
            self.closed += 1


@pytest.fixture
def tracker() -> Generator[SessionTracker, None, None]:
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    session_tracker = SessionTracker()
    app.dependency_overrides[get_db] = session_tracker.override
    yield session_tracker
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)


def add_user(username: str) -> int:
    with TestingSessionLocal() as db:
        user = ApplicationUser(
            username=username,
            email=f"{username}@example.local",
            password_hash=hash_password("secret123"),
            role=ApplicationUserRole.SUPER_ADMIN.value,
            is_active=True,
        )
        db.add(user)
        db.commit()
        return user.id


def token_for(user_id: int) -> str:
    return create_access_token(str(user_id), ApplicationUserRole.SUPER_ADMIN.value, [])


def add_batch(user_id: int, status: str, operation: str = "Working", total_items: int = 0) -> str:
    with TestingSessionLocal() as db:
        batch = CatastoBatch(
            user_id=user_id,
            name="Batch ws",
            status=status,
            total_items=total_items,
            current_operation=operation,
        )
        db.add(batch)
        db.commit()
        return str(batch.id)


def add_request(user_id: int, batch_id: str, row_index: int, status: str, **extra: object) -> str:
    with TestingSessionLocal() as db:
        request = CatastoVisuraRequest(
            batch_id=UUID(batch_id),
            user_id=user_id,
            row_index=row_index,
            comune="Oristano",
            comune_codice="G113#ORISTANO#5#5",
            catasto="Terreni e Fabbricati",
            foglio="5",
            particella=str(100 + row_index),
            tipo_visura="Completa",
            status=status,
            current_operation=f"row {row_index}",
            **extra,
        )
        db.add(request)
        db.commit()
        return str(request.id)


def add_document(user_id: int, request_id: str) -> str:
    with TestingSessionLocal() as db:
        document = CatastoDocument(
            user_id=user_id,
            request_id=UUID(request_id),
            comune="Oristano",
            foglio="5",
            particella="102",
            catasto="Terreni e Fabbricati",
            tipo_visura="Completa",
            filename="visura.pdf",
            filepath="/synthetic/visura.pdf",
            file_size=10,
        )
        db.add(document)
        db.commit()
        return str(document.id)


def update_request(request_id: str, **values: object) -> Step:
    def step(db: Session) -> None:
        request = db.get(CatastoVisuraRequest, UUID(request_id))
        for key, value in values.items():
            setattr(request, key, value)

    return step


def update_batch(batch_id: str, **values: object) -> Step:
    def step(db: Session) -> None:
        batch = db.get(CatastoBatch, UUID(batch_id))
        for key, value in values.items():
            setattr(batch, key, value)

    return step


def script_polling(monkeypatch: pytest.MonkeyPatch, steps: list[list[Step]]) -> list[object]:
    sleeps: list[object] = []
    pending = list(steps)

    async def scripted_sleep(seconds: object) -> None:
        sleeps.append(seconds)
        with TestingSessionLocal() as db:
            for step in pending.pop(0):
                step(db)
            db.commit()

    monkeypatch.setattr(runtime_routes, "asyncio", SimpleNamespace(sleep=scripted_sleep))
    return sleeps


def collect(url: str, expected: int) -> tuple[list[dict[str, object]], int]:
    """Receive the expected messages, let the handler settle, and count anything left unread."""
    with client.websocket_connect(url) as websocket:
        messages = [websocket.receive_json() for _ in range(expected)]
        websocket.portal.call(anyio.wait_all_tasks_blocked)
        unread = websocket._send_rx.statistics().current_buffer_used
    return messages, unread


def progress(
    status: str, completed: int, failed: int, total: int, current: str
) -> dict[str, object]:
    return {
        "type": "progress",
        "status": status,
        "completed": completed,
        "failed": failed,
        "skipped": 0,
        "not_found": 0,
        "total": total,
        "current": current,
    }


def test_full_message_sequence_until_batch_completion(
    tracker: SessionTracker, monkeypatch: pytest.MonkeyPatch
) -> None:
    user_id = add_user("ws-owner")
    batch_id = add_batch(user_id, "processing", "Running", total_items=3)
    captcha_id = add_request(
        user_id,
        batch_id,
        1,
        "awaiting_captcha",
        captcha_image_path="/synthetic/captcha.png",
        captcha_requested_at=datetime(2026, 10, 1, tzinfo=UTC),
    )
    done_id = add_request(user_id, batch_id, 2, "processing")
    blind_captcha_id = add_request(user_id, batch_id, 3, "processing")
    document_id = add_document(user_id, done_id)
    sleeps = script_polling(
        monkeypatch,
        [
            [],
            [
                update_request(done_id, status="completed", document_id=UUID(document_id)),
                update_batch(batch_id, completed_items=1),
            ],
            [
                update_request(
                    blind_captcha_id, status="awaiting_captcha", current_operation="no image"
                )
            ],
            [
                update_request(
                    blind_captcha_id, status="completed", current_operation="no document"
                ),
                update_batch(batch_id, completed_items=2),
            ],
            [
                update_request(captcha_id, status="failed"),
                update_batch(
                    batch_id, status="completed", failed_items=1, current_operation="Done"
                ),
            ],
        ],
    )

    messages, unread = collect(f"/elaborazioni/ws/{batch_id}?token={token_for(user_id)}", 8)

    assert messages == [
        progress("processing", 0, 0, 3, "Running"),
        {
            "type": "captcha_needed",
            "request_id": captcha_id,
            "image_url": f"/elaborazioni/captcha/{captcha_id}/image",
        },
        progress("processing", 1, 0, 3, "Running"),
        {"type": "visura_completed", "request_id": done_id, "document_id": document_id},
        progress("processing", 1, 0, 3, "Running"),
        progress("processing", 2, 0, 3, "Running"),
        progress("completed", 2, 1, 3, "Done"),
        {
            "type": "batch_completed",
            "status": "completed",
            "ok": 2,
            "failed": 1,
            "skipped": 0,
            "not_found": 0,
        },
    ]
    assert unread == 0
    assert sleeps == [settings.catasto_websocket_poll_seconds] * 5
    assert tracker.opened == tracker.closed == 7


@pytest.mark.parametrize("terminal_status", ["completed", "failed", "cancelled"])
def test_terminal_batch_emits_completion_without_polling(
    tracker: SessionTracker, monkeypatch: pytest.MonkeyPatch, terminal_status: str
) -> None:
    user_id = add_user("ws-terminal")
    batch_id = add_batch(user_id, terminal_status, "Finished")
    sleeps = script_polling(monkeypatch, [])

    messages, unread = collect(f"/elaborazioni/ws/{batch_id}?token={token_for(user_id)}", 2)

    assert messages == [
        progress(terminal_status, 0, 0, 0, "Finished"),
        {
            "type": "batch_completed",
            "status": terminal_status,
            "ok": 0,
            "failed": 0,
            "skipped": 0,
            "not_found": 0,
        },
    ]
    assert unread == 0
    assert sleeps == []
    assert tracker.opened == tracker.closed == 2


def test_disconnect_while_polling_ends_the_handler(
    tracker: SessionTracker, monkeypatch: pytest.MonkeyPatch
) -> None:
    user_id = add_user("ws-disconnect")
    batch_id = add_batch(user_id, "processing")
    sleeps: list[object] = []

    async def disconnecting_sleep(seconds: object) -> None:
        sleeps.append(seconds)
        raise WebSocketDisconnect(code=1001)

    monkeypatch.setattr(runtime_routes, "asyncio", SimpleNamespace(sleep=disconnecting_sleep))

    messages, unread = collect(f"/elaborazioni/ws/{batch_id}?token={token_for(user_id)}", 1)

    assert messages == [progress("processing", 0, 0, 0, "Working")]
    assert unread == 0
    assert sleeps == [settings.catasto_websocket_poll_seconds]
    assert tracker.opened == tracker.closed == 2


@pytest.mark.parametrize(
    ("case", "expected_sessions"),
    [
        ("missing_token", 0),
        ("invalid_token", 1),
        ("bearer_header_foreign_batch", 1),
        ("unknown_batch", 1),
    ],
)
def test_authentication_failures_close_with_policy_violation(
    tracker: SessionTracker, monkeypatch: pytest.MonkeyPatch, case: str, expected_sessions: int
) -> None:
    owner_id = add_user("ws-owner")
    other_id = add_user("ws-other")
    batch_id = add_batch(owner_id, "processing")
    sleeps = script_polling(monkeypatch, [])
    urls_and_headers: dict[str, tuple[str, dict[str, str]]] = {
        "missing_token": (f"/elaborazioni/ws/{batch_id}", {}),
        "invalid_token": (f"/elaborazioni/ws/{batch_id}?token=not-a-jwt", {}),
        "bearer_header_foreign_batch": (
            f"/elaborazioni/ws/{batch_id}",
            {"authorization": f"Bearer {token_for(other_id)}"},
        ),
        "unknown_batch": (f"/elaborazioni/ws/{uuid4()}?token={token_for(owner_id)}", {}),
    }
    url, headers = urls_and_headers[case]

    with pytest.raises(WebSocketDisconnect) as excinfo:
        client.websocket_connect(url, headers=headers).__enter__()

    assert excinfo.value.code == 1008
    assert sleeps == []
    assert tracker.opened == tracker.closed == expected_sessions


def test_bearer_header_owner_is_accepted(
    tracker: SessionTracker, monkeypatch: pytest.MonkeyPatch
) -> None:
    user_id = add_user("ws-header")
    batch_id = add_batch(user_id, "cancelled", "Stopped")
    script_polling(monkeypatch, [])

    with client.websocket_connect(
        f"/elaborazioni/ws/{batch_id}", headers={"authorization": f"Bearer {token_for(user_id)}"}
    ) as websocket:
        first = websocket.receive_json()
        second = websocket.receive_json()

    assert first == progress("cancelled", 0, 0, 0, "Stopped")
    assert second["type"] == "batch_completed"


def test_credentials_test_websocket_refuses_missing_token(tracker: SessionTracker) -> None:
    with pytest.raises(WebSocketDisconnect) as excinfo:
        client.websocket_connect(f"/elaborazioni/ws/credentials-test/{uuid4()}").__enter__()

    assert excinfo.value.code == 1008
    assert tracker.opened == tracker.closed == 0


def test_credentials_test_websocket_skips_unchanged_state_until_disconnect(
    tracker: SessionTracker, monkeypatch: pytest.MonkeyPatch
) -> None:
    sleeps: list[object] = []

    async def sleep_then_disconnect(seconds: object) -> None:
        sleeps.append(seconds)
        if len(sleeps) == 2:
            raise WebSocketDisconnect(code=1001)

    response = SimpleNamespace(
        status="running", model_dump=lambda mode: {"status": "running", "mode": mode}
    )
    monkeypatch.setattr(runtime_routes, "asyncio", SimpleNamespace(sleep=sleep_then_disconnect))
    monkeypatch.setattr(
        runtime_routes, "get_current_user_from_token", lambda db, token: SimpleNamespace(id=5)
    )
    monkeypatch.setattr(
        runtime_routes, "get_connection_test_for_user", lambda db, user_id, test_id: "test"
    )
    monkeypatch.setattr(
        runtime_routes, "build_connection_test_response", lambda db, connection_test: response
    )
    monkeypatch.setattr(
        runtime_routes, "build_connection_test_signature", lambda connection_test: ("running",)
    )

    messages, unread = collect(f"/elaborazioni/ws/credentials-test/{uuid4()}?token=synthetic", 1)

    assert messages == [{"type": "credentials_test", "test": {"status": "running", "mode": "json"}}]
    assert unread == 0
    assert sleeps == [settings.catasto_websocket_poll_seconds] * 2
    assert tracker.opened == tracker.closed == 3
