"""Progetto QGIS pronto all'uso: doppio clic, nessuna configurazione."""

from __future__ import annotations

import io
import xml.etree.ElementTree as ET
from dataclasses import dataclass
from zipfile import ZIP_DEFLATED, ZipFile

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.application_user import ApplicationUser
from app.modules.gis import qgis_desktop_access
from app.modules.gis.models import GisAuditLog, GisLayer
from app.modules.gis.qgis_governance import QGIS_SCHEMA, qgis_view_name
from app.modules.gis.qgis_project import geometry_kind, layer_id
from app.modules.gis.qgis_ruolo import (
    RUOLO_GROUP_TITLE,
    RUOLO_PARCELS_LAYER,
    RUOLO_YEARS,
    append_field_labels,
)

READY_FILENAME = "Mappe-GAIA.qgz"
VALID_DAYS = 90

# Comprensorio: EPSG:4326 per i layer, EPSG:3857 per la vista iniziale.
DISTRICT_EXTENT = (8.37, 39.62, 8.81, 40.08)
INITIAL_VIEW = (932600, 4812100, 980300, 4876400)

BASEMAP_GROUP_TITLE = "Sfondo (scegline uno)"
XYZ_SOURCE = "type=xyz&zmin=0&zmax=19&url="

# QGIS scarta un CRS descritto dal solo authid: serve anche proj4.
WEB_MERCATOR = "EPSG:3857"
PROJ4 = {
    "EPSG:4326": "+proj=longlat +datum=WGS84 +no_defs",
    WEB_MERCATOR: (
        "+proj=merc +a=6378137 +b=6378137 +lat_ts=0 +lon_0=0 +x_0=0 +y_0=0 +k=1 "
        "+units=m +nadgrids=@null +wktext +no_defs"
    ),
}


@dataclass(frozen=True)
class LayerStyle:
    color: str = "40,90,60,255"
    # Scala minima (denominatore) oltre la quale il layer non viene disegnato.
    min_scale: int = 0
    checked: bool = True
    # Riempimento semitrasparente: vuoto = solo contorno.
    fill: str = ""


DEFAULT_STYLE = LayerStyle()
LAYER_STYLES = {
    "cat_delivery_points_current": LayerStyle("200,40,40,255", min_scale=25_000),
    "cat_irrigation_canals_current": LayerStyle("30,110,200,255"),
    "rete_condotte": LayerStyle("20,60,160,255"),
    "cat_distretti": LayerStyle("30,100,50,255"),
    "cat_distretti_boundaries": LayerStyle("30,100,50,255", checked=False),
    "cat_particelle_current": LayerStyle("120,90,40,255", min_scale=10_000),
    "cat_particelle_ruolo_overview": LayerStyle("190,140,40,255", checked=False),
    RUOLO_PARCELS_LAYER: LayerStyle("190,95,20,255", min_scale=50_000, fill="245,160,60,255"),
}
GEOMETRY_ORDER = {"Point": 0, "Line": 1, "Polygon": 2, "UnknownGeometry": 3}


@dataclass(frozen=True)
class Basemap:
    id: str
    title: str
    source: str


# Il primo è quello acceso all'apertura. Sono gli stessi sfondi della mappa di GAIA.
BASEMAPS = (
    Basemap(
        "gaia_sfondo_openstreetmap",
        "Mappa (OpenStreetMap)",
        f"{XYZ_SOURCE}https://tile.openstreetmap.org/%7Bz%7D/%7Bx%7D/%7By%7D.png",
    ),
    Basemap(
        "gaia_sfondo_satellite",
        "Satellite (Esri)",
        f"{XYZ_SOURCE}https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery"
        "/MapServer/tile/%7Bz%7D/%7By%7D/%7Bx%7D",
    ),
)


@dataclass(frozen=True)
class MapEntry:
    """Una voce dell'elenco mappe di QGIS."""

    layer: GisLayer
    id: str
    title: str
    source: str
    checked: bool


@dataclass(frozen=True)
class ReadyProject:
    content: bytes
    layer_count: int


def _style(layer: GisLayer) -> LayerStyle:
    return LAYER_STYLES.get(layer.name, DEFAULT_STYLE)


def _datasource(layer: GisLayer, username: str, password: str) -> str:
    return (
        f"dbname='{settings.gis_qgis_desktop_pg_database}' "
        f"host={settings.gis_qgis_desktop_pg_host} port={settings.gis_qgis_desktop_pg_port} "
        f"user='{username}' password='{password}' sslmode=prefer "
        f"key='{layer.feature_id_column or 'id'}' estimatedmetadata=true "
        f"srid={layer.srid or 4326} type={layer.geometry_type or ''} "
        f"checkPrimaryKeyUnicity='0' "
        f'table="{QGIS_SCHEMA}"."{qgis_view_name(layer)}" ({layer.geometry_column})'
    )


def _append_crs(parent: ET.Element, authid: str) -> None:
    spatial = ET.SubElement(parent, "spatialrefsys")
    if authid in PROJ4:
        ET.SubElement(spatial, "proj4").text = PROJ4[authid]
    ET.SubElement(spatial, "authid").text = authid


def _append_extent(parent: ET.Element, extent: tuple[float, float, float, float]) -> None:
    element = ET.SubElement(parent, "extent")
    for name, value in zip(("xmin", "ymin", "xmax", "ymax"), extent, strict=True):
        ET.SubElement(element, name).text = str(value)


SYMBOLS = {
    "Point": (
        "marker",
        "SimpleMarker",
        {"name": "circle", "size": "1.8", "outline_color": "255,255,255,255"},
    ),
    "Line": ("line", "SimpleLine", {"line_width": "0.5"}),
    "Polygon": ("fill", "SimpleFill", {"style": "no", "outline_width": "0.35"}),
}
COLOR_OPTION = {"Point": "color", "Line": "line_color", "Polygon": "outline_color"}


def _symbol_options(kind: str, style: LayerStyle) -> dict[str, str]:
    options = {**SYMBOLS[kind][2], COLOR_OPTION[kind]: style.color}
    return {**options, "style": "solid", "color": style.fill} if style.fill else options


def _append_renderer(map_layer: ET.Element, kind: str, style: LayerStyle) -> None:
    if kind not in SYMBOLS:
        return
    symbol_type, symbol_class, _ = SYMBOLS[kind]
    renderer = ET.SubElement(map_layer, "renderer-v2", type="singleSymbol", symbollevels="0")
    symbols = ET.SubElement(renderer, "symbols")
    symbol = ET.SubElement(symbols, "symbol", type=symbol_type, name="0", alpha="1")
    symbol_layer = ET.SubElement(symbol, "layer", {"class": symbol_class, "enabled": "1"})
    option_map = ET.SubElement(symbol_layer, "Option", type="Map")
    for name, value in _symbol_options(kind, style).items():
        ET.SubElement(option_map, "Option", type="QString", name=name, value=value)
    if style.fill:
        # Opacità del layer e non del colore: più intestatari sulla stessa particella
        # non la scuriscono.
        ET.SubElement(map_layer, "layerOpacity").text = "0.5"


def _entries(layer: GisLayer, username: str, password: str) -> list[MapEntry]:
    source = _datasource(layer, username, password)
    if layer.name != RUOLO_PARCELS_LAYER:
        return [MapEntry(layer, layer_id(layer), layer.title, source, _style(layer).checked)]
    return [
        MapEntry(
            layer,
            f"{layer_id(layer)}_{year}",
            f"Ruolo {year}",
            f'{source} sql="anno"={year}',
            year == RUOLO_YEARS[0],
        )
        for year in RUOLO_YEARS
    ]


def _append_tree_entry(parent: ET.Element, entry: MapEntry) -> None:
    ET.SubElement(
        parent,
        "layer-tree-layer",
        id=entry.id,
        name=entry.title,
        source=entry.source,
        providerKey="postgres",
        checked="Qt::Checked" if entry.checked else "Qt::Unchecked",
        expanded="0",
    )


def _append_vector_layer(parent: ET.Element, entry: MapEntry) -> None:
    layer = entry.layer
    kind = geometry_kind(layer)
    style = _style(layer)
    map_layer = ET.SubElement(
        parent,
        "maplayer",
        type="vector",
        geometry=kind,
        readOnly="1",
        hasScaleBasedVisibilityFlag="1" if style.min_scale else "0",
        minScale=str(style.min_scale),
        maxScale="0",
    )
    _append_extent(map_layer, DISTRICT_EXTENT)
    ET.SubElement(map_layer, "id").text = entry.id
    ET.SubElement(map_layer, "datasource").text = entry.source
    ET.SubElement(map_layer, "layername").text = entry.title
    _append_crs(ET.SubElement(map_layer, "srs"), f"EPSG:{layer.srid or 4326}")
    ET.SubElement(map_layer, "provider", encoding="UTF-8").text = "postgres"
    _append_renderer(map_layer, kind, style)
    if layer.name == RUOLO_PARCELS_LAYER:
        append_field_labels(map_layer)


def _append_basemaps(tree: ET.Element, project_layers: ET.Element) -> None:
    # Gruppo esclusivo: accendere uno sfondo spegne l'altro.
    attributes = {"mutually-exclusive": "1", "mutually-exclusive-child": "0"}
    group = ET.SubElement(
        tree,
        "layer-tree-group",
        attributes,
        name=BASEMAP_GROUP_TITLE,
        checked="Qt::Checked",
        expanded="1",
    )
    for basemap in BASEMAPS:
        ET.SubElement(
            group,
            "layer-tree-layer",
            id=basemap.id,
            name=basemap.title,
            source=basemap.source,
            providerKey="wms",
            checked="Qt::Checked" if basemap is BASEMAPS[0] else "Qt::Unchecked",
            expanded="0",
        )
        map_layer = ET.SubElement(project_layers, "maplayer", type="raster")
        ET.SubElement(map_layer, "id").text = basemap.id
        ET.SubElement(map_layer, "datasource").text = basemap.source
        ET.SubElement(map_layer, "layername").text = basemap.title
        _append_crs(ET.SubElement(map_layer, "srs"), WEB_MERCATOR)
        ET.SubElement(map_layer, "provider").text = "wms"


def build_xml(layers: list[GisLayer], username: str, password: str) -> bytes:
    root = ET.Element("qgis", projectname="Mappe GAIA", version="3.34.0-Prizren")
    ET.SubElement(root, "title").text = "Mappe GAIA"
    # Evita la scansione completa delle viste a ogni apertura.
    ET.SubElement(root, "trust", active="1")
    _append_crs(ET.SubElement(root, "projectCrs"), WEB_MERCATOR)
    # Senza questa proprietà QGIS ignora projectCrs e non sovrappone i layer allo sfondo.
    spatial = ET.SubElement(ET.SubElement(root, "properties"), "SpatialRefSys")
    ET.SubElement(spatial, "ProjectionsEnabled", type="int").text = "1"
    tree = ET.SubElement(root, "layer-tree-group")
    canvas = ET.SubElement(root, "mapcanvas", name="theMapCanvas")
    ET.SubElement(canvas, "units").text = "meters"
    _append_extent(canvas, INITIAL_VIEW)
    _append_crs(ET.SubElement(canvas, "destinationsrs"), WEB_MERCATOR)
    project_layers = ET.SubElement(root, "projectlayers")
    for layer in sorted(layers, key=lambda item: GEOMETRY_ORDER[geometry_kind(item)]):
        entries = _entries(layer, username, password)
        branch = tree
        if len(entries) > 1:
            branch = ET.SubElement(
                tree,
                "layer-tree-group",
                name=RUOLO_GROUP_TITLE,
                checked="Qt::Checked",
                expanded="1",
            )
        for entry in entries:
            _append_tree_entry(branch, entry)
            _append_vector_layer(project_layers, entry)
    _append_basemaps(tree, project_layers)
    return ET.tostring(root, encoding="utf-8", xml_declaration=True)


def create_ready_project(db: Session, user: ApplicationUser) -> ReadyProject:
    if not (settings.gis_qgis_desktop_pg_host and settings.gis_qgis_desktop_pg_database):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Il collegamento a QGIS non è ancora configurato. Avvisa l'ufficio IT.",
        )
    layers = qgis_desktop_access.visible_layers(db, user)
    if not layers:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Non hai ancora mappe da aprire in QGIS. Chiedi all'ufficio IT di abilitarti.",
        )
    db.add(
        GisAuditLog(
            event_type="qgis.ready_project_created",
            actor_user_id=user.id,
            target_type="qgis_project",
            payload_json={"layer_count": len(layers), "valid_days": VALID_DAYS},
        )
    )
    credentials = qgis_desktop_access.provision_access(db, user)
    qgis_desktop_access.expire_access_after(db, user, VALID_DAYS)
    xml = build_xml(layers, credentials["username"], credentials["password"])
    buffer = io.BytesIO()
    with ZipFile(buffer, mode="w", compression=ZIP_DEFLATED) as archive:
        archive.writestr("Mappe-GAIA.qgs", xml)
    return ReadyProject(content=buffer.getvalue(), layer_count=len(layers))
