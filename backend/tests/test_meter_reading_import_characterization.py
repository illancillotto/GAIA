"""Characterization of ``import_meter_readings`` on a synthetic SQLite DB and workbook."""

import hashlib
import uuid
from collections.abc import Generator
from decimal import Decimal
from io import BytesIO
from typing import Any

import pytest
from openpyxl import Workbook
from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.models.catasto_phase1 import CatDistretto, CatMeterReading, CatMeterReadingImport
from app.modules.catasto.services import meter_reading_import_service as service
from app.modules.utenze.models import AnagraficaPerson, AnagraficaSubject

DISTRETTO_ID = uuid.UUID("00000000-0000-0000-0000-000000000008")
SUBJECT_ID = uuid.UUID("00000000-0000-0000-0000-0000000000c1")
CF = "RSSMRA80A01H501U"
HEADERS = [
    "PUNTO DI CONSEGNA",
    "TIPO",
    "MATRICOLA",
    "LETTURA INIZIALE",
    "LETTURA FINALE",
    "CODICE FISCALE",
]
ROWS = [
    ["C1", "CONT_TESSER", "M1", 100, 150, CF],
    ["C2", "CONT_TESSER", "M2", 10, 30, None],
    [None, "CONT_TESSER", "M3", 1, 2, CF],
    ["C1", "CONT_TESSER", "M1", 5, 6, CF],
    ["D1", "DIRAMATORE", None, None, None, None],
    ["D1", "DIRAMATORE", None, None, None, None],
]
REPORT = [
    (3, "warning", ["CF_MANCANTE_CONT_TESSER"]),
    (4, "error", ["PUNTO_CONSEGNA_MANCANTE"]),
    (5, "error", ["DUPLICATO_FILE"]),
    (6, "valid", ["ATTIVITA_OPERATORE"]),
    (7, "valid", ["ATTIVITA_OPERATORE"]),
]
GENERIC = "DISTRETTO_GENERICO"
GENERIC_REPORT = [
    (2, "valid", [GENERIC]),
    (3, "warning", [GENERIC, "CF_MANCANTE_CONT_TESSER"]),
    (4, "error", ["PUNTO_CONSEGNA_MANCANTE", GENERIC]),
    (5, "error", [GENERIC, "DUPLICATO_FILE"]),
    (6, "valid", [GENERIC, "ATTIVITA_OPERATORE"]),
    (7, "valid", [GENERIC, "ATTIVITA_OPERATORE"]),
]
D08 = "D08 Pauli 2025.xlsx"
PROJECT = "PROGETTO irriguo 2025.xlsx"


@pytest.fixture()
def db() -> Generator[tuple[Session, list[str]], None, None]:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(bind=engine)
    statements: list[str] = []

    @event.listens_for(engine, "before_cursor_execute")
    def _record(conn: Any, cursor: Any, statement: str, *args: Any) -> None:
        statements.append(" ".join(statement.split()[:3]))

    session = sessionmaker(bind=engine, autoflush=False)()
    session.add(CatDistretto(id=DISTRETTO_ID, num_distretto="8", nome_distretto="Pauli Bingias"))
    session.add(
        AnagraficaSubject(
            id=SUBJECT_ID, subject_type="person", status="active", source_name_raw="Rossi Mario"
        )
    )
    session.add(
        AnagraficaPerson(subject_id=SUBJECT_ID, cognome="Rossi", nome="Mario", codice_fiscale=CF)
    )
    session.commit()
    event.listen(session, "after_commit", lambda _session: statements.append("COMMIT"))
    try:
        yield session, statements
    finally:
        session.close()
        engine.dispose()


def _workbook(rows: list[list[object]]) -> bytes:
    workbook = Workbook()
    sheet = workbook.active
    sheet.append(HEADERS)
    for row in rows:
        sheet.append(row)
    output = BytesIO()
    workbook.save(output)
    return output.getvalue()


def _seeded(
    distretto_id: uuid.UUID | None, point: str, serial: str | None, **extra: Any
) -> CatMeterReading:
    return CatMeterReading(
        anno=2025, distretto_id=distretto_id, punto_consegna=point, matricola=serial, **extra
    )


def _readings(session: Session) -> list[tuple[Any, ...]]:
    statement = select(CatMeterReading).order_by(CatMeterReading.punto_consegna)
    return [
        (
            r.punto_consegna,
            r.matricola,
            r.distretto_id,
            r.row_number,
            r.record_kind,
            r.lettura_finale,
            r.consumo_mc,
            r.subject_id,
            r.note,
            r.validation_status,
            r.import_id is not None,
        )
        for r in session.execute(statement).scalars()
    ]


def _imported(distretto_id: uuid.UUID | None, c2_note: str | None = None) -> list[tuple[Any, ...]]:
    c1 = ("C1", "M1", distretto_id, 2, "meter_reading", Decimal("150"), Decimal("50"), SUBJECT_ID)
    c2 = ("C2", "M2", distretto_id, 3, "meter_reading", Decimal("30"), Decimal("20"), None)
    d1 = ("D1", None, distretto_id, 7, "operator_activity", None, None, None)
    return [
        (*c1, None, "valid", True),
        (*c2, c2_note, "warning", True),
        (*d1, None, "valid", True),
    ]


def _untouched(
    distretto_id: uuid.UUID | None, point: str, serial: str, row: int | None = None
) -> tuple[Any, ...]:
    return (point, serial, distretto_id, row, None, None, None, None, None, "valid", False)


CASES = [
    pytest.param("upsert", D08, [], DISTRETTO_ID, REPORT, _imported(DISTRETTO_ID), id="upsert-new"),
    pytest.param(
        "upsert",
        D08,
        [
            _seeded(DISTRETTO_ID, "C1", None),
            _seeded(DISTRETTO_ID, "C2", "M2", manual_corrections={"note": "manuale"}),
            _seeded(DISTRETTO_ID, "Z9", "Z", row_number=1),
        ],
        DISTRETTO_ID,
        REPORT,
        [*_imported(DISTRETTO_ID, c2_note="manuale"), _untouched(DISTRETTO_ID, "Z9", "Z", 1)],
        id="upsert-legacy-match-and-manual-corrections",
    ),
    pytest.param(
        "replace",
        D08,
        [
            _seeded(DISTRETTO_ID, "C1", "M1"),
            _seeded(DISTRETTO_ID, "Z9", "Z"),
            _seeded(None, "Z8", "Y"),
        ],
        DISTRETTO_ID,
        REPORT,
        [*_imported(DISTRETTO_ID), _untouched(None, "Z8", "Y")],
        id="replace-distretto-scope",
    ),
    pytest.param(
        "import",
        D08,
        [_seeded(None, "Z8", "Y")],
        DISTRETTO_ID,
        REPORT,
        [*_imported(DISTRETTO_ID), _untouched(None, "Z8", "Y")],
        id="import-empty-scope",
    ),
    pytest.param(
        "replace",
        PROJECT,
        [_seeded(None, "Z8", "Y"), _seeded(DISTRETTO_ID, "Z9", "Z")],
        None,
        GENERIC_REPORT,
        [*_imported(None), _untouched(DISTRETTO_ID, "Z9", "Z")],
        id="replace-generic-project-scope",
    ),
]


@pytest.mark.parametrize(("mode", "filename", "seed", "distretto_id", "report", "readings"), CASES)
def test_import_meter_readings_writes_rows_counters_and_report(
    db: tuple[Session, list[str]],
    mode: service.ImportMode,
    filename: str,
    seed: list[CatMeterReading],
    distretto_id: uuid.UUID | None,
    report: list[tuple[int, str, list[str]]],
    readings: list[tuple[Any, ...]],
) -> None:
    session, statements = db
    session.add_all(seed)
    session.commit()
    statements.clear()
    file_bytes = _workbook(ROWS)

    record, prepared = service.import_meter_readings(
        session, file_bytes=file_bytes, filename=filename, uploaded_by=7, mode=mode, anno=2025
    )

    assert (prepared.anno, prepared.is_generic_project) == (2025, distretto_id is None)
    assert record.distretto_id == distretto_id
    header = (record.anno, record.filename_originale, record.stato, record.uploaded_by)
    assert header == (2025, filename, "completed", 7)
    assert record.file_hash == hashlib.sha256(file_bytes).hexdigest()
    assert record.processed_at is not None
    counters = (
        record.totale_righe,
        record.righe_importate,
        record.righe_con_warning,
        record.righe_scartate,
    )
    assert counters == (6, 4, 1, 2)
    entries = [
        (entry["row_number"], entry["validation_status"], [m["code"] for m in entry["messages"]])
        for entry in record.error_report
    ]
    assert entries == report
    assert _readings(session) == readings
    assert statements.count("COMMIT") == 1
    assert statements.count("DELETE FROM catasto_meter_readings") == (1 if mode == "replace" else 0)
    count_queries = [s for s in statements if s.startswith("SELECT count(*)")]
    assert len(count_queries) == (1 if mode == "import" else 0)


@pytest.mark.parametrize(
    ("filename", "seed_distretto"),
    [
        pytest.param(D08, DISTRETTO_ID, id="distretto"),
        pytest.param(PROJECT, None, id="generic-project"),
    ],
)
def test_import_meter_readings_import_mode_rejects_existing_scope_without_writes(
    db: tuple[Session, list[str]], filename: str, seed_distretto: uuid.UUID | None
) -> None:
    session, _statements = db
    session.add(_seeded(seed_distretto, "Z9", "Z"))
    session.commit()

    message = r"^Esistono già letture per distretto e anno selezionati\.$"
    with pytest.raises(ValueError, match=message):
        service.import_meter_readings(
            session,
            file_bytes=_workbook(ROWS),
            filename=filename,
            uploaded_by=None,
            mode="import",
            anno=2025,
        )

    session.rollback()
    assert session.execute(select(CatMeterReadingImport)).scalars().all() == []
    assert [reading[0] for reading in _readings(session)] == ["Z9"]
