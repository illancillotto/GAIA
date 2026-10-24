"""Characterization of parse_delivery_points_shapefile on real pyshp files (R624)."""

from __future__ import annotations

import importlib
import sys
from collections.abc import Callable
from pathlib import Path

import pytest

from app.modules.catasto.services import delivery_points_import as service

WITH_METER = service.POINT_FOLDER_WITH_METER
WITHOUT_METER = service.POINT_FOLDER_WITHOUT_METER


@pytest.fixture
def real_shapefile(monkeypatch):
    # Other conftests may install a stub module named "shapefile": force the real pyshp.
    monkeypatch.delitem(sys.modules, "shapefile", raising=False)
    module = importlib.import_module("shapefile")
    assert hasattr(module, "Writer")
    return module


def _write(
    shapefile_module,
    path: Path,
    shape_type: int,
    fields: list[str],
    rows: list[tuple[Callable[[object], None], list[object]]],
) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    with shapefile_module.Writer(str(path), shapeType=shape_type) as writer:
        for name in fields:
            writer.field(name, "C", 30)
        for add_shape, record in rows:
            add_shape(writer)
            writer.record(*record)
    return path


def _summary(features: list[service.ParsedDeliveryFeature]) -> list[tuple[object, ...]]:
    return [
        (
            item.feature_kind,
            item.distretto_code,
            item.has_meter,
            item.source_file,
            item.geometry_wkt,
            item.point_code,
            item.canal_source_key is not None,
            item.properties,
        )
        for item in features
    ]


def test_points_resolve_code_aliases_and_skip_blank_codes(tmp_path: Path, real_shapefile) -> None:
    path = _write(
        real_shapefile,
        tmp_path / WITH_METER / "D3_Punti_Consegna_2026.shp",
        real_shapefile.POINT,
        ["PUNTO_CONS", "PUNT_CONS", "PUNTO_CON"],
        [
            (lambda w: w.point(1.0, 2.0), [" a  1 ", "b", "c"]),
            (lambda w: w.point(3.0, 4.0), ["", "b-2", "c"]),
            (lambda w: w.point(5.0, 6.0), ["", "", "c_3"]),
            (lambda w: w.point(7.0, 8.0), ["", "", "   "]),
        ],
    )

    features = service.parse_delivery_points_shapefile(path)

    assert _summary(features) == [
        (
            "point",
            "03",
            True,
            path.name,
            "POINT (1 2)",
            "A 1",
            False,
            {"PUNTO_CONS": "a  1", "PUNT_CONS": "b", "PUNTO_CON": "c"},
        ),
        (
            "point",
            "03",
            True,
            path.name,
            "POINT (3 4)",
            "B-2",
            False,
            {"PUNTO_CONS": "", "PUNT_CONS": "b-2", "PUNTO_CON": "c"},
        ),
        (
            "point",
            "03",
            True,
            path.name,
            "POINT (5 6)",
            "C_3",
            False,
            {"PUNTO_CONS": "", "PUNT_CONS": "", "PUNTO_CON": "c_3"},
        ),
    ]
    assert all(item.canal_source_key is None for item in features)


def test_pointz_and_multipoint_without_meter(tmp_path: Path, real_shapefile) -> None:
    pointz = _write(
        real_shapefile,
        tmp_path / WITHOUT_METER / "12_Punti_Consegna.shp",
        real_shapefile.POINTZ,
        ["PUNTO_CONS"],
        [(lambda w: w.pointz(1.0, 2.0, 9.0), ["P1"])],
    )
    multipoint = _write(
        real_shapefile,
        tmp_path / WITHOUT_METER / "D291_Punti_Consegna.shp",
        real_shapefile.MULTIPOINT,
        ["PUNTO_CONS"],
        [
            # pyshp 3.0.3 cannot derive the bbox of a one-point MultiPoint: pass it explicitly.
            (
                lambda w: w.shape(
                    real_shapefile.MultiPoint(points=[(1.0, 2.0)], bbox=(1.0, 2.0, 1.0, 2.0))
                ),
                ["single"],
            ),
            (lambda w: w.multipoint([[1.0, 2.0], [3.0, 4.0]]), ["double"]),
        ],
    )

    assert _summary(service.parse_delivery_points_shapefile(pointz)) == [
        ("point", "12", False, pointz.name, "POINT (1 2)", "P1", False, {"PUNTO_CONS": "P1"}),
    ]
    assert _summary(service.parse_delivery_points_shapefile(multipoint)) == [
        (
            "point",
            "291",
            False,
            multipoint.name,
            "POINT (1 2)",
            "SINGLE",
            False,
            {"PUNTO_CONS": "single"},
        ),
    ]


def test_canals_keep_linestrings_and_skip_other_geometries(tmp_path: Path, real_shapefile) -> None:
    lines = _write(
        real_shapefile,
        tmp_path / WITH_METER / "D8_Canalette_Irrigazione.shp",
        real_shapefile.POLYLINE,
        ["ID_Canale", "Tipo_Canal", "PUNTO_CONS"],
        [
            (lambda w: w.line([[[0.0, 0.0], [1.0, 1.0]]]), ["C1", "canaletta", "ignored"]),
            (
                lambda w: w.line([[[0.0, 0.0], [1.0, 1.0]], [[2.0, 2.0], [3.0, 3.0]]]),
                ["C2", "multi", ""],
            ),
        ],
    )
    polygons = _write(
        real_shapefile,
        tmp_path / WITH_METER / "D8_Aree.shp",
        real_shapefile.POLYGON,
        ["PUNTO_CONS"],
        [(lambda w: w.poly([[[0.0, 0.0], [0.0, 1.0], [1.0, 1.0], [0.0, 0.0]]]), ["P"])],
    )

    canal_features = service.parse_delivery_points_shapefile(lines)

    assert _summary(canal_features) == [
        (
            "canal",
            "08",
            False,
            lines.name,
            "LINESTRING (0 0, 1 1)",
            None,
            True,
            {"ID_Canale": "C1", "Tipo_Canal": "canaletta", "PUNTO_CONS": "ignored"},
        ),
    ]
    assert canal_features[0].canal_source_key == service._canal_source_key(
        "08", canal_features[0].properties, "LINESTRING (0 0, 1 1)"
    )
    assert service.parse_delivery_points_shapefile(polygons) == []


def test_errors_for_unsupported_folder_and_underivable_distretto(
    tmp_path: Path, real_shapefile
) -> None:
    wrong_folder = tmp_path / "Altro" / "D1_Punti_Consegna.shp"
    with pytest.raises(ValueError, match=r"^Cartella sorgente non supportata per "):
        service.parse_delivery_points_shapefile(wrong_folder)

    no_distretto = _write(
        real_shapefile,
        tmp_path / WITH_METER / "_Punti_Consegna.shp",
        real_shapefile.POINT,
        ["PUNTO_CONS"],
        [(lambda w: w.point(1.0, 2.0), ["P"])],
    )
    with pytest.raises(
        ValueError, match=r"^Impossibile derivare il distretto dal file _Punti_Consegna\.shp$"
    ):
        service.parse_delivery_points_shapefile(no_distretto)
