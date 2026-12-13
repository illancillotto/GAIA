from datetime import UTC, datetime
from uuid import UUID, uuid4

import pytest
from fastapi import HTTPException

from app.models.application_user import ApplicationUser
from app.modules.gis import services
from app.modules.gis.models import GisAuditLog, GisLayer, GisLayerPermission, GisShapefileImport

IMPORT_ID = UUID("00000000-0000-0000-0000-000000001044")
LAYER_ID = UUID("00000000-0000-0000-0000-00000000a044")
CREATED_AT = datetime(2026, 10, 1, 8, 0, tzinfo=UTC)


class _RecordingDb:
    def __init__(self, item: GisShapefileImport, existing_layer: GisLayer | None = None) -> None:
        self.item = item
        self.existing_layer = existing_layer
        self.calls: list[tuple[str, object]] = []

    def get(self, model, key):
        self.calls.append(("get", model.__name__))
        return self.item if model is GisShapefileImport and key == self.item.id else None

    def scalar(self, statement):
        self.calls.append(
            ("scalar", str(statement.compile(compile_kwargs={"literal_binds": True})))
        )
        return self.existing_layer

    def add(self, obj) -> None:
        self.calls.append(("add", obj))

    def flush(self) -> None:
        self.calls.append(("flush", None))
        for name, obj in self.calls:
            if name == "add" and isinstance(obj, GisLayer) and obj.id is None:
                obj.id = LAYER_ID

    def commit(self) -> None:
        self.calls.append(("commit", None))

    def refresh(self, obj) -> None:
        self.calls.append(("refresh", obj))


def _item(status: str, metadata_json: object = None) -> GisShapefileImport:
    return GisShapefileImport(
        id=IMPORT_ID,
        status=status,
        original_filename="rete.zip",
        workspace="rete",
        domain_module="network",
        target_layer_name="rete_r1044",
        target_layer_title="Rete R1044",
        official_source="survey",
        source_srid=4326,
        encoding="utf-8",
        staging_schema="gis_staging",
        staging_table="gis_staging_import_r1044",
        feature_count=3,
        geometry_type="POINT",
        checksum_sha256="a" * 64,
        metadata_json=metadata_json,
        created_at=CREATED_AT,
        updated_at=CREATED_AT,
    )


def _admin() -> ApplicationUser:
    return ApplicationUser(
        id=7,
        username="admin",
        email="admin@example.local",
        password_hash="x",
        role="admin",
        is_active=True,
    )


@pytest.mark.parametrize(
    ("status", "existing_layer", "detail"),
    [
        ("rejected", None, "GIS shapefile import is rejected"),
        ("uploaded", None, "GIS shapefile import must be validated before publish"),
        (
            "validated",
            GisLayer(workspace="rete", name="rete_r1044", title="Esistente"),
            "GIS layer target already exists",
        ),
    ],
)
def test_publish_status_gates_raise_conflict_without_writes(
    status: str, existing_layer: GisLayer | None, detail: str
) -> None:
    db = _RecordingDb(_item(status), existing_layer)

    with pytest.raises(HTTPException) as exc_info:
        services.publish_shapefile_import(db, IMPORT_ID, _admin())  # type: ignore[arg-type]

    assert exc_info.value.status_code == 409
    assert exc_info.value.detail == detail
    assert [name for name, _ in db.calls if name in {"add", "flush", "commit", "refresh"}] == []
    assert db.item.status == status
    assert db.item.published_layer_id is None


def test_publish_already_published_returns_response_without_queries_or_writes() -> None:
    item = _item("published")
    item.published_layer_id = LAYER_ID
    db = _RecordingDb(item)

    response = services.publish_shapefile_import(db, IMPORT_ID, _admin())  # type: ignore[arg-type]

    assert db.calls == [("get", "GisShapefileImport")]
    assert response.status == "published"
    assert response.published_layer_id == LAYER_ID


@pytest.mark.parametrize(
    ("metadata_json", "expected_base"),
    [
        (None, {}),
        ({}, {}),
        ({"source": "rilievo", "read_only": False}, {"source": "rilievo", "read_only": False}),
    ],
)
def test_publish_validated_import_writes_layer_permission_and_audits_in_order(
    metadata_json: object, expected_base: dict[str, object]
) -> None:
    db = _RecordingDb(_item("validated", metadata_json))
    admin = _admin()
    before = datetime.now(UTC)

    response = services.publish_shapefile_import(db, IMPORT_ID, admin)  # type: ignore[arg-type]

    names = [name for name, _ in db.calls]
    assert names == [
        "get",
        "scalar",
        "add",
        "flush",
        "add",
        "flush",
        "add",
        "add",
        "commit",
        "refresh",
    ]
    assert db.calls[1][1] == (
        "SELECT gis_layers.id, gis_layers.workspace, gis_layers.name, gis_layers.title, gis_layers.description, "
        "gis_layers.domain_module, gis_layers.source_type, gis_layers.official_source, gis_layers.postgis_schema, "
        "gis_layers.postgis_table, gis_layers.geometry_column, gis_layers.geometry_type, gis_layers.srid, "
        "gis_layers.feature_id_column, gis_layers.martin_layer_id, gis_layers.ogc_service_url, "
        "gis_layers.qgis_project_path, gis_layers.nas_export_root, gis_layers.metadata_json, gis_layers.is_active, "
        "gis_layers.created_by_user_id, gis_layers.updated_by_user_id, gis_layers.created_at, gis_layers.updated_at \n"
        "FROM gis_layers \n"
        "WHERE gis_layers.workspace = 'rete' AND gis_layers.name = 'rete_r1044'"
    )

    layer = db.calls[2][1]
    assert isinstance(layer, GisLayer)
    assert (
        layer.workspace,
        layer.name,
        layer.title,
        layer.description,
        layer.domain_module,
        layer.source_type,
        layer.official_source,
        layer.postgis_schema,
        layer.postgis_table,
        layer.geometry_column,
        layer.geometry_type,
        layer.srid,
        layer.feature_id_column,
        layer.is_active,
        layer.created_by_user_id,
        layer.updated_by_user_id,
    ) == (
        "rete",
        "rete_r1044",
        "Rete R1044",
        "Layer staging generato da import shapefile rete.zip.",
        "network",
        "postgis_staging",
        "survey",
        "gis_staging",
        "gis_staging_import_r1044",
        "geometry_json",
        "POINT",
        4326,
        "feature_seq",
        True,
        7,
        7,
    )
    expected_metadata = {
        **expected_base,
        "read_only": True,
        "import": {
            "import_id": str(IMPORT_ID),
            "original_filename": "rete.zip",
            "checksum_sha256": "a" * 64,
            "feature_count": 3,
            "staging_schema": "gis_staging",
            "staging_table": "gis_staging_import_r1044",
            "status": "staging_catalog_layer",
        },
        "qgis": {
            "mode": "not_published",
            "editable": False,
            "reason": "staging_import_not_official",
        },
        "tiles": {"published": False, "reason": "staging_import_not_official"},
        "export": {"shapefile": False, "reason": "staging_import_not_official"},
    }
    assert layer.metadata_json == expected_metadata
    assert list(layer.metadata_json) == list(expected_metadata)
    assert list(layer.metadata_json["import"]) == list(expected_metadata["import"])

    permission = db.calls[4][1]
    assert isinstance(permission, GisLayerPermission)
    assert (
        permission.layer_id,
        permission.principal_type,
        permission.principal_key,
        permission.can_view,
        permission.can_annotate,
        permission.can_edit,
        permission.can_approve,
        permission.can_manage,
        permission.granted_by_user_id,
    ) == (LAYER_ID, "role", "viewer", True, False, False, False, False, 7)

    audits = [db.calls[6][1], db.calls[7][1]]
    assert all(isinstance(audit, GisAuditLog) for audit in audits)
    assert [
        (
            audit.event_type,
            audit.actor_user_id,
            audit.layer_id,
            audit.target_type,
            audit.target_id,
            audit.payload_json,
        )
        for audit in audits
    ] == [
        (
            "shapefile_import.published",
            7,
            LAYER_ID,
            "shapefile_import",
            IMPORT_ID,
            {"workspace": "rete", "layer_name": "rete_r1044", "source_type": "postgis_staging"},
        ),
        (
            "layer.created_from_shapefile_import",
            7,
            LAYER_ID,
            "layer",
            LAYER_ID,
            {"import_id": str(IMPORT_ID), "staging_table": "gis_staging_import_r1044"},
        ),
    ]
    assert db.calls[9][1] is db.item

    assert db.item.status == "published"
    assert db.item.published_layer_id == LAYER_ID
    assert before <= db.item.published_at <= datetime.now(UTC)
    assert response.status == "published"
    assert response.published_layer_id == LAYER_ID
    assert response.id == IMPORT_ID
    assert response.published_at == db.item.published_at


def test_publish_unknown_import_is_not_found_before_layer_lookup() -> None:
    db = _RecordingDb(_item("validated"))

    with pytest.raises(HTTPException) as exc_info:
        services.publish_shapefile_import(db, uuid4(), _admin())  # type: ignore[arg-type]

    assert exc_info.value.status_code == 404
    assert db.calls == [("get", "GisShapefileImport")]
