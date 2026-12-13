"""Characterization of the riordino block selection rules (R164).

``BlockCreate`` and ``BlockSelectionPreviewRequest`` share the same
``selection_type -> requirements`` rules. These tests pin the exact Pydantic
errors (type, location, message), the truthiness semantics (empty string,
empty list), the precedence of field errors over the model validator, the
JSON schema field order and the HTTP 422 payload of the two routes.
"""

from __future__ import annotations

from collections.abc import Generator
from typing import Any
from uuid import UUID

import pytest
from fastapi.testclient import TestClient
from pydantic import BaseModel, ValidationError

from app.api.deps import require_active_user
from app.core.database import get_db
from app.main import app
from app.modules.riordino.routes.blocks import router as blocks_router
from app.modules.riordino.schemas.block import (
    BlockCreate,
    BlockSelectionPreviewRequest,
    BlockSisterVisuraCompleteRequest,
)

MUNICIPALITY_MSG = "municipality selection requires codice_catastale or administrative_unit"
LOT_MSG = "lot selection requires codice_catastale/administrative_unit and foglio"
PARCEL_LIST_MSG = "parcel_list selection requires ade_particella_ids or parcel_refs"
GIS_MSG = "gis_selection selection requires ade_particella_ids"

PARCEL_ID = "11111111-1111-1111-1111-111111111111"
PARCEL_REF = {"foglio": "1", "particella": "2"}
PARCEL_REF_DUMP = {"codice_catastale": None, "administrative_unit": None, **PARCEL_REF}

CREATE_BASE: dict[str, Any] = {"title": "Blocco", "coordinator_user_id": 2}
MODELS: list[tuple[type[BaseModel], dict[str, Any]]] = [
    (BlockCreate, CREATE_BASE),
    (BlockSelectionPreviewRequest, {}),
]
MODEL_IDS = ["create", "preview"]

INVALID_CASES = [
    ("municipality", {}, MUNICIPALITY_MSG),
    ("municipality", {"codice_catastale": ""}, MUNICIPALITY_MSG),
    ("municipality", {"administrative_unit": ""}, MUNICIPALITY_MSG),
    ("municipality", {"codice_catastale": None, "administrative_unit": None}, MUNICIPALITY_MSG),
    ("municipality", {"foglio": "1", "ade_particella_ids": [PARCEL_ID]}, MUNICIPALITY_MSG),
    ("lot", {}, LOT_MSG),
    ("lot", {"codice_catastale": "H501"}, LOT_MSG),
    ("lot", {"administrative_unit": "H501"}, LOT_MSG),
    ("lot", {"codice_catastale": "H501", "foglio": ""}, LOT_MSG),
    ("lot", {"foglio": "1"}, LOT_MSG),
    ("lot", {"codice_catastale": "", "administrative_unit": "", "foglio": "1"}, LOT_MSG),
    ("lot", {"ade_particella_ids": [PARCEL_ID], "parcel_refs": [PARCEL_REF]}, LOT_MSG),
    ("parcel_list", {}, PARCEL_LIST_MSG),
    ("parcel_list", {"ade_particella_ids": [], "parcel_refs": []}, PARCEL_LIST_MSG),
    ("parcel_list", {"codice_catastale": "H501", "foglio": "1"}, PARCEL_LIST_MSG),
    ("gis_selection", {}, GIS_MSG),
    ("gis_selection", {"ade_particella_ids": []}, GIS_MSG),
    ("gis_selection", {"parcel_refs": [PARCEL_REF]}, GIS_MSG),
    ("gis_selection", {"codice_catastale": "H501", "foglio": "1"}, GIS_MSG),
]

VALID_CASES = [
    ("municipality", {"codice_catastale": "H501"}),
    ("municipality", {"administrative_unit": "H501"}),
    ("municipality", {"codice_catastale": "", "administrative_unit": "H501"}),
    ("lot", {"codice_catastale": "H501", "foglio": "1"}),
    ("lot", {"administrative_unit": "H501", "foglio": "1"}),
    ("parcel_list", {"ade_particella_ids": [PARCEL_ID]}),
    ("parcel_list", {"parcel_refs": [PARCEL_REF]}),
    ("parcel_list", {"ade_particella_ids": [], "parcel_refs": [PARCEL_REF]}),
    ("gis_selection", {"ade_particella_ids": [PARCEL_ID]}),
    ("gis_selection", {"ade_particella_ids": [PARCEL_ID], "parcel_refs": []}),
]


def _payload(base: dict[str, Any], selection_type: str, extra: dict[str, Any]) -> dict[str, Any]:
    return {**base, "selection_type": selection_type, **extra}


@pytest.mark.parametrize(("model", "base"), MODELS, ids=MODEL_IDS)
@pytest.mark.parametrize(("selection_type", "extra", "message"), INVALID_CASES)
def test_invalid_selection_raises_single_value_error(
    model: type[BaseModel],
    base: dict[str, Any],
    selection_type: str,
    extra: dict[str, Any],
    message: str,
) -> None:
    with pytest.raises(ValidationError) as exc_info:
        model.model_validate(_payload(base, selection_type, extra))

    errors = exc_info.value.errors(include_url=False)
    assert len(errors) == 1
    assert errors[0]["type"] == "value_error"
    assert errors[0]["loc"] == ()
    assert errors[0]["msg"] == f"Value error, {message}"
    assert isinstance(errors[0]["ctx"]["error"], ValueError)
    assert str(errors[0]["ctx"]["error"]) == message


@pytest.mark.parametrize(("model", "base"), MODELS, ids=MODEL_IDS)
@pytest.mark.parametrize(("selection_type", "extra"), VALID_CASES)
def test_valid_selection_returns_model_unchanged(
    model: type[BaseModel],
    base: dict[str, Any],
    selection_type: str,
    extra: dict[str, Any],
) -> None:
    instance = model.model_validate(_payload(base, selection_type, extra))

    assert isinstance(instance, model)
    dumped = instance.model_dump()
    assert dumped["selection_type"] == selection_type
    for key, value in extra.items():
        if key == "ade_particella_ids":
            assert dumped[key] == [UUID(item) for item in value]
        elif key == "parcel_refs":
            assert dumped[key] == [PARCEL_REF_DUMP for _ in value]
        else:
            assert dumped[key] == value


@pytest.mark.parametrize(("model", "base"), MODELS, ids=MODEL_IDS)
def test_selection_type_outside_pattern_fails_before_model_validator(
    model: type[BaseModel], base: dict[str, Any]
) -> None:
    with pytest.raises(ValidationError) as exc_info:
        model.model_validate(_payload(base, "unknown", {}))

    errors = exc_info.value.errors(include_url=False)
    assert [(error["type"], error["loc"]) for error in errors] == [
        ("string_pattern_mismatch", ("selection_type",))
    ]


def test_create_field_errors_skip_selection_rules() -> None:
    with pytest.raises(ValidationError) as exc_info:
        BlockCreate.model_validate({"selection_type": "municipality"})

    errors = exc_info.value.errors(include_url=False)
    assert [(error["type"], error["loc"]) for error in errors] == [
        ("missing", ("title",)),
        ("missing", ("coordinator_user_id",)),
    ]


def test_create_full_dump_is_preserved() -> None:
    instance = BlockCreate.model_validate(
        {
            "title": "Blocco",
            "coordinator_user_id": 2,
            "selection_type": "lot",
            "codice_catastale": "H501",
            "foglio": "1",
            "operator_user_ids": [3],
        }
    )

    assert instance.model_dump() == {
        "title": "Blocco",
        "coordinator_user_id": 2,
        "selection_type": "lot",
        "description": None,
        "municipality": None,
        "codice_catastale": "H501",
        "administrative_unit": None,
        "foglio": "1",
        "grid_code": None,
        "lot_code": None,
        "ade_particella_ids": [],
        "parcel_refs": [],
        "operator_user_ids": [3],
    }


def test_preview_full_dump_is_preserved() -> None:
    instance = BlockSelectionPreviewRequest.model_validate(
        {"selection_type": "parcel_list", "parcel_refs": [PARCEL_REF]}
    )

    assert instance.model_dump() == {
        "selection_type": "parcel_list",
        "codice_catastale": None,
        "administrative_unit": None,
        "foglio": None,
        "ade_particella_ids": [],
        "parcel_refs": [PARCEL_REF_DUMP],
    }


def test_json_schema_field_order_and_required_fields() -> None:
    create_schema = BlockCreate.model_json_schema()
    preview_schema = BlockSelectionPreviewRequest.model_json_schema()

    assert list(create_schema["properties"]) == [
        "title",
        "coordinator_user_id",
        "selection_type",
        "description",
        "municipality",
        "codice_catastale",
        "administrative_unit",
        "foglio",
        "grid_code",
        "lot_code",
        "ade_particella_ids",
        "parcel_refs",
        "operator_user_ids",
    ]
    assert create_schema["required"] == ["title", "coordinator_user_id", "selection_type"]
    assert list(preview_schema["properties"]) == [
        "selection_type",
        "codice_catastale",
        "administrative_unit",
        "foglio",
        "ade_particella_ids",
        "parcel_refs",
    ]
    assert preview_schema["required"] == ["selection_type"]
    for schema in (create_schema, preview_schema):
        assert schema["properties"]["selection_type"] == {
            "pattern": "^(municipality|lot|parcel_list|gis_selection)$",
            "title": "Selection Type",
            "type": "string",
        }


@pytest.mark.parametrize(
    ("payload", "message"),
    [
        ({"status": "downloaded"}, "document_ref is required when status is downloaded"),
        (
            {"status": "downloaded", "document_ref": ""},
            "document_ref is required when status is downloaded",
        ),
        ({"status": "failed"}, "error_message is required when status is failed"),
        (
            {"status": "failed", "document_ref": "doc"},
            "error_message is required when status is failed",
        ),
    ],
)
def test_sister_visura_completion_rules_are_untouched(
    payload: dict[str, Any], message: str
) -> None:
    with pytest.raises(ValidationError) as exc_info:
        BlockSisterVisuraCompleteRequest.model_validate(payload)

    errors = exc_info.value.errors(include_url=False)
    assert [(error["type"], error["loc"], error["msg"]) for error in errors] == [
        ("value_error", (), f"Value error, {message}")
    ]


def test_sister_visura_completion_valid_payloads() -> None:
    downloaded = BlockSisterVisuraCompleteRequest.model_validate(
        {"status": "downloaded", "document_ref": "doc"}
    )
    failed = BlockSisterVisuraCompleteRequest.model_validate(
        {"status": "failed", "error_message": "boom"}
    )

    assert downloaded.model_dump() == {
        "status": "downloaded",
        "document_ref": "doc",
        "error_message": None,
    }
    assert failed.model_dump() == {
        "status": "failed",
        "document_ref": None,
        "error_message": "boom",
    }


@pytest.fixture
def api_client() -> Generator[TestClient, None, None]:
    def _no_db() -> Generator[None, None, None]:
        yield None

    previous = dict(app.dependency_overrides)
    app.dependency_overrides[get_db] = _no_db
    app.dependency_overrides[require_active_user] = lambda: object()
    for dependency in blocks_router.dependencies:
        app.dependency_overrides[dependency.dependency] = lambda: object()
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.clear()
        app.dependency_overrides.update(previous)


@pytest.mark.parametrize(
    ("path", "payload", "message"),
    [
        (
            "/api/riordino/blocks",
            _payload(CREATE_BASE, "lot", {"codice_catastale": "H501"}),
            LOT_MSG,
        ),
        ("/api/riordino/blocks/preview", {"selection_type": "gis_selection"}, GIS_MSG),
    ],
    ids=["create", "preview"],
)
def test_routes_return_422_with_selection_message(
    api_client: TestClient, path: str, payload: dict[str, Any], message: str
) -> None:
    response = api_client.post(path, json=payload)

    assert response.status_code == 422
    detail = response.json()["detail"]
    assert len(detail) == 1
    assert detail[0]["type"] == "value_error"
    assert detail[0]["loc"] == ["body"]
    assert detail[0]["msg"] == f"Value error, {message}"
