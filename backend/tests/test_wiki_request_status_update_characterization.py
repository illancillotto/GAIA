"""Characterization of ``apply_request_status_update`` (wiki request workflow).

Pins the ordered audit-event sequence, payloads, the two 422 errors, the
``""`` vs ``None`` storage semantics per field and the unconditional
``last_admin_update_at`` refresh. The fake session only exposes ``add`` and
``query``: any ``flush``/``commit`` from the service would raise.
"""

from __future__ import annotations

import json
import uuid
from datetime import datetime
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi import HTTPException

from app.models.application_user import ApplicationUser
from app.modules.wiki.models import WikiRequest, WikiRequestEvent
from app.modules.wiki.schemas import (
    WikiRequestMakeCanonicalInput,
    WikiRequestReopenInput,
    WikiRequestStatusUpdate,
)
from app.modules.wiki.services.request_workflow import (
    apply_request_status_update,
    build_request_dedupe_key,
    derive_request_type_from_category,
    make_request_canonical,
    mark_request_duplicate,
    reopen_request_for_user,
    request_similarity,
    unlink_request_duplicate,
)

ACTOR = SimpleNamespace(username="admin")


class _FakeQuery:
    def __init__(self, users: dict[str, Any]) -> None:
        self._users = users
        self._username: str | None = None

    def filter(self, expression: Any) -> _FakeQuery:
        self._username = expression.right.value
        return self

    def first(self) -> Any:
        return self._users.get(self._username)


class _FakeDb:
    def __init__(self, users: dict[str, Any] | None = None) -> None:
        self.added: list[Any] = []
        self.queries: list[Any] = []
        self._users = users or {}

    def add(self, obj: Any) -> None:
        self.added.append(obj)

    def query(self, model: Any) -> _FakeQuery:
        query = _FakeQuery(self._users)
        self.queries.append(model)
        return query


def _request(**overrides: Any) -> WikiRequest:
    values: dict[str, Any] = {
        "id": uuid.uuid4(),
        "user_question": "q",
        "status": "triaged",
        "priority": "medium",
        "severity": "medium",
        "assigned_to": None,
        "canonical_request_id": None,
        "resolution_message": None,
        "admin_notes": None,
        "external_ticket_key": None,
        "external_ticket_url": None,
        "delivery_status": None,
        "delivery_notes": None,
        "last_admin_update_at": None,
    }
    values.update(overrides)
    return WikiRequest(**values)


def _events(db: _FakeDb) -> list[tuple[str, str | None, str | None, str | None, Any]]:
    out = []
    for event in db.added:
        assert isinstance(event, WikiRequestEvent)
        payload = json.loads(event.payload_json) if event.payload_json is not None else None
        out.append(
            (event.event_type, event.actor_username, event.from_status, event.to_status, payload)
        )
    return out


def _apply(db: _FakeDb, req: WikiRequest, **fields: Any) -> None:
    apply_request_status_update(
        db, req=req, payload=WikiRequestStatusUpdate(**fields), current_user=ACTOR
    )


def test_full_update_emits_events_in_declared_order_with_exact_payloads() -> None:
    canonical_id = uuid.uuid4()
    req = _request(
        status="duplicate",
        canonical_request_id=canonical_id,
        assigned_to="alice",
        resolution_message="old res",
        admin_notes="old notes",
        external_ticket_key="OLD-1",
        external_ticket_url="https://old",
        delivery_status="planned",
        delivery_notes="old dn",
    )
    db = _FakeDb({"bob": SimpleNamespace(username="bob")})

    _apply(
        db,
        req,
        status="triaged",
        priority="high",
        severity="critical",
        assigned_to=" bob ",
        resolution_message="new res",
        admin_notes="new notes",
        external_ticket_key="NEW-2",
        external_ticket_url="https://new",
        delivery_status="released",
        delivery_notes="new dn",
    )

    assert _events(db) == [
        (
            "duplicate_cleared",
            "admin",
            None,
            None,
            {"previous_canonical_request_id": str(canonical_id)},
        ),
        ("status_changed", "admin", "duplicate", "triaged", None),
        ("priority_changed", "admin", None, None, {"from": "medium", "to": "high"}),
        ("severity_changed", "admin", None, None, {"from": "medium", "to": "critical"}),
        ("assignee_changed", "admin", None, None, {"from": "alice", "to": "bob"}),
        ("resolution_message_updated", "admin", None, None, None),
        ("notes_updated", "admin", None, None, None),
        ("external_ticket_key_updated", "admin", None, None, {"from": "OLD-1", "to": "NEW-2"}),
        ("external_ticket_url_updated", "admin", None, None, None),
        ("delivery_status_changed", "admin", None, None, {"from": "planned", "to": "released"}),
        ("delivery_notes_updated", "admin", None, None, None),
    ]
    assert all(event.request_id == req.id for event in db.added)
    assert len({event.id for event in db.added}) == len(db.added)
    assert db.queries == [ApplicationUser]
    assert (req.status, req.canonical_request_id, req.priority, req.severity, req.assigned_to) == (
        "triaged",
        None,
        "high",
        "critical",
        "bob",
    )
    assert (req.resolution_message, req.admin_notes, req.delivery_notes) == (
        "new res",
        "new notes",
        "new dn",
    )
    assert (req.external_ticket_key, req.external_ticket_url, req.delivery_status) == (
        "NEW-2",
        "https://new",
        "released",
    )
    assert isinstance(req.last_admin_update_at, datetime)


def test_empty_payload_emits_nothing_but_refreshes_last_admin_update() -> None:
    req = _request(status="pending", assigned_to="alice", admin_notes="n")
    db = _FakeDb()

    _apply(db, req)

    assert db.added == []
    assert db.queries == []
    assert (req.status, req.assigned_to, req.admin_notes) == ("pending", "alice", "n")
    assert req.last_admin_update_at is not None
    assert req.last_admin_update_at.tzinfo is not None


def test_unchanged_values_emit_no_events() -> None:
    req = _request(
        status="planned",
        priority="low",
        severity="high",
        assigned_to="bob",
        resolution_message="r",
        admin_notes="n",
        external_ticket_key="K",
        external_ticket_url="U",
        delivery_status="in_progress",
        delivery_notes="d",
    )
    db = _FakeDb({"bob": SimpleNamespace(username="bob")})

    _apply(
        db,
        req,
        status="planned",
        priority="low",
        severity="high",
        assigned_to="bob",
        resolution_message="r",
        admin_notes="n",
        external_ticket_key="K",
        external_ticket_url="U",
        delivery_status="in_progress",
        delivery_notes="d",
    )

    assert db.added == []
    assert db.queries == [ApplicationUser]
    assert req.last_admin_update_at is not None


@pytest.mark.parametrize(
    ("legacy", "target", "expected_events", "expected_status"),
    [
        ("pending", "new", [], "pending"),
        ("reviewed", "triaged", [], "reviewed"),
        ("done", "resolved", [], "done"),
        ("pending", "triaged", [("status_changed", "admin", "new", "triaged", None)], "triaged"),
        (None, "new", [], None),
    ],
)
def test_legacy_status_is_mapped_before_comparison(
    legacy: str | None, target: str, expected_events: list[Any], expected_status: str | None
) -> None:
    req = _request(status=legacy)
    db = _FakeDb()

    _apply(db, req, status=target)

    assert _events(db) == expected_events
    assert req.status == expected_status


def test_marking_duplicate_without_canonical_is_rejected_before_any_mutation() -> None:
    req = _request(status="triaged", priority="low")
    db = _FakeDb()

    with pytest.raises(HTTPException) as exc_info:
        _apply(db, req, status="duplicate", priority="urgent", admin_notes="x")

    assert exc_info.value.status_code == 422
    assert (
        exc_info.value.detail
        == "Per marcare una richiesta come duplicata usa il caso canonico dedicato."
    )
    assert db.added == []
    assert (req.status, req.priority, req.admin_notes, req.last_admin_update_at) == (
        "triaged",
        "low",
        None,
        None,
    )


def test_status_duplicate_with_canonical_keeps_canonical_and_skips_cleared_event() -> None:
    canonical_id = uuid.uuid4()
    req = _request(status="triaged", canonical_request_id=canonical_id)
    db = _FakeDb()

    _apply(db, req, status="duplicate")

    assert _events(db) == [("status_changed", "admin", "triaged", "duplicate", None)]
    assert req.canonical_request_id == canonical_id
    assert req.status == "duplicate"


def test_invalid_assignee_is_rejected_after_priority_and_severity_were_applied() -> None:
    req = _request(priority="low", severity="low", assigned_to="alice", admin_notes="keep")
    db = _FakeDb()

    with pytest.raises(HTTPException) as exc_info:
        _apply(
            db,
            req,
            status="planned",
            priority="high",
            severity="high",
            assigned_to="ghost",
            admin_notes="new",
        )

    assert exc_info.value.status_code == 422
    assert exc_info.value.detail == "Assegnatario non valido."
    assert [event[0] for event in _events(db)] == [
        "status_changed",
        "priority_changed",
        "severity_changed",
    ]
    assert (req.status, req.priority, req.severity) == ("planned", "high", "high")
    assert (req.assigned_to, req.admin_notes, req.last_admin_update_at) == ("alice", "keep", None)


@pytest.mark.parametrize(
    ("old", "value", "expected_assignee", "expected_events", "queried"),
    [
        (
            "alice",
            "   ",
            None,
            [("assignee_changed", "admin", None, None, {"from": "alice", "to": None})],
            False,
        ),
        (
            "alice",
            "",
            None,
            [("assignee_changed", "admin", None, None, {"from": "alice", "to": None})],
            False,
        ),
        (None, "  ", None, [], False),
        (
            None,
            "Bob",
            "bob",
            [("assignee_changed", "admin", None, None, {"from": None, "to": "bob"})],
            True,
        ),
    ],
)
def test_assignee_blank_clears_and_lookup_uses_stored_username(
    old: str | None,
    value: str,
    expected_assignee: str | None,
    expected_events: list[Any],
    queried: bool,
) -> None:
    req = _request(assigned_to=old)
    db = _FakeDb({"Bob": SimpleNamespace(username="bob")})

    _apply(db, req, assigned_to=value)

    assert req.assigned_to == expected_assignee
    assert _events(db) == expected_events
    assert bool(db.queries) is queried


@pytest.mark.parametrize(
    ("field", "old", "value", "stored", "expected_events"),
    [
        # Free text fields keep the raw value (including "") and compare blank-insensitively.
        ("resolution_message", None, "", "", []),
        ("resolution_message", "x", "", "", [("resolution_message_updated", None)]),
        ("resolution_message", "", "y", "y", [("resolution_message_updated", None)]),
        ("admin_notes", None, "", "", []),
        ("admin_notes", "", "n", "n", [("notes_updated", None)]),
        ("admin_notes", "n", "", "", [("notes_updated", None)]),
        ("delivery_notes", None, "", "", []),
        ("delivery_notes", "d", "", "", [("delivery_notes_updated", None)]),
        ("delivery_notes", None, "d", "d", [("delivery_notes_updated", None)]),
        # Ticket fields store "" as None and compare blank-insensitively.
        ("external_ticket_key", "", "", None, []),
        ("external_ticket_key", None, "", None, []),
        (
            "external_ticket_key",
            "K",
            "",
            None,
            [("external_ticket_key_updated", {"from": "K", "to": None})],
        ),
        (
            "external_ticket_key",
            "",
            "K2",
            "K2",
            [("external_ticket_key_updated", {"from": None, "to": "K2"})],
        ),
        (
            "external_ticket_key",
            None,
            "K2",
            "K2",
            [("external_ticket_key_updated", {"from": None, "to": "K2"})],
        ),
        ("external_ticket_url", "", "", None, []),
        ("external_ticket_url", "U", "", None, [("external_ticket_url_updated", None)]),
        ("external_ticket_url", None, "V", "V", [("external_ticket_url_updated", None)]),
        # Enumerated fields store the raw value and compare exactly.
        (
            "priority",
            "medium",
            "urgent",
            "urgent",
            [("priority_changed", {"from": "medium", "to": "urgent"})],
        ),
        ("priority", "", "low", "low", [("priority_changed", {"from": "", "to": "low"})]),
        ("severity", "low", "low", "low", []),
        (
            "severity",
            None,
            "critical",
            "critical",
            [("severity_changed", {"from": None, "to": "critical"})],
        ),
        (
            "delivery_status",
            None,
            "discovery",
            "discovery",
            [("delivery_status_changed", {"from": None, "to": "discovery"})],
        ),
        (
            "delivery_status",
            "",
            "wont_do",
            "wont_do",
            [("delivery_status_changed", {"from": "", "to": "wont_do"})],
        ),
        ("delivery_status", "released", "released", "released", []),
    ],
)
def test_single_field_matrix(
    field: str, old: Any, value: str, stored: Any, expected_events: list[Any]
) -> None:
    req = _request(**{field: old})
    db = _FakeDb()

    _apply(db, req, **{field: value})

    assert getattr(req, field) == stored
    assert [(event[0], event[4]) for event in _events(db)] == expected_events
    assert all(
        event[1] == "admin" and event[2] is None and event[3] is None for event in _events(db)
    )
    assert req.last_admin_update_at is not None


# --- Remaining branches of request_workflow.py (full-file coverage gate) ---


class _StubQuery:
    def __init__(self, first: Any = None, rows: list[Any] | None = None) -> None:
        self._first = first
        self._rows = rows or []

    def filter(self, *_args: Any) -> _StubQuery:
        return self

    def first(self) -> Any:
        return self._first

    def all(self) -> list[Any]:
        return self._rows


class _StubDb(_FakeDb):
    def __init__(self, first: Any = None, rows: list[Any] | None = None) -> None:
        super().__init__()
        self._stub = _StubQuery(first, rows)

    def query(self, model: Any) -> _StubQuery:  # type: ignore[override]
        self.queries.append(model)
        return self._stub


def test_derive_request_type_bug_report() -> None:
    assert derive_request_type_from_category("bug_report") == "bug_report"


def test_dedupe_key_without_question_and_with_wiki_requests_page() -> None:
    assert (
        build_request_dedupe_key(
            request_type="x",
            module_key=None,
            page_path=None,
            context_entity_key=None,
            user_question="  ",
        )
        is None
    )
    key = build_request_dedupe_key(
        request_type=" Bug ",
        module_key=None,
        page_path="/wiki/requests/123",
        context_entity_key=None,
        user_question="Errore stampa",
    )
    assert key == "bug|unknown|unknown|unknown|errore stampa"


def _similar(**overrides: Any) -> WikiRequest:
    values: dict[str, Any] = {
        "user_question": "",
        "desired_outcome": None,
        "observed_behavior": None,
        "expected_behavior": None,
        "request_type": "feature_request",
        "module_key": None,
        "page_path": None,
        "context_entity_key": None,
        "dedupe_key": None,
    }
    values.update(overrides)
    return WikiRequest(**values)


def test_request_similarity_branches() -> None:
    text = "stampa avviso fallisce sempre"
    assert request_similarity(_similar(), _similar(user_question=text)) == (
        0.0,
        "testo insufficiente",
    )
    same_key = request_similarity(
        _similar(user_question=text, dedupe_key="k"), _similar(user_question=text, dedupe_key="k")
    )
    assert same_key == (1.0, "contesto e testo quasi identici")
    entity = request_similarity(
        _similar(user_question="stampa avviso", context_entity_key="e"),
        _similar(user_question="stampa ruolo", context_entity_key="e"),
    )
    assert entity == (pytest.approx(0.78), "stessa entità e sintomi simili")
    overlap = request_similarity(
        _similar(user_question=text, request_type="a"),
        _similar(user_question=text + " ancora", request_type="b"),
    )
    assert overlap == (0.9, "descrizione molto simile")


def test_reopen_rejects_open_status() -> None:
    with pytest.raises(HTTPException) as exc_info:
        reopen_request_for_user(
            _FakeDb(),
            req=_request(status="triaged"),
            payload=WikiRequestReopenInput(),
            current_user=ACTOR,
        )
    assert exc_info.value.detail == "Lo stato attuale non consente la riapertura."


def test_mark_duplicate_self_and_already_duplicate_branches() -> None:
    req = _request(status="duplicate", admin_notes="keep")
    req.dedupe_key = "existing"
    with pytest.raises(HTTPException) as exc_info:
        mark_request_duplicate(
            _FakeDb(), req=req, canonical=req, admin_notes=None, current_user=ACTOR
        )
    assert exc_info.value.detail == "Una richiesta non può essere duplicata di se stessa."

    canonical = _request()
    db = _FakeDb()
    mark_request_duplicate(db, req=req, canonical=canonical, admin_notes=None, current_user=ACTOR)
    assert [event[0] for event in _events(db)] == ["marked_duplicate", "duplicate_linked"]
    assert (req.admin_notes, req.dedupe_key, req.canonical_request_id) == (
        "keep",
        "existing",
        canonical.id,
    )


def test_unlink_duplicate_branches() -> None:
    with pytest.raises(HTTPException) as exc_info:
        unlink_request_duplicate(_FakeDb(), req=_request(), current_user=ACTOR)
    assert exc_info.value.detail == "La richiesta non è collegata a un caso canonico."

    req = _request(status="planned", canonical_request_id=uuid.uuid4())
    db = _FakeDb()
    unlink_request_duplicate(db, req=req, current_user=ACTOR)
    assert [event[0] for event in _events(db)] == ["duplicate_unlinked"]
    assert (req.status, req.canonical_request_id) == ("planned", None)


def test_make_canonical_noop_when_already_canonical() -> None:
    target = _request()
    db = _StubDb()
    make_request_canonical(
        db, target=target, payload=WikiRequestMakeCanonicalInput(), current_user=ACTOR
    )
    assert db.added == []
    assert target.last_admin_update_at is None


def test_make_canonical_with_missing_canonical_keeps_target_family() -> None:
    target = _request(status="planned", canonical_request_id=uuid.uuid4(), admin_notes="keep")
    db = _StubDb(first=None, rows=[])
    make_request_canonical(
        db, target=target, payload=WikiRequestMakeCanonicalInput(), current_user=ACTOR
    )
    assert [event[0] for event in _events(db)] == ["canonical_promoted"]
    assert (target.status, target.canonical_request_id, target.admin_notes) == (
        "planned",
        None,
        "keep",
    )


def test_make_canonical_demotes_canonical_already_marked_duplicate() -> None:
    current = _request(status="duplicate")
    target = _request(status="triaged", canonical_request_id=current.id)
    db = _StubDb(first=current, rows=[target])
    make_request_canonical(
        db, target=target, payload=WikiRequestMakeCanonicalInput(), current_user=ACTOR
    )
    assert [event[0] for event in _events(db)] == ["canonical_promoted", "canonical_demoted"]
    assert (current.status, current.canonical_request_id) == ("duplicate", target.id)
