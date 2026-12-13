from __future__ import annotations

import importlib.util
import os
import runpy
import sys
from pathlib import Path
from types import ModuleType, SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from cryptography.fernet import Fernet
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, inspect, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from alembic import op
from app.api.deps import require_active_user
from app.core.database import get_db
from app.modules.presenze.inaz_hr_models import InazHrCredential
from app.modules.presenze.router import router
from app.modules.presenze.router.routes import inaz_hr_credential as vault
from app.modules.presenze.services import inaz_hr_query_worker as worker

PATH = "/presenze/inaz-hr/credential"


@pytest.fixture
def database():
    url = os.environ.get("TEST_INAZ_HR_POSTGRES_URL")
    engine = (
        create_engine(url)
        if url
        else create_engine(
            "sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False}
        )
    )
    yield engine
    engine.dispose()


@pytest.fixture
def setup(database, monkeypatch):
    engine = database
    sessions = sessionmaker(bind=engine)
    InazHrCredential.__table__.create(engine)
    key = Fernet(Fernet.generate_key())
    monkeypatch.setattr(vault, "get_credential_fernet", lambda: key)
    monkeypatch.setattr(worker, "get_credential_fernet", lambda: key)
    monkeypatch.setattr(worker, "SessionLocal", sessions)
    module = ModuleType("app.modules.presenze.services.inaz_hr_acquisition")
    module.Credentials = lambda username, password: (username, password)
    module.run_acquisition = AsyncMock()
    module.run_worker = AsyncMock()
    monkeypatch.setitem(sys.modules, "app.modules.presenze.services.inaz_hr_acquisition", module)
    app = FastAPI()
    app.include_router(router)
    user = SimpleNamespace(role="super_admin", is_super_admin=True)

    def get_session():
        with sessions() as db:
            yield db

    app.dependency_overrides[get_db] = get_session
    app.dependency_overrides[require_active_user] = lambda: user
    with TestClient(app) as client:
        yield client, user, sessions, module.run_worker
    InazHrCredential.__table__.drop(engine)


def test_vault_and_worker(setup, capsys):
    client, user, sessions, acquire = setup
    assert client.get(PATH).json() == {"username": None}
    assert worker.main() == 1
    assert client.put(PATH, json={"username": " ", "password": "x"}).status_code == 422
    malformed = client.put(PATH, json={"password": "do-not-echo-test-only"})
    assert malformed.status_code == 422 and "do-not-echo" not in malformed.text
    for secret in ["old-test-only", "rotated-test-only"]:
        assert (
            client.put(PATH, json={"username": " hr-test ", "password": secret}).status_code == 204
        )
        with sessions() as db:
            (stored,) = db.scalars(select(InazHrCredential)).all()
            assert secret not in stored.password_encrypted
        status = client.get(PATH)
        assert status.json() == {"username": "hr-test"}
        assert status.headers["cache-control"] == "no-store"
        assert worker.main() == 0
        acquire.assert_awaited_with(worker.STATE, "hr-test", secret)
    user.role, user.is_super_admin = "admin", False
    for method in ["GET", "PUT", "DELETE"]:
        assert (
            client.request(method, PATH, json={"username": "x", "password": "y"}).status_code == 403
        )
    user.role, user.is_super_admin = "super_admin", True
    assert client.delete(PATH).status_code == 204
    assert client.delete(PATH).status_code == 204
    assert worker.main() == 1
    assert "test-only" not in capsys.readouterr().err


@pytest.mark.parametrize(
    "args,code", [([], 1), (["--month", "2026-10"], 1), (["--recent"], 1), (["--publish"], 2)]
)
def test_entry_point(setup, monkeypatch, args, code):
    _, _, sessions, _ = setup
    import app.core.database as database

    monkeypatch.setattr(database, "SessionLocal", sessions)
    monkeypatch.setattr(sys, "argv", ["worker", *args])
    monkeypatch.delitem(sys.modules, worker.__name__)
    with pytest.raises(SystemExit) as exc:
        runpy.run_module(worker.__name__, run_name="__main__")
    assert exc.value.code == code


def test_migration_round_trip(database, monkeypatch):
    path = (
        Path(__file__).resolve().parents[1] / "alembic/versions/20261201_1100_inaz_hr_credential.py"
    )
    spec = importlib.util.spec_from_file_location("hr_credential_migration", path)
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)
    with database.begin() as conn:
        operations = Operations(MigrationContext.configure(conn))
        monkeypatch.setattr(op, "create_table", operations.create_table)
        monkeypatch.setattr(op, "drop_table", operations.drop_table)
        migration.upgrade()
        assert inspect(conn).get_pk_constraint(InazHrCredential.__tablename__)[
            "constrained_columns"
        ] == ["id"]
        migration.downgrade()
        assert not inspect(conn).has_table(InazHrCredential.__tablename__)


def test_hr_login_uses_only_saved_credential(setup, monkeypatch):
    client, user, sessions, acquire = setup
    probe = AsyncMock(return_value="authenticated")
    monkeypatch.setattr(vault, "verify_hr_login", probe)
    endpoint = PATH + "/test"
    assert client.post(endpoint).status_code == 404
    assert client.put(PATH, json={"username": "hr", "password": "stored-only"}).status_code == 204
    user.role, user.is_super_admin = "admin", False
    assert client.post(endpoint).status_code == 403
    probe.assert_not_awaited()
    user.role, user.is_super_admin = "super_admin", True
    assert client.post(endpoint).status_code == 204
    probe.assert_awaited_once_with("hr", "stored-only")
    for state, status in [
        ("password_change_required", 428),
        ("interaction_required", 409),
        ("failed", 422),
        ("pending", 422),
    ]:
        probe.return_value = state
        assert client.post(endpoint).status_code == status
    probe.return_value = "authenticated"
    assert client.post(endpoint).status_code == 204
    with sessions() as db:
        assert db.get(InazHrCredential, 1).password_change_required_at is None
    probe.side_effect = RuntimeError("private diagnostic")
    result = client.post(endpoint)
    assert result.status_code == 503 and "private diagnostic" not in result.text
    acquire.assert_not_awaited()


def test_expired_password_worker_persists_alert_until_credential_rotates(setup, capsys):
    client, _, sessions, acquire = setup
    client.put(PATH, json={"username": "hr", "password": "test1"})
    acquire.side_effect = worker.PasswordChangeRequired
    assert worker.main() == 1
    assert "cambio password" in capsys.readouterr().err
    with sessions() as db:
        row = db.get(InazHrCredential, 1)
        encrypted, at = row.password_encrypted, row.password_change_required_at
        assert at is not None
    assert worker.main() == 1
    acquire.assert_awaited_once()
    with sessions() as db:
        assert db.get(InazHrCredential, 1).password_change_required_at == at
    client.put(PATH, json={"username": "hr", "password": "test2"})
    with sessions() as db:
        worker.mark_password_change(db, encrypted)
        assert db.get(InazHrCredential, 1).password_change_required_at is None


def test_password_notice_migration_round_trip(database, monkeypatch):
    folder = Path(__file__).resolve().parents[1] / "alembic/versions"

    def migration(name):
        spec = importlib.util.spec_from_file_location("hr_migration", folder / name)
        result = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(result)
        return result

    initial = migration("20261201_1100_inaz_hr_credential.py")
    change = migration("20261201_1700_inaz_hr_password.py")
    with database.begin() as conn:
        commands = Operations(MigrationContext.configure(conn))
        for key in ("create_table", "add_column", "drop_column", "drop_table"):
            monkeypatch.setattr(op, key, getattr(commands, key))
        initial.upgrade()
        change.upgrade()
        assert "password_change_required_at" in {
            c["name"] for c in inspect(conn).get_columns(InazHrCredential.__tablename__)
        }
        change.downgrade()
        initial.downgrade()


def test_monthly_worker_uses_stored_account(setup):
    client, _, _, _ = setup
    client.put(PATH, json={"username": "worker", "password": "synthetic"})
    collector = object()
    worker.run_monthly(collector)
    adapter = sys.modules["app.modules.presenze.services.inaz_hr_acquisition"]
    adapter.run_acquisition.assert_awaited_once_with(
        worker.STATE, ("worker", "synthetic"), collector
    )
