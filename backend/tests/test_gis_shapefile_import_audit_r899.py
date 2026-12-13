import test_gis_platform_api as platform
from sqlalchemy import select, text

from app.models.application_user import ApplicationUser
from app.modules.gis import services
from app.modules.gis.models import GisAuditLog, GisShapefileImport

setup_database = platform.setup_database


def _user(session, username: str) -> ApplicationUser:
    return session.scalar(select(ApplicationUser).where(ApplicationUser.username == username))


def _audit_rows(session) -> list[tuple]:
    rows = session.scalars(select(GisAuditLog).order_by(text("rowid"))).all()
    return [
        (
            row.event_type,
            row.actor_user_id,
            row.layer_id,
            row.target_type,
            row.target_id,
            row.payload_json,
        )
        for row in rows
    ]


def test_shapefile_import_lifecycle_writes_staging_audit_rows_in_order() -> None:
    with platform.TestingSessionLocal() as session:
        admin = _user(session, "gis-admin")
        created = services.create_shapefile_import(
            session,
            filename="rete.zip",
            zip_bytes=platform.build_point_shapefile_zip(),
            workspace="rete",
            target_layer_name="rete_audit_r899",
            target_layer_title="Rete audit R899",
            source_srid="3003",
            current_user=admin,
        )
        import_id = created.id
        staging_table = f"gis_staging_import_{import_id.hex}"
        staging = (None, staging_table)

        assert (created.staging_schema, created.staging_table) == staging
        assert created.status == "validated"
        assert created.validation_report["staging"] == {
            "schema": None,
            "table": staging_table,
            "mode": "postgis_staging_table",
        }
        staged_srids = (
            session.execute(text(f'SELECT DISTINCT source_srid FROM "{staging_table}"'))
            .scalars()
            .all()
        )
        assert staged_srids == [3003]

        item = session.get(GisShapefileImport, import_id)
        item.status = "uploaded"
        session.commit()
        services.validate_shapefile_import(session, import_id, admin)
        services.reject_shapefile_import(session, import_id, admin)

        staging_payload = {"staging_schema": None, "staging_table": staging_table}
        assert _audit_rows(session) == [
            (
                "shapefile_import.uploaded",
                admin.id,
                None,
                "shapefile_import",
                import_id,
                {"workspace": "rete", "target_layer_name": "rete_audit_r899", "feature_count": 2},
            ),
            (
                "shapefile_import.validated",
                admin.id,
                None,
                "shapefile_import",
                import_id,
                staging_payload,
            ),
            (
                "shapefile_import.validated",
                admin.id,
                None,
                "shapefile_import",
                import_id,
                staging_payload,
            ),
            (
                "shapefile_import.rejected",
                admin.id,
                None,
                "shapefile_import",
                import_id,
                staging_payload,
            ),
        ]
