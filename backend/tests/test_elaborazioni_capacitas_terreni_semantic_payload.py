"""Characterization of the Capacitas certificato semantic payload normalizer (pure, no DB or network)."""

from __future__ import annotations

import pytest

from app.services import elaborazioni_capacitas_terreni as terreni

SCALAR_KEYS = [
    "cco",
    "fra",
    "ccs",
    "pvc",
    "com",
    "partita_code",
    "comune_label",
    "partita_status",
    "utenza_code",
    "utenza_status",
    "ruolo_status",
]
EXPECTED_KEYS = [*SCALAR_KEYS, "intestatari", "terreni"]


def test_empty_payload_yields_all_keys_in_order_with_defaults() -> None:
    result = terreni._normalize_certificato_semantic_payload({})

    assert list(result) == EXPECTED_KEYS
    assert all(result[key] is None for key in SCALAR_KEYS)
    assert result["intestatari"] == []
    assert result["terreni"] == []


def test_scalars_are_copied_as_is_and_extra_keys_are_dropped() -> None:
    payload: dict[str, object] = {key: f"v-{key}" for key in SCALAR_KEYS}
    payload["cco"] = 0
    payload["fra"] = ["x"]
    payload["unexpected"] = "dropped"

    result = terreni._normalize_certificato_semantic_payload(payload)

    assert list(result) == EXPECTED_KEYS
    assert result["cco"] == 0
    assert result["fra"] == ["x"]
    assert result["ccs"] == "v-ccs"
    assert result["ruolo_status"] == "v-ruolo_status"
    assert "unexpected" not in result


@pytest.mark.parametrize("empty_value", [None, [], "", 0, False])
@pytest.mark.parametrize("list_key", ["intestatari", "terreni"])
def test_falsy_lists_become_empty(list_key: str, empty_value: object) -> None:
    result = terreni._normalize_certificato_semantic_payload({list_key: empty_value})

    assert result[list_key] == []


@pytest.mark.parametrize("list_key", ["intestatari", "terreni"])
def test_non_dict_items_are_dropped(list_key: str) -> None:
    item = {"foglio": "1"}
    result = terreni._normalize_certificato_semantic_payload(
        {list_key: ["x", 3, None, ["y"], item]}
    )

    assert result[list_key] == [item]
    assert result[list_key][0] is item


def test_string_list_value_is_iterated_and_yields_no_items() -> None:
    result = terreni._normalize_certificato_semantic_payload(
        {"intestatari": "abc", "terreni": "xyz"}
    )

    assert result["intestatari"] == []
    assert result["terreni"] == []


def test_intestatari_sorted_by_identity_fields_in_order() -> None:
    a = {"idxana": "2", "idxesa": "1", "codice_fiscale": "A", "denominazione": "Z", "titoli": "t"}
    b = {"idxana": "1", "idxesa": "9", "codice_fiscale": "Z", "denominazione": "Z", "titoli": "t"}
    c = {"idxana": "1", "idxesa": "2", "codice_fiscale": "B", "denominazione": "A", "titoli": "t"}
    d = {"idxana": "1", "idxesa": "2", "codice_fiscale": "A", "denominazione": "B", "titoli": "t"}
    e = {"idxana": "1", "idxesa": "2", "codice_fiscale": "A", "denominazione": "A", "titoli": "u"}
    f = {"idxana": "1", "idxesa": "2", "codice_fiscale": "A", "denominazione": "A", "titoli": "s"}

    result = terreni._normalize_certificato_semantic_payload({"intestatari": [a, b, c, d, e, f]})

    assert result["intestatari"] == [f, e, d, c, b, a]


def test_terreni_sorted_by_row_fields_in_order() -> None:
    a = {"external_row_id": "2", "foglio": "1", "particella": "1", "sub": "1", "riordino_code": "1"}
    b = {"external_row_id": "1", "foglio": "2", "particella": "1", "sub": "1", "riordino_code": "1"}
    c = {"external_row_id": "1", "foglio": "1", "particella": "2", "sub": "1", "riordino_code": "1"}
    d = {"external_row_id": "1", "foglio": "1", "particella": "1", "sub": "2", "riordino_code": "1"}
    e = {"external_row_id": "1", "foglio": "1", "particella": "1", "sub": "1", "riordino_code": "2"}
    f = {"external_row_id": "1", "foglio": "1", "particella": "1", "sub": "1", "riordino_code": "1"}

    result = terreni._normalize_certificato_semantic_payload({"terreni": [a, b, c, d, e, f]})

    assert result["terreni"] == [f, e, d, c, b, a]


@pytest.mark.parametrize(
    ("list_key", "field"),
    [("intestatari", "idxana"), ("terreni", "external_row_id")],
)
def test_sort_key_treats_falsy_as_empty_and_stringifies_values(list_key: str, field: str) -> None:
    missing = {"tag": "missing"}
    none_value = {field: None, "tag": "none"}
    zero = {field: 0, "tag": "zero"}
    false_value = {field: False, "tag": "false"}
    ten = {field: 10, "tag": "ten"}
    nine = {field: "9", "tag": "nine"}

    result = terreni._normalize_certificato_semantic_payload(
        {list_key: [nine, ten, missing, zero, none_value, false_value]}
    )

    # Falsy values all map to "" and keep their input order (stable sort);
    # non-falsy values compare as strings, so "10" < "9".
    assert [item["tag"] for item in result[list_key]] == [
        "missing",
        "zero",
        "none",
        "false",
        "ten",
        "nine",
    ]


def test_input_lists_are_not_mutated_and_dict_items_keep_identity() -> None:
    first = {"external_row_id": "b"}
    second = {"external_row_id": "a"}
    terreni_rows = [first, second]

    result = terreni._normalize_certificato_semantic_payload({"terreni": terreni_rows})

    assert terreni_rows == [first, second]
    assert result["terreni"] is not terreni_rows
    assert result["terreni"][0] is second
    assert result["terreni"][1] is first


@pytest.mark.parametrize("list_key", ["intestatari", "terreni"])
def test_non_iterable_truthy_list_value_raises_type_error(list_key: str) -> None:
    with pytest.raises(TypeError):
        terreni._normalize_certificato_semantic_payload({list_key: 5})
