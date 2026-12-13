"""R199 characterization: vehicle plate labels and their fallbacks in anomaly items."""

import uuid
from datetime import UTC, datetime, timedelta

import test_operazioni_analytics as existing
from test_operazioni_analytics_characterization import database as database
from test_operazioni_analytics_characterization import driver as driver
from test_operazioni_anomaly_id_maps_r110 import _anomalies

from app.modules.operazioni.routes import analytics


def _now():
    return datetime.now(UTC).replace(tzinfo=None)


def _by_id(result):
    return {item.id: item for item in result.items}


def test_plate_label_returns_plate_or_fallback():
    with_plate = existing.Vehicle(plate_number="R199PL", code="R199-C")
    blank_plate = existing.Vehicle(plate_number="", code="R199-C")

    assert analytics._vehicle_plate_label(with_plate, "fallback") == "R199PL"
    assert analytics._vehicle_plate_label(blank_plate, "fallback") == "fallback"
    assert analytics._vehicle_plate_label(None, "fallback") == "fallback"
    assert analytics._vehicle_plate_label(None, None) is None


def test_orphan_session_label_falls_back_to_vehicle_id(database, driver):
    blank = existing._make_vehicle(database, plate="", code="R199-OS")
    plated = existing._make_vehicle(database, plate="R199OS")
    now = _now()
    blank_session = existing._make_session(
        database, blank, driver.id, now - timedelta(hours=30), 0, 10, "open"
    )
    plated_session = existing._make_session(
        database, plated, driver.id, now - timedelta(hours=30), 0, 10, "open"
    )
    missing_session = existing._make_session(
        database, plated, driver.id, now - timedelta(hours=30), 0, 10, "open"
    )
    missing_id = uuid.uuid4()
    missing_session.vehicle_id = missing_id
    database.flush()

    items = _by_id(_anomalies(database, "orphan_session"))

    assert items[f"orphan_{blank_session.id}"].entity_label == str(blank.id)
    assert items[f"orphan_{plated_session.id}"].entity_label == "R199OS"
    assert items[f"orphan_{missing_session.id}"].entity_label == str(missing_id)


def test_excessive_fuel_label_falls_back_to_vehicle_id(database, driver):
    blank = existing._make_vehicle(database, plate="", code="R199-EF")
    plated = existing._make_vehicle(database, plate="R199EF")
    now = _now()
    blank_log = existing._make_fuel_log(database, blank, driver.id, now - timedelta(days=1), 150, 1)
    plated_log = existing._make_fuel_log(
        database, plated, driver.id, now - timedelta(days=1), 150, 1
    )
    missing_log = existing._make_fuel_log(
        database, plated, driver.id, now - timedelta(days=1), 150, 1
    )
    missing_id = uuid.uuid4()
    missing_log.vehicle_id = missing_id
    database.flush()

    items = _by_id(_anomalies(database, "excessive_fuel"))

    assert items[f"fuel_{blank_log.id}"].entity_label == str(blank.id)
    assert items[f"fuel_{plated_log.id}"].entity_label == "R199EF"
    assert items[f"fuel_{missing_log.id}"].entity_label == str(missing_id)


def test_inactive_operator_vehicle_detail_falls_back_to_code(database, driver):
    gone = existing._make_user(database, "r199-gone")
    gone.is_active = False
    blank = existing._make_vehicle(database, plate="", code="R199-IO")
    plated = existing._make_vehicle(database, plate="R199IO")
    now = _now()
    blank_log = existing._make_fuel_log(database, blank, gone.id, now - timedelta(days=1), 5, 1)
    plated_log = existing._make_fuel_log(database, plated, gone.id, now - timedelta(days=1), 5, 1)
    missing_log = existing._make_fuel_log(database, plated, gone.id, now - timedelta(days=1), 5, 1)
    blank_session = existing._make_session(database, blank, gone.id, now - timedelta(days=2), 0, 10)
    plated_session = existing._make_session(
        database, plated, gone.id, now - timedelta(days=2), 0, 10
    )
    missing_session = existing._make_session(
        database, plated, gone.id, now - timedelta(days=2), 0, 10
    )
    missing_log.vehicle_id = uuid.uuid4()
    missing_session.vehicle_id = uuid.uuid4()
    database.flush()

    items = _by_id(_anomalies(database, "inactive_operator"))

    assert items[f"inact_op_log_{blank_log.id}"].details == {"vehicle": "R199-IO", "liters": 5.0}
    assert items[f"inact_op_log_{plated_log.id}"].details == {"vehicle": "R199IO", "liters": 5.0}
    assert items[f"inact_op_log_{missing_log.id}"].details == {"vehicle": None, "liters": 5.0}
    assert items[f"inact_op_sess_{blank_session.id}"].details == {"vehicle": "R199-IO"}
    assert items[f"inact_op_sess_{plated_session.id}"].details == {"vehicle": "R199IO"}
    assert items[f"inact_op_sess_{missing_session.id}"].details == {"vehicle": None}
