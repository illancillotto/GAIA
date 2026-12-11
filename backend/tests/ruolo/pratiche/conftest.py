"""Fixture API condivise dai test delle pratiche tributi."""

from __future__ import annotations

import json
from collections.abc import Iterator
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import get_db
from app.core.security import create_access_token
from app.db.base import Base
from app.models.application_user import ApplicationUser
from app.models.section_permission import Section, UserSectionPermission
from app.modules.ruolo.router import router as ruolo_router

URL = "/ruolo/pratiche"
ADMIN, VIEWER, EDITOR = 1, 2, 3
ORACOLO = json.loads(
    (Path(__file__).parent / "fixtures" / "oracolo_calcolo_tributi.json").read_text("utf-8")
)
SECTIONS = {
    "ruolo.tributi.view": "viewer",
    "ruolo.tributi.manage_status": "admin",
    "ruolo.tributi.admin": "admin",
}


@pytest.fixture
def engine():
    engine = create_engine(
        "sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False}
    )
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        for user_id, role in ((ADMIN, "admin"), (VIEWER, "viewer"), (EDITOR, "admin")):
            db.add(
                ApplicationUser(
                    id=user_id,
                    username=f"pratiche-{user_id}",
                    email=f"pratiche-{user_id}@example.test",
                    password_hash="not-used-with-token-auth",
                    role=role,
                    module_ruolo=True,
                    is_active=True,
                )
            )
        sections = [
            Section(key=key, label=key, module="ruolo", min_role=role)
            for key, role in SECTIONS.items()
        ]
        db.add_all(sections)
        db.flush()
        admin = next(s for s in sections if s.key == "ruolo.tributi.admin")
        db.add(UserSectionPermission(user_id=EDITOR, section_id=admin.id, is_granted=False))
        db.commit()
    yield engine
    engine.dispose()


@pytest.fixture
def api(engine) -> Iterator[SimpleNamespace]:
    app = FastAPI()
    app.include_router(ruolo_router, prefix="/ruolo")
    factory = sessionmaker(bind=engine, autoflush=False)

    def database():
        db = factory()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = database
    with TestClient(app) as client:
        client.headers.update(headers(ADMIN))
        yield SimpleNamespace(client=client, factory=factory)


def headers(user_id: int) -> dict[str, str]:
    token = create_access_token(str(user_id), "admin", ["ruolo"])
    return {"Authorization": f"Bearer {token}"}
