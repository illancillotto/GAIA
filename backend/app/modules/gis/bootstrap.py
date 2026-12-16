from __future__ import annotations

from collections.abc import Callable
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.application_user import ApplicationUserRole
from app.modules.gis.models import GisLayer, GisLayerPermission
from app.modules.gis.qgis_ruolo import RUOLO_PARCELS_LAYER
from app.modules.gis.schemas import GisAccessLevel
from app.modules.gis.services import ACCESS_LEVEL_FLAGS

CATASTO_WORKSPACE = "catasto"
CATASTO_DOMAIN_MODULE = "catasto"
RIORDINO_WORKSPACE = "riordino"
RIORDINO_DOMAIN_MODULE = "riordino"
NETWORK_WORKSPACE = "rete"
NETWORK_DOMAIN_MODULE = "network"
RUOLO_WORKSPACE = "ruolo"


CATASTO_GIS_LAYER_DEFINITIONS: tuple[dict[str, Any], ...] = (
    {
        "name": "cat_particelle_current",
        "title": "Particelle catastali correnti",
        "description": "Vista PostGIS operativa delle particelle Catasto pubblicata come vector tiles Martin.",
        "postgis_table": "cat_particelle_current",
        "geometry_type": "MULTIPOLYGON",
        "minzoom": 13,
        "maxzoom": 20,
        "primary_use": "parcel_lookup",
    },
    {
        "name": "cat_particelle_ruolo_overview",
        "title": "Aree a ruolo (vista da lontano)",
        "description": "Particelle a ruolo fuse per distretto, pubblicate da Martin per gli zoom 8-12.",
        "postgis_table": "cat_particelle_ruolo_overview",
        "geometry_type": "POLYGON",
        "minzoom": 8,
        "maxzoom": 12,
        "primary_use": "ruolo_overview",
    },
    {
        "name": "cat_distretti",
        "title": "Distretti Catasto",
        "description": "Poligoni distretto dal dominio Catasto pubblicati come layer Martin.",
        "postgis_table": "cat_distretti",
        "geometry_type": "MULTIPOLYGON",
        "minzoom": 7,
        "maxzoom": 16,
        "primary_use": "district_context",
    },
    {
        "name": "cat_distretti_boundaries",
        "title": "Confini distretti Catasto",
        "description": "Confini distretto derivati dalle viste PostGIS Catasto e pubblicati come layer Martin.",
        "postgis_table": "cat_distretti_boundaries",
        "geometry_type": "MULTILINESTRING",
        "minzoom": 7,
        "maxzoom": 16,
        "primary_use": "district_boundaries",
    },
    {
        "name": "cat_delivery_points_current",
        "title": "Punti di consegna correnti",
        "description": "Punti di consegna Catasto correnti serviti da PostGIS e Martin.",
        "postgis_table": "cat_delivery_points_current",
        "geometry_type": "POINT",
        "minzoom": 11,
        "maxzoom": 20,
        "primary_use": "delivery_points",
    },
    {
        "name": "cat_irrigation_canals_current",
        "title": "Canali irrigui correnti",
        "description": "Canali irrigui Catasto correnti serviti da PostGIS e Martin.",
        "postgis_table": "cat_irrigation_canals_current",
        "geometry_type": "LINESTRING",
        "minzoom": 10,
        "maxzoom": 20,
        "primary_use": "irrigation_network",
    },
    {
        "name": "cat_dui_2026_current",
        "title": "DUI 2026 corrente",
        "description": "Layer DUI 2026 corrente materializzato in PostGIS e pubblicato come layer Martin.",
        "postgis_table": "cat_dui_2026_current",
        "geometry_type": "MULTIPOLYGON",
        "minzoom": 10,
        "maxzoom": 20,
        "primary_use": "dui_overlay",
    },
)

RIORDINO_GIS_LAYER_DEFINITIONS: tuple[dict[str, Any], ...] = (
    {
        "name": "riordino_gis_links",
        "title": "Link GIS pratiche Riordino",
        "description": (
            "Registro dominio Riordino che collega le pratiche a riferimenti layer/feature GIS esterni; "
            "non e un layer geometrico pubblicato."
        ),
        "registry_table": "riordino_gis_links",
        "primary_use": "practice_gis_reference",
    },
)

NETWORK_GIS_LAYER_DEFINITIONS: tuple[dict[str, Any], ...] = (
    {
        "name": "rete_condotte",
        "title": "Condotte irrigue",
        "description": "Layer geometrico non Catasto per condotte irrigue, abilitato a edit QGIS controllato.",
        "postgis_schema": "network",
        "postgis_table": "rete_condotte",
        "geometry_type": "MULTILINESTRING",
        "primary_use": "irrigation_network_operations",
        "role_permissions": ((ApplicationUserRole.OPERATOR, GisAccessLevel.editor),),
    },
)


# Nome e codice fiscale: nessun permesso di ruolo e nessuna pubblicazione condivisa
# (QGIS Server, OGC, shapefile). Si apre solo con «Apri in QGIS» e un permesso personale.
RUOLO_GIS_LAYER_DEFINITIONS: tuple[dict[str, Any], ...] = (
    {
        "name": RUOLO_PARCELS_LAYER,
        "title": "Particelle a ruolo",
        "description": (
            "Particelle a ruolo 2022-2025 con intestatario, codice fiscale e importi. "
            "Contiene dati personali: si apre in QGIS con un permesso personale."
        ),
        "personal_permission_only": True,
    },
)


def _catasto_layer_metadata(definition: dict[str, Any]) -> dict[str, Any]:
    martin_layer_id = str(definition["name"])
    return {
        "catalog_seed": "catasto_martin_postgis",
        "read_only": True,
        "official_source": "postgis",
        "qgis": {
            "mode": "read_only",
            "connection": "postgis",
            "editable": False,
        },
        "tiles": {
            "provider": "martin",
            "format": "mvt",
            "layer_id": martin_layer_id,
            "minzoom": definition["minzoom"],
            "maxzoom": definition["maxzoom"],
        },
        "nas": {
            "role": "backup_export_only",
            "is_official_source": False,
        },
        "primary_use": definition["primary_use"],
    }


def _riordino_layer_metadata(definition: dict[str, Any]) -> dict[str, Any]:
    registry_table = str(definition["registry_table"])
    return {
        "catalog_seed": "riordino_domain_registry",
        "read_only": True,
        "official_source": "riordino",
        "domain_boundary": "Riordino owns link CRUD; GIS Platform owns catalog visibility and permissions.",
        "registry": {
            "kind": "manual_feature_reference",
            "table": registry_table,
            "route_pattern": "/riordino/practices/{practice_id}/gis-links",
            "managed_by": "riordino",
        },
        "qgis": {
            "mode": "not_published",
            "editable": False,
        },
        "tiles": {
            "published": False,
            "reason": "non_geometric_domain_registry",
        },
        "export": {
            "shapefile": False,
            "reason": "non_geometric_domain_registry",
        },
        "primary_use": definition["primary_use"],
    }


def _network_layer_metadata(definition: dict[str, Any]) -> dict[str, Any]:
    return {
        "catalog_seed": "network_postgis_controlled_edit",
        "read_only": False,
        "official_source": "network",
        "domain_boundary": "Network owns operational data policy; GIS Platform owns catalog, QGIS governance and approvals.",
        "qgis": {
            "mode": "controlled_edit",
            "connection": "postgis",
            "editable": True,
            "edit_policy": "controlled",
        },
        "tiles": {
            "published": False,
            "reason": "qgis_desktop_first_onboarding",
        },
        "export": {
            "shapefile": True,
            "reason": "versioned_backup_allowed",
        },
        "primary_use": definition["primary_use"],
    }


def _apply_catasto_layer_definition(layer: GisLayer, definition: dict[str, Any]) -> None:
    name = str(definition["name"])
    layer.workspace = CATASTO_WORKSPACE
    layer.name = name
    layer.title = str(definition["title"])
    layer.description = str(definition["description"])
    layer.domain_module = CATASTO_DOMAIN_MODULE
    layer.source_type = "postgis"
    layer.official_source = "postgis"
    layer.postgis_schema = "public"
    layer.postgis_table = str(definition["postgis_table"])
    layer.geometry_column = "geometry"
    layer.geometry_type = str(definition["geometry_type"])
    layer.srid = 4326
    layer.feature_id_column = "id"
    layer.martin_layer_id = name
    layer.ogc_service_url = None
    layer.qgis_project_path = None
    layer.nas_export_root = None
    layer.metadata_json = _catasto_layer_metadata(definition)
    layer.is_active = True


def _apply_riordino_layer_definition(layer: GisLayer, definition: dict[str, Any]) -> None:
    name = str(definition["name"])
    layer.workspace = RIORDINO_WORKSPACE
    layer.name = name
    layer.title = str(definition["title"])
    layer.description = str(definition["description"])
    layer.domain_module = RIORDINO_DOMAIN_MODULE
    layer.source_type = "domain_registry"
    layer.official_source = "riordino"
    layer.postgis_schema = None
    layer.postgis_table = str(definition["registry_table"])
    layer.geometry_column = None
    layer.geometry_type = None
    layer.srid = None
    layer.feature_id_column = "id"
    layer.martin_layer_id = None
    layer.ogc_service_url = None
    layer.qgis_project_path = None
    layer.nas_export_root = None
    layer.metadata_json = _riordino_layer_metadata(definition)
    layer.is_active = True


def _apply_network_layer_definition(layer: GisLayer, definition: dict[str, Any]) -> None:
    name = str(definition["name"])
    layer.workspace = NETWORK_WORKSPACE
    layer.name = name
    layer.title = str(definition["title"])
    layer.description = str(definition["description"])
    layer.domain_module = NETWORK_DOMAIN_MODULE
    layer.source_type = "postgis"
    layer.official_source = "network"
    layer.postgis_schema = str(definition["postgis_schema"])
    layer.postgis_table = str(definition["postgis_table"])
    layer.geometry_column = "geometry"
    layer.geometry_type = str(definition["geometry_type"])
    layer.srid = 4326
    layer.feature_id_column = "id"
    layer.martin_layer_id = None
    layer.ogc_service_url = None
    layer.qgis_project_path = None
    layer.nas_export_root = None
    layer.metadata_json = _network_layer_metadata(definition)
    layer.is_active = True


def _apply_ruolo_layer_definition(layer: GisLayer, definition: dict[str, Any]) -> None:
    layer.title = str(definition["title"])
    layer.description = str(definition["description"])
    layer.domain_module = RUOLO_WORKSPACE
    layer.source_type = "postgis"
    layer.official_source = "ruolo"
    layer.postgis_schema = "public"
    layer.postgis_table = str(definition["name"])
    layer.geometry_column = "geometry"
    layer.geometry_type = "MULTIPOLYGON"
    layer.srid = 4326
    layer.feature_id_column = "id"
    layer.metadata_json = {
        "catalog_seed": "ruolo_personal_data",
        "read_only": True,
        "personal_data": True,
        "qgis": {"mode": "not_published", "editable": False, "ready_project": True},
        "tiles": {"published": False, "reason": "personal_data"},
        "export": {"shapefile": False, "reason": "personal_data"},
    }
    layer.is_active = True


def _ensure_role_permission(db: Session, layer: GisLayer, role: ApplicationUserRole, access_level: GisAccessLevel) -> None:
    permission = db.scalar(
        select(GisLayerPermission).where(
            GisLayerPermission.layer_id == layer.id,
            GisLayerPermission.principal_type == "role",
            GisLayerPermission.principal_key == role.value,
        )
    )
    if permission is None:
        permission = GisLayerPermission(
            layer_id=layer.id,
            principal_type="role",
            principal_key=role.value,
        )
        db.add(permission)

    flags = ACCESS_LEVEL_FLAGS[access_level]
    permission.user_id = None
    permission.can_view = flags["can_view"]
    permission.can_annotate = flags["can_annotate"]
    permission.can_edit = flags["can_edit"]
    permission.can_approve = flags["can_approve"]
    permission.can_manage = flags["can_manage"]


def _default_role_permissions(
    definition: dict[str, Any],
) -> tuple[tuple[ApplicationUserRole, GisAccessLevel], ...]:
    if definition.get("personal_permission_only"):
        return ()
    viewer = (ApplicationUserRole.VIEWER, GisAccessLevel.viewer)
    return (viewer, *definition.get("role_permissions", ()))


def _ensure_layer_catalog(
    db: Session,
    *,
    workspace: str,
    definitions: tuple[dict[str, Any], ...],
    apply_definition: Callable[[GisLayer, dict[str, Any]], None],
) -> int:
    created = 0
    for definition in definitions:
        layer = db.scalar(
            select(GisLayer).where(
                GisLayer.workspace == workspace,
                GisLayer.name == definition["name"],
            )
        )
        if layer is None:
            layer = GisLayer(workspace=workspace, name=str(definition["name"]), title=str(definition["title"]))
            db.add(layer)
            db.flush()
            created += 1
        apply_definition(layer, definition)
        for role, access_level in _default_role_permissions(definition):
            _ensure_role_permission(db, layer, role, access_level)

    db.commit()
    return created


def ensure_catasto_gis_catalog(db: Session) -> int:
    return _ensure_layer_catalog(
        db,
        workspace=CATASTO_WORKSPACE,
        definitions=CATASTO_GIS_LAYER_DEFINITIONS,
        apply_definition=_apply_catasto_layer_definition,
    )


def ensure_riordino_gis_catalog(db: Session) -> int:
    return _ensure_layer_catalog(
        db,
        workspace=RIORDINO_WORKSPACE,
        definitions=RIORDINO_GIS_LAYER_DEFINITIONS,
        apply_definition=_apply_riordino_layer_definition,
    )


def ensure_network_gis_catalog(db: Session) -> int:
    return _ensure_layer_catalog(
        db,
        workspace=NETWORK_WORKSPACE,
        definitions=NETWORK_GIS_LAYER_DEFINITIONS,
        apply_definition=_apply_network_layer_definition,
    )


def ensure_ruolo_gis_catalog(db: Session) -> int:
    return _ensure_layer_catalog(
        db,
        workspace=RUOLO_WORKSPACE,
        definitions=RUOLO_GIS_LAYER_DEFINITIONS,
        apply_definition=_apply_ruolo_layer_definition,
    )


def _ensure_shared_catalogs(db: Session) -> dict[str, int]:
    return {
        CATASTO_WORKSPACE: ensure_catasto_gis_catalog(db),
        RIORDINO_WORKSPACE: ensure_riordino_gis_catalog(db),
        NETWORK_WORKSPACE: ensure_network_gis_catalog(db),
    }


def ensure_gis_platform_catalog(db: Session) -> dict[str, int]:
    return _ensure_shared_catalogs(db) | {RUOLO_WORKSPACE: ensure_ruolo_gis_catalog(db)}
