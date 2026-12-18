"""Migration and search index on a disposable PostgreSQL database named `posta_test`."""

import os
from pathlib import Path

import pytest
import sqlalchemy as sa
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from alembic.operations import Operations
from alembic.util import load_python_file
from sqlalchemy.orm import Session

from app.core.database import Base
from app.db import base  # noqa: F401 - registers every table
from app.models.application_user import ApplicationUser
from app.modules.posta import ingest, models, trash

from .samples import mail

VERSIONS = Path(__file__).resolve().parents[2] / "alembic" / "versions"


@pytest.fixture
def postgres(tmp_path, monkeypatch):
    url = os.getenv("POSTA_TEST_POSTGRES_URL")
    if not url:
        pytest.skip("POSTA_TEST_POSTGRES_URL non configurato")
    assert sa.engine.make_url(url).database == "posta_test", "Solo database isolato posta_test"
    monkeypatch.setenv("POSTA_ARCHIVE_PATH", str(tmp_path))
    engine = sa.create_engine(url)
    migration = load_python_file(str(VERSIONS), "20261217_1500_archivio_posta.py")

    def run(step):
        with engine.begin() as connection:
            with Operations.context(MigrationContext.configure(connection)):
                getattr(migration, step)()

    with engine.begin() as connection:
        connection.execute(sa.text("DROP TABLE IF EXISTS application_users CASCADE"))
        ApplicationUser.__table__.create(connection)
        connection.execute(sa.text("ALTER TABLE application_users DROP COLUMN module_posta"))
    run("upgrade")
    yield engine
    run("downgrade")
    with engine.begin() as connection:
        left = sa.inspect(connection).get_table_names()
        assert not [name for name in left if name.startswith("posta_")]
        ApplicationUser.__table__.drop(connection)
    engine.dispose()


def test_migration_matches_the_models(postgres):
    names = {model.__tablename__ for model in models.TABLES} | {"application_users"}

    def ours(item, name, kind, reflected, _):
        table = name if kind == "table" else item.table.name
        return table in names

    with postgres.connect() as connection:
        context = MigrationContext.configure(connection, opts={"include_object": ours})
        assert compare_metadata(context, Base.metadata) == []


def test_search_uses_the_index_and_purge_works(postgres):
    with Session(postgres, autoflush=False) as db:
        box = models.PostaMailbox(
            name="P",
            address="p@pec.it",
            kind="pec",
            imap_host="h.it",
            username="p",
            password_encrypted=b"x",
        )
        db.add(box)
        db.commit()
        raw = mail(subject="Perché Cabras").as_bytes()
        message = ingest.archive(db, box, raw, label="INBOX", sent=False)
        db.commit()
        found = sa.select(models.PostaMessage.id).where(
            models.PostaMessage.search_text.contains("cabras", autoescape=True)
        )
        assert db.scalar(found) == message.id
        db.execute(sa.text("SET enable_seqscan = off"))
        literal = found.compile(db.get_bind(), compile_kwargs={"literal_binds": True})
        plan = "\n".join(db.scalars(sa.text(f"EXPLAIN {str(literal).replace(':', chr(92) + ':')}")))
        assert "ix_posta_messages_search" in plan
        trash.discard(message, None, "Prova")
        message.purge_after = models.now()
        db.commit()
        assert trash.purge_expired(db) == 1
