from decimal import Decimal
from pathlib import Path

from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from alembic.operations import Operations
from alembic.util import load_python_file
from sqlalchemy import create_engine, inspect, select, text
from sqlalchemy.pool import StaticPool

import app.db.base  # noqa: F401 - registers every model referenced by the foreign keys
from app.core.database import Base
from app.modules.ruolo.crea_avviso.models import (
    RuoloCreatedNotice,
    RuoloDistrictChange,
    RuoloNoticeRate,
)

RATES_TABLE = RuoloNoticeRate.__tablename__
CHANGES_TABLE = RuoloDistrictChange.__tablename__
TABLES = {RuoloCreatedNotice.__tablename__, RATES_TABLE, CHANGES_TABLE}


def _ours(obj, name, type_, *_args):
    table = obj if type_ == "table" else getattr(obj, "table", None)
    return table is not None and table.name in TABLES


def _migration(name):
    return load_python_file(str(Path(__file__).parents[3] / "alembic" / "versions"), name)


def test_migrations_match_models_seed_the_ruoli_rates_and_roundtrip():
    migration = _migration("20261210_1800_ruolo_crea_avviso.py")
    tariffs = _migration("20261211_1700_ruolo_crea_avviso_tariffe.py")
    changes = _migration("20261212_0900_ruolo_distretto_eccezioni.py")
    engine = create_engine("sqlite://", poolclass=StaticPool)
    Base.metadata.create_all(engine)
    with engine.begin() as connection:
        RuoloCreatedNotice.__table__.drop(connection)
        RuoloNoticeRate.__table__.drop(connection)
        RuoloDistrictChange.__table__.drop(connection)
        with Operations.context(MigrationContext.configure(connection)):
            migration.upgrade()
            tariffs.upgrade()
            changes.upgrade()
            context = MigrationContext.configure(connection, opts={"include_object": _ours})
            assert compare_metadata(context, Base.metadata) == []
            rates = {
                row.anno_tributario: (row.aliquota_0648, row.aliquota_0985, row.costo_0668)
                for row in connection.execute(select(RuoloNoticeRate.__table__))
            }
            assert sorted(rates) == list(range(2011, 2026))
            assert rates[2025] == (Decimal("0.00304189"), Decimal("0.00217241"), Decimal("40.743"))
            assert rates[2011] == (Decimal("0.00606049"), None, Decimal("155.352"))
            index_sql = connection.execute(
                text("SELECT sql FROM sqlite_master WHERE name = 'uq_crea_avviso_active_tax_year'")
            ).scalar_one()
            assert "WHERE status IN ('draft', 'confirmed')" in index_sql
            changes.downgrade()
            assert CHANGES_TABLE not in inspect(connection).get_table_names()
            tariffs.downgrade()
            columns = {column["name"] for column in inspect(connection).get_columns(RATES_TABLE)}
            assert "costo_0668" not in columns
            migration.downgrade()
            assert not TABLES & set(inspect(connection).get_table_names())
    engine.dispose()
