"""R1028: caratterizzazione di ``build_visibility_result`` su SQLite sintetico.

Fissa, per viewer con ruoli e perimetri diversi (gerarchia, override su unita e su
persona, override scaduto, super_admin, nessuna visibilita), il risultato completo:
unita visibili (campi, ordine, via/scope), persone visibili (assegnazione scelta,
titolo, unita, via/scope, ordine) e la sequenza delle query emesse.
"""

from __future__ import annotations

import re
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import event

from app.models.application_user import ApplicationUser, ApplicationUserRole
from app.modules.organigramma.models import OrgAssignment, OrgUnit, OrgVisibilityOverride
from app.modules.organigramma.services import organigramma_service

BASE_TIME = datetime(2026, 1, 1, tzinfo=UTC)

USERS = (
    "boss",
    "alice",
    "bob",
    "carol",
    "dave",
    "erin",
    "ghost",
    "frank",
    "late",
    "nobody",
    "root_admin",
)

UNITS = (
    ("Direzione", "direzione", None),
    ("Settore Nord", "settore", "Direzione"),
    ("Reparto Alfa", "reparto", "Settore Nord"),
    ("Settore Sud", "settore", "Direzione"),
)

# (utente, unita, manager, titolo, is_primary, active), in ordine di created_at.
ASSIGNMENTS = (
    ("alice", "Settore Nord", "boss", "Operatrice", False, True),
    ("alice", "Reparto Alfa", "boss", "Referente", True, True),
    ("alice", "Settore Sud", None, "Ospite", True, True),
    ("bob", "Reparto Alfa", "boss", "Capo reparto", False, True),
    ("bob", "Settore Nord", "boss", "Secondo", False, True),
    ("carol", "Settore Sud", None, "Autista", False, True),
    ("dave", "Settore Nord", "boss", "Dimesso", True, False),
    ("dave", "Settore Sud", None, "Operaio", False, True),
    ("erin", "Settore Sud", None, None, True, True),
)

# (viewer, target_type, target utente, target unita, scope, finestra scaduta)
OVERRIDES = (
    ("frank", "org_unit", None, "Settore Sud", "read", False),
    ("frank", "user", "alice", None, "full", False),
    ("frank", "user", "ghost", None, "approve", False),
    ("late", "org_unit", None, "Direzione", "full", True),
)

EXPECTED_QUERIES = [
    "org_unit",
    "org_assignment",
    "org_visibility_override",
    "org_unit",
    "org_assignment",
]


def _seed(session) -> dict[str, ApplicationUser]:
    users: dict[str, ApplicationUser] = {}
    for username in USERS:
        role = (
            ApplicationUserRole.SUPER_ADMIN.value
            if username == "root_admin"
            else ApplicationUserRole.VIEWER.value
        )
        user = ApplicationUser(
            username=username,
            email=f"{username}@example.local",
            full_name=f"{username.title()} R1028",
            password_hash="synthetic",
            role=role,
            is_active=True,
        )
        session.add(user)
        users[username] = user
    session.flush()

    units: dict[str, OrgUnit] = {}
    for sort_order, (nome, tipo, parent) in enumerate(UNITS):
        unit = OrgUnit(
            nome=nome,
            tipo=tipo,
            parent_id=units[parent].id if parent else None,
            sort_order=sort_order,
        )
        session.add(unit)
        session.flush()
        units[nome] = unit
    session.add(OrgUnit(nome="Altra struttura", tipo="settore", structure_kind="altro"))

    for offset, (user, unit, manager, title, primary, active) in enumerate(ASSIGNMENTS):
        session.add(
            OrgAssignment(
                user_id=users[user].id,
                org_unit_id=units[unit].id,
                manager_user_id=users[manager].id if manager else None,
                title=title,
                is_primary=primary,
                active=active,
                created_at=BASE_TIME + timedelta(minutes=offset),
            )
        )

    for viewer, target_type, target_user, target_unit, scope, expired in OVERRIDES:
        session.add(
            OrgVisibilityOverride(
                viewer_user_id=users[viewer].id,
                target_type=target_type,
                target_user_id=users[target_user].id if target_user else None,
                target_org_unit_id=units[target_unit].id if target_unit else None,
                scope=scope,
                valid_to=BASE_TIME if expired else None,
            )
        )
    session.commit()
    return users


@pytest.fixture
def seeded(session) -> Iterator[tuple[object, dict[str, ApplicationUser]]]:
    yield session, _seed(session)


def _unit_names(session) -> dict[object, str]:
    return {unit.id: unit.nome for unit in session.query(OrgUnit).all()}


CASES = [
    pytest.param(
        "boss",
        False,
        [
            ("Reparto Alfa", "reparto", "Settore Nord", "gerarchia", None),
            ("Settore Nord", "settore", "Direzione", "gerarchia", None),
        ],
        [
            ("Alice R1028", "Referente", "Reparto Alfa", "gerarchia", "approve"),
            ("Bob R1028", "Capo reparto", "Reparto Alfa", "gerarchia", "approve"),
        ],
        id="manager-hierarchy",
    ),
    pytest.param(
        "frank",
        False,
        [
            ("Reparto Alfa", "reparto", "Settore Nord", "override", "full"),
            ("Settore Nord", "settore", "Direzione", "override", "full"),
            ("Settore Sud", "settore", "Direzione", "override", "read"),
        ],
        [
            ("Alice R1028", "Referente", "Reparto Alfa", "override", "full"),
            ("Bob R1028", "Capo reparto", "Reparto Alfa", "override", "full"),
            ("Carol R1028", "Autista", "Settore Sud", "override", "read"),
            ("Dave R1028", "Operaio", "Settore Sud", "override", "read"),
            ("Erin R1028", None, "Settore Sud", "override", "read"),
            ("Ghost R1028", None, None, "override", "approve"),
        ],
        id="override-unit-and-users",
    ),
    pytest.param(
        "root_admin",
        True,
        [
            ("Direzione", "direzione", None, "gerarchia", None),
            ("Reparto Alfa", "reparto", "Settore Nord", "gerarchia", None),
            ("Settore Nord", "settore", "Direzione", "gerarchia", None),
            ("Settore Sud", "settore", "Direzione", "gerarchia", None),
        ],
        [
            ("Alice R1028", "Referente", "Reparto Alfa", "gerarchia", "approve"),
            ("Bob R1028", "Capo reparto", "Reparto Alfa", "gerarchia", "approve"),
            ("Carol R1028", "Autista", "Settore Sud", "gerarchia", "approve"),
            ("Dave R1028", "Operaio", "Settore Sud", "gerarchia", "approve"),
            ("Erin R1028", None, "Settore Sud", "gerarchia", "approve"),
        ],
        id="super-admin-full",
    ),
    pytest.param("late", False, [], [], id="expired-override"),
    pytest.param("nobody", False, [], [], id="no-visibility"),
]


@pytest.mark.parametrize(("viewer", "full", "expected_units", "expected_people"), CASES)
def test_build_visibility_result_characterization(
    seeded, viewer, full, expected_units, expected_people
):
    session, users = seeded
    names = _unit_names(session)
    assert users[viewer].username == viewer  # carica il viewer prima di catturare le query
    statements: list[str] = []

    def _capture(_conn, _cursor, statement, _params, _context, _executemany):
        statements.append(re.search(r"\bFROM\s+(\w+)", statement).group(1))

    bind = session.get_bind()
    event.listen(bind, "before_cursor_execute", _capture)
    try:
        result = organigramma_service.build_visibility_result(session, users[viewer])
    finally:
        event.remove(bind, "before_cursor_execute", _capture)

    expected_query_count = len(EXPECTED_QUERIES) + (1 if expected_people else 0)
    assert statements[: len(EXPECTED_QUERIES)] == EXPECTED_QUERIES
    assert statements[len(EXPECTED_QUERIES) :] == (["application_users"] if expected_people else [])
    assert len(statements) == expected_query_count

    assert result.viewer.user_id == users[viewer].id
    assert result.viewer.username == viewer
    assert result.full is full
    assert [
        (u.nome, u.tipo, names.get(u.parent_id), u.via, u.scope) for u in result.units
    ] == expected_units
    assert [names[u.org_unit_id] for u in result.units] == [u[0] for u in expected_units]
    assert [
        (p.full_name, p.title, names.get(p.org_unit_id), p.via, p.scope) for p in result.people
    ] == expected_people
    assert {p.full_name: p.user_id for p in result.people} == {
        f"{name.title()} R1028": users[name].id
        for name in users
        if f"{name.title()} R1028" in {row[0] for row in expected_people}
    }
