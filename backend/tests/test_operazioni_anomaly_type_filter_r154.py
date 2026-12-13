"""R154 characterization: the anomalies ``type`` filter selects sections in isolation."""

from datetime import UTC, datetime, timedelta
from itertools import pairwise

import pytest
import test_operazioni_analytics as existing
from test_operazioni_analytics_characterization import database as database
from test_operazioni_analytics_characterization import driver as driver
from test_operazioni_anomaly_id_maps_r110 import _anomalies, _recorded_selects, _seed_every_id_map

from app.modules.operazioni.models.vehicles import VehicleAssignment, WCRefuelEvent

# Slice of the R110 21-SELECT sequence issued by each section, in emission order.
_SECTION_SELECT_SPANS = {
    "orphan_session": (0, 3),
    "driver_mismatch": (3, 7),
    "excessive_fuel": (7, 9),
    "unmatched_refuel": (9, 10),
    "hours_discrepancy": (10, 12),
    "inactive_vehicle": (12, 13),
    "inactive_operator": (13, 18),
    "orphan_fuel_card": (18, 21),
}


def _seed_every_type(session, driver):
    """Extend the R110 seed so each of the 8 sections emits at least one item."""
    seeded = _seed_every_id_map(session, driver)
    now = datetime.now(UTC).replace(tzinfo=None)
    other = existing._make_user(session, "r154-assigned")
    session.add(
        VehicleAssignment(
            vehicle_id=seeded["vehicle"].id,
            assignment_target_type="operator",
            operator_user_id=other.id,
            assigned_by_user_id=driver.id,
            start_at=now - timedelta(days=60),
            end_at=None,
        )
    )
    session.add(
        WCRefuelEvent(wc_id=15401, fueled_at=now - timedelta(days=4), vehicle_code="R154-WC")
    )
    decommissioned = existing._make_vehicle(session, plate="R154DM")
    decommissioned.is_active = False
    existing._make_fuel_log(session, decommissioned, driver.id, now - timedelta(days=5), 7, 14)
    session.flush()
    return seeded


def _item_keys(items):
    return [
        (item.id, item.type, item.severity, item.entity_id, item.entity_label) for item in items
    ]


def _run(session, kind):
    with _recorded_selects() as recorded:
        result = _anomalies(session, kind)
    return list(recorded), result


def test_section_spans_tile_the_full_sequence():
    spans = list(_SECTION_SELECT_SPANS.values())
    assert spans[0][0] == 0
    assert spans[-1][1] == 21
    assert all(left[1] == right[0] for left, right in pairwise(spans))


def test_empty_type_selects_every_section_like_none(database, driver):
    _seed_every_id_map(database, driver)

    none_selects, none_result = _run(database, None)
    empty_selects, empty_result = _run(database, "")

    assert len(none_selects) == 21
    assert empty_selects == none_selects
    assert _item_keys(empty_result.items) == _item_keys(none_result.items)
    assert empty_result.total == none_result.total == len(none_result.items)
    assert empty_result.by_type == none_result.by_type
    assert empty_result.by_severity == none_result.by_severity


@pytest.mark.parametrize("kind", list(_SECTION_SELECT_SPANS))
def test_each_type_runs_only_its_section(database, driver, kind):
    _seed_every_id_map(database, driver)
    all_selects, all_result = _run(database, None)

    selects, result = _run(database, kind)

    start, end = _SECTION_SELECT_SPANS[kind]
    assert selects == all_selects[start:end]
    expected = [item for item in all_result.items if item.type == kind]
    assert _item_keys(result.items) == _item_keys(expected)
    assert result.total == len(expected)
    assert result.by_type == ({kind: len(expected)} if expected else {})
    severities: dict[str, int] = {}
    for item in expected:
        severities[item.severity] = severities.get(item.severity, 0) + 1
    assert result.by_severity == severities


@pytest.mark.parametrize("kind", ["unknown_kind", "ORPHAN_SESSION", " orphan_session"])
def test_unknown_type_runs_no_section_and_returns_empty(database, driver, kind):
    _seed_every_id_map(database, driver)

    selects, result = _run(database, kind)

    assert selects == []
    assert result.items == []
    assert result.total == 0
    assert result.by_type == {}
    assert result.by_severity == {}


def test_rich_seed_emits_every_type_and_sections_concatenate(database, driver):
    _seed_every_type(database, driver)
    all_selects, all_result = _run(database, None)
    assert set(all_result.by_type) == set(_SECTION_SELECT_SPANS)

    concatenated = []
    for kind in _SECTION_SELECT_SPANS:
        selects, result = _run(database, kind)
        concatenated.extend(selects)
        expected = [item for item in all_result.items if item.type == kind]
        assert expected
        assert _item_keys(result.items) == _item_keys(expected)
        assert result.by_type == {kind: len(expected)}

    assert concatenated == all_selects
    empty_selects, empty_result = _run(database, "")
    assert empty_selects == all_selects
    assert _item_keys(empty_result.items) == _item_keys(all_result.items)
