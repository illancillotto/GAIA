"""Coverage of the DUI overlay branches that depend on PostGIS or optional readers.

OSGeo and pyproj are not installed in the test venv, and PostgreSQL is never
contacted: the optional readers are replaced by fakes injected through
``monkeypatch.setattr`` on the names imported by ``dui_overlay``, and the
PostGIS session is a fake whose statements are compiled with the PostgreSQL
dialect. Every file lives under ``tmp_path``.
"""

from __future__ import annotations

import logging
from collections import Counter
from dataclasses import dataclass
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest
from sqlalchemy.dialects import postgresql
from sqlalchemy.sql.elements import TextClause

from app.modules.catasto.services import dui_overlay

SHAPEFILE_NAME = "Dui2026-TOTALE-al_25-06-2026.shp"


@pytest.fixture(autouse=True)
def reset_dataset_cache(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(dui_overlay, "_DATASET_CACHE", None)


@dataclass
class _Executed:
    kind: str
    sql: str
    bind_values: dict[str, Any]
    params: Any


class _PgRecordingSession:
    """Fake PostgreSQL session: compiles every statement with the postgresql dialect."""

    def __init__(self, results: list[Any] | None = None) -> None:
        self._results = list(results or [])
        self.statements: list[_Executed] = []
        self.commits = 0

    def get_bind(self) -> Any:
        return SimpleNamespace(dialect=SimpleNamespace(name="postgresql"))

    def execute(self, statement: Any, params: Any = None) -> Any:
        compiled = statement.compile(dialect=postgresql.dialect())
        kind = "text" if isinstance(statement, TextClause) else "orm"
        self.statements.append(_Executed(kind, str(compiled), dict(compiled.params), params))
        return self._results.pop(0) if self._results else None

    def commit(self) -> None:
        self.commits += 1


def test_sync_dui_tile_table_without_drawable_features_only_clears_the_table() -> None:
    session = _PgRecordingSession()
    dataset = {
        "source_path": f"/tmp/{SHAPEFILE_NAME}",
        "source_filename": SHAPEFILE_NAME,
        "source_date": "2026-06-25",
        "source_updated_at": "2026-06-26T07:43:00",
        "geojson": {
            "type": "FeatureCollection",
            "features": [
                {"type": "Feature", "geometry": None, "properties": {"domanda_irrigua": "16"}},
                {"type": "Feature", "geometry": {}, "properties": {"domanda_irrigua": "17"}},
            ],
        },
    }

    dui_overlay._sync_dui_tile_table(session, dataset, Counter({"16": 1}))  # type: ignore[arg-type]

    assert [statement.kind for statement in session.statements] == ["text"]
    delete = session.statements[0]
    assert delete.sql.strip() == "DELETE FROM cat_dui_2026_current"
    assert delete.bind_values == {}
    assert delete.params is None
    assert all("INSERT" not in statement.sql for statement in session.statements)
    assert session.commits == 1


def test_load_ruolo_2025_domande_counts_skips_blank_domande() -> None:
    session = _PgRecordingSession(
        results=[SimpleNamespace(scalars=lambda: iter(["0016", "16", "   ", "ABC"]))],
    )

    counts = dui_overlay._load_ruolo_2025_domande_counts(session)  # type: ignore[arg-type]

    assert counts == Counter({"16": 2, "ABC": 1})
    assert "" not in counts
    select_statement = session.statements[0]
    assert select_statement.kind == "orm"
    assert "ruolo_particelle.anno_tributario = %(anno_tributario_1)s" in select_statement.sql
    assert "ruolo_particelle.domanda_irrigua IS NOT NULL" in select_statement.sql
    assert select_statement.bind_values == {"anno_tributario_1": 2025}


def test_resolve_fallback_source_crs_uses_epsg_3003_for_blank_prj(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    """Simulated pyproj: the CRS factory is a fake because pyproj is not installed."""

    class FakeCrs:
        @staticmethod
        def from_wkt(value: str) -> str:
            raise AssertionError(f"blank PRJ must not be parsed: {value!r}")

        @staticmethod
        def from_epsg(value: int) -> str:
            return f"epsg:{value}"

    shapefile_path = tmp_path / SHAPEFILE_NAME
    shapefile_path.write_text("", encoding="utf-8")
    shapefile_path.with_suffix(".prj").write_text("  \n\t", encoding="utf-8")
    monkeypatch.setattr(dui_overlay, "CRS", FakeCrs)

    with caplog.at_level(logging.WARNING, logger=dui_overlay.logger.name):
        resolved = dui_overlay._resolve_fallback_source_crs(shapefile_path)

    assert resolved == "epsg:3003"
    assert caplog.messages == [
        f"PRJ DUI 2026 non trovato per {shapefile_path}, uso fallback EPSG:3003"
    ]


@pytest.mark.parametrize("close_attribute", ["missing", "not-callable"])
def test_load_raw_dataset_from_pyshp_tolerates_readers_without_close(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    close_attribute: str,
) -> None:
    """Simulated pyshp/pyproj readers: some reader versions expose no callable ``close``."""
    shapefile_path = tmp_path / SHAPEFILE_NAME
    shapefile_path.write_text("", encoding="utf-8")
    opened: list[str] = []

    class FakeCrs:
        @staticmethod
        def from_epsg(value: int) -> str:
            return f"epsg:{value}"

    class FakeTransformer:
        @staticmethod
        def from_crs(source: str, target: str, *, always_xy: bool) -> Any:
            assert (source, target, always_xy) == ("epsg:3003", "epsg:4326", True)
            return SimpleNamespace(transform=lambda x, y: (x * 2, y * 2))

    class FakeReader:
        fields = [("DeletionFlag", "C", 1, 0), ("NUM_DOM", "N", 10, 0), ("CONTATORE", "C", 2, 0)]

        def __init__(self, path: str) -> None:
            opened.append(path)
            if close_attribute == "not-callable":
                self.close = "closed-flag"

        def iterShapeRecords(self) -> Any:
            yield SimpleNamespace(
                shape=SimpleNamespace(__geo_interface__={"type": "Point", "coordinates": [1, 2]}),
                record=["0016", "si"],
            )

    monkeypatch.setattr(dui_overlay, "_require_dui_reader_dependency", lambda: None)
    monkeypatch.setattr(dui_overlay, "pyshp", SimpleNamespace(Reader=FakeReader))
    monkeypatch.setattr(dui_overlay, "CRS", FakeCrs)
    monkeypatch.setattr(dui_overlay, "Transformer", FakeTransformer)
    monkeypatch.setattr(dui_overlay, "_resolve_fallback_source_crs", lambda _path: "epsg:3003")

    payload = dui_overlay._load_raw_dataset_from_pyshp(shapefile_path)

    assert opened == [str(shapefile_path)]
    assert payload["source_path"] == str(shapefile_path)
    assert payload["source_date"] == "2026-06-25"
    assert payload["feature_count"] == 1
    feature = payload["geojson"]["features"][0]
    assert feature["geometry"] == {"type": "Point", "coordinates": [2, 4]}
    assert feature["properties"]["domanda_irrigua"] == "16"
    assert feature["properties"]["contatore"] == "SI"


def test_load_raw_dataset_from_shapefile_keeps_geometry_when_layer_has_no_spatial_ref(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Simulated OSGeo reader: a layer without spatial reference is exported untransformed."""
    shapefile_path = tmp_path / SHAPEFILE_NAME
    shapefile_path.write_text("", encoding="utf-8")
    target_epsg: list[int] = []

    class FakeGeometry:
        def Clone(self) -> FakeGeometry:
            return self

        def Transform(self, transform: Any) -> None:
            raise AssertionError(
                f"geometry must not be transformed without a source SRS: {transform!r}"
            )

        def ExportToJson(self) -> str:
            return '{"type":"Point","coordinates":[1459603.748,4421548.212]}'

    class FakeFeature:
        def GetGeometryRef(self) -> FakeGeometry:
            return FakeGeometry()

        def GetField(self, name: str) -> Any:
            return {"NUM_DOM": "0016", "CONTATORE": "NO", "TELERILEV": "SI"}.get(name)

    class FakeLayer:
        def GetSpatialRef(self) -> None:
            return None

        def __iter__(self) -> Any:
            yield FakeFeature()

    class FakeOgr:
        @staticmethod
        def Open(path: str) -> Any:
            assert path == str(shapefile_path)
            return SimpleNamespace(GetLayer=lambda index: FakeLayer() if index == 0 else None)

    class FakeSpatialReference:
        def ImportFromEPSG(self, value: int) -> None:
            target_epsg.append(value)

    class FakeOsr:
        SpatialReference = FakeSpatialReference

        @staticmethod
        def CoordinateTransformation(source: Any, target: Any) -> None:
            raise AssertionError("no coordinate transformation without a source SRS")

    monkeypatch.setattr(dui_overlay, "_require_dui_reader_dependency", lambda: None)
    monkeypatch.setattr(dui_overlay, "_supports_osgeo_reader", lambda: True)
    monkeypatch.setattr(dui_overlay, "ogr", FakeOgr)
    monkeypatch.setattr(dui_overlay, "osr", FakeOsr)

    payload = dui_overlay._load_raw_dataset_from_shapefile(shapefile_path)

    assert target_epsg == [4326]
    assert payload["feature_count"] == 1
    feature = payload["geojson"]["features"][0]
    assert feature["geometry"] == {"type": "Point", "coordinates": [1459603.748, 4421548.212]}
    assert feature["properties"]["domanda_irrigua"] == "16"
    assert feature["properties"]["contatore"] == "NO"
    assert feature["properties"]["telerilev"] == "SI"


def test_get_cached_dataset_from_local_source_keeps_local_path_and_reuses_cache(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    shapefile_path = tmp_path / SHAPEFILE_NAME
    shapefile_path.write_text("", encoding="utf-8")
    loads: list[Path] = []

    def fake_load(path: Path) -> dict[str, Any]:
        loads.append(path)
        return {"source_path": str(path), "source_filename": path.name, "feature_count": 0}

    monkeypatch.setenv("CATASTO_DUI_BACKUP_PATH", str(tmp_path))
    monkeypatch.setattr(dui_overlay, "_load_raw_dataset_from_shapefile", fake_load)

    first = dui_overlay._get_cached_dataset()
    second = dui_overlay._get_cached_dataset()

    assert loads == [shapefile_path]
    assert first["source_path"] == str(shapefile_path)
    assert second is first
    cache = dui_overlay._DATASET_CACHE
    assert cache is not None
    assert cache.signature == dui_overlay._source_signature(shapefile_path)
    assert cache.payload is first
