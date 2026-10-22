"""Caratterizzazione del caricamento delle particelle correnti negli import Distretti Excel.

``analyze_distretti_excel_file`` e ``import_distretti_excel`` caricano le particelle correnti
dei comuni coinvolti e le indicizzano per (comune, sezione, foglio, particella) normalizzati.
I test fissano query eseguite, filtri, normalizzazione delle chiavi e ordine dei match.
"""

from __future__ import annotations

from collections.abc import Iterator
from io import BytesIO
from typing import Any

import pandas as pd
import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.models.catasto_phase1 import CatComune, CatParticella, CatParticellaHistory
from app.modules.catasto.services.import_distretti_excel import (
    analyze_distretti_excel_file,
    import_distretti_excel,
)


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
def particelle_selects(engine: Engine) -> Iterator[list[str]]:
    statements: list[str] = []

    def _record(conn: Any, cursor: Any, statement: str, *args: Any) -> None:
        if statement.lstrip().upper().startswith("SELECT") and "FROM cat_particelle" in statement:
            statements.append(statement)

    event.listen(engine, "before_cursor_execute", _record)
    try:
        yield statements
    finally:
        event.remove(engine, "before_cursor_execute", _record)


def _seed_comune(db: Session, nome: str, catastale: str, capacitas: int) -> CatComune:
    comune = CatComune(nome_comune=nome, codice_catastale=catastale, cod_comune_capacitas=capacitas)
    db.add(comune)
    db.flush()
    return comune


def _seed_particella(db: Session, comune: CatComune, **fields: Any) -> CatParticella:
    values: dict[str, Any] = {
        "foglio": "5",
        "particella": "120",
        "sezione_catastale": None,
        "num_distretto": "10",
        "nome_distretto": "Vecchio",
        "is_current": True,
    }
    values.update(fields)
    record = CatParticella(
        comune_id=comune.id, cod_comune_capacitas=comune.cod_comune_capacitas, **values
    )
    db.add(record)
    db.flush()
    return record


def _excel(rows: list[dict[str, Any]]) -> bytes:
    base = {
        "ANNO": "2025",
        "N_DISTRETTO": "26",
        "DISTRETTO": "Sassu",
        "COMUNE": "ARBOREA",
        "SEZIONE": None,
        "FOGLIO": "5",
        "PARTIC": "120",
        "SUB": None,
    }
    buffer = BytesIO()
    with pd.ExcelWriter(buffer, engine="openpyxl") as writer:
        pd.DataFrame([{**base, **row} for row in rows]).to_excel(writer, index=False)
    return buffer.getvalue()


@pytest.fixture
def seeded(db: Session) -> dict[str, CatParticella]:
    arborea = _seed_comune(db, "ARBOREA", "A357", 165)
    terralba = _seed_comune(db, "TERRALBA", "L122", 280)
    records = {
        "first": _seed_particella(
            db, arborea, sezione_catastale="a", foglio="005", particella="0120", subalterno="1"
        ),
        "second": _seed_particella(
            db, arborea, sezione_catastale="A", foglio="5", particella="120", subalterno="2"
        ),
        "historic": _seed_particella(db, arborea, sezione_catastale="A", is_current=False),
        "other_section": _seed_particella(db, arborea, sezione_catastale="B"),
        "other_comune": _seed_particella(db, terralba, sezione_catastale="A"),
    }
    db.commit()
    return records


def test_particelle_are_not_queried_without_resolved_comuni(
    db: Session, particelle_selects: list[str]
) -> None:
    file_bytes = _excel([{"COMUNE": "Comune Inventato"}, {"FOGLIO": None}])

    summary, items = analyze_distretti_excel_file(db, file_bytes)
    batch = import_distretti_excel(
        db=db, file_bytes=file_bytes, filename="distretti.xlsx", created_by=None
    )

    assert particelle_selects == []
    assert summary["righe_univoche"] == 0
    assert [item.esito for item in items] == ["COMUNE_NOT_FOUND", "INVALID_ROW"]
    assert batch.report_json["righe_univoche"] == 0
    assert batch.report_json["righe_senza_match_particella"] == 0


def test_analysis_matches_current_particelle_of_involved_comuni_in_load_order(
    db: Session, seeded: dict[str, CatParticella], particelle_selects: list[str]
) -> None:
    summary, items = analyze_distretti_excel_file(db, _excel([{"SEZIONE": "A"}]))

    assert len(particelle_selects) == 1
    assert summary["righe_match_univoco"] == 1
    assert summary["particelle_aggiornabili"] == 2
    assert [(item.esito, item.particella_ids) for item in items] == [
        ("MATCHED", [str(seeded["first"].id), str(seeded["second"].id)])
    ]
    assert items[0].current_num_distretti == ["10", "10"]


def test_import_updates_only_current_particelle_matching_the_normalized_key(
    db: Session, seeded: dict[str, CatParticella], particelle_selects: list[str]
) -> None:
    batch = import_distretti_excel(
        db=db, file_bytes=_excel([{"SEZIONE": "A"}]), filename="distretti.xlsx", created_by=None
    )

    assert len(particelle_selects) == 1
    report = batch.report_json
    assert report["righe_importate"] == 1
    assert report["particelle_aggiornate"] == 2
    assert report["history_written"] == 2
    for name in ("first", "second"):
        db.refresh(seeded[name])
        assert seeded[name].num_distretto == "26"
    for name in ("historic", "other_section", "other_comune"):
        db.refresh(seeded[name])
        assert seeded[name].num_distretto == "10"
    history_ids = [row.particella_id for row in db.query(CatParticellaHistory).all()]
    assert sorted(history_ids) == sorted([seeded["first"].id, seeded["second"].id])


def test_import_looks_up_every_resolved_row_and_reports_rows_without_match(
    db: Session, seeded: dict[str, CatParticella], particelle_selects: list[str]
) -> None:
    file_bytes = _excel(
        [
            {"SEZIONE": "A"},
            {"SEZIONE": "A", "FOGLIO": "99"},
            {"COMUNE": "TERRALBA", "SEZIONE": "C"},
        ]
    )

    batch = import_distretti_excel(
        db=db, file_bytes=file_bytes, filename="distretti.xlsx", created_by=None
    )

    assert len(particelle_selects) == 1
    report = batch.report_json
    assert report["righe_univoche"] == 3
    assert report["righe_importate"] == 1
    assert report["righe_senza_match_particella"] == 2
    assert report["particelle_aggiornate"] == 2
    assert batch.righe_importate == 3
    assert batch.righe_anomalie == 2
    assert report["preview_anomalie"] == [
        {
            "riga": 3,
            "tipo": "DIST-PARTICELLA-NOT-FOUND",
            "comune": "ARBOREA",
            "sezione": "A",
            "foglio": "99",
            "particella": "120",
        },
        {
            "riga": 4,
            "tipo": "DIST-PARTICELLA-NOT-FOUND",
            "comune": "TERRALBA",
            "sezione": "C",
            "foglio": "5",
            "particella": "120",
        },
    ]
    db.refresh(seeded["other_comune"])
    assert seeded["other_comune"].num_distretto == "10"
