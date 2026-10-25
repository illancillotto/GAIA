"""Characterization of the anomalie counters in matching._build_match (R752).

Synthetic in-memory SQLite only. The counters come from SQL COUNT aggregates,
so they are pinned on a real engine, including the "no anomalie" cases.
"""

from __future__ import annotations

from collections.abc import Generator
from uuid import uuid4

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.models.catasto_phase1 import (
    CatAnomalia,
    CatImportBatch,
    CatParticella,
    CatUtenzaIrrigua,
)
from app.modules.catasto.routes.anagrafica import matching


@pytest.fixture
def db() -> Generator[Session, None, None]:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(bind=engine)
    session = sessionmaker(bind=engine, autocommit=False, autoflush=False)()
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


def _particella(db: Session, numero: str) -> CatParticella:
    particella = CatParticella(
        cod_comune_capacitas=165, foglio="5", particella=numero, num_distretto="08"
    )
    db.add(particella)
    db.flush()
    return particella


def _utenza(db: Session, particella: CatParticella, anno: int) -> CatUtenzaIrrigua:
    batch = CatImportBatch(filename=f"b{uuid4().hex}.xlsx", tipo="capacitas")
    db.add(batch)
    db.flush()
    utenza = CatUtenzaIrrigua(
        import_batch_id=batch.id,
        anno_campagna=anno,
        particella_id=particella.id,
        cco=None,
    )
    db.add(utenza)
    db.flush()
    return utenza


def _anomalie(db: Session, utenza: CatUtenzaIrrigua, tipi: list[str]) -> None:
    for tipo in tipi:
        db.add(CatAnomalia(utenza_id=utenza.id, tipo=tipo, severita="error", status="aperta"))
    db.flush()


CASES = [
    # (id, anomalie per utenza della particella, anomalie su un'altra particella, count, top)
    ("no_utenze", None, [], 0, []),
    ("utenza_without_anomalie", [[]], ["X"], 0, []),
    ("single_type", [["A"]], [], 1, [{"tipo": "A", "count": 1}]),
    (
        "types_across_utenze",
        [["A", "B", "A"], ["B", "A", "C"]],
        ["A", "Z"],
        6,
        [{"tipo": "A", "count": 3}, {"tipo": "B", "count": 2}, {"tipo": "C", "count": 1}],
    ),
    (
        "top_five_only",
        [["T1"] * 7 + ["T2"] * 6 + ["T3"] * 5 + ["T4"] * 4 + ["T5"] * 3 + ["T6"] * 2],
        [],
        27,
        [
            {"tipo": "T1", "count": 7},
            {"tipo": "T2", "count": 6},
            {"tipo": "T3", "count": 5},
            {"tipo": "T4", "count": 4},
            {"tipo": "T5", "count": 3},
        ],
    ),
]


@pytest.mark.parametrize(
    ("per_utenza", "foreign", "expected_count", "expected_top"),
    [case[1:] for case in CASES],
    ids=[case[0] for case in CASES],
)
@pytest.mark.parametrize("live_authoritative", [False, True])
def test_build_match_anomalie_counters_on_sqlite(
    db: Session,
    per_utenza: list[list[str]] | None,
    foreign: list[str],
    expected_count: int,
    expected_top: list[dict[str, object]],
    live_authoritative: bool,
) -> None:
    target = _particella(db, "10")
    other = _particella(db, "11")
    for anno, tipi in enumerate(per_utenza or [], start=2020):
        _anomalie(db, _utenza(db, target, anno), tipi)
    if foreign:
        _anomalie(db, _utenza(db, other, 2024), foreign)

    match = matching._build_match(
        db,
        target,
        presente_in_catasto_consorzio=False,
        live_authoritative=live_authoritative,
    )

    assert match.anomalie_count == expected_count
    assert type(match.anomalie_count) is int
    assert match.anomalie_top == expected_top
    assert all(type(item["count"]) is int for item in match.anomalie_top)
    assert match.num_distretto == "08"
    assert match.presente_in_catasto_consorzio is (per_utenza is not None)
