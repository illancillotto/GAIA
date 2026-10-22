"""Caratterizzazione dell'upsert dei coefficienti distretto in ``import_capacitas_excel``.

Fissa il comportamento della fase post-loop che sceglie ``ind_spese_fisse`` per
distretto e anno: nessuna query sui coefficienti quando il file non ha anno o non
ha valori, moda con tie-break sul valore piu alto, update del record esistente,
insert di quello mancante e skip dei distretti sconosciuti.
"""

from __future__ import annotations

from collections.abc import Iterator
from decimal import Decimal
from typing import Any

import pandas as pd
import pytest
from sqlalchemy import create_engine, event, select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.models.catasto_phase1 import CatDistretto, CatDistrettoCoefficiente
from app.modules.catasto.services.import_capacitas import import_capacitas_excel


@pytest.fixture
def engine() -> Iterator[Engine]:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(bind=engine)
    try:
        yield engine
    finally:
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


@pytest.fixture
def db(engine: Engine) -> Iterator[Session]:
    session = sessionmaker(bind=engine, autocommit=False, autoflush=False)()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture
def coefficient_selects(engine: Engine) -> Iterator[list[str]]:
    statements: list[str] = []

    def _record(conn: Any, cursor: Any, statement: str, *args: Any) -> None:
        if statement.lstrip().upper().startswith("SELECT") and (
            "FROM cat_distretto_coefficienti" in statement
        ):
            statements.append(statement)

    event.listen(engine, "before_cursor_execute", _record)
    try:
        yield statements
    finally:
        event.remove(engine, "before_cursor_execute", _record)


def _seed_distretto(db: Session, num: str) -> CatDistretto:
    distretto = CatDistretto(num_distretto=num, attivo=True)
    db.add(distretto)
    db.flush()
    return distretto


def _seed_coefficiente(db: Session, distretto: CatDistretto, anno: int, value: str) -> None:
    db.add(
        CatDistrettoCoefficiente(
            distretto_id=distretto.id, anno=anno, ind_spese_fisse=Decimal(value)
        )
    )
    db.flush()


def _row(distretto: str | None, ind_sf: str | None, *, anno: str | None = "2026") -> dict[str, Any]:
    row: dict[str, Any] = {"COM": "165", "DISTRETTO": distretto, "Ind. Spese Fisse": ind_sf}
    if anno is not None:
        row["ANNO"] = anno
    return row


def _run_import(db: Session, monkeypatch: pytest.MonkeyPatch, rows: list[dict[str, Any]]) -> None:
    frame = pd.DataFrame(rows)
    monkeypatch.setattr(
        "app.modules.catasto.services.import_capacitas.pd.read_excel",
        lambda *args, **kwargs: {"Ruoli 2026": frame.copy()},
    )
    import_capacitas_excel(
        db=db, file_bytes=b"capacitas-coefficienti", filename="c.xlsx", created_by=None
    )


def _coefficienti(db: Session) -> dict[tuple[str, int], Decimal]:
    rows = db.execute(
        select(
            CatDistretto.num_distretto,
            CatDistrettoCoefficiente.anno,
            CatDistrettoCoefficiente.ind_spese_fisse,
        ).join(CatDistretto)
    ).all()
    return {(num, anno): Decimal(str(value)) for num, anno, value in rows}


def test_without_year_no_coefficient_query_and_existing_value_untouched(
    db: Session, monkeypatch: pytest.MonkeyPatch, coefficient_selects: list[str]
) -> None:
    distretto = _seed_distretto(db, "10")
    _seed_coefficiente(db, distretto, 2026, "0.5")
    db.commit()
    coefficient_selects.clear()

    _run_import(db, monkeypatch, [_row("10", "1.5", anno=None), _row("10", "2.5", anno=None)])

    assert coefficient_selects == []
    assert _coefficienti(db) == {("10", 2026): Decimal("0.5")}


def test_with_year_but_no_values_no_coefficient_query(
    db: Session, monkeypatch: pytest.MonkeyPatch, coefficient_selects: list[str]
) -> None:
    distretto = _seed_distretto(db, "10")
    _seed_coefficiente(db, distretto, 2026, "0.5")
    db.commit()
    coefficient_selects.clear()

    _run_import(db, monkeypatch, [_row("10", None), _row(None, "1.5")])

    assert coefficient_selects == []
    assert _coefficienti(db) == {("10", 2026): Decimal("0.5")}


def test_with_year_upserts_mode_with_highest_value_tie_break(
    db: Session, monkeypatch: pytest.MonkeyPatch, coefficient_selects: list[str]
) -> None:
    existing = _seed_distretto(db, "10")
    _seed_distretto(db, "08")
    _seed_coefficiente(db, existing, 2026, "0.5")
    _seed_coefficiente(db, existing, 2025, "0.3")
    db.commit()
    coefficient_selects.clear()

    _run_import(
        db,
        monkeypatch,
        [
            _row("10", "1.0"),
            _row("10", "2.0"),
            _row("8", "0.7"),
            _row("10", "2.0"),
            _row("10", "1.0"),
            _row("10", "3.0"),
            _row("77", "9.0"),
            _row("8", "0.7"),
            _row("8", "0.9"),
        ],
    )

    # Una SELECT per ogni distretto risolto, nessuna per il codice sconosciuto "77".
    assert len(coefficient_selects) == 2
    assert _coefficienti(db) == {
        ("10", 2026): Decimal("2.0"),
        ("10", 2025): Decimal("0.3"),
        ("08", 2026): Decimal("0.7"),
    }
