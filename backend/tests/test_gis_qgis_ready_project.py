from __future__ import annotations

import io
import xml.etree.ElementTree as ET
from types import SimpleNamespace
from zipfile import ZipFile

import pytest
from fastapi import HTTPException

from app.core.config import settings
from app.modules.gis import qgis_ready_project as ready
from app.modules.gis.models import GisLayer
from app.modules.gis.router.routes import external


def _layer(name: str, geometry_type: str | None, **values: object) -> GisLayer:
    return GisLayer(
        workspace="catasto",
        name=name,
        title=name.title(),
        source_type="postgis",
        postgis_table=name,
        geometry_column="geometry",
        geometry_type=geometry_type,
        id=f"00000000-0000-0000-0000-{abs(hash(name)) % 10**12:012d}",
        **values,
    )


@pytest.fixture
def configured(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "gis_qgis_desktop_pg_host", "gaia.example.test")
    monkeypatch.setattr(settings, "gis_qgis_desktop_pg_port", 5432)
    monkeypatch.setattr(settings, "gis_qgis_desktop_pg_database", "gaia")


def test_xml_opens_ready_with_credentials_styles_and_basemap(configured: None) -> None:
    root = ET.fromstring(
        ready.build_xml(
            [
                _layer("cat_particelle_current", "MULTIPOLYGON"),
                _layer("cat_distretti_boundaries", "MULTILINESTRING"),
                _layer("cat_delivery_points_current", "POINT", srid=4326),
                _layer("altro", None),
            ],
            "gaia_qgis_u_42",
            "segreta",
        )
    )
    tree = root.findall("./layer-tree-group/layer-tree-layer")
    assert [node.get("name") for node in tree] == [
        "Cat_Delivery_Points_Current",
        "Cat_Distretti_Boundaries",
        "Cat_Particelle_Current",
        "Altro",
    ]
    assert tree[1].get("checked") == "Qt::Unchecked"
    layers = root.findall("./projectlayers/maplayer")
    parcels = layers[2]
    assert parcels.get("hasScaleBasedVisibilityFlag") == "1"
    assert parcels.get("minScale") == "10000"
    assert parcels.get("readOnly") == "1"
    source = parcels.findtext("datasource")
    assert "user='gaia_qgis_u_42' password='segreta'" in source
    assert "host=gaia.example.test port=5432" in source
    assert 'table="gis_qgis"."catasto__' in source
    assert parcels.find("renderer-v2/symbols/symbol").get("type") == "fill"
    assert layers[3].find("renderer-v2") is None
    # Senza proj4 QGIS scarta il CRS e disegna le mappe fuori posto.
    assert root.findtext("projectCrs/spatialrefsys/proj4").startswith("+proj=merc")
    assert parcels.findtext("srs/spatialrefsys/proj4").startswith("+proj=longlat")
    assert root.findtext("properties/SpatialRefSys/ProjectionsEnabled") == "1"


def test_basemaps_are_exclusive_and_open_on_the_map(configured: None) -> None:
    root = ET.fromstring(ready.build_xml([_layer("cat_distretti", "POLYGON")], "u", "p"))
    # Ultimo nell'elenco: lo sfondo resta sotto tutte le mappe.
    group = root.find("./layer-tree-group")[-1]
    assert group.get("mutually-exclusive") == "1"
    assert [(node.get("name"), node.get("checked")) for node in group] == [
        ("Mappa (OpenStreetMap)", "Qt::Checked"),
        ("Satellite (Esri)", "Qt::Unchecked"),
    ]
    sources = [
        node.findtext("datasource") for node in root.findall("./projectlayers/maplayer")[-2:]
    ]
    assert sources == [node.get("source") for node in group]
    # Esri vuole prima la riga e poi la colonna.
    assert sources[1].endswith("/tile/%7Bz%7D/%7By%7D/%7Bx%7D")


def test_ruolo_map_has_one_entry_per_year_with_plain_labels(configured: None) -> None:
    root = ET.fromstring(
        ready.build_xml(
            [_layer("ruolo_particelle_mappa", "MULTIPOLYGON")], "gaia_qgis_u_42", "segreta"
        )
    )
    entries = list(root.find("./layer-tree-group/layer-tree-group"))
    assert [(node.get("name"), node.get("checked")) for node in entries] == [
        ("Ruolo 2025", "Qt::Checked"),
        ("Ruolo 2024", "Qt::Unchecked"),
        ("Ruolo 2023", "Qt::Unchecked"),
        ("Ruolo 2022", "Qt::Unchecked"),
    ]
    layers = root.findall("./projectlayers/maplayer")[:4]
    assert [node.findtext("id") for node in layers] == [node.get("id") for node in entries]
    assert len({node.findtext("id") for node in layers}) == 4
    assert layers[1].findtext("datasource").endswith('(geometry) sql="anno"=2024')
    assert layers[0].findtext("layerOpacity") == "0.5"
    options = {
        option.get("name"): option.get("value")
        for option in layers[0].findall("renderer-v2/symbols/symbol/layer/Option/Option")
    }
    assert options["style"] == "solid"
    labels = {node.get("field"): node.get("name") for node in layers[0].findall("aliases/alias")}
    assert labels["nominativo"] == "Cognome e nome"
    assert labels["codice_fiscale"] == "Codice fiscale"


def test_crs_without_known_proj4_keeps_authid() -> None:
    parent = ET.Element("srs")
    ready._append_crs(parent, "EPSG:3003")
    assert [node.tag for node in parent[0]] == ["authid"]


def test_create_ready_project_rotates_expiring_access_and_audits(
    configured: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls: list[object] = []
    audits: list[object] = []

    def provision(*_: object) -> dict[str, str]:
        calls.append("provision")
        return {"username": "gaia_qgis_u_42", "password": "segreta"}

    monkeypatch.setattr(
        ready.qgis_desktop_access, "visible_layers", lambda *_: [_layer("cat_distretti", "POLYGON")]
    )
    monkeypatch.setattr(ready.qgis_desktop_access, "provision_access", provision)
    monkeypatch.setattr(
        ready.qgis_desktop_access,
        "expire_access_after",
        lambda _db, _user, days: calls.append(days),
    )
    response = external.create_ready_qgis_project(
        SimpleNamespace(id=42), SimpleNamespace(add=audits.append)
    )

    assert calls == ["provision", 90]
    assert audits[0].event_type == "qgis.ready_project_created"
    assert "segreta" not in str(audits[0].payload_json)
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["content-disposition"] == 'attachment; filename="Mappe-GAIA.qgz"'
    assert response.headers["x-gis-qgis-layer-count"] == "1"
    with ZipFile(io.BytesIO(response.body)) as archive:
        assert archive.namelist() == ["Mappe-GAIA.qgs"]


def test_missing_configuration_or_maps_have_plain_messages(
    configured: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(ready.qgis_desktop_access, "visible_layers", lambda *_: [])
    with pytest.raises(HTTPException, match="Non hai ancora mappe") as no_maps:
        ready.create_ready_project(None, None)
    assert no_maps.value.status_code == 409
    monkeypatch.setattr(settings, "gis_qgis_desktop_pg_host", "")
    with pytest.raises(HTTPException, match="non è ancora configurato") as missing:
        ready.create_ready_project(None, None)
    assert missing.value.status_code == 503
