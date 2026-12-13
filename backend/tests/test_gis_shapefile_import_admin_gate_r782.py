from uuid import uuid4

import pytest
import test_gis_platform_api as platform
from fastapi import HTTPException
from sqlalchemy import select

from app.models.application_user import ApplicationUser
from app.modules.gis import services
from app.modules.gis.models import GisAuditLog

setup_database = platform.setup_database

TRANSITIONS = [
    services.validate_shapefile_import,
    services.reject_shapefile_import,
    services.publish_shapefile_import,
]


def _user(session, username: str) -> ApplicationUser:
    return session.scalar(select(ApplicationUser).where(ApplicationUser.username == username))


@pytest.mark.parametrize("transition", TRANSITIONS)
def test_non_admin_is_denied_before_import_lookup(transition) -> None:
    with platform.TestingSessionLocal() as session:
        viewer = _user(session, "gis-viewer")
        with pytest.raises(HTTPException) as exc_info:
            transition(session, uuid4(), viewer)
        assert exc_info.value.status_code == 403
        assert exc_info.value.detail == "GIS admin role required"
        assert session.scalars(select(GisAuditLog)).all() == []


@pytest.mark.parametrize("transition", TRANSITIONS)
def test_admin_gets_not_found_for_unknown_import(transition) -> None:
    with platform.TestingSessionLocal() as session:
        admin = _user(session, "gis-admin")
        with pytest.raises(HTTPException) as exc_info:
            transition(session, uuid4(), admin)
        assert exc_info.value.status_code == 404
        assert exc_info.value.detail == "GIS shapefile import not found"
        assert session.scalars(select(GisAuditLog)).all() == []
