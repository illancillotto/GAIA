"""Characterization of PresenzeDailyRecordManualUpdate.validate_reperibilita."""

from __future__ import annotations

import pytest
from pydantic import ValidationError

from app.modules.presenze.daily_record_schemas import PresenzeDailyRecordManualUpdate

EMPTY_WHEN_NONE = (
    "Value error, reperibilita_quantity must be empty when reperibilita_unit is 'none'"
)
POSITIVE_WHEN_SET = (
    "Value error, reperibilita_quantity must be greater than zero when reperibilita is set"
)


def _errors(payload: dict) -> list[tuple[str, str, tuple]]:
    with pytest.raises(ValidationError) as exc_info:
        PresenzeDailyRecordManualUpdate(**payload)
    return [(err["type"], err["msg"], err["loc"]) for err in exc_info.value.errors()]


def test_untouched_reperibilita_is_not_marked_as_set() -> None:
    model = PresenzeDailyRecordManualUpdate(km_value=10)

    assert model.reperibilita_unit is None
    assert model.reperibilita_quantity is None
    assert model.model_fields_set == {"km_value"}
    assert model.model_dump(exclude_unset=True) == {"km_value": 10}


@pytest.mark.parametrize(
    ("payload", "expected_fields_set"),
    [
        ({"reperibilita_unit": "none"}, {"reperibilita_unit", "reperibilita_quantity"}),
        (
            {"reperibilita_unit": "none", "reperibilita_quantity": None},
            {"reperibilita_unit", "reperibilita_quantity"},
        ),
        (
            {"reperibilita_unit": "none", "reperibilita_quantity": 0},
            {"reperibilita_unit", "reperibilita_quantity"},
        ),
        ({"reperibilita_quantity": 0}, {"reperibilita_quantity"}),
        (
            {"reperibilita_unit": None, "reperibilita_quantity": 0},
            {"reperibilita_unit", "reperibilita_quantity"},
        ),
    ],
)
def test_none_unit_clears_quantity(payload: dict, expected_fields_set: set[str]) -> None:
    model = PresenzeDailyRecordManualUpdate(**payload)

    assert model.reperibilita_unit == payload.get("reperibilita_unit")
    assert model.reperibilita_quantity is None
    assert model.model_fields_set == expected_fields_set
    assert model.model_dump(exclude_unset=True)["reperibilita_quantity"] is None


@pytest.mark.parametrize(
    "payload",
    [
        {"reperibilita_unit": "none", "reperibilita_quantity": 1},
        {"reperibilita_unit": "none", "reperibilita_quantity": 24},
        {"reperibilita_quantity": 2},
        {"reperibilita_unit": None, "reperibilita_quantity": 3},
    ],
)
def test_none_unit_rejects_positive_quantity(payload: dict) -> None:
    assert _errors(payload) == [("value_error", EMPTY_WHEN_NONE, ())]


@pytest.mark.parametrize("unit", ["hours", "days", "shifts"])
@pytest.mark.parametrize("quantity", [None, 0, "missing"])
def test_set_unit_requires_positive_quantity(unit: str, quantity: int | str | None) -> None:
    payload: dict = {"reperibilita_unit": unit}
    if quantity != "missing":
        payload["reperibilita_quantity"] = quantity

    assert _errors(payload) == [("value_error", POSITIVE_WHEN_SET, ())]


@pytest.mark.parametrize("unit", ["hours", "days", "shifts"])
@pytest.mark.parametrize("quantity", [1, 24])
def test_set_unit_keeps_positive_quantity(unit: str, quantity: int) -> None:
    model = PresenzeDailyRecordManualUpdate(reperibilita_unit=unit, reperibilita_quantity=quantity)

    assert model.reperibilita_unit == unit
    assert model.reperibilita_quantity == quantity
    assert model.model_fields_set == {"reperibilita_unit", "reperibilita_quantity"}


@pytest.mark.parametrize("unit", [None, "none", "hours"])
def test_field_bounds_reject_quantity_before_the_model_validator(unit: str | None) -> None:
    # Negative quantities never reach validate_reperibilita: Field(ge=0) rejects them first.
    assert _errors({"reperibilita_unit": unit, "reperibilita_quantity": -1}) == [
        (
            "greater_than_equal",
            "Input should be greater than or equal to 0",
            ("reperibilita_quantity",),
        )
    ]
    assert _errors({"reperibilita_unit": unit, "reperibilita_quantity": 25}) == [
        ("less_than_equal", "Input should be less than or equal to 24", ("reperibilita_quantity",))
    ]


def test_unknown_unit_is_rejected_by_the_literal() -> None:
    assert _errors({"reperibilita_unit": "weeks", "reperibilita_quantity": 1}) == [
        (
            "literal_error",
            "Input should be 'none', 'hours', 'days' or 'shifts'",
            ("reperibilita_unit",),
        )
    ]
