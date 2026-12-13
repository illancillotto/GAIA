"""Characterization of riordino ``check_deadlines`` (R420).

A recording fake session pins the exact queries, their order, the dedup lookups,
the created notifications and the final flush. The clock is a fixed instant.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from typing import Any
from unittest.mock import patch
from uuid import UUID

import pytest
from sqlalchemy.dialects import sqlite

from app.modules.riordino.services import notification_service as svc

NOW = datetime(2026, 3, 10, 0, 30, tzinfo=UTC)
MODULE = "app.modules.riordino.services.notification_service"
P = {
    name: UUID(int=index)
    for index, name in enumerate(("p1", "p2", "p3", "p4", "p5", "p6"), start=1)
}
NAMES = {value: key for key, value in P.items()}


def sql(statement: Any) -> str:
    return str(statement.compile(dialect=sqlite.dialect(), compile_kwargs={"literal_binds": True}))


class FakeDb:
    def __init__(self, steps: list[SimpleNamespace], existing: set[tuple] = frozenset()) -> None:
        self.steps = steps
        self.existing = existing
        self.trace: list[tuple] = []

    def scalars(self, statement: Any) -> list[SimpleNamespace]:
        self.trace.append(("scalars", sql(statement)))
        return iter(self.steps)

    def scalar(self, statement: Any) -> object | None:
        params = statement.compile().params
        key = tuple(params[name] for name in sorted(params))
        self.trace.append(("scalar", key, sql(statement)))
        return object() if key in self.existing else None

    def add(self, obj: Any) -> None:
        self.trace.append(("add", obj.user_id, NAMES[obj.practice_id], obj.type, obj.message))

    def flush(self) -> None:
        self.trace.append(("flush",))


def step(code: str, practice: str = "p1", owner: int | None = 5, **attrs: Any) -> SimpleNamespace:
    values = {"due_at": None, "started_at": None, "completed_at": None}
    values.update(attrs)
    return SimpleNamespace(code=code, practice_id=P[practice], owner_user_id=owner, **values)


def run(steps: list[SimpleNamespace], existing: set[tuple] = frozenset()) -> tuple[list, FakeDb]:
    db = FakeDb(steps, existing)
    with patch(f"{MODULE}.utcnow", return_value=NOW):
        created = svc.check_deadlines(db)
    return created, db


def lookup(owner: int, practice: str, message: str) -> tuple:
    return (message, P[practice], owner)


def actions(db: FakeDb) -> list[tuple]:
    return [entry[:2] if entry[0] == "scalar" else entry for entry in db.trace[1:]]


def test_steps_query_filters_open_statuses():
    _, db = run([])
    kind, statement = db.trace[0]
    assert kind == "scalars"
    assert statement.startswith("SELECT riordino_steps.id")
    assert statement.endswith("WHERE riordino_steps.status IN ('todo', 'in_progress')")
    assert db.trace[1:] == [("flush",)]


def test_dedup_query_shape():
    _, db = run([step("X", due_at=NOW + timedelta(days=7))])
    kind, key, statement = db.trace[1]
    assert kind == "scalar"
    assert key == lookup(5, "p1", "Scadenza step X tra 7 giorni")
    assert statement.endswith(
        "WHERE riordino_notifications.user_id = 5 AND riordino_notifications.practice_id = '00000000000000000000000000000001' "
        "AND riordino_notifications.message = 'Scadenza step X tra 7 giorni'"
    )


def test_default_thresholds_use_due_at_and_calendar_days():
    steps = [
        step("A", due_at=datetime(2026, 3, 17, 23, 59, tzinfo=UTC)),
        step("B", due_at=NOW + timedelta(days=1)),
        step("C", due_at=NOW + timedelta(days=3)),
        step("D", due_at=NOW + timedelta(days=30)),
        step("E", due_at=NOW - timedelta(days=1)),
        step("F", started_at=NOW, due_at=NOW + timedelta(days=30)),
    ]
    created, db = run(steps)
    assert [(n.user_id, NAMES[n.practice_id], n.type, n.message) for n in created] == [
        (5, "p1", "deadline_warning", "Scadenza step A tra 7 giorni"),
        (5, "p1", "deadline_warning", "Scadenza step B tra 1 giorni"),
    ]
    assert actions(db) == [
        ("scalar", lookup(5, "p1", "Scadenza step A tra 7 giorni")),
        ("add", 5, "p1", "deadline_warning", "Scadenza step A tra 7 giorni"),
        ("scalar", lookup(5, "p1", "Scadenza step B tra 1 giorni")),
        ("add", 5, "p1", "deadline_warning", "Scadenza step B tra 1 giorni"),
        ("flush",),
    ]


def test_missing_deadline_or_owner_skips_without_lookup():
    steps = [
        step("A"),
        step("B", owner=None, due_at=NOW + timedelta(days=7)),
        step("F1_OSSERVAZIONI", owner=None, started_at=NOW - timedelta(days=60)),
        step("F1_OSSERVAZIONI", owner=0, started_at=NOW - timedelta(days=60)),
    ]
    created, db = run(steps)
    assert created == []
    assert actions(db) == [("flush",)]


def test_osservazioni_deadline_from_start_with_own_thresholds():
    steps = [
        step(
            "F1_OSSERVAZIONI",
            "p1",
            started_at=NOW - timedelta(days=60),
            due_at=NOW + timedelta(days=7),
        ),
        step("F1_OSSERVAZIONI", "p2", started_at=NOW - timedelta(days=83)),
        step("F1_OSSERVAZIONI", "p3", started_at=NOW - timedelta(days=89)),
        step("F1_OSSERVAZIONI", "p4", started_at=NOW - timedelta(days=85)),
        step("F1_OSSERVAZIONI", "p5", due_at=NOW + timedelta(days=30)),
        step("F1_OSSERVAZIONI", "p6", due_at=NOW + timedelta(days=7)),
    ]
    created, _ = run(steps)
    assert [(NAMES[n.practice_id], n.message) for n in created] == [
        ("p1", "Scadenza step F1_OSSERVAZIONI tra 30 giorni"),
        ("p2", "Scadenza step F1_OSSERVAZIONI tra 7 giorni"),
        ("p3", "Scadenza step F1_OSSERVAZIONI tra 1 giorni"),
        ("p6", "Scadenza step F1_OSSERVAZIONI tra 7 giorni"),
    ]


def test_trascrizione_deadline_from_same_practice_decree():
    steps = [
        step("F1_RISOLUZIONE", "p1", owner=None, completed_at=NOW - timedelta(days=29)),
        step("F1_RISOLUZIONE", "p2", owner=None),
        step("F1_TRASCRIZIONE", "p1", due_at=NOW + timedelta(days=7)),
        step("F1_TRASCRIZIONE", "p2", due_at=NOW + timedelta(days=7)),
        step("F1_TRASCRIZIONE", "p3", due_at=NOW + timedelta(days=1)),
        step("F1_OSSERVAZIONI", "p1", due_at=NOW + timedelta(days=1)),
        step("F1_RISOLUZIONE", "p4", owner=None, completed_at=NOW - timedelta(days=23)),
        step("F1_TRASCRIZIONE", "p4"),
        step("F1_TRASCRIZIONE", "p5", started_at=NOW - timedelta(days=83)),
    ]
    created, _ = run(steps)
    assert [(NAMES[n.practice_id], n.message) for n in created] == [
        ("p1", "Scadenza step F1_TRASCRIZIONE tra 1 giorni"),
        ("p2", "Scadenza step F1_TRASCRIZIONE tra 7 giorni"),
        ("p3", "Scadenza step F1_TRASCRIZIONE tra 1 giorni"),
        ("p1", "Scadenza step F1_OSSERVAZIONI tra 1 giorni"),
        ("p4", "Scadenza step F1_TRASCRIZIONE tra 7 giorni"),
    ]


def test_existing_notification_is_not_duplicated():
    steps = [
        step("A", "p1", due_at=NOW + timedelta(days=7)),
        step("A", "p2", due_at=NOW + timedelta(days=7)),
    ]
    existing = {lookup(5, "p1", "Scadenza step A tra 7 giorni")}
    created, db = run(steps, existing)
    assert [NAMES[n.practice_id] for n in created] == ["p2"]
    assert actions(db) == [
        ("scalar", lookup(5, "p1", "Scadenza step A tra 7 giorni")),
        ("scalar", lookup(5, "p2", "Scadenza step A tra 7 giorni")),
        ("add", 5, "p2", "deadline_warning", "Scadenza step A tra 7 giorni"),
        ("flush",),
    ]


def test_list_notifications_query_order():
    db = FakeDb([])
    assert svc.list_notifications(db, 9) == []
    kind, statement = db.trace[0]
    assert kind == "scalars"
    assert statement.endswith(
        "WHERE riordino_notifications.user_id = 9 "
        "ORDER BY riordino_notifications.is_read ASC, riordino_notifications.created_at DESC"
    )


class GetDb(FakeDb):
    def __init__(self, notification: SimpleNamespace | None) -> None:
        super().__init__([])
        self.notification = notification

    def get(self, model: Any, notification_id: Any) -> SimpleNamespace | None:
        self.trace.append(("get", model.__name__, notification_id))
        return self.notification


def test_mark_read_sets_flag_and_flushes():
    notification = SimpleNamespace(user_id=3, is_read=False)
    db = GetDb(notification)
    assert svc.mark_read(db, "n1", 3) is notification
    assert notification.is_read is True
    assert db.trace == [("get", "RiordinoNotification", "n1"), ("flush",)]


def test_mark_read_rejects_missing_or_foreign_notification():
    for notification in (None, SimpleNamespace(user_id=4, is_read=False)):
        db = GetDb(notification)
        with pytest.raises(ValueError, match="Notification not found"):
            svc.mark_read(db, "n1", 3)
        assert db.trace == [("get", "RiordinoNotification", "n1")]
