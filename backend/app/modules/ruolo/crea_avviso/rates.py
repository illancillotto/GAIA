"""Rates per tax year used by the «Crea avviso» calculation."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.ruolo.crea_avviso.models import RuoloNoticeRate
from app.modules.ruolo.crea_avviso.schemas import RateIn


def list_rates(db: Session) -> list[RuoloNoticeRate]:
    """All configured years, most recent first."""
    query = select(RuoloNoticeRate).order_by(RuoloNoticeRate.anno_tributario.desc())
    return list(db.scalars(query))


def get_rate(db: Session, anno: int) -> RuoloNoticeRate | None:
    query = select(RuoloNoticeRate).where(RuoloNoticeRate.anno_tributario == anno)
    return db.scalar(query)


def upsert_rate(db: Session, anno: int, data: RateIn, *, actor_id: int) -> RuoloNoticeRate:
    """Create or update the year's rates; flushes, the caller commits."""
    rate = get_rate(db, anno)
    if rate is None:
        rate = RuoloNoticeRate(anno_tributario=anno)
        db.add(rate)
    rate.aliquota_0648 = data.aliquota_0648
    rate.aliquota_0985 = data.aliquota_0985
    if data.costo_0668 is not None:
        rate.costo_0668 = data.costo_0668
    rate.notes = data.notes
    rate.updated_by = actor_id
    db.flush()
    return rate
