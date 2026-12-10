from pathlib import Path

from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from alembic.operations import Operations
from alembic.util import load_python_file
from sqlalchemy import create_engine, inspect, select, text
from sqlalchemy.pool import StaticPool

import app.db.base  # noqa: F401 - registers every model referenced by the foreign keys
from app.core.database import Base
from app.modules.ruolo.crea_avviso.models import RuoloCreatedNotice, RuoloNoticeRate

TABLES = {RuoloCreatedNotice.__tablename__, RuoloNoticeRate.__tablename__}


def _ours(obj, name, type_, *_args):
    table = obj if type_ == "table" else getattr(obj, "table", None)
    return table is not None and table.name in TABLES


def test_migration_matches_models_seeds_2025_and_roundtrips():
    migration = load_python_file(
        str(Path(__file__).parents[3] / "alembic" / "versions"),
        "20261210_1800_ruolo_crea_avviso.py",
    )
    engine = create_engine("sqlite://", poolclass=StaticPool)
    Base.metadata.create_all(engine)
    with engine.begin() as connection:
        RuoloCreatedNotice.__table__.drop(connection)
        RuoloNoticeRate.__table__.drop(connection)
        with Operations.context(MigrationContext.configure(connection)):
            migration.upgrade()
            context = MigrationContext.configure(connection, opts={"include_object": _ours})
            assert compare_metadata(context, Base.metadata) == []
            rates = connection.execute(
                select(RuoloNoticeRate.anno_tributario, RuoloNoticeRate.aliquota_0648)
            ).all()
            assert [(year, str(rate)) for year, rate in rates] == [(2025, "0.003042")]
            index_sql = connection.execute(
                text("SELECT sql FROM sqlite_master WHERE name = 'uq_crea_avviso_active_tax_year'")
            ).scalar_one()
            assert "WHERE status IN ('draft', 'confirmed')" in index_sql
            migration.downgrade()
            assert not TABLES & set(inspect(connection).get_table_names())
    engine.dispose()
