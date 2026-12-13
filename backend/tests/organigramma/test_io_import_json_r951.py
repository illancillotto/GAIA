"""R951: characterization of the organigramma JSON import route.

Fixes, for merge and replace imports on both structure kinds, the response
counters, every row left in the three tables (including audit user ids and
parent links), the order of the emitted statements, and the rollback of a
failed import.
"""

from __future__ import annotations

from uuid import UUID

import pytest
from fastapi import HTTPException
from sqlalchemy import event, select
from sqlalchemy.exc import IntegrityError

from app.models.application_user import ApplicationUser, ApplicationUserRole
from app.modules.organigramma.models import OrgAssignment, OrgUnit, OrgVisibilityOverride
from app.modules.organigramma.routes.io import import_organigramma_json
from app.modules.organigramma.schemas import OrganigrammaSnapshot

U1 = UUID("00000000-0000-0000-0000-000000000001")
U2 = UUID("00000000-0000-0000-0000-000000000002")
U3 = UUID("00000000-0000-0000-0000-000000000003")
U_OLD = UUID("00000000-0000-0000-0000-0000000000aa")
U_OTHER = UUID("00000000-0000-0000-0000-0000000000bb")
A1 = UUID("10000000-0000-0000-0000-000000000001")
A2 = UUID("10000000-0000-0000-0000-000000000002")
A_OLD = UUID("10000000-0000-0000-0000-0000000000aa")
O1 = UUID("20000000-0000-0000-0000-000000000001")
O2 = UUID("20000000-0000-0000-0000-000000000002")
O_OLD = UUID("20000000-0000-0000-0000-0000000000aa")

SEEDER = "seeder"
IMPORTER = "importer"
WORKER = "worker"


def _unit(unit_id, nome, parent_id=None, **extra):
    return {"id": unit_id, "nome": nome, "tipo": "settore", "parent_id": parent_id, **extra}


def _assignment(assignment_id, org_unit_id, **extra):
    return {"id": assignment_id, "user_id": WORKER, "org_unit_id": org_unit_id, **extra}


def _override(override_id, **target):
    return {"id": override_id, "viewer_user_id": WORKER, "scope": "read", **target}


def _resolve(value, users):
    if isinstance(value, str) and value in users:
        return users[value]
    if isinstance(value, dict):
        return {key: _resolve(item, users) for key, item in value.items()}
    if isinstance(value, list | tuple):
        return type(value)(_resolve(item, users) for item in value)
    return value


def _seed_rows(kind, seeder_id, worker_id):
    return [
        OrgUnit(
            id=U1,
            structure_kind=kind,
            nome="Vecchia U1",
            tipo="direzione",
            sort_order=9,
            created_by_user_id=seeder_id,
            updated_by_user_id=seeder_id,
        ),
        OrgUnit(
            id=U_OLD,
            structure_kind=kind,
            nome="Fuori snapshot",
            tipo="settore",
            parent_id=U1,
            created_by_user_id=seeder_id,
            updated_by_user_id=seeder_id,
        ),
        OrgUnit(
            id=U_OTHER,
            structure_kind="altro",
            nome="Altra struttura",
            tipo="settore",
            created_by_user_id=seeder_id,
            updated_by_user_id=seeder_id,
        ),
        OrgAssignment(
            id=A1,
            structure_kind=kind,
            user_id=worker_id,
            org_unit_id=U1,
            title="Vecchio",
            created_by_user_id=seeder_id,
            updated_by_user_id=seeder_id,
        ),
        OrgAssignment(
            id=A_OLD,
            structure_kind=kind,
            user_id=worker_id,
            org_unit_id=U_OLD,
            title="Fuori",
            created_by_user_id=seeder_id,
            updated_by_user_id=seeder_id,
        ),
        OrgVisibilityOverride(
            id=O1,
            structure_kind=kind,
            viewer_user_id=worker_id,
            target_type="user",
            target_user_id=seeder_id,
            scope="read",
            motivo="vecchio",
            created_by_user_id=seeder_id,
            updated_by_user_id=seeder_id,
        ),
        OrgVisibilityOverride(
            id=O_OLD,
            structure_kind=kind,
            viewer_user_id=worker_id,
            target_type="org_unit",
            target_org_unit_id=U_OLD,
            scope="read",
            motivo="fuori",
            created_by_user_id=seeder_id,
            updated_by_user_id=seeder_id,
        ),
    ]


FULL_SNAPSHOT = {
    "units": [
        _unit(U2, "Figlia", parent_id=U1, sort_order=2, canvas_x=5, canvas_y=6, is_active=False),
        _unit(U1, "Radice", sort_order=1, source="whitecompany"),
        _unit(U3, "Nipote", parent_id=U2),
    ],
    "assignments": [
        _assignment(
            A2,
            U2,
            manager_user_id=SEEDER,
            title="Operaio",
            position_code="capo_reparto",
            is_primary=True,
        ),
        _assignment(A1, U1, title="Direttore", active=False),
    ],
    "overrides": [
        _override(O2, target_type="org_unit", target_org_unit_id=U3, motivo="nuovo"),
        _override(
            O1, target_type="user", target_user_id=IMPORTER, motivo="aggiornato", is_active=False
        ),
    ],
}

UNITS_ALL_NEW = [
    (U1, "Radice", "settore", None, True, 1, 0, 0, "whitecompany", IMPORTER, IMPORTER),
    (U2, "Figlia", "settore", U1, False, 2, 5, 6, "manuale", IMPORTER, IMPORTER),
    (U3, "Nipote", "settore", U2, True, 0, 0, 0, "manuale", IMPORTER, IMPORTER),
]
ASSIGNMENTS_ALL_NEW = [
    (A1, WORKER, U1, None, "Direttore", None, False, False, IMPORTER, IMPORTER),
    (A2, WORKER, U2, SEEDER, "Operaio", "capo_reparto", True, True, IMPORTER, IMPORTER),
]
OVERRIDES_ALL_NEW = [
    (O1, WORKER, "user", IMPORTER, None, "aggiornato", False, IMPORTER, IMPORTER),
    (O2, WORKER, "org_unit", None, U3, "nuovo", True, IMPORTER, IMPORTER),
]
OTHER_UNIT = (U_OTHER, "Altra struttura", "settore", None, True, 0, 0, 0, "manuale", SEEDER, SEEDER)

SELECTS = [
    "SELECT org_unit",
    "SELECT org_unit",
    "SELECT org_assignment",
    "SELECT org_visibility_override",
]
REPLACE_DELETES = [
    "DELETE org_visibility_override",
    "DELETE org_assignment",
    "UPDATE org_unit",
    "DELETE org_unit",
]

CASES = [
    (
        "merge_into_empty_creates_everything",
        "merge",
        "organigramma",
        False,
        FULL_SNAPSHOT,
        {
            "units_created": 3,
            "units_updated": 0,
            "assignments_created": 2,
            "assignments_updated": 0,
            "overrides_created": 2,
            "overrides_updated": 0,
        },
        UNITS_ALL_NEW,
        ASSIGNMENTS_ALL_NEW,
        OVERRIDES_ALL_NEW,
        [
            "SELECT org_unit",
            "INSERT org_unit",
            "SELECT org_unit",
            "UPDATE org_unit",
            "SELECT org_assignment",
            "INSERT org_assignment",
            "SELECT org_visibility_override",
            "INSERT org_visibility_override",
        ],
    ),
    (
        "merge_updates_existing_keeps_rows_outside_snapshot",
        "merge",
        "organigramma",
        True,
        FULL_SNAPSHOT,
        {
            "units_created": 2,
            "units_updated": 1,
            "assignments_created": 1,
            "assignments_updated": 1,
            "overrides_created": 1,
            "overrides_updated": 1,
        },
        [
            (U1, "Radice", "settore", None, True, 1, 0, 0, "whitecompany", SEEDER, IMPORTER),
            UNITS_ALL_NEW[1],
            UNITS_ALL_NEW[2],
            (U_OLD, "Fuori snapshot", "settore", U1, True, 0, 0, 0, "manuale", SEEDER, SEEDER),
            OTHER_UNIT,
        ],
        [
            (A1, WORKER, U1, None, "Direttore", None, False, False, SEEDER, IMPORTER),
            ASSIGNMENTS_ALL_NEW[1],
            (A_OLD, WORKER, U_OLD, None, "Fuori", None, False, True, SEEDER, SEEDER),
        ],
        [
            (O1, WORKER, "user", IMPORTER, None, "aggiornato", False, SEEDER, IMPORTER),
            OVERRIDES_ALL_NEW[1],
            (O_OLD, WORKER, "org_unit", None, U_OLD, "fuori", True, SEEDER, SEEDER),
        ],
        [
            "SELECT org_unit",
            "UPDATE org_unit",
            "INSERT org_unit",
            "SELECT org_unit",
            "UPDATE org_unit",
            "SELECT org_assignment",
            "UPDATE org_assignment",
            "INSERT org_assignment",
            "SELECT org_visibility_override",
            "UPDATE org_visibility_override",
            "INSERT org_visibility_override",
        ],
    ),
    (
        "replace_deletes_structure_kind_and_recreates_snapshot",
        "replace",
        "organigramma",
        True,
        FULL_SNAPSHOT,
        {
            "units_created": 3,
            "units_updated": 0,
            "assignments_created": 2,
            "assignments_updated": 0,
            "overrides_created": 2,
            "overrides_updated": 0,
        },
        [*UNITS_ALL_NEW, OTHER_UNIT],
        ASSIGNMENTS_ALL_NEW,
        OVERRIDES_ALL_NEW,
        [
            *REPLACE_DELETES,
            "SELECT org_unit",
            "INSERT org_unit",
            "SELECT org_unit",
            "UPDATE org_unit",
            "SELECT org_assignment",
            "INSERT org_assignment",
            "SELECT org_visibility_override",
            "INSERT org_visibility_override",
        ],
    ),
    (
        "merge_on_territoriale_ignores_organigramma_rows",
        "merge",
        "territoriale",
        True,
        {"units": [_unit(U2, "Solo", sort_order=4)], "assignments": [_assignment(A2, U2)]},
        {
            "units_created": 1,
            "units_updated": 0,
            "assignments_created": 1,
            "assignments_updated": 0,
            "overrides_created": 0,
            "overrides_updated": 0,
        },
        [
            (U1, "Vecchia U1", "direzione", None, True, 9, 0, 0, "manuale", SEEDER, SEEDER),
            (U2, "Solo", "settore", None, True, 4, 0, 0, "manuale", IMPORTER, IMPORTER),
            (U_OLD, "Fuori snapshot", "settore", U1, True, 0, 0, 0, "manuale", SEEDER, SEEDER),
            OTHER_UNIT,
        ],
        [
            (A1, WORKER, U1, None, "Vecchio", None, False, True, SEEDER, SEEDER),
            (A2, WORKER, U2, None, None, None, False, True, IMPORTER, IMPORTER),
            (A_OLD, WORKER, U_OLD, None, "Fuori", None, False, True, SEEDER, SEEDER),
        ],
        [
            (O1, WORKER, "user", SEEDER, None, "vecchio", True, SEEDER, SEEDER),
            (O_OLD, WORKER, "org_unit", None, U_OLD, "fuori", True, SEEDER, SEEDER),
        ],
        [
            "SELECT org_unit",
            "INSERT org_unit",
            "SELECT org_unit",
            "SELECT org_assignment",
            "INSERT org_assignment",
            "SELECT org_visibility_override",
        ],
    ),
    (
        "replace_with_empty_snapshot_only_deletes",
        "replace",
        "organigramma",
        True,
        {},
        {
            "units_created": 0,
            "units_updated": 0,
            "assignments_created": 0,
            "assignments_updated": 0,
            "overrides_created": 0,
            "overrides_updated": 0,
        },
        [OTHER_UNIT],
        [],
        [],
        [*REPLACE_DELETES, *SELECTS],
    ),
    (
        "merge_with_empty_snapshot_changes_nothing",
        "merge",
        "organigramma",
        False,
        {},
        {
            "units_created": 0,
            "units_updated": 0,
            "assignments_created": 0,
            "assignments_updated": 0,
            "overrides_created": 0,
            "overrides_updated": 0,
        },
        [],
        [],
        [],
        SELECTS,
    ),
]


@pytest.fixture
def users(make_user):
    return {name: make_user(f"r951-{name}").id for name in (SEEDER, IMPORTER, WORKER)}


@pytest.fixture
def statements(session):
    engine = session.get_bind()
    captured = []

    def _capture(conn, cursor, statement, parameters, context, executemany):
        words = statement.split()
        verb = words[0]
        if verb == "SELECT":
            table = words[words.index("FROM") + 1]
        elif verb == "UPDATE":
            table = words[1]
        else:
            table = words[2]
        captured.append(f"{verb} {table}")

    event.listen(engine, "before_cursor_execute", _capture)
    yield captured
    event.remove(engine, "before_cursor_execute", _capture)


def _rows(session):
    session.expire_all()
    units = [
        (
            u.id,
            u.nome,
            u.tipo,
            u.parent_id,
            u.is_active,
            u.sort_order,
            u.canvas_x,
            u.canvas_y,
            u.source,
            u.created_by_user_id,
            u.updated_by_user_id,
        )
        for u in session.scalars(select(OrgUnit).order_by(OrgUnit.id))
    ]
    assignments = [
        (
            a.id,
            a.user_id,
            a.org_unit_id,
            a.manager_user_id,
            a.title,
            a.position_code,
            a.is_primary,
            a.active,
            a.created_by_user_id,
            a.updated_by_user_id,
        )
        for a in session.scalars(select(OrgAssignment).order_by(OrgAssignment.id))
    ]
    overrides = [
        (
            o.id,
            o.viewer_user_id,
            o.target_type,
            o.target_user_id,
            o.target_org_unit_id,
            o.motivo,
            o.is_active,
            o.created_by_user_id,
            o.updated_by_user_id,
        )
        for o in session.scalars(select(OrgVisibilityOverride).order_by(OrgVisibilityOverride.id))
    ]
    return units, assignments, overrides


def _seed(session, users, kind="organigramma"):
    seeded_units = _seed_rows(kind, users[SEEDER], users[WORKER])
    session.add_all(seeded_units[:3])
    session.flush()
    session.add_all(seeded_units[3:])
    session.commit()


@pytest.mark.parametrize(
    ("mode", "kind", "seed", "payload", "response", "units", "assignments", "overrides", "sql"),
    [case[1:] for case in CASES],
    ids=[case[0] for case in CASES],
)
def test_import_writes_rows_counters_and_statements(
    session,
    users,
    statements,
    mode,
    kind,
    seed,
    payload,
    response,
    units,
    assignments,
    overrides,
    sql,
):
    if seed:
        _seed(session, users)
    snapshot = OrganigrammaSnapshot.model_validate(_resolve(payload, users))
    current_user = session.get(ApplicationUser, users[IMPORTER])
    statements.clear()

    result = import_organigramma_json(
        snapshot, session, current_user, mode=mode, structure_kind=kind
    )

    assert result.model_dump() == {"mode": mode, **response}
    assert statements == ["SELECT application_users", *sql]
    assert _rows(session) == (
        _resolve(units, users),
        _resolve(assignments, users),
        _resolve(overrides, users),
    )


FAILING_CASES = [
    (
        "replace_unit_id_owned_by_other_structure_kind",
        "replace",
        {"units": [_unit(U_OTHER, "Conflitto")]},
        IntegrityError,
    ),
    (
        "merge_assignment_id_owned_by_other_structure_kind",
        "merge",
        {"units": [_unit(U2, "Nuova")], "assignments": [_assignment(A1, U2)]},
        IntegrityError,
    ),
    (
        "replace_invalid_snapshot_rejected_before_writes",
        "replace",
        {"units": [_unit(U2, "Orfana", parent_id=U3)]},
        HTTPException,
    ),
]


@pytest.mark.parametrize(
    ("mode", "payload", "error"),
    [case[1:] for case in FAILING_CASES],
    ids=[case[0] for case in FAILING_CASES],
)
def test_failed_import_commits_nothing(session, users, mode, payload, error):
    _seed(session, users)
    session.execute(
        OrgAssignment.__table__.update()
        .where(OrgAssignment.id == A1)
        .values(structure_kind="altro")
    )
    session.commit()
    before = _rows(session)
    snapshot = OrganigrammaSnapshot.model_validate(_resolve(payload, users))
    current_user = session.get(ApplicationUser, users[IMPORTER])

    with pytest.raises(error):
        import_organigramma_json(
            snapshot, session, current_user, mode=mode, structure_kind="organigramma"
        )

    session.rollback()
    assert _rows(session) == before


AUTH_CASES = [
    ("super_admin_allowed", ApplicationUserRole.SUPER_ADMIN.value, True, 200),
    ("admin_with_organigramma_module_forbidden", ApplicationUserRole.ADMIN.value, True, 403),
    (
        "reviewer_without_organigramma_module_forbidden",
        ApplicationUserRole.REVIEWER.value,
        False,
        403,
    ),
]


@pytest.mark.parametrize(
    ("role", "module_organigramma", "status_code"),
    [case[1:] for case in AUTH_CASES],
    ids=[case[0] for case in AUTH_CASES],
)
def test_import_route_authorization(
    client, make_user, auth_header, role, module_organigramma, status_code
):
    make_user("r951-caller", role=role, module_organigramma=module_organigramma)

    response = client.post("/organigramma/io/import", json={}, headers=auth_header("r951-caller"))

    assert response.status_code == status_code
