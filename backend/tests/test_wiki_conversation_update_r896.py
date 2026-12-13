"""Characterization of ``update_wiki_conversation`` (slice R896).

Real in-memory SQLite session, no network, no LLM, no API key.
"""

from collections.abc import Iterator
from types import SimpleNamespace
from typing import Any
from uuid import uuid4

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.core.database import Base
from app.modules.wiki.models import (
    WikiConversation,
    WikiConversationEvent,
    WikiConversationGovernanceConfig,
    WikiConversationMessage,
    WikiToolAuditLog,
)
from app.modules.wiki.schemas import WikiConversationUpdate
from app.modules.wiki.services import conversations as svc

ADMIN = SimpleNamespace(username="admin", role="admin")
SUPER = SimpleNamespace(username="root", role="super_admin")
ALICE = SimpleNamespace(username="alice", role="viewer")
BOB = SimpleNamespace(username="bob", role="viewer")


@pytest.fixture
def db() -> Iterator[Session]:
    engine = create_engine("sqlite://")
    Base.metadata.create_all(
        engine,
        tables=[
            WikiConversation.__table__,
            WikiConversationMessage.__table__,
            WikiConversationEvent.__table__,
            WikiConversationGovernanceConfig.__table__,
            WikiToolAuditLog.__table__,
        ],
    )
    with Session(engine) as session:
        yield session
    engine.dispose()


@pytest.fixture
def recorded(monkeypatch: pytest.MonkeyPatch) -> list[dict[str, Any]]:
    calls: list[dict[str, Any]] = []
    original = svc._record_conversation_event

    def spy(db: Session, **kwargs: Any) -> None:
        calls.append({key: value for key, value in kwargs.items() if key != "conversation"})
        original(db, **kwargs)

    monkeypatch.setattr(svc, "_record_conversation_event", spy)
    return calls


def _conversation(db: Session, **values: object) -> WikiConversation:
    conversation = WikiConversation(
        id=uuid4(),
        title="Titolo",
        created_by="alice",
        status=values.pop("status", "open"),
        priority=values.pop("priority", "medium"),
        **values,
    )
    db.add(conversation)
    db.commit()
    return conversation


def _assignment(actor: str, to_status: str, old: str, new: str) -> dict[str, Any]:
    return {
        "event_type": "assignment_changed",
        "actor_username": actor,
        "to_status": to_status,
        "payload": {"from": old, "to": new},
    }


def _priority(actor: str, to_status: str, old: str, new: str) -> dict[str, Any]:
    return {
        "event_type": "priority_changed",
        "actor_username": actor,
        "to_status": to_status,
        "payload": {"from": old, "to": new},
    }


def _status(actor: str, old: str, new: str) -> dict[str, Any]:
    return {
        "event_type": "status_changed",
        "actor_username": actor,
        "from_status": old,
        "to_status": new,
        "payload": {},
    }


# (id, initial row values, actor, payload kwargs, expected fields, expected events)
CASES = [
    (
        "owner_empty_payload_no_change",
        {"status": "open"},
        ALICE,
        {},
        {"status": "open", "assigned_to": None, "reviewed": False, "resolved_by": None},
        [],
    ),
    (
        "admin_empty_payload_not_reviewed",
        {"status": "open"},
        ADMIN,
        {},
        {"status": "open", "reviewed": False, "resolved_by": None},
        [],
    ),
    (
        "owner_assign_from_none",
        {},
        ALICE,
        {"assigned_to": "carla"},
        {"assigned_to": "carla", "reviewed": False},
        [_assignment("alice", "open", "", "carla")],
    ),
    (
        "admin_unassign_to_none_marks_reviewed",
        {"assigned_to": "carla"},
        ADMIN,
        {"assigned_to": None},
        {"assigned_to": None, "reviewed": True},
        [_assignment("admin", "open", "carla", "")],
    ),
    (
        "owner_reassign_empty_string_kept",
        {"assigned_to": ""},
        ALICE,
        {"assigned_to": ""},
        {"assigned_to": "", "reviewed": False},
        [_assignment("alice", "open", "", "")],
    ),
    (
        "owner_reassign_named",
        {"assigned_to": "carla", "status": "waiting_user"},
        ALICE,
        {"assigned_to": "dario"},
        {"assigned_to": "dario", "status": "waiting_user"},
        [_assignment("alice", "waiting_user", "carla", "dario")],
    ),
    (
        "owner_priority_only",
        {"priority": "low"},
        ALICE,
        {"priority": "high"},
        {"priority": "high", "reviewed": False},
        [_priority("alice", "open", "low", "high")],
    ),
    (
        "owner_status_in_review_marks_reviewed",
        {},
        ALICE,
        {"status": "in_review"},
        {"status": "in_review", "reviewed": True, "resolved_by": None, "resolved": False},
        [_status("alice", "open", "in_review")],
    ),
    (
        "owner_status_resolved",
        {},
        ALICE,
        {"status": "resolved"},
        {"status": "resolved", "reviewed": True, "resolved_by": "alice", "resolved": True},
        [_status("alice", "open", "resolved")],
    ),
    (
        "owner_status_waiting_clears_resolution",
        {"status": "resolved", "resolved_by": "admin"},
        ALICE,
        {"status": "waiting_user"},
        {"status": "waiting_user", "reviewed": False, "resolved_by": None, "resolved": False},
        [_status("alice", "resolved", "waiting_user")],
    ),
    (
        "super_admin_status_open_marks_reviewed",
        {"status": "in_review"},
        SUPER,
        {"status": "open"},
        {"status": "open", "reviewed": True, "resolved_by": None},
        [_status("root", "in_review", "open")],
    ),
    (
        "admin_all_fields_event_order",
        {"assigned_to": None, "priority": "medium", "status": "open"},
        ADMIN,
        {"status": "resolved", "priority": "low", "assigned_to": "eva"},
        {
            "status": "resolved",
            "priority": "low",
            "assigned_to": "eva",
            "reviewed": True,
            "resolved_by": "admin",
            "resolved": True,
        },
        [
            _assignment("admin", "open", "", "eva"),
            _priority("admin", "open", "medium", "low"),
            _status("admin", "open", "resolved"),
        ],
    ),
]


@pytest.mark.parametrize(
    ("initial", "actor", "changes", "expected", "events"),
    [case[1:] for case in CASES],
    ids=[case[0] for case in CASES],
)
def test_r896_update_fields_and_events(
    db: Session,
    recorded: list[dict[str, Any]],
    initial: dict[str, Any],
    actor: SimpleNamespace,
    changes: dict[str, Any],
    expected: dict[str, Any],
    events: list[dict[str, Any]],
) -> None:
    conversation = _conversation(db, **initial)

    result = svc.update_wiki_conversation(
        db,
        conversation_id=conversation.id,
        current_user=actor,
        payload=WikiConversationUpdate(**changes),
    )

    assert result is not None
    assert result.id == conversation.id
    db.expire_all()
    row = db.get(WikiConversation, conversation.id)
    observed = {
        "status": row.status,
        "priority": row.priority,
        "assigned_to": row.assigned_to,
        "reviewed": row.last_reviewed_at is not None,
        "resolved_by": row.resolved_by,
        "resolved": row.resolved_at is not None,
    }
    assert {key: observed[key] for key in expected} == expected
    assert recorded == events
    stored = db.query(WikiConversationEvent).filter_by(conversation_id=conversation.id).count()
    assert stored == len(events)


@pytest.mark.parametrize(
    ("actor", "changes"),
    [(BOB, {}), (BOB, {"assigned_to": "bob"}), (BOB, {"status": "resolved"})],
    ids=["empty", "assign", "status"],
)
def test_r896_non_owner_is_rejected_without_side_effects(
    db: Session,
    recorded: list[dict[str, Any]],
    actor: SimpleNamespace,
    changes: dict[str, Any],
) -> None:
    conversation = _conversation(db, assigned_to="carla")

    with pytest.raises(PermissionError, match="Permessi insufficienti"):
        svc.update_wiki_conversation(
            db,
            conversation_id=conversation.id,
            current_user=actor,
            payload=WikiConversationUpdate(**changes),
        )

    assert recorded == []
    db.rollback()
    row = db.get(WikiConversation, conversation.id)
    assert (row.status, row.assigned_to, row.last_reviewed_at) == ("open", "carla", None)


def test_r896_missing_conversation_returns_none(
    db: Session, recorded: list[dict[str, Any]]
) -> None:
    result = svc.update_wiki_conversation(
        db,
        conversation_id=uuid4(),
        current_user=ADMIN,
        payload=WikiConversationUpdate(assigned_to="x"),
    )

    assert result is None
    assert recorded == []


def test_r896_review_state_synced_and_committed(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    conversation = _conversation(db)
    order: list[str] = []
    original_sync = svc.sync_conversation_review_state
    original_commit = db.commit

    def sync_spy(session: Session, *, conversation: WikiConversation) -> None:
        order.append(f"sync:{conversation.assigned_to}")
        original_sync(session, conversation=conversation)

    def commit_spy() -> None:
        order.append("commit")
        original_commit()

    monkeypatch.setattr(svc, "sync_conversation_review_state", sync_spy)
    monkeypatch.setattr(db, "commit", commit_spy)

    svc.update_wiki_conversation(
        db,
        conversation_id=conversation.id,
        current_user=ALICE,
        payload=WikiConversationUpdate(assigned_to="zoe"),
    )

    # The update commits once after syncing; the trailing commit comes from the
    # read-back (governance config get-or-create) done by get_wiki_conversation.
    assert order == ["sync:zoe", "commit", "commit"]
