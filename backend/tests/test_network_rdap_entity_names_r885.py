"""R885 characterization of ``_extract_rdap_entity_names``.

Pins, for synthetic RDAP payloads only, which entity names are extracted from
``entities[*].vcardArray``: the first non-blank ``fn``/``org`` text value per
entity, stripped, deduplicated in first-seen order, with malformed shapes and
unexpected types skipped. Nested ``entities`` inside an entity are not walked.
No test contacts an RDAP service: ``urlopen`` is replaced by a failing stub.
"""

from typing import Any

import pytest

from app.modules.network.router.helpers import devices


@pytest.fixture(autouse=True)
def _forbid_network(monkeypatch: pytest.MonkeyPatch) -> None:
    def _fail(*_args: Any, **_kwargs: Any) -> None:
        raise AssertionError("RDAP network access is forbidden in tests")

    monkeypatch.setattr(devices.urllib.request, "urlopen", _fail)


def _entity(*items: Any) -> dict[str, Any]:
    return {"vcardArray": ["vcard", list(items)]}


CASES: list[tuple[str, dict[str, Any], list[str]]] = [
    ("missing_entities", {}, []),
    ("entities_none", {"entities": None}, []),
    ("entities_dict", {"entities": {"vcardArray": ["vcard", [["fn", {}, "text", "X"]]]}}, []),
    ("entities_string", {"entities": "fn"}, []),
    ("entities_int", {"entities": 7}, []),
    ("entities_empty", {"entities": []}, []),
    ("entity_not_dict", {"entities": [None, "fn", 3, ["fn", {}, "text", "X"]]}, []),
    ("entity_without_vcard", {"entities": [{}, {"handle": "H"}]}, []),
    (
        "vcard_not_list",
        {"entities": [{"vcardArray": "vcard"}, {"vcardArray": {"0": "vcard", "1": []}}]},
        [],
    ),
    ("vcard_too_short", {"entities": [{"vcardArray": [[["fn", {}, "text", "X"]]]}]}, []),
    (
        "vcard_too_long",
        {"entities": [{"vcardArray": ["vcard", [["fn", {}, "text", "X"]], []]}]},
        [],
    ),
    ("vcard_body_not_list", {"entities": [{"vcardArray": ["vcard", {"fn": "X"}]}]}, []),
    (
        "item_not_list",
        {"entities": [_entity(None, "fn", {"fn": "X"}, ("fn", {}, "text", "X"))]},
        [],
    ),
    ("item_too_short", {"entities": [_entity(["fn", {}, "text"], ["org"])]}, []),
    (
        "item_other_kind",
        {"entities": [_entity(["version", {}, "text", "4.0"], ["adr", {}, "text", "Via"])]},
        [],
    ),
    (
        "item_value_not_str",
        {
            "entities": [
                _entity(
                    ["fn", {}, "text", None], ["org", {}, "text", ["Org"]], ["fn", {}, "text", 5]
                )
            ]
        },
        [],
    ),
    (
        "item_value_blank",
        {"entities": [_entity(["fn", {}, "text", ""], ["org", {}, "text", "  \t "])]},
        [],
    ),
    ("fn_stripped", {"entities": [_entity(["fn", {}, "text", "  Acme  "])]}, ["Acme"]),
    ("org_accepted", {"entities": [_entity(["org", {}, "text", "Org Spa"])]}, ["Org Spa"]),
    ("extra_item_fields", {"entities": [_entity(["fn", {}, "text", "Acme", "extra"])]}, ["Acme"]),
    (
        "first_valid_item_wins",
        {
            "entities": [
                _entity(
                    ["fn", {}, "text", " "], ["org", {}, "text", "Org"], ["fn", {}, "text", "Later"]
                )
            ]
        },
        ["Org"],
    ),
    (
        "org_before_fn",
        {"entities": [_entity(["org", {}, "text", "Org"], ["fn", {}, "text", "Name"])]},
        ["Org"],
    ),
    (
        "skips_invalid_then_valid",
        {"entities": [_entity(None, ["fn"], ["fn", {}, "text", 1], ["fn", {}, "text", "Ok"])]},
        ["Ok"],
    ),
    (
        "one_name_per_entity",
        {"entities": [_entity(["fn", {}, "text", "A"]), _entity(["fn", {}, "text", "B"])]},
        ["A", "B"],
    ),
    (
        "dedup_keeps_first_order",
        {
            "entities": [
                _entity(["fn", {}, "text", "B"]),
                _entity(["fn", {}, "text", "A"]),
                _entity(["org", {}, "text", " B "]),
            ]
        },
        ["B", "A"],
    ),
    (
        "case_sensitive_dedup",
        {"entities": [_entity(["fn", {}, "text", "Acme"]), _entity(["fn", {}, "text", "ACME"])]},
        ["Acme", "ACME"],
    ),
    (
        "kind_is_case_sensitive",
        {"entities": [_entity(["FN", {}, "text", "Upper"], ["Org", {}, "text", "Mixed"])]},
        [],
    ),
    (
        "malformed_entities_mixed",
        {"entities": [None, {"vcardArray": ["vcard"]}, _entity(["fn", {}, "text", "Good"]), "x"]},
        ["Good"],
    ),
    (
        "nested_entities_ignored",
        {
            "entities": [
                {
                    "entities": [_entity(["fn", {}, "text", "Nested"])],
                    **_entity(["fn", {}, "text", "Top"]),
                },
                {"entities": [_entity(["fn", {}, "text", "Only nested"])]},
            ]
        },
        ["Top"],
    ),
    (
        "top_level_vcard_ignored",
        {"vcardArray": ["vcard", [["fn", {}, "text", "Root"]]], "entities": []},
        [],
    ),
]


@pytest.mark.parametrize(
    ("payload", "expected"), [(p, e) for _id, p, e in CASES], ids=[case[0] for case in CASES]
)
def test_extract_rdap_entity_names_table(payload: dict[str, Any], expected: list[str]) -> None:
    assert devices._extract_rdap_entity_names(payload) == expected


def test_extract_rdap_entity_names_does_not_mutate_payload() -> None:
    payload = {"entities": [_entity(["fn", {}, "text", " Acme "])]}
    devices._extract_rdap_entity_names(payload)
    assert payload == {"entities": [{"vcardArray": ["vcard", [["fn", {}, "text", " Acme "]]]}]}


def test_extract_rdap_entity_names_unhashable_kind_raises() -> None:
    # Existing behavior: the set membership test on item[0] is not guarded.
    with pytest.raises(TypeError):
        devices._extract_rdap_entity_names({"entities": [_entity([["fn"], {}, "text", "X"])]})
