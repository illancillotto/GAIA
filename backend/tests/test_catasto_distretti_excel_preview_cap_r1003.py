"""Caratterizzazione del limite di 50 anomalie in anteprima dell'import Distretti Excel.

``import_distretti_excel`` conta tutte le anomalie nei contatori del report ma ne conserva in
``preview_anomalie`` solo le prime 50, nell'ordine in cui le incontra: prima le righe scartate
(campi mancanti, comune non risolto, conflitti duplicati) in ordine di riga, poi le chiavi univoche
senza particella corrente. I test fissano testi, ordine, numerazione delle righe e contatori.
"""

from __future__ import annotations

from collections.abc import Iterator
from io import BytesIO
from typing import Any

import pandas as pd
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.models.catasto_phase1 import CatComune
from app.modules.catasto.services.import_distretti_excel import import_distretti_excel

PREVIEW_LIMIT = 50


@pytest.fixture
def db() -> Iterator[Session]:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(bind=engine)
    session = sessionmaker(bind=engine, autocommit=False, autoflush=False)()
    session.add(CatComune(nome_comune="ARBOREA", codice_catastale="A357", cod_comune_capacitas=165))
    session.commit()
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


def _missing(index: int) -> dict[str, Any]:
    return {"FOGLIO": None, "PARTIC": str(index)}


def _unknown_comune(index: int) -> dict[str, Any]:
    return {"COMUNE": f"COMUNE INVENTATO {index}"}


def _not_found(index: int) -> dict[str, Any]:
    return {"PARTIC": str(1000 + index)}


def _excel(rows: list[dict[str, Any]]) -> bytes:
    base = {
        "ANNO": "2025",
        "N_DISTRETTO": "08",
        "DISTRETTO": "Sassu",
        "COMUNE": "ARBOREA",
        "SEZIONE": None,
        "FOGLIO": "5",
        "PARTIC": "120",
    }
    buffer = BytesIO()
    with pd.ExcelWriter(buffer, engine="openpyxl") as writer:
        pd.DataFrame([{**base, **row} for row in rows]).to_excel(writer, index=False)
    return buffer.getvalue()


def _missing_entry(riga: int, index: int) -> dict[str, Any]:
    return {
        "riga": riga,
        "tipo": "DIST-ROW-MISSING",
        "comune": "ARBOREA",
        "foglio": None,
        "particella": str(index),
    }


def _unknown_comune_entry(riga: int, index: int) -> dict[str, Any]:
    return {"riga": riga, "tipo": "DIST-COMUNE-NOT-FOUND", "comune": f"COMUNE INVENTATO {index}"}


def _not_found_entry(riga: int, index: int) -> dict[str, Any]:
    return {
        "riga": riga,
        "tipo": "DIST-PARTICELLA-NOT-FOUND",
        "comune": "ARBOREA",
        "sezione": None,
        "foglio": "5",
        "particella": str(1000 + index),
    }


def _conflict_entry(riga: int, prev: str, new: str) -> dict[str, Any]:
    return {
        "riga": riga,
        "tipo": "DIST-DUPLICATE-CONFLICT",
        "comune": "ARBOREA",
        "foglio": "5",
        "particella": "120",
        "distretto_prev": prev,
        "distretto_new": new,
    }


def _conflict_rows(count: int) -> list[dict[str, Any]]:
    # Righe a rotazione "8"/"10"/"26": stessa particella logica, distretto sempre diverso
    # dal precedente.
    codes = ["8", "10", "26"]
    return [{"N_DISTRETTO": codes[index % 3]} for index in range(count)]


CASES = [
    pytest.param(
        [_missing(i) for i in range(55)],
        [_missing_entry(i + 2, i) for i in range(PREVIEW_LIMIT)],
        {"righe_scartate_campi_mancanti": 55, "righe_univoche": 0, "righe_con_anomalie": 55},
        id="missing-fields-capped",
    ),
    pytest.param(
        [_unknown_comune(i) for i in range(53)],
        [_unknown_comune_entry(i + 2, i) for i in range(PREVIEW_LIMIT)],
        {"righe_scartate_comune_non_risolto": 53, "righe_con_anomalie": 53},
        id="unknown-comune-capped",
    ),
    pytest.param(
        [_not_found(i) for i in range(52)],
        [_not_found_entry(i + 2, i) for i in range(PREVIEW_LIMIT)],
        {"righe_senza_match_particella": 52, "righe_univoche": 52, "righe_con_anomalie": 52},
        id="particella-not-found-capped",
    ),
    pytest.param(
        _conflict_rows(54),
        [
            _conflict_entry(i + 3, ["8", "10", "26"][i % 3], ["8", "10", "26"][(i + 1) % 3])
            for i in range(PREVIEW_LIMIT)
        ],
        {
            "righe_duplicate_collassate": 53,
            "righe_duplicate_conflitto": 53,
            "righe_univoche": 1,
            "righe_senza_match_particella": 1,
            "righe_con_anomalie": 54,
            "distretti_rilevati": ["10", "26", "8"],
        },
        id="duplicate-conflict-capped-and-not-found-dropped",
    ),
    pytest.param(
        [_missing(i) for i in range(48)] + [_unknown_comune(i) for i in range(3)],
        [_missing_entry(i + 2, i) for i in range(48)]
        + [_unknown_comune_entry(50, 0), _unknown_comune_entry(51, 1)],
        {
            "righe_scartate_campi_mancanti": 48,
            "righe_scartate_comune_non_risolto": 3,
            "righe_con_anomalie": 51,
        },
        id="mixed-types-share-one-cap",
    ),
    pytest.param(
        [_not_found(0), {"N_DISTRETTO": "26"}, {"N_DISTRETTO": "26"}]
        + [_missing(i) for i in range(48)]
        + [{"N_DISTRETTO": "27"}, _unknown_comune(0)],
        [_missing_entry(i + 5, i) for i in range(48)]
        + [_conflict_entry(53, "26", "27"), _unknown_comune_entry(54, 0)],
        {
            "righe_duplicate_collassate": 2,
            "righe_duplicate_conflitto": 1,
            "righe_scartate_campi_mancanti": 48,
            "righe_scartate_comune_non_risolto": 1,
            "righe_senza_match_particella": 2,
            "righe_univoche": 2,
            "righe_con_anomalie": 52,
        },
        id="row-anomalies-precede-not-found-and-fill-cap",
    ),
    pytest.param(
        [_not_found(i) for i in range(3)] + [_missing(0)],
        [_missing_entry(5, 0)] + [_not_found_entry(i + 2, i) for i in range(3)],
        {"righe_senza_match_particella": 3, "righe_con_anomalie": 4},
        id="under-cap-keeps-every-anomaly",
    ),
]


@pytest.mark.parametrize(("rows", "expected_preview", "expected_counters"), CASES)
def test_preview_anomalies_keep_first_fifty_in_encounter_order(
    db: Session,
    rows: list[dict[str, Any]],
    expected_preview: list[dict[str, Any]],
    expected_counters: dict[str, Any],
) -> None:
    batch = import_distretti_excel(
        db=db, file_bytes=_excel(rows), filename="distretti.xlsx", created_by=None
    )

    report = batch.report_json
    assert report["preview_anomalie"] == expected_preview
    assert len(report["preview_anomalie"]) <= PREVIEW_LIMIT
    for name, value in expected_counters.items():
        assert report[name] == value, name
    assert batch.righe_anomalie == report["righe_con_anomalie"]
    assert batch.status == "completed"
    assert report["righe_totali"] == len(rows)
