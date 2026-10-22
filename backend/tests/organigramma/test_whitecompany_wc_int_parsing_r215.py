"""R215 characterization of how WhiteCompany numeric ids are read from ``source_field``.

``sync_from_whitecompany`` reads ``parent`` and ``depth`` in four places and accepts a value only
when it is non-empty and ``str.isdigit()``. The scenarios pin the same equivalence classes at
each site: missing, empty, signed (``-1``, ``+1``), zero, non-ASCII decimal digits (accepted by
``isdigit()`` and ``int()``) and superscript digits (accepted by ``isdigit()`` but rejected by
``int()``, so the sync raises ``ValueError``). They also pin when that ``ValueError`` surfaces
relative to the unit-link lookups, and that ``depth`` is not parsed for an area without a unit.
"""

from __future__ import annotations

import pytest
from sqlalchemy import select

from app.modules.accessi.wc_org_charts import WCOrgChart, WCOrgChartEntry
from app.modules.operazioni.models.wc_area import WCArea
from app.modules.organigramma.models import OrgAssignment, OrgUnit
from app.modules.organigramma.services import whitecompany_sync

from .test_whitecompany_unit_placement_r128 import _add_user_chart, _placement_by_wc_id

ARABIC_INDIC_ONE = "\u0661"
ARABIC_INDIC_TWO = "\u0662"
ARABIC_INDIC_THREE = "\u0663"
SUPERSCRIPT_TWO = "\u00b2"


def _record_unit_link_lookups(monkeypatch) -> list[int]:
    calls: list[int] = []
    original = whitecompany_sync._find_unit_link

    def spy(db, external_wc_id):
        calls.append(external_wc_id)
        return original(db, external_wc_id)

    monkeypatch.setattr(whitecompany_sync, "_find_unit_link", spy)
    return calls


def _area_source(*, parent: str | None = None, depth: str | None = None) -> str:
    parts = ["datasource_node", "chart=area"]
    if depth is not None:
        parts.append(f"depth={depth}")
    if parent is not None:
        parts.append(f"parent={parent}")
    return "|".join(parts)


def _add_area_chart(session, *, area_wc_ids, entries, chart_wc_id: int = 50) -> WCOrgChart:
    """area_wc_ids: wc ids that get a WCArea. entries: (wc_id, parent, depth) raw strings."""
    session.add_all(
        [WCArea(wc_id=wc_id, name=f"Area {wc_id}", is_district=False) for wc_id in area_wc_ids]
    )
    chart = WCOrgChart(wc_id=chart_wc_id, chart_type="area", name="Area chart")
    session.add(chart)
    session.flush()
    session.add_all(
        [
            WCOrgChartEntry(
                org_chart_id=chart.id,
                wc_id=wc_id,
                label=f"Area {wc_id}",
                source_field=_area_source(parent=parent, depth=depth),
                sort_order=index,
            )
            for index, (wc_id, parent, depth) in enumerate(entries)
        ]
    )
    session.flush()
    return chart


def _units_by_name(session) -> dict[str, OrgUnit]:
    session.expire_all()
    return {unit.nome: unit for unit in session.query(OrgUnit).all()}


def _area_rows(session, chart: WCOrgChart):
    return [
        (entry, chart)
        for entry in session.scalars(
            select(WCOrgChartEntry)
            .where(WCOrgChartEntry.org_chart_id == chart.id)
            .order_by(WCOrgChartEntry.sort_order)
        )
    ]


# --- area hierarchy phase: ``parent`` -> ``OrgUnit.parent_id`` --------------------------------


def test_r215_area_hierarchy_parent_value_classes(session):
    _add_area_chart(
        session,
        area_wc_ids=[1, 0, -1, 2, 3, 4, 5, 6, 7],
        entries=[
            (1, None, None),  # root
            (0, "1", None),  # plain digits
            (2, "", None),  # empty value: no parent
            (3, "-1", None),  # signed: rejected even though area -1 has a unit
            (4, "0", None),  # zero is a valid id, not a falsy miss
            (5, ARABIC_INDIC_TWO, None),  # non-ASCII decimal digit: parsed as 2
            (6, "+1", None),  # explicit plus sign: rejected
            (7, "abc", None),  # non-numeric
        ],
    )
    session.commit()

    whitecompany_sync.sync_from_whitecompany(session, user_id=None)

    units = _units_by_name(session)
    parent_name = {unit.id: name for name, unit in units.items()}
    assert {name: parent_name.get(unit.parent_id) for name, unit in units.items()} == {
        "Area 1": None,
        "Area 0": "Area 1",
        "Area -1": None,
        "Area 2": None,
        "Area 3": None,
        "Area 4": "Area 0",
        "Area 5": "Area 2",
        "Area 6": None,
        "Area 7": None,
    }


def test_r215_area_hierarchy_superscript_parent_raises_after_link_lookup(session, monkeypatch):
    _add_area_chart(
        session,
        area_wc_ids=[1, 2],
        entries=[(1, None, None), (2, SUPERSCRIPT_TWO, None)],
    )
    session.commit()
    calls = _record_unit_link_lookups(monkeypatch)

    with pytest.raises(ValueError):
        whitecompany_sync.sync_from_whitecompany(session, user_id=None)

    # Areas phase (1, 2), then hierarchy: root 1, entry 2 and the raise before any parent lookup.
    assert calls == [1, 2, 1, 2]


# --- per-chart area tree: ``parent`` -> children, ``depth`` -> unit depth ---------------------


def _synced_area_chart(session, *, area_wc_ids, entries):
    chart = _add_area_chart(session, area_wc_ids=area_wc_ids, entries=entries)
    session.commit()
    whitecompany_sync.sync_from_whitecompany(session, user_id=None)
    return chart


def test_r215_chart_tree_parent_and_depth_value_classes(session, monkeypatch):
    chart = _synced_area_chart(
        session,
        area_wc_ids=[1, 0, -1, 2, 3, 4, 5, 6],
        entries=[
            (1, None, "0"),  # root depth zero is recorded
            (2, "1", ARABIC_INDIC_THREE),  # child of root, depth 3
            (3, "0", ""),  # child of area 0, empty depth not recorded
            (0, "1", "-1"),  # child of root, signed depth not recorded
            (4, "-1", "2"),  # signed parent: not a child, depth still recorded
            (5, "", "+2"),  # empty parent: not a child, plus-signed depth not recorded
            (6, "1", "0"),  # child of root, depth zero recorded (not a falsy miss)
            # No WCArea, hence no unit: the parent is looked up, nothing is recorded and the
            # superscript depth is never parsed, so no ValueError.
            (9, "1", SUPERSCRIPT_TWO),
            (10, "abc", SUPERSCRIPT_TWO),
        ],
    )
    units = _units_by_name(session)
    name_by_id = {unit.id: name for name, unit in units.items()}
    calls = _record_unit_link_lookups(monkeypatch)

    placement = whitecompany_sync._build_chart_unit_placement(
        session, units["Area 1"], _area_rows(session, chart)
    )

    assert calls == [1, 2, 1, 3, 0, 0, 1, 4, 5, 6, 1, 9, 1, 10]
    assert {
        name_by_id[parent_id]: [name_by_id[unit.id] for unit in children]
        for parent_id, children in placement.child_units_by_parent_id.items()
    } == {"Area 1": ["Area 2", "Area 0", "Area 6"], "Area 0": ["Area 3"]}
    assert {
        name_by_id[unit_id]: depth for unit_id, depth in placement.unit_depth_by_id.items()
    } == {
        "Area 1": 0,
        "Area 2": 3,
        "Area 4": 2,
        "Area 6": 0,
    }


@pytest.mark.parametrize(
    ("source_field", "expected_calls"),
    [
        # Root-like row: the area unit is resolved, then the superscript depth raises.
        (_area_source(depth=SUPERSCRIPT_TWO), [2]),
        # Child row: area and parent are resolved, then the superscript depth raises.
        (_area_source(parent="1", depth=SUPERSCRIPT_TWO), [2, 1]),
        # Superscript parent: raises after the area lookup and before any parent lookup.
        (_area_source(parent=SUPERSCRIPT_TWO, depth="1"), [2]),
    ],
)
def test_r215_chart_tree_superscript_raises_after_lookups(
    session, monkeypatch, source_field, expected_calls
):
    chart = _synced_area_chart(
        session, area_wc_ids=[1, 2], entries=[(1, None, None), (2, "1", "1")]
    )
    units = _units_by_name(session)
    child_entry = session.scalar(
        select(WCOrgChartEntry).where(
            WCOrgChartEntry.org_chart_id == chart.id, WCOrgChartEntry.wc_id == 2
        )
    )
    child_entry.source_field = source_field
    calls = _record_unit_link_lookups(monkeypatch)

    with pytest.raises(ValueError):
        whitecompany_sync._build_chart_unit_placement(
            session, units["Area 1"], [(child_entry, chart)]
        )

    assert calls == expected_calls


# --- user chart: ``parent`` -> parent operator and manager ------------------------------------


def _managers_by_wc_id(session, users) -> dict[int, int | None]:
    session.expire_all()
    managers = {row.user_id: row.manager_user_id for row in session.query(OrgAssignment).all()}
    wc_id_by_user_id = {user.id: wc_id for wc_id, user in users.items()}
    return {wc_id: wc_id_by_user_id.get(managers[user.id]) for wc_id, user in users.items()}


def test_r215_user_chart_parent_value_classes(session, make_user):
    _add_area_chart(
        session,
        area_wc_ids=[1, 2],
        entries=[(1, None, "0"), (2, "1", "1")],
    )
    users = _add_user_chart(
        session,
        chart_wc_id=1,
        rows=[
            (0, None, "Dirigente", "zero"),
            (100, None, "Dirigente", "boss"),
            (101, "0", "Capo settore", "u101"),  # zero is a valid operator id
            (102, ARABIC_INDIC_ONE + "00", "Capo settore", "u102"),  # parsed as 100
            (103, "-100", "Capo settore", "u103"),  # signed: no parent operator
            (104, "", "Capo settore", "u104"),  # empty: no parent operator
            (105, "+100", "Capo settore", "u105"),  # plus-signed: no parent operator
        ],
        make_user=make_user,
    )
    session.commit()

    whitecompany_sync.sync_from_whitecompany(session, user_id=None)

    assert _managers_by_wc_id(session, users) == {
        0: None,
        100: None,
        101: 0,
        102: 100,
        103: None,
        104: None,
        105: None,
    }
    # Without a parent operator the row stays on the root unit; with one it is placed below.
    assert _placement_by_wc_id(session, users) == {
        0: "Area 1",
        100: "Area 1",
        101: "Area 2",
        102: "Area 2",
        103: "Area 1",
        104: "Area 1",
        105: "Area 1",
    }


def test_r215_user_chart_superscript_parent_raises(session, make_user):
    _add_area_chart(session, area_wc_ids=[1], entries=[(1, None, None)])
    _add_user_chart(
        session,
        chart_wc_id=1,
        rows=[(100, None, "Dirigente", "boss"), (101, SUPERSCRIPT_TWO, None, "u101")],
        make_user=make_user,
    )
    session.commit()

    with pytest.raises(ValueError):
        whitecompany_sync.sync_from_whitecompany(session, user_id=None)
