"""Characterization of the live MCP projection (R526)."""

import pytest

from app.modules.wiki.mcps.live.service import project


def nest(levels, leaf):
    value = leaf
    for _ in range(levels):
        value = {"k": value}
    return value


def test_scalars_pass_through_untruncated():
    for scalar in (None, 0, 7, 1.5, True, False):
        result = project(scalar, {"x"})
        assert result == (scalar, False)
        assert result[0] is scalar
        assert result[1] is False


def test_tuple_values_are_returned_unchanged():
    value = ("password", "x" * 600)
    assert project(value, set())[0] is value
    assert project(value, set())[1] is False


@pytest.mark.parametrize(("length", "truncated"), [(0, False), (500, False), (501, True)])
def test_strings_are_capped_at_500_characters(length, truncated):
    data, cut = project("s" * length, set())
    assert data == "s" * min(length, 500)
    assert cut is truncated


def test_dict_keeps_only_approved_keys_and_redacts_the_rest():
    raw = {"password": "secret", "token": "t", "name": "Ada", "age": None, "nested": {"x": 1}}
    data, cut = project(raw, {"name", "age", "missing"})
    assert data == {"name": "Ada", "age": None}
    assert cut is False
    assert project({}, {"name"}) == ({}, False)


def test_dict_key_order_follows_keys_intersection_iteration():
    raw = {f"f{index}": index for index in range(40)}
    fields = [f"f{index}" for index in range(39, -1, -2)]
    data, _ = project(raw, fields)
    assert list(data) == list(raw.keys() & fields)


@pytest.mark.parametrize("fields", [{"a"}, frozenset({"a"}), ["a"], ("a",), {"a": 1}])
def test_any_iterable_of_fields_filters_dict_keys(fields):
    assert project({"a": 1, "b": 2}, fields) == ({"a": 1}, False)


def test_fields_apply_recursively_to_nested_dicts_and_list_items():
    raw = {"rows": [{"id": 1, "secret": "s"}, {"id": 2, "cf": "X"}], "secret": "s"}
    assert project(raw, {"rows", "id"}) == ({"rows": [{"id": 1}, {"id": 2}]}, False)


@pytest.mark.parametrize(("length", "truncated"), [(0, False), (50, False), (51, True)])
def test_lists_are_capped_at_50_items(length, truncated):
    raw = list(range(length))
    data, cut = project(raw, set())
    assert data == list(range(min(length, 50)))
    assert cut is truncated
    assert data is not raw
    assert raw == list(range(length))


def test_list_truncation_from_an_item_propagates():
    data, cut = project([1, "a" * 501, 2], set())
    assert data == [1, "a" * 500, 2]
    assert cut is True


def test_dict_truncation_from_any_child_propagates_and_keeps_other_children():
    raw = {"a": "a" * 501, "b": "short", "c": [0] * 60}
    data, cut = project(raw, {"a", "b", "c"})
    assert data == {"a": "a" * 500, "b": "short", "c": [0] * 50}
    assert cut is True


def test_depth_limit_replaces_deep_values_with_none_and_flags_truncation():
    assert project(nest(6, "leaf"), {"k"}) == (nest(6, "leaf"), False)
    assert project(nest(7, "leaf"), {"k"}) == (nest(7, None), True)
    assert project(5, set(), depth=7) == (None, True)
    assert project([[[[[[["x"]]]]]]], set()) == ([[[[[[[None]]]]]]], True)


def test_depth_parameter_offsets_the_limit():
    assert project({"k": {"k": 1}}, {"k"}, depth=5) == ({"k": {"k": None}}, True)
    assert project({"k": 1}, {"k"}, depth=6) == ({"k": None}, True)


def test_subclasses_of_dict_and_list_are_projected_as_plain_containers():
    class Payload(dict):
        pass

    class Rows(list):
        pass

    data, cut = project(Payload(name="n", password="p"), {"name"})
    assert type(data) is dict
    assert (data, cut) == ({"name": "n"}, False)
    data, cut = project(Rows(range(52)), set())
    assert type(data) is list
    assert (data, cut) == (list(range(50)), True)


def test_unhashable_fields_raise_like_the_set_intersection():
    with pytest.raises(TypeError):
        project({"a": 1}, [["a"]])
