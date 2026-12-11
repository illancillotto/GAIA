from pathlib import Path

from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from alembic.operations import Operations
from alembic.util import load_python_file
from sqlalchemy import create_engine, inspect
from sqlalchemy.pool import StaticPool

import app.db.base  # noqa: F401 - registra i modelli referenziati dalle foreign key
from app.core.database import Base
from app.modules.ruolo.pratiche.models import RuoloPraticheEuribor3m, RuoloPraticheParametri

TABLES = {RuoloPraticheEuribor3m.__tablename__, RuoloPraticheParametri.__tablename__}


def _nostre(obj, name, type_, *_args):
    table = obj if type_ == "table" else getattr(obj, "table", None)
    return table is not None and table.name in TABLES


def test_migration_matches_models_and_roundtrips():
    migration = load_python_file(
        str(Path(__file__).parents[3] / "alembic" / "versions"),
        "20261211_1000_ruolo_pratiche_parametri.py",
    )
    engine = create_engine("sqlite://", poolclass=StaticPool)
    Base.metadata.create_all(engine)
    with engine.begin() as connection:
        RuoloPraticheEuribor3m.__table__.drop(connection)
        RuoloPraticheParametri.__table__.drop(connection)
        with Operations.context(MigrationContext.configure(connection)):
            migration.upgrade()
            context = MigrationContext.configure(connection, opts={"include_object": _nostre})
            assert compare_metadata(context, Base.metadata) == []
            migration.downgrade()
            assert not TABLES & set(inspect(connection).get_table_names())
    engine.dispose()
