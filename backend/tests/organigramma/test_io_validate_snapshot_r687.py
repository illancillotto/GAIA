"""R687: characterization of the organigramma snapshot validation.

Fixes the exact status code, the exact error detail and which error wins when a
snapshot has several invalid parts at once, plus the valid snapshots that pass.
"""

from __future__ import annotations

from uuid import UUID

import pytest
from fastapi import HTTPException

from app.models.application_user import ApplicationUserRole
from app.modules.organigramma.models import OrgUnit
from app.modules.organigramma.routes.io import _validate_snapshot
from app.modules.organigramma.schemas import OrganigrammaSnapshot

U1 = UUID("00000000-0000-0000-0000-000000000001")
U2 = UUID("00000000-0000-0000-0000-000000000002")
U3 = UUID("00000000-0000-0000-0000-000000000003")
U9 = UUID("00000000-0000-0000-0000-000000000009")
UA = UUID("00000000-0000-0000-0000-00000000000a")
A1 = UUID("10000000-0000-0000-0000-000000000001")
A2 = UUID("10000000-0000-0000-0000-000000000002")
O1 = UUID("20000000-0000-0000-0000-000000000001")
O2 = UUID("20000000-0000-0000-0000-000000000002")
DB_UNIT = UUID("30000000-0000-0000-0000-000000000001")
DB_TERRITORIAL_UNIT = UUID("30000000-0000-0000-0000-000000000002")
KNOWN = "known"
GHOST_A = 900002
GHOST_B = 900001


def _unit(unit_id, parent_id=None):
    return {"id": unit_id, "nome": f"Unit {unit_id}", "tipo": "settore", "parent_id": parent_id}


def _assignment(assignment_id, user_id, org_unit_id, manager_user_id=None):
    return {
        "id": assignment_id,
        "user_id": user_id,
        "org_unit_id": org_unit_id,
        "manager_user_id": manager_user_id,
    }


def _user_override(override_id, viewer_user_id, target_user_id):
    return {
        "id": override_id,
        "viewer_user_id": viewer_user_id,
        "target_type": "user",
        "target_user_id": target_user_id,
        "scope": "read",
    }


def _unit_override(override_id, viewer_user_id, target_org_unit_id):
    return {
        "id": override_id,
        "viewer_user_id": viewer_user_id,
        "target_type": "org_unit",
        "target_org_unit_id": target_org_unit_id,
        "scope": "read",
    }


def _resolve(value, known_id):
    if value == KNOWN:
        return known_id
    if isinstance(value, dict):
        return {key: _resolve(item, known_id) for key, item in value.items()}
    if isinstance(value, list):
        return [_resolve(item, known_id) for item in value]
    return value


@pytest.fixture
def known_id(session, make_user):
    user_id = make_user("r687-known").id
    session.add_all(
        [
            OrgUnit(id=DB_UNIT, nome="Db unit", tipo="settore", structure_kind="organigramma"),
            OrgUnit(
                id=DB_TERRITORIAL_UNIT,
                nome="Territorial",
                tipo="settore",
                structure_kind="territoriale",
            ),
        ]
    )
    session.commit()
    return user_id


INVALID_CASES = [
    (
        "duplicate_units_win_over_everything",
        {
            "units": [_unit(U1, parent_id=U9), _unit(U1), _unit(U2), _unit(U2)],
            "assignments": [_assignment(A1, GHOST_A, UA), _assignment(A1, GHOST_A, UA)],
            "overrides": [
                _user_override(O1, GHOST_A, GHOST_B),
                _user_override(O1, GHOST_A, GHOST_B),
            ],
        },
        "organigramma",
        f"Snapshot contains duplicate unit ids: {U1}, {U2}",
    ),
    (
        "duplicate_assignments_win_over_overrides_and_references",
        {
            "units": [_unit(U1, parent_id=U9)],
            "assignments": [
                _assignment(A2, GHOST_A, UA),
                _assignment(A1, GHOST_A, UA),
                _assignment(A2, GHOST_A, UA),
                _assignment(A1, GHOST_A, UA),
            ],
            "overrides": [
                _user_override(O1, GHOST_A, GHOST_B),
                _user_override(O1, GHOST_A, GHOST_B),
            ],
        },
        "organigramma",
        f"Snapshot contains duplicate assignment ids: {A2}, {A1}",
    ),
    (
        "duplicate_overrides_win_over_references",
        {
            "units": [_unit(U1, parent_id=U9)],
            "assignments": [_assignment(A1, GHOST_A, UA)],
            "overrides": [
                _user_override(O2, GHOST_A, GHOST_B),
                _user_override(O2, GHOST_A, GHOST_B),
            ],
        },
        "organigramma",
        f"Snapshot contains duplicate override ids: {O2}",
    ),
    (
        "unknown_parents_sorted_win_over_users_and_units",
        {
            "units": [_unit(U1, parent_id=UA), _unit(U2, parent_id=U9), _unit(U3, parent_id=U9)],
            "assignments": [_assignment(A1, GHOST_A, DB_TERRITORIAL_UNIT)],
        },
        "organigramma",
        f"Snapshot contains unknown parent unit references: {U9}, {UA}",
    ),
    (
        "unknown_users_from_every_reference_sorted_win_over_units",
        {
            "units": [_unit(U1)],
            "assignments": [
                _assignment(A1, GHOST_A, UA, manager_user_id=GHOST_B),
                _assignment(A2, KNOWN, U1, manager_user_id=900004),
            ],
            "overrides": [
                _user_override(O1, 900003, 900005),
                _unit_override(O2, KNOWN, U9),
            ],
        },
        "organigramma",
        "Snapshot references unknown users: 900001, 900002, 900003, 900004, 900005",
    ),
    (
        "unknown_assignment_and_override_units_sorted_by_string",
        {
            "units": [_unit(U1)],
            "assignments": [_assignment(A1, KNOWN, UA), _assignment(A2, KNOWN, U1)],
            "overrides": [_unit_override(O1, KNOWN, U9)],
        },
        "organigramma",
        f"Snapshot references unknown org units: {U9}, {UA}",
    ),
    (
        "db_unit_of_other_structure_kind_is_unknown",
        {"assignments": [_assignment(A1, KNOWN, DB_TERRITORIAL_UNIT)]},
        "organigramma",
        f"Snapshot references unknown org units: {DB_TERRITORIAL_UNIT}",
    ),
    (
        "structure_kind_scopes_db_lookup",
        {"assignments": [_assignment(A1, KNOWN, DB_UNIT)]},
        "territoriale",
        f"Snapshot references unknown org units: {DB_UNIT}",
    ),
]


@pytest.mark.parametrize(
    ("payload", "structure_kind", "detail"),
    [case[1:] for case in INVALID_CASES],
    ids=[case[0] for case in INVALID_CASES],
)
def test_invalid_snapshot_raises_first_error_with_exact_detail(
    session, known_id, payload, structure_kind, detail
):
    snapshot = OrganigrammaSnapshot.model_validate(_resolve(payload, known_id))

    with pytest.raises(HTTPException) as exc_info:
        _validate_snapshot(snapshot, session, structure_kind=structure_kind)

    assert exc_info.value.status_code == 400
    assert exc_info.value.detail == detail


VALID_CASES = [
    ("empty_snapshot", {}, "organigramma"),
    (
        "units_only_with_internal_parents",
        {"units": [_unit(U1), _unit(U2, parent_id=U1)]},
        "organigramma",
    ),
    (
        "assignments_and_overrides_on_snapshot_and_db_units",
        {
            "units": [_unit(U1)],
            "assignments": [
                _assignment(A1, KNOWN, U1, manager_user_id=KNOWN),
                _assignment(A2, KNOWN, DB_UNIT),
            ],
            "overrides": [_user_override(O1, KNOWN, KNOWN), _unit_override(O2, KNOWN, DB_UNIT)],
        },
        "organigramma",
    ),
    (
        "territorial_db_unit_in_its_own_structure_kind",
        {"assignments": [_assignment(A1, KNOWN, DB_TERRITORIAL_UNIT)]},
        "territoriale",
    ),
]


@pytest.mark.parametrize(
    ("payload", "structure_kind"),
    [case[1:] for case in VALID_CASES],
    ids=[case[0] for case in VALID_CASES],
)
def test_valid_snapshot_passes(session, known_id, payload, structure_kind):
    snapshot = OrganigrammaSnapshot.model_validate(_resolve(payload, known_id))

    assert _validate_snapshot(snapshot, session, structure_kind=structure_kind) is None


def test_default_structure_kind_is_organigramma(session, known_id):
    snapshot = OrganigrammaSnapshot.model_validate(
        {"assignments": [_assignment(A1, known_id, DB_TERRITORIAL_UNIT)]}
    )

    with pytest.raises(HTTPException) as exc_info:
        _validate_snapshot(snapshot, session)

    assert exc_info.value.detail == f"Snapshot references unknown org units: {DB_TERRITORIAL_UNIT}"


def test_import_endpoint_returns_400_with_validation_detail(client, make_user, auth_header):
    make_user("r687-admin", role=ApplicationUserRole.SUPER_ADMIN.value)
    payload = {"units": [_unit(str(U1), parent_id=str(U9))]}

    response = client.post(
        "/organigramma/io/import?mode=merge", json=payload, headers=auth_header("r687-admin")
    )

    assert response.status_code == 400
    assert response.json() == {"detail": f"Snapshot contains unknown parent unit references: {U9}"}
