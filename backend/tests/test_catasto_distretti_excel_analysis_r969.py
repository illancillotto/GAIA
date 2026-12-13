"""Characterization of ``analyze_distretti_excel_file`` on synthetic workbooks.

Each case seeds comuni and current particelle in an in-memory SQLite database, builds a
real ``.xlsx`` and checks the whole analysis: summary counters, item order and every item
field. The import cases pin the same distretto comparison used by ``import_distretti_excel``
(duplicate conflicts and unchanged particelle). ``num_distretto`` keeps the shape produced
by the lookup token: a stored "08" is not the file value "8".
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
from app.models.catasto_phase1 import CatComune, CatParticella
from app.modules.catasto.services.import_distretti_excel import (
    analyze_distretti_excel_file,
    import_distretti_excel,
)

INVALID = ("INVALID_ROW", "Campi obbligatori mancanti.")
NO_COMUNE = ("COMUNE_NOT_FOUND", "Comune non risolto.")
CONFLICT = (
    "DUPLICATE_CONFLICT",
    "Stessa particella logica presente piu volte nel file con distretti diversi.",
)
NOT_FOUND = ("NOT_FOUND", "Nessuna particella corrente trovata.")
ALIGNED = ("ALREADY_ALIGNED", "Particella già allineata al distretto.")
MATCHED = ("MATCHED", "Particella trovata; distretto diverso da aggiornare.")

COMUNI = {
    "ARBOREA": ("A357", 165),
    "CABRAS": ("B314", 30),
    "OLLASTRA": ("G043", 40),
}

# (label, comune, sezione, foglio, particella, num_distretto, nome_distretto, is_current)
PARTICELLE: list[tuple[str, str, str | None, str, str, str | None, str | None, bool]] = [
    ("p1", "ARBOREA", None, "5", "120", "26", "Sassu", True),
    ("p2", "ARBOREA", None, "5", "121", "26", "Sassu", True),
    ("p3", "ARBOREA", None, "5", "121", "26", "Sassu", True),
    ("p4", "ARBOREA", None, "5", "122", "26", "Sassu", True),
    ("p5", "ARBOREA", None, "5", "122", "27", "Sassu", True),
    ("p6", "ARBOREA", None, "5", "123", "26", "Altro", True),
    ("p7", "ARBOREA", None, "5", "124", "08", "Otto", True),
    ("p8", "ARBOREA", None, "5", "125", "26", "Sassu", False),
    ("p9", "CABRAS", "B", "7", "10", "26", None, True),
    ("p10", "CABRAS", "A", "7", "10", "26", "Sassu", True),
    ("p11", "OLLASTRA", None, "3", "1", "26", "Sassu", True),
]


@pytest.fixture
def db() -> Iterator[Session]:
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


def _seed(db: Session) -> dict[str, str]:
    comuni: dict[str, CatComune] = {}
    for nome, (catastale, capacitas) in COMUNI.items():
        comuni[nome] = CatComune(
            nome_comune=nome, codice_catastale=catastale, cod_comune_capacitas=capacitas
        )
        db.add(comuni[nome])
    db.flush()
    labels: dict[str, str] = {}
    for label, comune, sezione, foglio, particella, num, nome, current in PARTICELLE:
        record = CatParticella(
            comune_id=comuni[comune].id,
            cod_comune_capacitas=comuni[comune].cod_comune_capacitas,
            sezione_catastale=sezione,
            foglio=foglio,
            particella=particella,
            num_distretto=num,
            nome_distretto=nome,
            is_current=current,
        )
        db.add(record)
        db.flush()
        labels[str(record.id)] = label
    db.commit()
    return labels


def _row(**overrides: Any) -> dict[str, Any]:
    row: dict[str, Any] = {
        "ANNO": "2025",
        "N_DISTRETTO": "26",
        "DISTRETTO": "Sassu",
        "COMUNE": "ARBOREA",
        "SEZIONE": None,
        "FOGLIO": "5",
        "PARTIC": "120",
        "SUB": None,
    }
    row.update(overrides)
    return row


def _workbook(rows: list[dict[str, Any]]) -> bytes:
    buffer = BytesIO()
    with pd.ExcelWriter(buffer, engine="openpyxl") as writer:
        pd.DataFrame(rows).to_excel(writer, index=False)
    return buffer.getvalue()


def _items(items: list[Any], labels: dict[str, str]) -> list[dict[str, Any]]:
    return [
        {
            "row": item.row_number,
            "comune_input": item.comune_input,
            "sezione_input": item.sezione_input,
            "foglio": item.foglio_input,
            "particella": item.particella_input,
            "sub": item.sub_input,
            "comune_resolved": item.comune_resolved,
            "sezione_resolved": item.sezione_resolved,
            "num": item.num_distretto,
            "nome": item.nome_distretto,
            "outcome": (item.esito, item.message),
            "ids": [labels[value] for value in item.particella_ids],
            "current_nums": item.current_num_distretti,
            "current_names": item.current_nome_distretti,
        }
        for item in items
    ]


def _exp(row: int, outcome: tuple[str, str], **overrides: Any) -> dict[str, Any]:
    """Expected item: an ARBOREA row 5/120 of distretto 26 Sassu unless overridden."""
    expected: dict[str, Any] = {
        "row": row,
        "comune_input": "ARBOREA",
        "sezione_input": None,
        "foglio": "5",
        "particella": "120",
        "sub": None,
        "comune_resolved": "ARBOREA",
        "sezione_resolved": None,
        "num": "26",
        "nome": "Sassu",
        "outcome": outcome,
        "ids": [],
        "current_nums": [],
        "current_names": [],
    }
    expected.update(overrides)
    return expected


def _summary(*values: int) -> dict[str, int]:
    keys = [
        "righe_totali",
        "righe_univoche",
        "righe_duplicate_collassate",
        "righe_duplicate_conflitto",
        "righe_scartate_campi_mancanti",
        "righe_scartate_comune_non_risolto",
        "righe_senza_match_particella",
        "righe_match_univoco",
        "particelle_aggiornabili",
        "particelle_allineate",
    ]
    return dict(zip(keys, values, strict=True))


CASES: list[tuple[str, list[dict[str, Any]], dict[str, int], list[dict[str, Any]]]] = [
    (
        "missing_required_fields",
        [
            _row(COMUNE=None, SUB="2"),
            _row(FOGLIO=None, SEZIONE="a"),
            _row(PARTIC="  ", DISTRETTO=None),
            _row(N_DISTRETTO=None),
        ],
        _summary(4, 0, 0, 0, 4, 0, 0, 0, 0, 0),
        [
            _exp(2, INVALID, comune_input=None, sub="2", comune_resolved=None),
            _exp(
                3,
                INVALID,
                sezione_input="A",
                foglio=None,
                comune_resolved=None,
                sezione_resolved="A",
            ),
            _exp(4, INVALID, particella=None, comune_resolved=None, nome=None),
            _exp(5, INVALID, comune_resolved=None, num=None),
        ],
    ),
    (
        "unresolved_comune",
        [_row(COMUNE="Comune Inventato", SEZIONE="b", SUB="1"), _row(COMUNE="999")],
        _summary(2, 0, 0, 0, 0, 2, 0, 0, 0, 0),
        [
            _exp(
                2,
                NO_COMUNE,
                comune_input="Comune Inventato",
                sezione_input="B",
                sub="1",
                comune_resolved=None,
                sezione_resolved="B",
            ),
            _exp(3, NO_COMUNE, comune_input="999", comune_resolved=None),
        ],
    ),
    (
        "alias_sections",
        [
            _row(COMUNE="SOLANAS*CABRAS", FOGLIO="7", PARTIC="10"),
            _row(COMUNE="CABRAS", SEZIONE="b", FOGLIO="7", PARTIC="10", ANNO=None),
            _row(COMUNE="CABRAS", FOGLIO="7", PARTIC="10"),
            _row(COMUNE="OLLASTRA SIMAXIS", FOGLIO="3", PARTIC="1"),
        ],
        _summary(4, 3, 1, 0, 0, 0, 0, 3, 1, 2),
        [
            _exp(
                3,
                MATCHED,
                comune_input="CABRAS",
                sezione_input="B",
                foglio="7",
                particella="10",
                comune_resolved="CABRAS",
                sezione_resolved="B",
                ids=["p9"],
                current_nums=["26"],
                current_names=[None],
            ),
            _exp(
                4,
                ALIGNED,
                comune_input="CABRAS",
                sezione_input="A",
                foglio="7",
                particella="10",
                comune_resolved="CABRAS",
                sezione_resolved="A",
                ids=["p10"],
                current_nums=["26"],
                current_names=["Sassu"],
            ),
            _exp(
                5,
                ALIGNED,
                comune_input="OLLASTRA SIMAXIS",
                foglio="3",
                particella="1",
                comune_resolved="OLLASTRA",
                ids=["p11"],
                current_nums=["26"],
                current_names=["Sassu"],
            ),
        ],
    ),
    (
        "duplicates_and_conflicts",
        [
            _row(SUB="1"),
            _row(SUB="2", COMUNE="165"),
            _row(PARTIC="0120", N_DISTRETTO="27"),
            _row(COMUNE="A357", DISTRETTO=None, N_DISTRETTO="27"),
            _row(PARTIC="999"),
            _row(PARTIC="999", DISTRETTO="Sassu"),
        ],
        _summary(6, 2, 4, 2, 0, 0, 1, 1, 1, 0),
        [
            _exp(4, CONFLICT, num="27", current_nums=["26"], current_names=["Sassu"]),
            _exp(
                5,
                CONFLICT,
                comune_input="A357",
                num="27",
                nome=None,
                current_nums=["27"],
                current_names=["Sassu"],
            ),
            _exp(
                5,
                MATCHED,
                comune_input="A357",
                num="27",
                nome=None,
                ids=["p1"],
                current_nums=["26"],
                current_names=["Sassu"],
            ),
            _exp(7, NOT_FOUND, particella="999"),
        ],
    ),
    (
        "matching_outcomes",
        [
            _row(PARTIC="121", SUB="9"),
            _row(PARTIC="122"),
            _row(PARTIC="123"),
            _row(PARTIC="124", N_DISTRETTO="8", DISTRETTO="Otto"),
            _row(PARTIC="124", N_DISTRETTO="08", DISTRETTO="Otto", SEZIONE="Z"),
            _row(PARTIC="125"),
        ],
        _summary(6, 6, 0, 0, 0, 0, 2, 4, 4, 2),
        [
            _exp(
                2,
                ALIGNED,
                particella="121",
                ids=["p2", "p3"],
                current_nums=["26", "26"],
                current_names=["Sassu", "Sassu"],
            ),
            _exp(
                3,
                MATCHED,
                particella="122",
                ids=["p4", "p5"],
                current_nums=["26", "27"],
                current_names=["Sassu", "Sassu"],
            ),
            _exp(
                4,
                MATCHED,
                particella="123",
                ids=["p6"],
                current_nums=["26"],
                current_names=["Altro"],
            ),
            _exp(
                5,
                MATCHED,
                particella="124",
                num="8",
                nome="Otto",
                ids=["p7"],
                current_nums=["08"],
                current_names=["Otto"],
            ),
            _exp(
                6,
                NOT_FOUND,
                sezione_input="Z",
                particella="124",
                sezione_resolved="Z",
                num="8",
                nome="Otto",
            ),
            _exp(7, NOT_FOUND, particella="125"),
        ],
    ),
]


@pytest.mark.parametrize(
    ("rows", "expected_summary", "expected_items"),
    [case[1:] for case in CASES],
    ids=[case[0] for case in CASES],
)
def test_analyze_distretti_excel_file_cases(
    db: Session,
    rows: list[dict[str, Any]],
    expected_summary: dict[str, int],
    expected_items: list[dict[str, Any]],
) -> None:
    labels = _seed(db)

    summary, items = analyze_distretti_excel_file(db, _workbook(rows))

    assert summary == expected_summary
    assert _items(items, labels) == expected_items


def test_import_distretti_excel_compares_number_and_name(db: Session) -> None:
    labels = _seed(db)
    rows = [
        _row(),
        _row(DISTRETTO="Nuovo"),
        _row(PARTIC="121"),
        _row(PARTIC="123"),
        _row(PARTIC="122", N_DISTRETTO="27", SUB="1"),
        _row(PARTIC="122", N_DISTRETTO="27", SUB="2"),
    ]

    batch = import_distretti_excel(
        db=db, file_bytes=_workbook(rows), filename="distretti.xlsx", created_by=None
    )

    report = batch.report_json
    assert (
        report["righe_duplicate_collassate"],
        report["righe_duplicate_conflitto"],
        report["particelle_aggiornate"],
        report["particelle_invariate"],
    ) == (2, 1, 3, 3)
    assert report["preview_anomalie"] == [
        {
            "riga": 3,
            "tipo": "DIST-DUPLICATE-CONFLICT",
            "comune": "ARBOREA",
            "foglio": "5",
            "particella": "120",
            "distretto_prev": "26",
            "distretto_new": "26",
        }
    ]
    current = {
        labels[str(record.id)]: (record.num_distretto, record.nome_distretto)
        for record in db.query(CatParticella).all()
    }
    assert {label: current[label] for label in ("p1", "p2", "p3", "p4", "p5", "p6")} == {
        "p1": ("26", "Nuovo"),
        "p2": ("26", "Sassu"),
        "p3": ("26", "Sassu"),
        "p4": ("27", "Sassu"),
        "p5": ("27", "Sassu"),
        "p6": ("26", "Sassu"),
    }
