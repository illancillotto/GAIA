"""R160 characterization: display-label policy for fuel and km analytics.

Pins the operator label of WC operators in ``fuel_analytics`` (top operators and
vehicle ``related``) and the vehicle ``plate_number -> name -> id`` label in
``fuel_analytics`` and ``km_analytics`` against persisted records.
"""

from datetime import datetime
from decimal import Decimal
from types import SimpleNamespace

import pytest
import test_operazioni_analytics as existing
from test_operazioni_analytics_characterization import database as database
from test_operazioni_analytics_characterization import driver as driver

from app.modules.operazioni.routes import analytics

OPERATOR_NAME_CASES = [
    # (first_name, last_name, username, expected label; None = str(operator.id))
    ("Mario", "Rossi", "mrossi", "Mario Rossi"),
    ("Mario", None, "mrossi", "Mario"),
    (None, "Rossi", "mrossi", "Rossi"),
    ("", "Rossi", "mrossi", "Rossi"),
    ("Mario", "", "mrossi", "Mario"),
    ("  Mario ", " Rossi  ", "mrossi", "Mario   Rossi"),
    ("Anna Maria", "De Luca", None, "Anna Maria De Luca"),
    (None, None, "mrossi", "mrossi"),
    ("", "", "mrossi", "mrossi"),
    ("   ", "  ", "mrossi", "mrossi"),
    (None, None, None, None),
    ("", "", "", None),
    ("  ", None, "", None),
    (None, None, "  ", "  "),
]


def _fuel(database):
    return analytics.fuel_analytics(None, database, "2026-01-01", "2026-12-31", "month")


def _km(database):
    return analytics.km_analytics(None, database, "2026-01-01", "2026-12-31", "day")


def _log(database, driver, vehicle, liters="10", operator=None, name=None):
    log = existing._make_fuel_log(
        database, vehicle, driver.id, datetime(2026, 4, 10, 8), Decimal(liters), Decimal("20")
    )
    log.operator_name = name
    log.wc_operator_id = operator.id if operator is not None else None
    database.flush()
    return log


def _apply_label_source(vehicle, label_source):
    vehicle.plate_number = "R160-PLATE" if label_source == "plate" else None
    vehicle.name = "R160 vehicle" if label_source != "id" else ""


def _expected_vehicle_label(vehicle, label_source):
    return {"plate": "R160-PLATE", "name": "R160 vehicle", "id": str(vehicle.id)}[label_source]


@pytest.mark.parametrize(("first", "last", "username", "expected"), OPERATOR_NAME_CASES)
def test_fuel_wc_operator_label_in_top_operators_and_vehicle_related(
    database, driver, first, last, username, expected
):
    vehicle = existing._make_vehicle(database)
    operator = existing._make_wc_operator(
        database,
        wc_id=16001,
        username=username,
        gaia_user_id=None,
        first_name=first,
        last_name=last,
    )
    _log(database, driver, vehicle, operator=operator)
    expected_label = str(operator.id) if expected is None else expected

    result = _fuel(database)

    assert [(item.id, item.label) for item in result.top_operators] == [
        (f"wc:{operator.id}", expected_label)
    ]
    assert [(item.id, item.label) for item in result.top_vehicles[0].related] == [
        (f"wc:{operator.id}", expected_label)
    ]


def test_fuel_operator_labels_for_missing_wc_operator_legacy_name_and_unknown(database, driver):
    vehicle = existing._make_vehicle(database)
    operator = existing._make_wc_operator(
        database, wc_id=16002, username="gone", gaia_user_id=None, first_name="Gone"
    )
    _log(database, driver, vehicle, "5", operator=operator)
    _log(database, driver, vehicle, "4", name="  Legacy Name ")
    _log(database, driver, vehicle, "3")
    operator_id = operator.id
    database.delete(operator)
    database.flush()

    result = _fuel(database)

    expected = [
        (f"wc:{operator_id}", str(operator_id)),
        ("name:  Legacy Name ", "  Legacy Name "),
        ("unknown", "Non identificato"),
    ]
    assert [(item.id, item.label) for item in result.top_operators] == expected
    assert [(item.id, item.label) for item in result.top_vehicles[0].related] == expected


@pytest.mark.parametrize(("first", "last", "username", "expected"), OPERATOR_NAME_CASES)
def test_wc_operator_display_name_matches_inline_fuel_expression(first, last, username, expected):
    operator_id = "00000000-0000-0000-0000-000000016003"
    operator = SimpleNamespace(id=operator_id, first_name=first, last_name=last, username=username)
    inline = (
        f"{operator.first_name or ''} {operator.last_name or ''}".strip()
        or operator.username
        or str(operator_id)
    )

    assert analytics._wc_operator_display_name(operator) == inline
    assert inline == (operator_id if expected is None else expected)


@pytest.mark.parametrize("label_source", ["plate", "name", "id"])
def test_fuel_top_vehicle_and_operator_related_labels_follow_plate_name_id(
    database, driver, label_source
):
    vehicle = existing._make_vehicle(database)
    _apply_label_source(vehicle, label_source)
    _log(database, driver, vehicle, name="R160 operator")

    result = _fuel(database)

    expected = _expected_vehicle_label(vehicle, label_source)
    assert [(item.id, item.label) for item in result.top_vehicles] == [(str(vehicle.id), expected)]
    assert [(item.id, item.label) for item in result.top_operators[0].related] == [
        (str(vehicle.id), expected)
    ]


@pytest.mark.parametrize("label_source", ["plate", "name", "id"])
def test_km_top_vehicle_and_session_extreme_labels_follow_plate_name_id(
    database, driver, label_source
):
    vehicle = existing._make_vehicle(database)
    _apply_label_source(vehicle, label_source)
    existing._make_session(database, vehicle, driver.id, datetime(2026, 5, 4, 8), 100, 140)
    database.flush()

    result = _km(database)

    expected = _expected_vehicle_label(vehicle, label_source)
    assert [(item.id, item.label) for item in result.top_vehicles] == [(str(vehicle.id), expected)]
    assert result.longest_session.vehicle_label == expected
    assert result.shortest_session.vehicle_label == expected


@pytest.mark.parametrize(
    ("vehicle", "expected"),
    [
        (None, "fallback-id"),
        (SimpleNamespace(plate_number="P", name="N"), "P"),
        (SimpleNamespace(plate_number="", name="N"), "N"),
        (SimpleNamespace(plate_number=None, name=None), "fallback-id"),
        (SimpleNamespace(), "fallback-id"),
    ],
)
def test_vehicle_display_label_precedence_and_missing_vehicle(vehicle, expected):
    assert analytics._vehicle_display_label(vehicle, "fallback-id") == expected
