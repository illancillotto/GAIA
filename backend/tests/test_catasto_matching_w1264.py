"""Characterization for W1264 (matching.py warnings).

Synthetic in-memory SQLite and fakes only:
- _load_intestatari_by_particella_ids: per-particella cap of 25 utenze by
  campaign year, utenze without particella excluded by the SQL IN filter,
  owner de-duplication keys and ordering, emitted statements per call;
- _resolve_sub_unit_context: utenza summary for missing, empty-cco and current
  occupancies, with the real _utenza_summary_from_occupancy.
"""

from __future__ import annotations

from collections.abc import Generator
from datetime import UTC, datetime
from types import SimpleNamespace
from uuid import uuid4

import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.models.catasto_phase1 import (
    CatConsorzioOccupancy,
    CatImportBatch,
    CatParticella,
    CatUtenzaIntestatario,
    CatUtenzaIrrigua,
)
from app.modules.catasto.routes.anagrafica import matching

COLLECTED = datetime(2024, 1, 1, tzinfo=UTC)
STALE_NOTE = "Presenti dati non aggiornati/storici del sub: intestatario corrente non disponibile"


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


def _particella(db: Session) -> CatParticella:
    particella = CatParticella(cod_comune_capacitas=280, foglio="5", particella="10")
    db.add(particella)
    db.flush()
    return particella


def _utenza(db: Session, batch: CatImportBatch, particella_id: object, anno: int) -> object:
    utenza = CatUtenzaIrrigua(
        import_batch_id=batch.id, anno_campagna=anno, particella_id=particella_id
    )
    db.add(utenza)
    db.flush()
    return utenza.id


def _owner(db: Session, utenza_id: object, anno: int, **fields: object) -> None:
    db.add(
        CatUtenzaIntestatario(
            utenza_id=utenza_id, anno_riferimento=anno, collected_at=COLLECTED, **fields
        )
    )


def _capture(db: Session) -> list[str]:
    statements: list[str] = []
    event.listen(
        db.get_bind(),
        "before_cursor_execute",
        lambda conn, cursor, statement, *args: statements.append(statement),
    )
    return statements


def test_load_intestatari_by_particella_ids_caps_dedupes_and_orders(db: Session) -> None:
    batch = CatImportBatch(filename="b.xlsx", tipo="capacitas")
    db.add(batch)
    db.flush()
    capped = _particella(db)
    shared = _particella(db)
    without_utenze = _particella(db)
    # 26 campaigns: only the 25 most recent count; the 2000 owner is dropped.
    for anno in range(2000, 2026):
        _owner(db, _utenza(db, batch, capped.id, anno), anno, codice_fiscale=f"CF{anno}")
    shared_utenza = _utenza(db, batch, shared.id, 2024)
    _owner(db, shared_utenza, 2024, codice_fiscale="rssmra80a01h501u", denominazione="B")
    _owner(db, shared_utenza, 2024, codice_fiscale="RSSMRA80A01H501U", denominazione="A")
    _owner(db, shared_utenza, 2023, idxana="IDX1", denominazione="Idx")
    _owner(db, shared_utenza, 2023, idxana="IDX1", denominazione="Idx dup")
    _owner(db, shared_utenza, 2022, denominazione="Senza chiave")
    orphan_utenza = _utenza(db, batch, None, 2025)
    _owner(db, orphan_utenza, 2025, codice_fiscale="ORPHAN")
    db.flush()
    statements = _capture(db)

    result = matching._load_intestatari_by_particella_ids(
        db, {capped.id, shared.id, without_utenze.id}
    )

    assert len(statements) == 2
    assert set(result) == {capped.id, shared.id}
    assert [owner.codice_fiscale for owner in result[capped.id]] == [
        f"CF{anno}" for anno in range(2025, 2000, -1)
    ]
    assert [(owner.codice_fiscale, owner.denominazione) for owner in result[shared.id]] == [
        ("RSSMRA80A01H501U", "A"),
        ("", "Idx"),
        ("", "Senza chiave"),
    ]


def test_load_intestatari_by_particella_ids_without_utenze(db: Session) -> None:
    batch = CatImportBatch(filename="b.xlsx", tipo="capacitas")
    db.add(batch)
    db.flush()
    lonely = _particella(db)
    _owner(db, _utenza(db, batch, None, 2024), 2024, codice_fiscale="ORPHAN")
    db.flush()
    statements = _capture(db)

    assert matching._load_intestatari_by_particella_ids(db, {lonely.id}) == {}
    assert len(statements) == 1


def _status(db: object, **kwargs: object) -> tuple[str, str]:
    return ("ruolo-occ", "cnc-occ")


SUMMARY_CASES = [
    # (id, occupancy factory, expected summary is None, note)
    ("missing", lambda: None, True, STALE_NOTE),
    (
        "empty_cco_stale",
        lambda: SimpleNamespace(cco="", is_current=False, com=None, pvc=None, fra=None, ccs=None),
        True,
        STALE_NOTE,
    ),
    (
        "orm_current",
        lambda: CatConsorzioOccupancy(
            id=uuid4(), cco="SUB01", is_current=True, com=None, pvc=None, fra=None, ccs=None
        ),
        False,
        None,
    ),
]


@pytest.mark.parametrize(
    ("factory", "summary_is_none", "note"),
    [case[1:] for case in SUMMARY_CASES],
    ids=[case[0] for case in SUMMARY_CASES],
)
def test_resolve_sub_unit_context_summary(
    monkeypatch: pytest.MonkeyPatch,
    factory: object,
    summary_is_none: bool,
    note: str | None,
) -> None:
    monkeypatch.setattr(matching, "_load_cert_status_from_context", _status)
    monkeypatch.setattr(matching, "_load_intestatari_from_cert_context", lambda db, **kw: ["o"])
    occupancy = factory()

    summary, _context, status, owners, result_note = matching._resolve_sub_unit_context(
        SimpleNamespace(), occupancy, None, (None, None, None, None), (None, None), False
    )

    assert (summary is None) is summary_is_none
    if not summary_is_none:
        assert summary == matching._utenza_summary_from_occupancy(occupancy)
        assert summary.cco == "SUB01"
    assert status == ("ruolo-occ", "cnc-occ")
    assert owners == ([] if summary_is_none else ["o"])
    assert result_note == note


def test_consorzio_occupancy_truthiness_is_identity() -> None:
    # `if occupancy` and `occupancy is None` agree only because the ORM model
    # defines neither __bool__ nor __len__.
    assert not any(
        "__bool__" in vars(klass) or "__len__" in vars(klass)
        for klass in CatConsorzioOccupancy.__mro__
        if klass is not object
    )
    assert bool(CatConsorzioOccupancy()) is True
