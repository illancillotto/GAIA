"""Accorpamenti catastali nella verifica territoriale, in sola lettura.

Una particella AdE può averne assorbite altre mantenendo il proprio numero: il ruolo può
riportare ancora le superfici precedenti. Il confronto somma la superficie a ruolo della
particella e di quelle assorbite. Una differenza è un motivo di controllo, non una omissione.
"""

from __future__ import annotations

import uuid

from sqlalchemy import ColumnElement, Select, Subquery, func, select
from sqlalchemy.orm import Session

from app.models.application_user import ApplicationUser
from app.models.catasto_phase1 import CatParticella
from app.modules.catasto.verifiche.collegamenti import documenti_leggibili
from app.modules.catasto.verifiche.models import CatAccorpamento
from app.modules.catasto.verifiche.riferimenti import riferimento
from app.modules.catasto.verifiche.schemas import (
    Accorpamento,
    AccorpamentoSintesi,
    ParticellaCollegata,
)
from app.modules.ruolo.models import RuoloParticella

A = CatAccorpamento
# Sotto questa quota della superficie attuale l'accorpamento va controllato.
QUOTA_MINIMA = 0.9


def _superfici_ruolo(anno: int) -> Subquery:
    """Superficie catastale a ruolo per particella nell'anno, in m².

    `sup_catastale_are` contiene metri quadrati nonostante il nome. Le righe ripetute per i
    cointestatari riportano lo stesso valore, le quote di una particella divisa valori
    diversi: la somma dei valori distinti vale in entrambi i casi.
    """
    return (
        select(
            RuoloParticella.cat_particella_id.label("particella_id"),
            func.sum(RuoloParticella.sup_catastale_are.distinct()).label("mq"),
        )
        .where(
            RuoloParticella.anno_tributario == anno, RuoloParticella.cat_particella_id.is_not(None)
        )
        .group_by(RuoloParticella.cat_particella_id)
        .subquery()
    )


def _confronto(anno: int) -> Select:
    """Una riga per particella assorbente: superficie attuale, numero di assorbite, totale a ruolo."""
    assorbita, propria = _superfici_ruolo(anno), _superfici_ruolo(anno)
    attuale = func.max(A.superficie_assorbente_mq)
    totale = func.sum(func.coalesce(assorbita.c.mq, 0) * A.quota) + func.coalesce(
        func.max(propria.c.mq), 0
    )
    return (
        select(
            A.assorbente_id.label("particella_id"),
            func.count().label("assorbite"),
            attuale.label("attuale"),
            totale.label("totale"),
            (attuale - totale).label("mancante"),
        )
        .outerjoin(assorbita, assorbita.c.particella_id == A.particella_id)
        .outerjoin(propria, propria.c.particella_id == A.assorbente_id)
        .group_by(A.assorbente_id)
    )


def da_controllare(anno: int) -> Select:
    """Identificativi delle assorbenti iscritte solo in parte: sotto la quota minima.

    Senza alcuna superficie a ruolo l'accorpamento non spiega nulla: quelle particelle sono
    già fra le «non a ruolo» del perimetro ordinario.
    """
    confronto = _confronto(anno).subquery()
    return select(confronto.c.particella_id).where(
        confronto.c.totale > 0, confronto.c.totale < confronto.c.attuale * QUOTA_MINIMA
    )


def ordina_per_mancante(statement: Select, particella_id: ColumnElement, anno: int) -> Select:
    """Prima le assorbenti con la superficie mancante maggiore."""
    confronto = _confronto(anno).subquery()
    return statement.outerjoin(confronto, confronto.c.particella_id == particella_id).order_by(
        confronto.c.mancante.desc()
    )


def sintesi(db: Session, ids: list[uuid.UUID], anno: int) -> dict[uuid.UUID, AccorpamentoSintesi]:
    rows = db.execute(_confronto(anno).where(A.assorbente_id.in_(ids)))
    return {
        row.particella_id: AccorpamentoSintesi(
            assorbite=row.assorbite, superficie_mancante_mq=max(float(row.mancante), 0)
        )
        for row in rows
    }


def _ruolo(db: Session, ids: list[uuid.UUID], anno: int) -> dict[uuid.UUID, float]:
    superfici = _superfici_ruolo(anno)
    rows = db.execute(
        select(superfici.c.particella_id, superfici.c.mq).where(
            superfici.c.particella_id.in_(ids), superfici.c.mq.is_not(None)
        )
    )
    return {row.particella_id: float(row.mq) for row in rows}


def _collegata(
    particella: CatParticella,
    legame: CatAccorpamento,
    superficie_mq,
    ruolo: dict[uuid.UUID, float],
    leggibili: set[uuid.UUID],
) -> ParticellaCollegata:
    return ParticellaCollegata(
        particella_id=particella.id,
        riferimento=riferimento(particella),
        certezza=legame.certezza,
        soppressa_dal=legame.soppressa_dal,
        documento_id=legame.documento_id if legame.documento_id in leggibili else None,
        quota=float(legame.quota),
        superficie_mq=float(superficie_mq),
        superficie_ruolo_mq=ruolo.get(particella.id),
    )


def _leggibili(db: Session, legami: list[CatAccorpamento], user: ApplicationUser) -> set[uuid.UUID]:
    ids = [item.documento_id for item in legami if item.documento_id is not None]
    return documenti_leggibili(db, ids, user)


def accorpamento(
    db: Session, particella_id: uuid.UUID, anno: int, user: ApplicationUser
) -> Accorpamento | None:
    """Le particelle assorbite da questa, con il confronto delle superfici dell'anno."""
    rows = db.execute(
        select(A, CatParticella)
        .join(CatParticella, CatParticella.id == A.particella_id)
        .where(A.assorbente_id == particella_id)
        .order_by(A.superficie_mq.desc(), A.particella_id)
    ).all()
    if not rows:
        return None
    ruolo = _ruolo(db, [particella_id, *(old.id for _, old in rows)], anno)
    leggibili = _leggibili(db, [legame for legame, _ in rows], user)
    attuale = float(rows[0][0].superficie_assorbente_mq)
    totale = ruolo.get(particella_id, 0) + sum(
        ruolo.get(old.id, 0) * float(legame.quota) for legame, old in rows
    )
    return Accorpamento(
        superficie_attuale_mq=attuale,
        superficie_ruolo_mq=ruolo.get(particella_id),
        totale_ruolo_mq=totale,
        superficie_mancante_mq=max(attuale - totale, 0),
        da_controllare=0 < totale < attuale * QUOTA_MINIMA,
        assorbite=[
            _collegata(old, legame, legame.superficie_mq, ruolo, leggibili) for legame, old in rows
        ],
    )


def confluita_in(
    db: Session, particella_id: uuid.UUID, anno: int, user: ApplicationUser
) -> ParticellaCollegata | None:
    """La particella attuale in cui questa è confluita, se risulta accorpata."""
    row = db.execute(
        select(A, CatParticella)
        .join(CatParticella, CatParticella.id == A.assorbente_id)
        .where(A.particella_id == particella_id)
    ).first()
    if row is None:
        return None
    legame, attuale = row
    return _collegata(
        attuale,
        legame,
        legame.superficie_assorbente_mq,
        _ruolo(db, [attuale.id], anno),
        _leggibili(db, [legame], user),
    )
