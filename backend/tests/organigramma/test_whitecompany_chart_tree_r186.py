"""R186 characterization of the per-chart area tree used to place WhiteCompany operators.

The scenarios pin how ``sync_from_whitecompany`` turns the area chart rows grouped under a
user chart root into children and depths: missing depth, non-numeric parent, parent without a
unit and root depth, plus the exact order of the unit-link lookups issued while building it.
"""

from __future__ import annotations

from app.modules.organigramma.services import whitecompany_sync

from .test_whitecompany_unit_placement_r128 import (
    _add_user_chart,
    _build_area_tree,
    _placement_by_wc_id,
)

# (wc_id, name, parent wc_id, depth). Names carry no bucket prefix, so placement relies on
# the recorded children and depths only.
_EDGE_TREE = [
    (1, "Area tecnica", None, "x"),  # non-numeric root depth: root stays at depth 0
    (2, "Gruppo A", 1, None),  # child without depth: never depth-matched
    (3, "Gruppo B", 1, 1),  # child with depth 1
    (4, "Gruppo C", "abc", 1),  # non-numeric parent: depth only, never a child
    (5, "Gruppo D", 777, 1),  # parent without a unit: skipped
]


def _record_unit_link_lookups(monkeypatch) -> list[int]:
    calls: list[int] = []
    original = whitecompany_sync._find_unit_link

    def spy(db, external_wc_id):
        calls.append(external_wc_id)
        return original(db, external_wc_id)

    monkeypatch.setattr(whitecompany_sync, "_find_unit_link", spy)
    return calls


def test_r186_chart_tree_edge_rows(session, make_user, monkeypatch):
    _build_area_tree(session, tree=_EDGE_TREE)
    users = _add_user_chart(
        session,
        chart_wc_id=1,
        rows=[
            (100, None, "Dirigente", "a"),
            (101, 100, "Capo settore", "b"),  # bucket miss -> depth 1 -> Gruppo B
            (102, 100, None, "c"),  # child cursor 0 -> Gruppo A
            (103, 100, None, "d"),  # child cursor 1 -> Gruppo B
            (104, 100, None, "e"),  # cursor clamps: only A and B are children
        ],
        make_user=make_user,
    )
    session.commit()
    whitecompany_sync.sync_from_whitecompany(session, user_id=None)

    calls = _record_unit_link_lookups(monkeypatch)
    result = whitecompany_sync.sync_from_whitecompany(session, user_id=None)

    assert (result.assignments_created, result.assignments_updated) == (0, 5)
    assert _placement_by_wc_id(session, users) == {
        100: "Area tecnica",
        101: "Gruppo B",
        102: "Gruppo A",
        103: "Gruppo B",
        104: "Gruppo B",
    }
    # Areas phase (5), area hierarchy phase (5 + parents 1, 1), chart root (1), then the tree:
    # root, A + parent, B + parent, C (non-numeric parent), D + missing parent 777.
    assert calls == [1, 2, 3, 4, 5, 1, 2, 1, 3, 1, 4, 5, 777, 1, 1, 2, 1, 3, 1, 4, 5, 777]


def test_r186_chart_tree_numeric_root_depth(session, make_user):
    tree = [
        (1, "Area tecnica", None, 1),  # root recorded at depth 1
        (2, "Gruppo A", 1, 2),
    ]
    _build_area_tree(session, tree=tree)
    users = _add_user_chart(
        session,
        chart_wc_id=1,
        rows=[
            (100, None, "Dirigente", "a"),
            (101, 100, "Capo settore", "b"),  # target depth 1 <= root depth 1 -> root
            (102, 100, "Capo sezione", "c"),  # target depth 2 -> Gruppo A
        ],
        make_user=make_user,
    )
    session.commit()

    whitecompany_sync.sync_from_whitecompany(session, user_id=None)

    assert _placement_by_wc_id(session, users) == {
        100: "Area tecnica",
        101: "Area tecnica",
        102: "Gruppo A",
    }
