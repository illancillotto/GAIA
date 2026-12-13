import json
import zipfile
from datetime import UTC, datetime
from pathlib import Path
from uuid import UUID

import pytest
import test_gis_platform_api as platform
from sqlalchemy import select, text

from app.models.application_user import ApplicationUser
from app.modules.gis import services
from app.modules.gis.models import GisAuditLog, GisLayer, GisLayerExport
from app.modules.gis.schemas import GisLayerExportRequest

setup_database = platform.setup_database


def _user(session, username: str) -> ApplicationUser:
    return session.scalar(select(ApplicationUser).where(ApplicationUser.username == username))


def _export_audit_rows(session) -> list[tuple]:
    rows = session.scalars(
        select(GisAuditLog).where(GisAuditLog.target_type == "export").order_by(text("rowid"))
    ).all()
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


def _create_layer(name: str, *, seed: bool) -> UUID:
    layer_id = UUID(platform.create_layer(platform.auth_headers("gis-admin"), name=name)["id"])
    if seed:
        platform.seed_export_source_table(name)
    return layer_id


def test_manual_export_completed_writes_status_metadata_zip_and_audit_in_order(
    tmp_path: Path,
) -> None:
    layer_id = _create_layer("r917_manual_ok", seed=True)
    nas_path = tmp_path / "manual" / "r917.zip"
    with platform.TestingSessionLocal() as session:
        admin = _user(session, "gis-admin")
        response = services.request_shapefile_export(
            session,
            layer_id,
            GisLayerExportRequest(
                version_label="v-r917",
                nas_path=str(nas_path),
                checksum_sha256="b" * 64,
                metadata={"trigger": "manual"},
            ),
            admin,
        )
        export = session.get(GisLayerExport, response.id)

        assert export.status == "completed"
        assert export.requested_by_user_id == admin.id
        assert export.completed_at is not None
        with zipfile.ZipFile(nas_path) as archive:
            assert archive.namelist() == [
                "r917_manual_ok.shp",
                "r917_manual_ok.shx",
                "r917_manual_ok.dbf",
                "r917_manual_ok.cpg",
                "manifest.json",
            ]
            manifest = json.loads(archive.read("manifest.json"))
        assert export.metadata_json == {
            "format": "shapefile",
            "source": "postgis",
            "trigger": "manual",
            "requested_checksum_sha256": "b" * 64,
            "row_count": 3,
            "manifest": manifest,
            "published_atomically": True,
        }
        assert manifest["metadata"] == {"trigger": "manual"}
        assert _export_audit_rows(session) == [
            (
                "export.requested",
                admin.id,
                layer_id,
                "export",
                export.id,
                {"nas_path": str(nas_path), "version_label": "v-r917"},
            ),
            (
                "export.completed",
                admin.id,
                layer_id,
                "export",
                export.id,
                {
                    "nas_path": str(nas_path),
                    "version_label": "v-r917",
                    "checksum_sha256": export.checksum_sha256,
                    "row_count": 3,
                },
            ),
        ]


def test_manual_export_failure_records_error_metadata_and_audit_in_order(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    layer_id = _create_layer("r917_manual_ko", seed=True)
    nas_path = tmp_path / "ko.zip"
    seen_metadata: list[dict] = []

    def failing_export(db, layer, *, version_label, nas_path, metadata):
        seen_metadata.append(metadata)
        raise RuntimeError("synthetic export failure")

    monkeypatch.setattr(services, "export_layer_to_shapefile_zip", failing_export)
    with platform.TestingSessionLocal() as session:
        admin = _user(session, "gis-admin")
        response = services.request_shapefile_export(
            session,
            layer_id,
            GisLayerExportRequest(
                version_label="v-ko", nas_path=str(nas_path), metadata={"note": "x"}
            ),
            admin,
        )
        export = session.get(GisLayerExport, response.id)
        error = {"type": "RuntimeError", "message": "synthetic export failure"}

        assert seen_metadata == [{"note": "x"}]
        assert export.status == "failed"
        assert export.checksum_sha256 is None
        assert export.completed_at is None
        assert export.metadata_json == {
            "format": "shapefile",
            "source": "postgis",
            "note": "x",
            "error": error,
        }
        assert not nas_path.exists()
        assert _export_audit_rows(session) == [
            (
                "export.requested",
                admin.id,
                layer_id,
                "export",
                export.id,
                {"nas_path": str(nas_path), "version_label": "v-ko"},
            ),
            (
                "export.failed",
                admin.id,
                layer_id,
                "export",
                export.id,
                {"nas_path": str(nas_path), "version_label": "v-ko", "error": error},
            ),
        ]


def test_scheduled_exports_audit_completed_and_failed_layers_without_actor(tmp_path: Path) -> None:
    ok_id = _create_layer("r917_sched_a_ok", seed=True)
    ko_id = _create_layer("r917_sched_b_ko", seed=False)
    with platform.TestingSessionLocal() as session:
        for layer in session.scalars(select(GisLayer)).all():
            layer.nas_export_root = str(tmp_path / "root")
        session.commit()
        summary = services.run_scheduled_shapefile_exports(
            session, retention_count=3, now=datetime(2026, 10, 28, 9, 0, tzinfo=UTC)
        )
        exports = {item.layer_id: item for item in session.scalars(select(GisLayerExport)).all()}
        ok_export, ko_export = exports[ok_id], exports[ko_id]
        version = "scheduled-20261028T090000Z"

        assert (summary.attempted_layers, summary.completed_exports, summary.failed_exports) == (
            2,
            1,
            1,
        )
        assert (ok_export.status, ok_export.requested_by_user_id) == ("completed", None)
        assert (ko_export.status, ko_export.requested_by_user_id) == ("failed", None)
        assert Path(ok_export.nas_path).exists()
        assert not Path(ko_export.nas_path).exists()
        assert ko_export.metadata_json["error"]["type"] == "OperationalError"
        assert _export_audit_rows(session) == [
            (
                "export.scheduled",
                None,
                ok_id,
                "export",
                ok_export.id,
                {"nas_path": ok_export.nas_path, "version_label": version},
            ),
            (
                "export.completed",
                None,
                ok_id,
                "export",
                ok_export.id,
                {
                    "nas_path": ok_export.nas_path,
                    "version_label": version,
                    "checksum_sha256": ok_export.checksum_sha256,
                    "row_count": 3,
                },
            ),
            (
                "export.scheduled",
                None,
                ko_id,
                "export",
                ko_export.id,
                {"nas_path": ko_export.nas_path, "version_label": version},
            ),
            (
                "export.failed",
                None,
                ko_id,
                "export",
                ko_export.id,
                {
                    "nas_path": ko_export.nas_path,
                    "version_label": version,
                    "error": ko_export.metadata_json["error"],
                },
            ),
        ]


def test_failure_audit_error_propagates_unchanged(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    layer_id = _create_layer("r917_audit_error", seed=True)
    original_write_audit = services._write_audit

    def failing_export(db, layer, **kwargs):
        raise RuntimeError("export boom")

    def write_audit(db, **kwargs):
        if kwargs["event_type"] == "export.failed":
            raise ValueError("audit boom")
        original_write_audit(db, **kwargs)

    monkeypatch.setattr(services, "export_layer_to_shapefile_zip", failing_export)
    monkeypatch.setattr(services, "_write_audit", write_audit)
    with platform.TestingSessionLocal() as session:
        admin = _user(session, "gis-admin")
        with pytest.raises(ValueError, match=r"^audit boom$"):
            services.request_shapefile_export(
                session, layer_id, GisLayerExportRequest(nas_path=str(tmp_path / "x.zip")), admin
            )
        session.rollback()
        export = session.scalar(select(GisLayerExport))
        assert export.status == "requested"
        assert [row[0] for row in _export_audit_rows(session)] == ["export.requested"]
