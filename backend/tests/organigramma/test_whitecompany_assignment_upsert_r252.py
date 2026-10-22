"""R252 characterization of the per-operator assignment upsert in ``sync_from_whitecompany``.

One rerun drives every branch of the upsert against the real SQLite test schema:

* locked link: only ``last_synced_at`` moves, the user is still deduplicated across charts;
* unlocked link with a live assignment: fields and link updated in place, no add/flush;
* unlocked link whose ``org_assignment_id`` points at a deleted assignment: falls back to the
  ``wc_operator_id`` lookup (create, or update when an assignment for the operator survives)
  and the link is reused;
* no link, assignment found by ``wc_operator_id``: update, add, flush and a new link;
* no link, no assignment: create, flush and a new link.

The exact sequence of session calls is pinned, so a change in the order of DB writes,
flushes or the ``_find_*_link`` lookups is caught.
"""

from __future__ import annotations

from uuid import uuid4

from sqlalchemy import delete

from app.modules.organigramma.models import OrgAssignment, OrgSourceLink, OrgUnit
from app.modules.organigramma.positions import position_code_from_title
from app.modules.organigramma.services import whitecompany_sync

from .test_whitecompany_unit_placement_r128 import _add_user_chart, _build_area_tree

# (wc_id, parent wc_id, role, username)
_CHART_ONE = [
    (100, None, "Dirigente", "locked"),
    (101, 100, "Capo settore", "linked"),
    (102, 100, "Capo sezione", "deleted"),
    (103, 100, "Staff", "dangling"),
    (104, 100, "Staff", "unlinked"),
]
# Chart rooted at area wc_id 4: the locked and linked users again (deduplicated) and a newcomer.
_CHART_FOUR = [
    (200, None, "Staff", "locked"),
    (201, None, "Staff", "linked"),
    (202, None, "Capo reparto", "newcomer"),
]


def _assignment_link(session, external_wc_id):
    return (
        session.query(OrgSourceLink)
        .filter(
            OrgSourceLink.entity_type == "org_assignment",
            OrgSourceLink.external_wc_id == external_wc_id,
        )
        .one_or_none()
    )


def _record_session_calls(monkeypatch, session, username_by_user_id):
    """Record session writes/lookups and the ``_find_*_link`` calls, from the first assignment."""
    events: list[tuple] = []
    recording = {"on": False}

    def spy(name, original, describe):
        def wrapper(*args, **kwargs):
            if recording["on"]:
                event = describe(*args)
                if event is not None:
                    events.append(event)
            return original(*args, **kwargs)

        monkeypatch.setattr(session, name, wrapper)

    def describe_add(obj):
        if isinstance(obj, OrgAssignment):
            return ("add", "OrgAssignment", username_by_user_id[obj.user_id])
        if isinstance(obj, OrgSourceLink):
            return ("add", "OrgSourceLink", obj.entity_type, obj.external_wc_id)
        return ("add", type(obj).__name__)

    def describe_scalar(stmt):
        entity = stmt.column_descriptions[0]["entity"].__name__
        return None if entity == "OrgSourceLink" else ("scalar", entity)

    spy("add", session.add, describe_add)
    spy("flush", session.flush, lambda *args: ("flush",))

    def describe_commit():
        # Session.commit flushes internally: stop recording so only the explicit calls show.
        recording["on"] = False
        return ("commit",)

    spy("commit", session.commit, describe_commit)
    spy("get", session.get, lambda model, _ident: ("get", model.__name__))
    spy("scalar", session.scalar, describe_scalar)

    original_assignment_link = whitecompany_sync._find_assignment_link
    original_unit_link = whitecompany_sync._find_unit_link

    def find_assignment_link(db, wc_id):
        recording["on"] = True
        events.append(("find_assignment_link", wc_id))
        return original_assignment_link(db, wc_id)

    def find_unit_link(db, wc_id):
        if recording["on"]:
            events.append(("find_unit_link", wc_id))
        return original_unit_link(db, wc_id)

    monkeypatch.setattr(whitecompany_sync, "_find_assignment_link", find_assignment_link)
    monkeypatch.setattr(whitecompany_sync, "_find_unit_link", find_unit_link)
    return events


def test_r252_assignment_upsert_branches(session, make_user, monkeypatch):
    actor = make_user("sync-actor")
    _build_area_tree(session)
    shared: dict = {}
    users = _add_user_chart(
        session, chart_wc_id=1, rows=_CHART_ONE, make_user=make_user, operators=shared
    )
    session.commit()

    first = whitecompany_sync.sync_from_whitecompany(session, user_id=None)
    assert (
        first.assignments_created,
        first.assignments_updated,
        first.assignments_skipped_locked,
    ) == (5, 0, 0)

    # Arrange the rerun: one state per upsert branch.
    session.expire_all()
    assignments = {row.user_id: row for row in session.query(OrgAssignment).all()}
    locked_link = _assignment_link(session, 100)
    locked_link.is_manual_locked = True
    locked_assignment = assignments[users[100].id]
    gruppo_misto = session.query(OrgUnit).filter(OrgUnit.nome == "Gruppo misto").one()
    locked_assignment.org_unit_id = gruppo_misto.id
    locked_assignment.title = "Titolo manuale"

    linked_assignment = assignments[users[101].id]
    linked_assignment.title = "Vecchio titolo"
    linked_assignment.active = False
    linked_assignment.is_primary = False
    linked_assignment.manager_user_id = None
    linked_assignment.source = "manual"
    linked_link = _assignment_link(session, 101)
    linked_link.wc_operator_id = None
    linked_link.wc_org_chart_entry_id = None

    deleted_link = _assignment_link(session, 102)
    deleted_link_id = deleted_link.id
    deleted_assignment_id = deleted_link.org_assignment_id
    session.execute(delete(OrgAssignment).where(OrgAssignment.id == deleted_assignment_id))

    dangling_link = _assignment_link(session, 103)
    dangling_link_id = dangling_link.id
    dangling_link.org_assignment_id = uuid4()
    dangling_assignment = assignments[users[103].id]
    dangling_assignment.source = "manual"

    unlinked_link = _assignment_link(session, 104)
    session.delete(unlinked_link)
    unlinked_assignment = assignments[users[104].id]
    unlinked_assignment.active = False
    session.commit()

    four = _add_user_chart(
        session, chart_wc_id=4, rows=_CHART_FOUR, make_user=make_user, operators=shared
    )
    session.commit()

    username_by_user_id = {user.id: name for name, user in shared.items()}
    events = _record_session_calls(monkeypatch, session, username_by_user_id)

    result = whitecompany_sync.sync_from_whitecompany(session, user_id=actor.id)

    assert (
        result.assignments_created,
        result.assignments_updated,
        result.assignments_skipped_locked,
    ) == (2, 3, 1)
    assert events == [
        ("find_assignment_link", 100),  # locked: no assignment access at all
        ("find_assignment_link", 101),
        ("get", "OrgAssignment"),  # linked update: no add, no flush
        ("find_assignment_link", 102),
        ("get", "OrgAssignment"),  # deleted assignment -> wc_operator lookup -> create
        ("scalar", "OrgAssignment"),
        ("add", "OrgAssignment", "deleted"),
        ("flush",),
        ("find_assignment_link", 103),
        ("get", "OrgAssignment"),  # dangling id -> wc_operator lookup -> update
        ("scalar", "OrgAssignment"),
        ("add", "OrgAssignment", "dangling"),
        ("flush",),
        ("find_assignment_link", 104),
        ("scalar", "OrgAssignment"),  # no link -> wc_operator lookup -> update + new link
        ("add", "OrgAssignment", "unlinked"),
        ("flush",),
        ("add", "OrgSourceLink", "org_assignment", 104),
        ("find_unit_link", 4),  # chart 4: root lookup (no area rows grouped under wc_id 4)
        ("get", "OrgUnit"),
        ("find_assignment_link", 202),  # 200/201 users already seen: skipped before lookup
        ("scalar", "OrgAssignment"),
        ("add", "OrgAssignment", "newcomer"),
        ("flush",),
        ("add", "OrgSourceLink", "org_assignment", 202),
        ("commit",),
    ]

    session.expire_all()
    units = {unit.id: unit.nome for unit in session.query(OrgUnit).all()}
    by_user = {row.user_id: row for row in session.query(OrgAssignment).all()}
    assert len(by_user) == 6

    def assert_synced(wc_id, user, *, unit_name, manager, created_by):
        row = by_user[user.id]
        entry_role = next(role for wc, _p, role, _u in _CHART_ONE + _CHART_FOUR if wc == wc_id)
        assert units[row.org_unit_id] == unit_name
        assert row.manager_user_id == manager
        assert row.title == entry_role
        assert row.position_code == position_code_from_title(entry_role)
        assert row.is_primary is True
        assert row.active is True
        assert row.source == "whitecompany"
        assert row.updated_by_user_id == actor.id
        assert row.created_by_user_id == created_by
        link = _assignment_link(session, wc_id)
        assert link.org_assignment_id == row.id
        assert link.wc_operator_id == row.wc_operator_id
        assert link.wc_org_chart_entry_id is not None
        assert link.last_synced_at is not None
        assert link.is_manual_locked is False
        return row, link

    # Locked: assignment untouched, link only re-synced.
    locked_row = by_user[users[100].id]
    assert units[locked_row.org_unit_id] == "Gruppo misto"
    assert locked_row.title == "Titolo manuale"
    assert locked_row.updated_by_user_id is None
    locked_link = _assignment_link(session, 100)
    assert locked_link.is_manual_locked is True
    assert locked_link.last_synced_at is not None

    boss = users[100].id
    _row, link = assert_synced(
        101, users[101], unit_name="Settore uno", manager=boss, created_by=None
    )
    assert link.wc_org_chart_entry_id is not None
    _row, link = assert_synced(
        102, users[102], unit_name="Sezione alfa", manager=boss, created_by=actor.id
    )
    assert link.id == deleted_link_id
    assert _row.id != deleted_assignment_id
    _row, link = assert_synced(
        103, users[103], unit_name="Settore uno", manager=boss, created_by=None
    )
    assert link.id == dangling_link_id
    assert_synced(104, users[104], unit_name="Settore due", manager=boss, created_by=None)
    assert_synced(202, four[202], unit_name="Settore due", manager=None, created_by=actor.id)

    # Deduplicated users in chart 4 got neither assignments nor links.
    assert _assignment_link(session, 200) is None
    assert _assignment_link(session, 201) is None
    assert (
        session.query(OrgSourceLink).filter(OrgSourceLink.entity_type == "org_assignment").count()
        == 6
    )
