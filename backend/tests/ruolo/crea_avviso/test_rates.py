from collections.abc import Generator
from decimal import Decimal

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base
from app.models.application_user import ApplicationUser
from app.modules.ruolo.crea_avviso import rates
from app.modules.ruolo.crea_avviso.models import RuoloNoticeRate
from app.modules.ruolo.crea_avviso.schemas import RateIn


@pytest.fixture()
def db() -> Generator[Session, None, None]:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    tables = [ApplicationUser.__table__, RuoloNoticeRate.__table__]
    Base.metadata.create_all(bind=engine, tables=tables)
    session = sessionmaker(bind=engine)()
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


def _rate_in(a648: str, a985: str, notes: str | None = None) -> RateIn:
    return RateIn(aliquota_0648=Decimal(a648), aliquota_0985=Decimal(a985), notes=notes)


def test_upsert_creates_then_updates(db: Session) -> None:
    created = rates.upsert_rate(db, 2025, _rate_in("0.003042", "0.002172", "delibera"), actor_id=7)
    assert created.anno_tributario == 2025
    assert created.aliquota_0648 == Decimal("0.003042")
    assert created.updated_by == 7
    assert created.notes == "delibera"

    updated = rates.upsert_rate(db, 2025, _rate_in("0.004", "0.003"), actor_id=9)
    assert updated.id == created.id
    assert updated.aliquota_0648 == Decimal("0.004")
    assert updated.aliquota_0985 == Decimal("0.003")
    assert updated.notes is None
    assert updated.updated_by == 9
    assert db.query(RuoloNoticeRate).count() == 1


def test_the_0668_cost_is_kept_when_omitted(db: Session) -> None:
    data = _rate_in("0.003", "0.002").model_copy(update={"costo_0668": Decimal("40.743")})
    assert rates.upsert_rate(db, 2025, data, actor_id=1).costo_0668 == Decimal("40.743")
    kept = rates.upsert_rate(db, 2025, _rate_in("0.004", "0.002"), actor_id=1)
    assert kept.costo_0668 == Decimal("40.743")


def test_get_rate_returns_year_or_none(db: Session) -> None:
    rates.upsert_rate(db, 2024, _rate_in("0.001", "0.002"), actor_id=1)
    assert rates.get_rate(db, 2024).aliquota_0985 == Decimal("0.002")
    assert rates.get_rate(db, 2019) is None


def test_list_rates_orders_by_year_desc(db: Session) -> None:
    assert rates.list_rates(db) == []
    for anno in (2023, 2025, 2018):
        rates.upsert_rate(db, anno, _rate_in("0.001", "0.002"), actor_id=1)
    assert [rate.anno_tributario for rate in rates.list_rates(db)] == [2025, 2023, 2018]
