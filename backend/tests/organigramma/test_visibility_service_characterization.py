"""Caratterizzazione ampia del motore di visibilità (dati sintetici, nessun DB reale).

Fissa lo stato completo del risultato (provenienza e scope di unità e persone,
incluso l'ordine di inserimento delle persone) per combinazioni di ruolo,
gerarchia, assegnazioni multiple, unità senza responsabile e override.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from uuid import UUID

from app.modules.organigramma.services.visibility_service import (
    VIA_HIERARCHY as H,
)
from app.modules.organigramma.services.visibility_service import (
    VIA_OVERRIDE as O,
)
from app.modules.organigramma.services.visibility_service import (
    compute_visibility,
    effective_visibility,
)

NOW = datetime(2026, 6, 8, 12, 0, tzinfo=UTC)
NAIVE_NOW = NOW.replace(tzinfo=None)  # finestre naive (sqlite): normalizzate come UTC

# Albero sintetico:
#   ROOT -> DIR1 -> UFF1 -> SQ1
#   ROOT -> DIR2 -> UFF2
#   ISOLA (radice separata, senza responsabile)
ROOT, DIR1, DIR2, UFF1, UFF2, SQ1, ISOLA = (UUID(int=i) for i in range(1, 8))
UNKNOWN = UUID(int=99)


def unit(uid, parent=None):
    return SimpleNamespace(id=uid, parent_id=parent)


UNITS = [
    unit(ROOT),
    unit(DIR1, ROOT),
    unit(DIR2, ROOT),
    unit(UFF1, DIR1),
    unit(UFF2, DIR2),
    unit(SQ1, UFF1),
    unit(ISOLA),
]


def asg(user_id, org_unit_id, manager=None, active=True, **window):
    return SimpleNamespace(
        user_id=user_id, org_unit_id=org_unit_id, manager_user_id=manager, active=active, **window
    )


def ovr(
    viewer,
    target_type,
    *,
    user=None,
    org=None,
    scope="read",
    is_active=True,
    valid_from=None,
    valid_to=None,
):
    return SimpleNamespace(
        viewer_user_id=viewer,
        target_type=target_type,
        target_user_id=user,
        target_org_unit_id=org,
        scope=scope,
        is_active=is_active,
        valid_from=valid_from,
        valid_to=valid_to,
    )


# Popolazione sintetica condivisa:
#   100 direttore ROOT (nessun manager) ; 101 in DIR1 (manager 100)
#   102 in DIR2 (manager 100) ; 103 in UFF1 (manager 101) e anche in UFF2 (manager 102)
#   104 in SQ1 (manager 103) ; 105 in ISOLA (nessun manager)
#   106 in UFF2 con assegnazione inattiva (manager 102)
#   107 in SQ1 con assegnazione scaduta (manager 103)
ASSIGNMENTS = [
    asg(100, ROOT),
    asg(101, DIR1, manager=100),
    asg(102, DIR2, manager=100),
    asg(103, UFF1, manager=101),
    asg(103, UFF2, manager=102),
    asg(104, SQ1, manager=103),
    asg(105, ISOLA),
    asg(106, UFF2, manager=102, active=False),
    asg(107, SQ1, manager=103, valid_to=NOW - timedelta(days=1)),
]


def run(viewer, *, admin=False, overrides=(), assignments=ASSIGNMENTS, units=UNITS, now=NOW):
    return compute_visibility(
        viewer_id=viewer,
        is_super_admin=admin,
        units=units,
        assignments=assignments,
        overrides=list(overrides),
        now=now,
    )


def state(result):
    return (
        result.full,
        dict(result.unit_via),
        dict(result.unit_scope),
        list(result.person_via.items()),
        dict(result.person_scope),
    )


def test_super_admin_sees_all_units_and_active_people_ignoring_overrides():
    overrides = [
        ovr(1, "user", user=999, scope="full"),
        ovr(1, "org_unit", org=ISOLA, scope="full"),
    ]
    result = run(1, admin=True, overrides=overrides)
    all_units = {u.id: H for u in UNITS}
    assert state(result) == (
        True,
        all_units,
        dict.fromkeys(all_units),
        [(100, H), (101, H), (102, H), (103, H), (104, H), (105, H)],
        dict.fromkeys(range(100, 106), "approve"),
    )


def test_top_manager_sees_cascade_but_not_isolated_unit_nor_self_unit():
    result = run(100)
    units = {DIR1: H, UFF1: H, SQ1: H, DIR2: H, UFF2: H}
    assert result.full is False
    assert result.unit_via == units
    assert result.unit_scope == dict.fromkeys(units)
    assert sorted(result.person_via.items()) == [(101, H), (102, H), (103, H), (104, H)]
    assert result.person_scope == dict.fromkeys((101, 102, 103, 104), "approve")


def test_middle_manager_with_multiple_assignments_of_same_person():
    result = run(101)
    assert state(result) == (
        False,
        {UFF1: H, SQ1: H},
        {UFF1: None, SQ1: None},
        [(103, H), (104, H)],
        {103: "approve", 104: "approve"},
    )


def test_leaf_and_unmanaged_viewers_see_nothing():
    for viewer in (104, 105, 106, 107, 555):
        result = run(viewer)
        assert state(result) == (False, {}, {}, [], {})


def test_unit_without_manager_reachable_only_via_override():
    result = run(104, overrides=[ovr(104, "org_unit", org=ISOLA, scope="approve")])
    assert state(result) == (False, {ISOLA: O}, {ISOLA: "approve"}, [(105, O)], {105: "approve"})


def test_hierarchy_and_override_mix_with_scope_strengthening():
    overrides = [
        ovr(101, "org_unit", org=ROOT, scope="read"),
        ovr(101, "user", user=103, scope="full"),
        ovr(101, "user", user=105, scope="approve"),
    ]
    result = run(101, overrides=overrides)
    assert result.unit_via == {UFF1: H, SQ1: H, ROOT: O, DIR1: O, DIR2: O, UFF2: O, ISOLA: O}
    assert result.unit_scope == {
        UFF1: None,
        SQ1: None,
        ROOT: "read",
        DIR1: "read",
        DIR2: "read",
        UFF2: "read",
        ISOLA: "approve",
    }
    assert list(result.person_via.items()) == [
        (100, O),
        (101, O),
        (102, O),
        (103, H),
        (104, H),
        (105, O),
    ]
    assert result.person_scope == {
        100: "read",
        101: "read",
        102: "read",
        103: "full",
        104: "approve",
        105: "approve",
    }


def test_first_override_scope_wins_on_unit_but_person_takes_strongest():
    overrides = [
        ovr(9, "org_unit", org=UFF2, scope="read"),
        ovr(9, "org_unit", org=DIR2, scope="full"),
        ovr(9, "user", user=102, scope="approve"),
    ]
    result = run(9, overrides=overrides)
    assert state(result) == (
        False,
        {UFF2: O, DIR2: O},
        {UFF2: "read", DIR2: "full"},
        [(102, O), (103, O)],
        {102: "full", 103: "read"},
    )


def test_user_override_on_person_without_active_assignment_adds_only_person():
    overrides = [ovr(9, "user", user=106, scope="approve"), ovr(9, "user", user=777, scope="read")]
    result = run(9, overrides=overrides)
    assert state(result) == (False, {}, {}, [(106, O), (777, O)], {106: "approve", 777: "read"})


def test_user_override_with_multiple_assignments_adds_each_unit():
    result = run(9, overrides=[ovr(9, "user", user=103, scope="read")])
    assert state(result) == (
        False,
        {UFF1: O, UFF2: O},
        {UFF1: "read", UFF2: "read"},
        [(103, O)],
        {103: "read"},
    )


def test_malformed_unknown_and_foreign_overrides_are_ignored():
    overrides = [
        ovr(9, "org_unit", org=None, scope="full"),
        ovr(9, "user", user=None, scope="full"),
        ovr(9, "team", user=101, org=DIR1, scope="full"),
        ovr(9, "org_unit", org=UNKNOWN, scope="full"),
        ovr(8, "org_unit", org=ROOT, scope="full"),
        ovr(8, "user", user=101, scope="full"),
        ovr(9, "org_unit", org=ROOT, scope="full", is_active=False),
        ovr(9, "user", user=101, scope="full", is_active=False),
        ovr(9, "org_unit", org=ROOT, valid_from=NOW + timedelta(seconds=1)),
        ovr(9, "user", user=101, valid_to=NOW - timedelta(seconds=1)),
    ]
    assert state(run(9, overrides=overrides)) == (False, {}, {}, [], {})


def test_window_edges_are_inclusive_and_naive_windows_supported():
    overrides = [
        ovr(9, "org_unit", org=UFF1, valid_from=NAIVE_NOW, valid_to=NAIVE_NOW),
        ovr(9, "user", user=105, valid_from=NOW, valid_to=NOW + timedelta(days=1)),
    ]
    result = run(9, overrides=overrides)
    assert state(result) == (
        False,
        {UFF1: O, SQ1: O, ISOLA: O},
        {UFF1: "read", SQ1: "read", ISOLA: "read"},
        [(103, O), (104, O), (105, O)],
        {103: "read", 104: "read", 105: "read"},
    )


def test_future_assignment_and_inactive_manager_link_grant_nothing():
    assignments = [
        asg(201, UFF1, manager=9, valid_from=NOW + timedelta(days=1)),
        asg(202, UFF2, manager=9, active=False),
        asg(203, UFF2),
    ]
    assert state(run(9, assignments=assignments)) == (False, {}, {}, [], {})


def test_cyclic_tree_terminates_and_assignments_in_unknown_units_are_skipped():
    x, y = UUID(int=50), UUID(int=51)
    units = [unit(x, y), unit(y, x)]
    assignments = [asg(301, x, manager=9), asg(302, y), asg(303, UNKNOWN, manager=9)]
    result = run(9, assignments=assignments, units=units)
    assert state(result) == (
        False,
        {x: H, y: H},
        {x: None, y: None},
        [(301, H), (302, H)],
        dict.fromkeys((301, 302), "approve"),
    )


class _RecordingSession:
    """Sessione finta: registra le query e restituisce i risultati in ordine."""

    def __init__(self, *batches):
        self.statements = []
        self._batches = list(batches)

    def execute(self, statement):
        self.statements.append(statement)
        rows = self._batches.pop(0)
        return SimpleNamespace(scalars=lambda: SimpleNamespace(all=lambda: rows))


def test_effective_visibility_loads_units_assignments_overrides_in_order_and_delegates():
    overrides = [ovr(101, "user", user=105, scope="approve")]
    db = _RecordingSession(UNITS, ASSIGNMENTS, overrides)
    viewer = SimpleNamespace(id=101, is_super_admin=False)

    result = effective_visibility(db, viewer, NOW, structure_kind="sintetico")

    tables = [stmt.get_final_froms()[0].name for stmt in db.statements]
    assert tables == ["org_unit", "org_assignment", "org_visibility_override"]
    for stmt in db.statements:
        assert stmt.compile().params == {"structure_kind_1": "sintetico"}
    assert state(result) == state(run(101, overrides=overrides))
