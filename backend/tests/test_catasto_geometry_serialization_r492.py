from __future__ import annotations

from types import SimpleNamespace

import pytest

from app.modules.catasto.services import geometry_serialization as gs


def _unsupported_geometry(value: object) -> object:
    raise TypeError(f"unsupported geometry: {value!r}")


@pytest.fixture(autouse=True)
def _isolated_to_shape(monkeypatch: pytest.MonkeyPatch) -> None:
    # geoalchemy2/shapely may be stubbed in sys.modules by other test modules, depending on
    # collection order: pin to_shape to the real contract for non-geometry inputs (it raises).
    monkeypatch.setattr(gs, "to_shape", _unsupported_geometry)


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("", []),
        ("   ", []),
        ("a", ["a"]),
        ("a,b", ["a", "b"]),
        (" a , b ", ["a", "b"]),
        ("a,,b", ["a", "", "b"]),
        (",a", ["", "a"]),
        ("a,", ["a"]),
        (",", [""]),
        ("(a,b),(c)", ["(a,b)", "(c)"]),
        ("((a,b),(c)),(d,(e,f))", ["((a,b),(c))", "(d,(e,f))"]),
        ("(a,b", ["(a,b"]),
        ("a),b,c", ["a),b,c"]),
        ("a),(b,c", ["a),(b", "c"]),
        (")(,a", [")(", "a"]),
        ("(a)),b", ["(a)),b"]),
        ("(0 0, 1 1), (2 2, 3 3)", ["(0 0, 1 1)", "(2 2, 3 3)"]),
    ],
)
def test_split_top_level_characterization(value: str, expected: list[str]) -> None:
    assert gs._split_top_level(value) == expected


def test_parse_wkt_polygon_and_multipolygon() -> None:
    assert gs.geometry_to_geojson_dict("POLYGON((0 0, 2 0, 2 2, 0 0), (1 1, 1.5 1))") == {
        "type": "Polygon",
        "coordinates": [[[0.0, 0.0], [2.0, 0.0], [2.0, 2.0], [0.0, 0.0]], [[1.0, 1.0], [1.5, 1.0]]],
    }
    assert gs.geometry_to_geojson_dict("SRID=4326;MULTIPOLYGON(((0 0, 1 0, 7)), ((2 2, 3 3)))") == {
        "type": "MultiPolygon",
        "coordinates": [[[[0.0, 0.0], [1.0, 0.0]]], [[[2.0, 2.0], [3.0, 3.0]]]],
    }
    assert gs.geometry_to_geojson_dict("polygon 0 0, 1 1") == {
        "type": "Polygon",
        "coordinates": [[[0.0, 0.0]], [[1.0, 1.0]]],
    }
    assert gs.geometry_to_geojson_dict("multipolygon 0 0, 1 1") == {
        "type": "MultiPolygon",
        "coordinates": [[[[0.0, 0.0]]], [[[1.0, 1.0]]]],
    }


@pytest.mark.parametrize("value", ["", "   ", "POINT(1 2)", "SRID=4326 POINT(1 2)", None, 42])
def test_unparseable_inputs_return_none(value: object) -> None:
    assert gs.geometry_to_geojson_dict(value) is None
    assert gs.geometry_type_label(value) is None
    assert gs.centroid_geojson_dict(value) is None


def test_type_label_and_centroid_from_wkt() -> None:
    wkt = "POLYGON((0 0, 4 0, 4 2))"
    assert gs.geometry_type_label(wkt) == "Polygon"
    assert gs.centroid_geojson_dict(wkt) == {"type": "Point", "coordinates": [8 / 3, 2 / 3]}
    assert gs.centroid_geojson_dict("POLYGON(())") is None


def test_shape_backed_geometry(monkeypatch: pytest.MonkeyPatch) -> None:
    # Other test modules stub geoalchemy2/shapely in sys.modules, so the shape is faked here
    # instead of relying on the real libraries being importable in every test order.
    shape = SimpleNamespace(
        __geo_interface__={
            "type": "Polygon",
            "coordinates": [[[0, 0], [2, 0], [2, 2], [0, 2], [0, 0]]],
        },
        geom_type="Polygon",
        centroid=SimpleNamespace(__geo_interface__={"type": "Point", "coordinates": (1.0, 1.0)}),
    )
    element = object()
    monkeypatch.setattr(gs, "to_shape", lambda value: shape if value is element else None)
    assert gs.geometry_to_geojson_dict(element)["type"] == "Polygon"
    assert gs.geometry_type_label(element) == "Polygon"
    assert gs.centroid_geojson_dict(element) == {"type": "Point", "coordinates": (1.0, 1.0)}


def test_flatten_coordinates_edge_cases() -> None:
    assert gs._flatten_coordinates("x") == []
    assert gs._flatten_coordinates([1]) == []
    assert gs._flatten_coordinates([[1, 2], [[3, 4, 5]], []]) == [[1.0, 2.0], [3.0, 4.0]]
