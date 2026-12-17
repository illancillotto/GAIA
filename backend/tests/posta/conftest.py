import socket
from types import SimpleNamespace

import pytest
from cryptography.fernet import Fernet
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.deps import get_current_user
from app.core.database import Base, get_db
from app.db import base  # noqa: F401 - registers every table
from app.models.application_user import ApplicationUser
from app.modules.posta import imap, models
from app.modules.posta.router import router
from app.services import elaborazioni_credentials

from .fake_imap import FakeMailServer


@pytest.fixture
def engine():
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )

    # SQLite needs explicit transactions for savepoints to work as in PostgreSQL.
    @event.listens_for(engine, "connect")
    def _manual(connection, _):
        connection.isolation_level = None

    @event.listens_for(engine, "begin")
    def _begin(connection):
        connection.exec_driver_sql("BEGIN")

    tables = [ApplicationUser.__table__, *(model.__table__ for model in models.TABLES)]
    Base.metadata.create_all(engine, tables=tables)
    yield engine
    engine.dispose()


@pytest.fixture
def world(engine, tmp_path, monkeypatch):
    """Database, archive folder, fake provider and HTTP client acting as `me['user']`."""
    monkeypatch.setenv("POSTA_ARCHIVE_PATH", str(tmp_path / "posta"))
    monkeypatch.setenv("POSTA_MIN_FREE_GB", "0")
    monkeypatch.setenv("POSTA_BACKFILL_HOURS", "0-24")
    monkeypatch.setenv("GAIA_WORKER_HEALTH_DIR", str(tmp_path / "health"))
    key = Fernet(Fernet.generate_key())
    for target in ("app.modules.posta.mailboxes", "app.services.elaborazioni_credentials"):
        monkeypatch.setattr(f"{target}.get_credential_fernet", lambda: key)
    assert elaborazioni_credentials.get_credential_fernet() is key
    server = FakeMailServer()
    monkeypatch.setattr(
        imap.ReadOnlyIMAP,
        "_create_socket",
        lambda self, timeout: socket.create_connection(server.address, timeout),
    )
    sessions = sessionmaker(bind=engine, autoflush=False)
    with sessions() as db:
        users = {}
        for name, role in (("capo", "super_admin"), ("anna", "viewer"), ("luca", "operator")):
            users[name] = ApplicationUser(
                username=name,
                full_name=None if name == "luca" else name.title(),
                email=f"{name}@test.it",
                password_hash="x",
                role=role,
                is_active=True,
                module_posta=name == "anna",
            )
            db.add(users[name])
        db.commit()
        me = {"user": users["capo"]}
        app = FastAPI()
        app.include_router(router)
        app.dependency_overrides[get_current_user] = lambda: me["user"]
        app.dependency_overrides[get_db] = lambda: db
        with TestClient(app) as client:
            yield SimpleNamespace(
                db=db, users=users, me=me, client=client, server=server, sessions=sessions, key=key
            )
    server.close()


@pytest.fixture
def mailbox(world):
    """An approved certified mailbox."""
    box = models.PostaMailbox(
        name="Protocollo",
        address="ente@pec.it",
        kind="pec",
        imap_host="imaps.esempio.it",
        username="ente@pec.it",
        password_encrypted=world.key.encrypt(world.server.password.encode()),
        state="attiva",
        approved_at=models.now(),
    )
    world.db.add(box)
    world.db.commit()
    return box


@pytest.fixture
def copy(world, mailbox):
    """Run one pass and return the archived messages by subject."""
    from app.modules.posta import sync

    def run():
        sync.run(world.db, world.db.get(models.PostaMailbox, mailbox.id), lambda: True)
        return {m.subject: m for m in world.db.query(models.PostaMessage)}

    return run
