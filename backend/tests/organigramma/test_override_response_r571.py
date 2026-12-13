"""R571: caratterizzazione della risposta serializzata di ``override_response``.

Fissa ``target_label`` (e il resto del payload) per ogni combinazione di
target_type, id target None/valorizzati, persona/unita presente o assente e
``full_name`` None/valorizzato, oltre al prefetch quando ``people`` o
``units_by_id`` non sono passati.
"""

from __future__ import annotations

from datetime import UTC, datetime
from types import SimpleNamespace
from uuid import UUID

import pytest

from app.modules.organigramma.services import organigramma_service

CREATED = datetime(2026, 1, 1, tzinfo=UTC)
OVERRIDE_ID = UUID("00000000-0000-0000-0000-000000000571")
UNIT_ID = UUID("00000000-0000-0000-0000-0000000005a1")
VIEWER_ID = 10
TARGET_ID = 20


def _user(user_id: int, full_name: str | None) -> SimpleNamespace:
    return SimpleNamespace(
        id=user_id,
        full_name=full_name,
        username=f"user{user_id}",
        email=f"user{user_id}@example.test",
        role="viewer",
        is_active=True,
    )


def _override(
    target_type: str, target_user_id: int | None, target_org_unit_id: UUID | None
) -> SimpleNamespace:
    return SimpleNamespace(
        id=OVERRIDE_ID,
        viewer_user_id=VIEWER_ID,
        target_type=target_type,
        target_user_id=target_user_id,
        target_org_unit_id=target_org_unit_id,
        scope="read",
        motivo=None,
        valid_from=None,
        valid_to=None,
        is_active=True,
        created_at=CREATED,
        updated_at=CREATED,
    )


VIEWER = _user(VIEWER_ID, "Viewer Name")
VIEWER_JSON = {
    "user_id": VIEWER_ID,
    "full_name": "Viewer Name",
    "username": "user10",
    "email": "user10@example.test",
    "rbac_role": "viewer",
    "is_active": True,
}
UNIT = SimpleNamespace(id=UNIT_ID, nome="Settore Irriguo")

CASES = [
    # (id, target_type, target_user_id, target_org_unit_id, people, units, expected_label)
    (
        "user-full-name",
        "user",
        TARGET_ID,
        None,
        {TARGET_ID: _user(TARGET_ID, "Mario Rossi")},
        {},
        "Mario Rossi",
    ),
    (
        "user-no-full-name",
        "user",
        TARGET_ID,
        None,
        {TARGET_ID: _user(TARGET_ID, None)},
        {},
        "user20",
    ),
    (
        "user-empty-full-name",
        "user",
        TARGET_ID,
        None,
        {TARGET_ID: _user(TARGET_ID, "")},
        {},
        "user20",
    ),
    ("user-missing-person", "user", TARGET_ID, None, {}, {}, None),
    ("user-id-none", "user", None, None, {TARGET_ID: _user(TARGET_ID, "X")}, {}, None),
    ("user-id-none-with-unit", "user", None, UNIT_ID, {}, {UNIT_ID: UNIT}, None),
    ("unit-present", "org_unit", None, UNIT_ID, {}, {UNIT_ID: UNIT}, "Settore Irriguo"),
    ("unit-missing", "org_unit", None, UNIT_ID, {}, {}, None),
    ("unit-id-none", "org_unit", None, None, {}, {UNIT_ID: UNIT}, None),
    (
        "unit-id-none-with-user",
        "org_unit",
        TARGET_ID,
        None,
        {TARGET_ID: _user(TARGET_ID, "X")},
        {},
        None,
    ),
]


@pytest.mark.parametrize(
    ("target_type", "target_user_id", "target_org_unit_id", "people", "units", "expected_label"),
    [case[1:] for case in CASES],
    ids=[case[0] for case in CASES],
)
def test_override_response_serialized_payload(
    target_type, target_user_id, target_org_unit_id, people, units, expected_label
):
    override = _override(target_type, target_user_id, target_org_unit_id)
    response = organigramma_service.override_response(
        object(), override, people={VIEWER_ID: VIEWER, **people}, units_by_id=units
    )
    assert response.model_dump(mode="json", by_alias=True) == {
        "id": str(OVERRIDE_ID),
        "viewer_user_id": VIEWER_ID,
        "target_type": target_type,
        "target_user_id": target_user_id,
        "target_org_unit_id": str(target_org_unit_id) if target_org_unit_id else None,
        "scope": "read",
        "motivo": None,
        "valid_from": None,
        "valid_to": None,
        "is_active": True,
        "created_at": "2026-01-01T00:00:00Z",
        "updated_at": "2026-01-01T00:00:00Z",
        "status": "attivo",
        "viewer": VIEWER_JSON,
        "target_label": expected_label,
    }


def test_override_response_without_viewer_person():
    response = organigramma_service.override_response(
        object(), _override("org_unit", None, UNIT_ID), people={}, units_by_id={UNIT_ID: UNIT}
    )
    assert response.viewer is None
    assert response.target_label == "Settore Irriguo"


@pytest.mark.parametrize(
    ("target_user_id", "expected_ids", "expected_label"),
    [(TARGET_ID, {VIEWER_ID, TARGET_ID}, "Mario Rossi"), (None, {VIEWER_ID}, None)],
)
def test_override_response_prefetches_people_and_units(
    monkeypatch, target_user_id, expected_ids, expected_label
):
    calls: list[tuple[str, object]] = []
    people = {VIEWER_ID: VIEWER, TARGET_ID: _user(TARGET_ID, "Mario Rossi")}

    def fake_people(db, ids):
        calls.append(("people", set(ids)))
        return people

    def fake_units(db, structure_kind):
        calls.append(("units", structure_kind))
        return [UNIT]

    monkeypatch.setattr(organigramma_service.repo, "get_people_map", fake_people)
    monkeypatch.setattr(organigramma_service.repo, "list_units", fake_units)
    response = organigramma_service.override_response(
        object(), _override("user", target_user_id, None), structure_kind="riordino"
    )
    assert calls == [("people", expected_ids), ("units", "riordino")]
    assert response.target_label == expected_label
    assert response.viewer.user_id == VIEWER_ID


def test_build_tree_counts_only_active_assignments(monkeypatch):
    unit = SimpleNamespace(
        id=UNIT_ID,
        nome="Root",
        tipo="settore",
        parent_id=None,
        source="manuale",
        canvas_x=0,
        canvas_y=0,
        wc_area_id=None,
        legacy_team_id=None,
        is_active=True,
        sort_order=0,
    )
    assignments = [
        SimpleNamespace(active=False, org_unit_id=UNIT_ID),
        SimpleNamespace(active=True, org_unit_id=UNIT_ID),
    ]
    monkeypatch.setattr(organigramma_service.repo, "list_units", lambda db, structure_kind: [unit])
    monkeypatch.setattr(
        organigramma_service.repo, "list_assignments", lambda db, structure_kind: assignments
    )
    [root] = organigramma_service.build_tree(object())
    assert (root.person_count, root.child_count, root.children) == (1, 0, [])


def test_visibility_result_person_labels_and_primary_kept():
    visibility = SimpleNamespace(
        full=False,
        unit_via={UNIT_ID: "gerarchia"},
        unit_scope={UNIT_ID: "read"},
        person_ids={1, 2, 3},
        person_via={1: "gerarchia", 2: "gerarchia", 3: "gerarchia"},
        person_scope={1: "read", 2: "read", 3: "read"},
    )
    assignments = [
        SimpleNamespace(
            active=True, user_id=1, org_unit_id=UNIT_ID, is_primary=True, title="Primaria"
        ),
        SimpleNamespace(
            active=True, user_id=1, org_unit_id=UNIT_ID, is_primary=False, title="Secondaria"
        ),
    ]
    people = {1: _user(1, "Anna Bianchi"), 2: _user(2, None)}
    viewer = _user(VIEWER_ID, "Viewer Name")
    unit = SimpleNamespace(id=UNIT_ID, nome="Settore", tipo="settore", parent_id=None)
    with pytest.MonkeyPatch.context() as mp:
        mp.setattr(organigramma_service, "effective_visibility", lambda *args, **kwargs: visibility)
        mp.setattr(organigramma_service.repo, "list_units", lambda *args, **kwargs: [unit])
        mp.setattr(
            organigramma_service.repo, "list_assignments", lambda *args, **kwargs: assignments
        )
        mp.setattr(organigramma_service.repo, "get_people_map", lambda *args, **kwargs: people)
        result = organigramma_service.build_visibility_result(object(), viewer)
    assert [(p.user_id, p.full_name, p.title) for p in result.people] == [
        (3, None, None),
        (1, "Anna Bianchi", "Primaria"),
        (2, "user2", None),
    ]
