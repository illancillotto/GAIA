"""Characterization of ``preview_capacitas_excel`` on synthetic openpyxl workbooks.

Each case builds a real ``.xlsx`` in memory, optionally seeds an active completed
Capacitas batch in an in-memory SQLite database and checks the full preview: summary
counters, item order and fields, changed fields, warnings and batch references.
"""

from __future__ import annotations

import hashlib
import uuid
from collections.abc import Iterator
from datetime import UTC, datetime
from decimal import Decimal
from io import BytesIO
from typing import Any

import pytest
from openpyxl import Workbook
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.models.catasto_phase1 import CatImportBatch, CatUtenzaIrrigua
from app.modules.catasto.services.import_capacitas import preview_capacitas_excel

HEADERS = [
    "ANNO",
    "COM",
    "CCO",
    "DISTRETTO",
    "FOGLIO",
    "PARTIC",
    "SUB",
    "SUP.CATA.",
    "SUP.IRRIGABILE",
    "Ind. Spese Fisse",
    "Imponibile s.f.",
    "ALIQUOTA 0648",
    "IMPORTO 0648",
    "ALIQUOTA 0985",
    "IMPORTO 0985",
    "DENOMINAZIONE",
    "CODICE FISCALE",
]

DUPLICATE_WARNING = "Il file selezionato coincide con un batch Capacitas già completato."
PARTIAL_WARNING = (
    "Il file contiene meno righe dello snapshot attivo: verifica che non sia un export parziale."
)

BASE_ROW: dict[str, Any] = {
    "ANNO": 2026,
    "COM": 165,
    "CCO": "A",
    "DISTRETTO": 10,
    "FOGLIO": 5,
    "PARTIC": 120,
    "SUB": None,
    "SUP.CATA.": 1000,
    "SUP.IRRIGABILE": 900,
    "Ind. Spese Fisse": 1.5,
    "Imponibile s.f.": 1500,
    "ALIQUOTA 0648": 0.1,
    "IMPORTO 0648": 150,
    "ALIQUOTA 0985": 0.2,
    "IMPORTO 0985": 300,
    "DENOMINAZIONE": "Mario Rossi",
    "CODICE FISCALE": "RSSMRA80A01H501U",
}

BASE_UTENZA: dict[str, Any] = {
    "cco": "A",
    "cod_comune_capacitas": 165,
    "num_distretto": 10,
    "foglio": "5",
    "particella": "120",
    "subalterno": None,
    "sup_catastale_mq": Decimal("1000"),
    "sup_irrigabile_mq": Decimal("900"),
    "ind_spese_fisse": Decimal("1.5"),
    "imponibile_sf": Decimal("1500"),
    "aliquota_0648": Decimal("0.1"),
    "importo_0648": Decimal("150"),
    "aliquota_0985": Decimal("0.2"),
    "importo_0985": Decimal("300"),
    "denominazione": "Mario Rossi",
    "codice_fiscale": "RSSMRA80A01H501U",
}

KEY_A = "A|165|5|120||RSSMRA80A01H501U|Mario Rossi"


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


def _row(**overrides: Any) -> dict[str, Any]:
    return {**BASE_ROW, **overrides}


def _utenza(**overrides: Any) -> dict[str, Any]:
    return {**BASE_UTENZA, **overrides}


def _workbook(
    rows: list[dict[str, Any]], headers: list[str] = HEADERS, sheet: str = "Ruoli 2026"
) -> bytes:
    workbook = Workbook()
    worksheet = workbook.active
    worksheet.title = sheet
    worksheet.append(headers)
    for row in rows:
        worksheet.append([row.get(header) for header in headers])
    buffer = BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()


def _seed_active(db: Session, utenze: list[dict[str, Any]], anno: int = 2026) -> uuid.UUID:
    batch = CatImportBatch(
        filename="active.xlsx",
        tipo="capacitas_ruolo",
        status="completed",
        anno_campagna=anno,
        hash_file="active-hash",
        completed_at=datetime(2026, 1, 1, tzinfo=UTC),
    )
    db.add(batch)
    db.flush()
    for values in utenze:
        db.add(CatUtenzaIrrigua(import_batch_id=batch.id, anno_campagna=anno, **values))
    db.commit()
    return batch.id


def _items(preview: Any) -> list[tuple[Any, ...]]:
    return [
        (
            item.change_type,
            item.key,
            item.cco,
            item.cod_comune_capacitas,
            item.foglio,
            item.particella,
            item.subalterno,
            item.codice_fiscale,
            item.denominazione,
            item.changed_fields,
        )
        for item in preview.preview_items
    ]


def _summary(preview: Any) -> tuple[int, int, int, int]:
    summary = preview.summary
    return summary.nuove, summary.modificate, summary.invariate, summary.rimosse


NEW_A = ("new", KEY_A, "A", 165, "5", "120", None, "RSSMRA80A01H501U", "Mario Rossi", [])


@pytest.mark.parametrize(
    ("rows", "utenze", "expected_summary", "expected_items", "expected_warnings"),
    [
        pytest.param([_row()], None, (1, 0, 0, 0), [NEW_A], [], id="no-active-batch-new-row"),
        pytest.param([_row()], [_utenza()], (0, 0, 1, 0), [], [], id="unchanged-row"),
        pytest.param(
            [_row(DISTRETTO="08")],
            [_utenza(num_distretto=8)],
            (0, 0, 1, 0),
            [],
            [],
            id="distretto-08-equals-active-8",
        ),
        pytest.param(
            [_row(DISTRETTO="8")],
            [_utenza(num_distretto=9)],
            (0, 1, 0, 0),
            [
                (
                    "changed",
                    KEY_A,
                    "A",
                    165,
                    "5",
                    "120",
                    None,
                    "RSSMRA80A01H501U",
                    "Mario Rossi",
                    ["num_distretto"],
                )
            ],
            [],
            id="distretto-changed",
        ),
        pytest.param(
            [_row(**{"IMPORTO 0985": 301, "SUP.CATA.": None, "ALIQUOTA 0648": "0.10"})],
            [_utenza()],
            (0, 1, 0, 0),
            [
                (
                    "changed",
                    KEY_A,
                    "A",
                    165,
                    "5",
                    "120",
                    None,
                    "RSSMRA80A01H501U",
                    "Mario Rossi",
                    ["importo_0985", "sup_catastale_mq"],
                )
            ],
            [],
            id="changed-fields-sorted-and-decimal-normalized",
        ),
        pytest.param(
            [_row(CCO="B")],
            [_utenza()],
            (1, 0, 0, 1),
            [
                (
                    "new",
                    "B|165|5|120||RSSMRA80A01H501U|Mario Rossi",
                    "B",
                    165,
                    "5",
                    "120",
                    None,
                    "RSSMRA80A01H501U",
                    "Mario Rossi",
                    [],
                ),
                (
                    "removed",
                    KEY_A,
                    "A",
                    165,
                    "5",
                    "120",
                    None,
                    "RSSMRA80A01H501U",
                    "Mario Rossi",
                    [],
                ),
            ],
            [PARTIAL_WARNING],
            id="new-then-removed-with-partial-warning",
        ),
        pytest.param(
            [_row(CCO="N1"), _row(**{"IMPORTO 0648": 151}), _row(CCO="N2")],
            [_utenza(), _utenza(cco="R1", subalterno="S")],
            (2, 1, 0, 1),
            [
                (
                    "new",
                    "N1|165|5|120||RSSMRA80A01H501U|Mario Rossi",
                    "N1",
                    165,
                    "5",
                    "120",
                    None,
                    "RSSMRA80A01H501U",
                    "Mario Rossi",
                    [],
                ),
                (
                    "changed",
                    KEY_A,
                    "A",
                    165,
                    "5",
                    "120",
                    None,
                    "RSSMRA80A01H501U",
                    "Mario Rossi",
                    ["importo_0648"],
                ),
                (
                    "new",
                    "N2|165|5|120||RSSMRA80A01H501U|Mario Rossi",
                    "N2",
                    165,
                    "5",
                    "120",
                    None,
                    "RSSMRA80A01H501U",
                    "Mario Rossi",
                    [],
                ),
                (
                    "removed",
                    "R1|165|5|120|S|RSSMRA80A01H501U|Mario Rossi",
                    "R1",
                    165,
                    "5",
                    "120",
                    "S",
                    "RSSMRA80A01H501U",
                    "Mario Rossi",
                    [],
                ),
            ],
            [PARTIAL_WARNING],
            id="interleaved-new-changed-in-file-order",
        ),
        pytest.param(
            [_row(**{"IMPORTO 0648": 999}), _row()],
            [_utenza()],
            (0, 0, 1, 0),
            [],
            [],
            id="duplicate-key-last-row-wins",
        ),
        pytest.param(
            [
                _row(
                    CCO=None,
                    COM=None,
                    FOGLIO=None,
                    PARTIC=None,
                    SUB="  ",
                    DENOMINAZIONE=None,
                    **{"CODICE FISCALE": "nan"},
                )
            ],
            None,
            (1, 0, 0, 0),
            [("new", "||||||", None, None, None, None, None, None, None, [])],
            [],
            id="empty-key-cells",
        ),
        pytest.param(
            [
                _row(
                    CCO=" C7 ",
                    COM="0165",
                    FOGLIO=" 12 ",
                    PARTIC="0045",
                    SUB="b",
                    DENOMINAZIONE=" Bianchi ",
                )
            ],
            None,
            (1, 0, 0, 0),
            [
                (
                    "new",
                    "C7|165|12|0045|b|RSSMRA80A01H501U|Bianchi",
                    "C7",
                    165,
                    "12",
                    "0045",
                    "b",
                    "RSSMRA80A01H501U",
                    "Bianchi",
                    [],
                )
            ],
            [],
            id="text-cells-trimmed",
        ),
        pytest.param(
            [_row(COM="abc")],
            [_utenza(cod_comune_capacitas=None)],
            (0, 0, 1, 0),
            [],
            [],
            id="non-numeric-comune-matches-null-active",
        ),
        pytest.param(
            [],
            [_utenza()],
            (0, 0, 0, 0),
            [],
            [],
            id="no-rows-no-anno-no-active-lookup",
        ),
    ],
)
def test_preview_capacitas_excel_cases(
    db: Session,
    rows: list[dict[str, Any]],
    utenze: list[dict[str, Any]] | None,
    expected_summary: tuple[int, int, int, int],
    expected_items: list[tuple[Any, ...]],
    expected_warnings: list[str],
) -> None:
    if utenze is not None:
        _seed_active(db, utenze)
    file_bytes = _workbook(rows)

    preview = preview_capacitas_excel(db, file_bytes, "capacitas.xlsx")

    assert preview.filename == "capacitas.xlsx"
    assert preview.file_hash == hashlib.sha256(file_bytes).hexdigest()
    assert preview.anno_campagna == (2026 if rows else None)
    assert preview.is_exact_duplicate is False
    assert preview.duplicate_batch is None
    # An empty sheet has no anno, so the active batch is not looked up at all.
    assert (preview.active_batch is not None) == (utenze is not None and bool(rows))
    assert _summary(preview) == expected_summary
    assert _items(preview) == expected_items
    assert preview.warnings == expected_warnings


def test_preview_capacitas_excel_alternative_headers_and_sheet_name(db: Session) -> None:
    headers = [
        header.replace("DENOMINAZIONE", "DENOMINAZ").replace("CODICE FISCALE", "CODFISC")
        for header in HEADERS
    ]
    file_bytes = _workbook(
        [_row(DENOMINAZ="Mario Rossi", CODFISC="RSSMRA80A01H501U")], headers, sheet="RUOLI anno"
    )
    _seed_active(db, [_utenza()])

    preview = preview_capacitas_excel(db, file_bytes, "alt.xlsx")

    assert _summary(preview) == (0, 0, 1, 0)
    assert preview.preview_items == []


def test_preview_capacitas_excel_duplicate_and_partial_warnings_together(db: Session) -> None:
    file_bytes = _workbook([_row()])
    active_id = _seed_active(db, [_utenza(), _utenza(cco="Z")])
    db.add(
        CatImportBatch(
            filename="dup.xlsx",
            tipo="capacitas_ruolo",
            status="completed",
            anno_campagna=2025,
            hash_file=hashlib.sha256(file_bytes).hexdigest(),
        )
    )
    db.commit()

    preview = preview_capacitas_excel(db, file_bytes, "dup.xlsx")

    assert preview.is_exact_duplicate is True
    assert preview.duplicate_batch is not None
    assert preview.duplicate_batch.filename == "dup.xlsx"
    assert preview.active_batch is not None
    assert preview.active_batch.id == active_id
    assert _summary(preview) == (0, 0, 1, 1)
    assert [item.change_type for item in preview.preview_items] == ["removed"]
    assert preview.warnings == [DUPLICATE_WARNING, PARTIAL_WARNING]


def test_preview_capacitas_excel_caps_items_at_fifty_across_all_change_types(db: Session) -> None:
    rows = [_row(CCO=f"N{index:02d}") for index in range(30)]
    rows += [_row(CCO=f"C{index:02d}", **{"IMPORTO 0648": 151}) for index in range(25)]
    _seed_active(db, [_utenza(cco=f"C{index:02d}") for index in range(25)] + [_utenza(cco="R0")])

    preview = preview_capacitas_excel(db, _workbook(rows), "cap.xlsx")

    assert _summary(preview) == (30, 25, 0, 1)
    assert len(preview.preview_items) == 50
    assert [item.change_type for item in preview.preview_items] == ["new"] * 30 + ["changed"] * 20
    assert preview.preview_items[-1].cco == "C19"
    assert preview.warnings == [PARTIAL_WARNING]


def test_preview_capacitas_excel_cap_reached_before_removed_rows(db: Session) -> None:
    rows = [_row(CCO=f"N{index:02d}") for index in range(50)]
    _seed_active(db, [_utenza(cco="R0")])

    preview = preview_capacitas_excel(db, _workbook(rows), "cap.xlsx")

    assert _summary(preview) == (50, 0, 0, 1)
    assert {item.change_type for item in preview.preview_items} == {"new"}
    assert len(preview.preview_items) == 50
