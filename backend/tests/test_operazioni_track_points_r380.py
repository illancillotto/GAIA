"""Characterization of GPS track point extraction for the activity GPS viewer (R380)."""

import math
from decimal import Decimal

import pytest

from app.modules.operazioni.routes.activities import _extract_track_points


def _point(lat: float, lng: float, ts: str | None = None) -> dict:
    return {"latitude": lat, "longitude": lng, "timestamp": ts}


@pytest.mark.parametrize(
    "payload",
    [None, 0, 1.5, "text", True, (), ({"lat": 1, "lng": 2},), [], {}, {"a": [1, "x", None]}],
)
def test_payloads_without_point_dicts_yield_nothing(payload: object) -> None:
    assert _extract_track_points(payload) == []


@pytest.mark.parametrize("lat_key", ["latitude", "lat", "Latitude", "LAT"])
@pytest.mark.parametrize("lng_key", ["longitude", "lng", "lon", "Longitude", "LON"])
def test_every_coordinate_alias_is_recognised(lat_key: str, lng_key: str) -> None:
    assert _extract_track_points({lat_key: 39.5, lng_key: 8.75}) == [_point(39.5, 8.75)]


@pytest.mark.parametrize(
    ("node", "expected"),
    [
        ({"latitude": 1, "lat": 2, "Latitude": 3, "LAT": 4, "lng": 9}, [_point(1.0, 9.0)]),
        ({"lat": 2, "Latitude": 3, "LAT": 4, "lng": 9}, [_point(2.0, 9.0)]),
        ({"Latitude": 3, "LAT": 4, "lng": 9}, [_point(3.0, 9.0)]),
        (
            {"lat": 1, "longitude": 5, "lng": 6, "lon": 7, "Longitude": 8, "LON": 9},
            [_point(1.0, 5.0)],
        ),
        ({"lat": 1, "lng": 6, "lon": 7, "Longitude": 8, "LON": 9}, [_point(1.0, 6.0)]),
        ({"lat": 1, "lon": 7, "Longitude": 8, "LON": 9}, [_point(1.0, 7.0)]),
        ({"lat": 1, "Longitude": 8, "LON": 9}, [_point(1.0, 8.0)]),
        # Falsy earlier aliases fall through to the next truthy alias.
        ({"latitude": 0, "lat": 5, "lng": 9}, [_point(5.0, 9.0)]),
        ({"latitude": "", "Latitude": "6", "lng": 9}, [_point(6.0, 9.0)]),
        ({"lat": 1, "longitude": 0, "LON": 4}, [_point(1.0, 4.0)]),
        # When every alias is falsy the last alias value is used, so 0 survives only there.
        ({"LAT": 0, "LON": 0}, [_point(0.0, 0.0)]),
        ({"latitude": 0, "LAT": 0, "longitude": 0, "LON": 0}, [_point(0.0, 0.0)]),
        ({"latitude": 0, "longitude": 0}, []),
        ({"lat": 0.0, "lng": 1}, []),
        ({"latitude": 0, "lat": None, "LAT": "", "lng": 1}, []),
        # A truthy but non-numeric earlier alias wins and invalidates the point.
        ({"latitude": True, "lat": 5, "lng": 9}, []),
        ({"latitude": "abc", "lat": 5, "lng": 9}, []),
        ({"lat": 1, "longitude": [1], "lng": 9}, []),
        ({"lat": 1, "lng": {"x": 1}}, []),
        ({"lat": 1}, []),
        ({"lng": 1}, []),
    ],
)
def test_alias_precedence_and_falsy_fallthrough(node: dict, expected: list[dict]) -> None:
    assert _extract_track_points(node) == expected


@pytest.mark.parametrize(
    ("node", "expected"),
    [
        ({"lat": " 39.25 ", "lng": "8.5"}, [_point(39.25, 8.5)]),
        ({"lat": Decimal("39.125"), "lng": Decimal("-8.5")}, [_point(39.125, -8.5)]),
        ({"lat": -1, "lng": 2.5}, [_point(-1.0, 2.5)]),
        ({"lat": "1e2", "lng": "inf"}, [_point(100.0, math.inf)]),
    ],
)
def test_coordinate_coercion(node: dict, expected: list[dict]) -> None:
    result = _extract_track_points(node)
    assert result == expected
    assert all(type(p["latitude"]) is float and type(p["longitude"]) is float for p in result)


@pytest.mark.parametrize(
    ("ts_fields", "expected_ts"),
    [
        ({}, None),
        ({"timestamp": "2026-01-01T10:00:00Z"}, "2026-01-01T10:00:00Z"),
        ({"recorded_at": "r"}, "r"),
        ({"datetime": "d"}, "d"),
        ({"timestamp": "t", "recorded_at": "r", "datetime": "d"}, "t"),
        ({"recorded_at": "r", "datetime": "d"}, "r"),
        ({"timestamp": "", "recorded_at": "r", "datetime": "d"}, "r"),
        ({"timestamp": None, "recorded_at": 0, "datetime": "d"}, "d"),
        ({"timestamp": 1700000000}, "1700000000"),
        ({"timestamp": 1.5}, "1.5"),
        # Falsy everywhere: the datetime value decides, None only when it is None/absent.
        ({"timestamp": "", "recorded_at": "", "datetime": ""}, ""),
        ({"timestamp": 0, "datetime": 0}, "0"),
        ({"datetime": False}, "False"),
        ({"timestamp": 0}, None),
        ({"timestamp": "", "recorded_at": 0}, None),
        ({"timestamp": {"nested": 1}}, "{'nested': 1}"),
    ],
)
def test_timestamp_precedence_and_stringification(ts_fields: dict, expected_ts: str | None) -> None:
    assert _extract_track_points({"lat": 1, "lng": 2, **ts_fields}) == [
        _point(1.0, 2.0, expected_ts)
    ]


def test_deduplication_on_coordinates_and_stringified_timestamp() -> None:
    payload = [
        {"lat": 1, "lng": 2, "timestamp": "a"},
        {"lat": 1.0, "lng": "2", "recorded_at": "a"},
        {"lat": 1, "lng": 2, "timestamp": "b"},
        {"lat": 1, "lng": 2},
        {"lat": 1, "lng": 2, "timestamp": None},
        {"lat": 1, "lng": 2, "timestamp": "None"},
        {"lat": 1, "lng": 2, "timestamp": 5},
        {"lat": 1, "lng": 2, "timestamp": "5"},
        {"lat": 2, "lng": 1, "timestamp": "a"},
    ]
    assert _extract_track_points(payload) == [
        _point(1.0, 2.0, "a"),
        _point(1.0, 2.0, "b"),
        _point(1.0, 2.0, None),
        _point(1.0, 2.0, "None"),
        _point(1.0, 2.0, "5"),
        _point(2.0, 1.0, "a"),
    ]


def test_nan_coordinates_are_never_deduplicated() -> None:
    result = _extract_track_points([{"lat": "nan", "lng": 1}, {"lat": "nan", "lng": 1}])
    assert len(result) == 2
    assert all(math.isnan(p["latitude"]) and p["longitude"] == 1.0 for p in result)


def test_depth_first_preorder_traversal() -> None:
    payload = {
        "lat": 10,
        "lng": 10,
        "child": {"lat": 11, "lng": 11, "deeper": [{"lat": 12, "lng": 12}]},
        "points": [
            {"lat": 13, "lng": 13},
            "noise",
            [{"lat": 14, "lng": 14}, {"lat": 10, "lng": 10}],
            {"meta": {"lat": 15, "lng": 15}},
        ],
        "tail": {"lat": 16, "lng": 16},
        "tuple": ({"lat": 17, "lng": 17},),
    }
    assert [p["latitude"] for p in _extract_track_points(payload)] == [
        10.0,
        11.0,
        12.0,
        13.0,
        14.0,
        15.0,
        16.0,
    ]


def test_geojson_coordinate_arrays_are_ignored_but_point_properties_are_read() -> None:
    payload = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "geometry": {"type": "LineString", "coordinates": [[8.1, 39.1], [8.2, 39.2]]},
                "properties": {"name": "track"},
            },
            {
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": [8.3, 39.3]},
                "properties": {"lat": 39.3, "lon": 8.3, "datetime": "2026-02-02T08:00:00"},
            },
        ],
    }
    assert _extract_track_points(payload) == [_point(39.3, 8.3, "2026-02-02T08:00:00")]


def test_gps_provider_payload_shape() -> None:
    payload = {
        "track": {
            "id": "T1",
            "points": [
                {"Latitude": "39.1", "Longitude": "8.1", "recorded_at": "2026-03-01T07:00:00"},
                {"Latitude": "39.2", "Longitude": "8.2", "recorded_at": "2026-03-01T07:01:00"},
                {"Latitude": "39.1", "Longitude": "8.1", "recorded_at": "2026-03-01T07:00:00"},
                {"Latitude": "", "Longitude": "8.3", "recorded_at": "2026-03-01T07:02:00"},
            ],
        }
    }
    assert _extract_track_points(payload) == [
        _point(39.1, 8.1, "2026-03-01T07:00:00"),
        _point(39.2, 8.2, "2026-03-01T07:01:00"),
    ]
