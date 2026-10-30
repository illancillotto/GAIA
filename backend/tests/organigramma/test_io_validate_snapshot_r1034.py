"""R1034: characterization of the optional references in snapshot validation.

Fixes that missing optional references (manager, parent) are never reported,
that every present reference is checked, which org unit lookups reach the
database, and that an override always carries exactly the target of its type.
"""

from __future__ import annotations

from uuid import UUID

import pytest
from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy import event

from app.modules.organigramma.models import OrgUnit
from app.modules.organigramma.routes.io import _validate_snapshot
from app.modules.organigramma.schemas import OrganigrammaSnapshot

U1 = UUID("00000000-0000-0000-0000-000000000001")
U2 = UUID("00000000-0000-0000-0000-000000000002")
DB_UNIT = UUID("30000000-0000-0000-0000-000000000001")
GHOST_UNIT = UUID("40000000-0000-0000-0000-000000000001")
A1 = UUID("10000000-0000-0000-0000-000000000001")
O1 = UUID("20000000-0000-0000-0000-000000000001")
O2 = UUID("20000000-0000-0000-0000-000000000002")
KNOWN = "known"
GHOST_USER = 910001


def _resolve(value, known_id):
    if value == KNOWN:
        return known_id
    if isinstance(value, dict):
        return {key: _resolve(item, known_id) for key, item in value.items()}
    if isinstance(value, list):
        return [_resolve(item, known_id) for item in value]
    return value


def _snapshot(known_id, *, manager=None, target_user=KNOWN, target_unit=U1, parent=None):
    payload = {
        "units": [
            {"id": U1, "nome": "Root", "tipo": "settore", "parent_id": None},
            {"id": U2, "nome": "Child", "tipo": "settore", "parent_id": parent},
        ],
        "assignments": [
            {"id": A1, "user_id": KNOWN, "org_unit_id": U1, "manager_user_id": manager},
        ],
        "overrides": [
            {
                "id": O1,
                "viewer_user_id": KNOWN,
                "target_type": "user",
                "target_user_id": target_user,
                "scope": "read",
            },
            {
                "id": O2,
                "viewer_user_id": KNOWN,
                "target_type": "org_unit",
                "target_org_unit_id": target_unit,
                "scope": "read",
            },
        ],
    }
    return OrganigrammaSnapshot.model_validate(_resolve(payload, known_id))


@pytest.fixture
def known_id(session, make_user):
    user_id = make_user("r1034-known").id
    session.add(OrgUnit(id=DB_UNIT, nome="Db unit", tipo="settore", structure_kind="organigramma"))
    session.commit()
    return user_id


VALID_CASES = [
    ("all_optional_references_missing", {}),
    ("present_manager_known", {"manager": KNOWN}),
    ("present_target_unit_in_snapshot", {"target_unit": U2}),
    ("present_target_unit_in_db", {"target_unit": DB_UNIT}),
    ("present_parent_in_snapshot", {"parent": U1}),
    (
        "every_optional_reference_present",
        {"manager": KNOWN, "target_unit": DB_UNIT, "parent": U1},
    ),
]


@pytest.mark.parametrize(
    "references", [case[1] for case in VALID_CASES], ids=[case[0] for case in VALID_CASES]
)
def test_missing_or_known_optional_references_pass(session, known_id, references):
    snapshot = _snapshot(known_id, **references)

    assert _validate_snapshot(snapshot, session) is None


INVALID_CASES = [
    (
        "unknown_manager",
        {"manager": GHOST_USER},
        f"Snapshot references unknown users: {GHOST_USER}",
    ),
    (
        "unknown_target_user",
        {"target_user": GHOST_USER},
        f"Snapshot references unknown users: {GHOST_USER}",
    ),
    (
        "unknown_target_unit",
        {"target_unit": GHOST_UNIT},
        f"Snapshot references unknown org units: {GHOST_UNIT}",
    ),
    (
        "unknown_parent",
        {"parent": GHOST_UNIT},
        f"Snapshot contains unknown parent unit references: {GHOST_UNIT}",
    ),
]


@pytest.mark.parametrize(
    ("references", "detail"),
    [case[1:] for case in INVALID_CASES],
    ids=[case[0] for case in INVALID_CASES],
)
def test_present_unknown_optional_reference_is_reported(session, known_id, references, detail):
    snapshot = _snapshot(known_id, **references)

    with pytest.raises(HTTPException) as exc_info:
        _validate_snapshot(snapshot, session)

    assert exc_info.value.status_code == 400
    assert exc_info.value.detail == detail


LOOKUP_CASES = [
    ("snapshot_units_only", {"target_unit": U2}, 0),
    ("one_external_unit", {"target_unit": DB_UNIT}, 1),
    ("default_snapshot", {}, 0),
]


@pytest.mark.parametrize(
    ("references", "org_unit_lookups"),
    [case[1:] for case in LOOKUP_CASES],
    ids=[case[0] for case in LOOKUP_CASES],
)
def test_only_units_outside_the_snapshot_are_looked_up(
    session, known_id, references, org_unit_lookups
):
    snapshot = _snapshot(known_id, **references)
    statements: list[str] = []

    def _record(conn, cursor, statement, parameters, context, executemany):
        statements.append(statement)

    engine = session.get_bind()
    event.listen(engine, "before_cursor_execute", _record)
    try:
        _validate_snapshot(snapshot, session)
    finally:
        event.remove(engine, "before_cursor_execute", _record)

    assert sum("FROM application_users \n" in sql for sql in statements) == 1
    assert sum("FROM org_unit \n" in sql for sql in statements) == org_unit_lookups
    assert len(statements) == 1 + org_unit_lookups


OVERRIDE_TARGET_CASES = [
    ("user_without_target", "user", None, None),
    ("user_with_both_targets", "user", 1, U1),
    ("org_unit_without_target", "org_unit", None, None),
    ("org_unit_with_both_targets", "org_unit", 1, U1),
    ("user_with_unit_target", "user", None, U1),
    ("org_unit_with_user_target", "org_unit", 1, None),
]


@pytest.mark.parametrize(
    ("target_type", "target_user_id", "target_org_unit_id"),
    [case[1:] for case in OVERRIDE_TARGET_CASES],
    ids=[case[0] for case in OVERRIDE_TARGET_CASES],
)
def test_snapshot_override_needs_exactly_the_target_of_its_type(
    target_type, target_user_id, target_org_unit_id
):
    override = {
        "id": O1,
        "viewer_user_id": 1,
        "target_type": target_type,
        "target_user_id": target_user_id,
        "target_org_unit_id": target_org_unit_id,
        "scope": "read",
    }

    with pytest.raises(ValidationError, match=f"target_type '{target_type}' richiede solo"):
        OrganigrammaSnapshot.model_validate({"overrides": [override]})
