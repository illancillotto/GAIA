"""Characterization of ``_sync_meter_reading_anomalies`` on a synthetic SQLite DB."""

import uuid
from collections.abc import Generator
from typing import Any

import pytest
from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.models.catasto_phase1 import CatAnomalia, CatDistretto, CatMeterReadingImport
from app.modules.catasto.services import meter_reading_import_service as service

MR01 = "MR-01-cont_tesser_cf_mancante"
MR02 = "MR-02-cont_no_tes_cf_mancante"
CLOSE_NOTE = "Chiusura automatica dopo reimport letture contatori."
DISTRETTO_ID = uuid.UUID("00000000-0000-0000-0000-000000000008")
OTHER_DISTRETTO_ID = "00000000-0000-0000-0000-000000000011"
IMPORT_ID = uuid.UUID("00000000-0000-0000-0000-0000000000aa")


@pytest.fixture()
def db() -> Generator[tuple[Session, list[str]], None, None]:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    tables = [
        CatDistretto.__table__,
        CatMeterReadingImport.__table__,
        CatAnomalia.__table__,
    ]
    CatDistretto.metadata.create_all(bind=engine, tables=tables)
    statements: list[str] = []

    @event.listens_for(engine, "before_cursor_execute")
    def _record(conn: Any, cursor: Any, statement: str, *args: Any) -> None:
        statements.append(statement.split()[0])

    session = sessionmaker(bind=engine, autoflush=False)()
    try:
        yield session, statements
    finally:
        session.close()
        engine.dispose()


def _anomalia(
    tipo: str, dati_json: object, *, anno: int = 2025, status: str = "aperta"
) -> CatAnomalia:
    return CatAnomalia(
        anno_campagna=anno, tipo=tipo, severita="warning", dati_json=dati_json, status=status
    )


def _item(row_number: int, **payload: object) -> service.PreparedMeterReadingItem:
    base = {"record_kind": "meter_reading", "operational_state": "active"}
    return service.PreparedMeterReadingItem(
        row_number=row_number,
        payload={**base, **payload},
        validation_status="ok",
        validation_messages=[],
        subject_display_name=None,
    )


def _state(session: Session) -> list[tuple[Any, ...]]:
    rows = session.execute(select(CatAnomalia)).scalars().all()
    return sorted(
        [
            (
                row.tipo,
                row.anno_campagna,
                row.status,
                row.note_operatore,
                row.descrizione,
                row.severita,
                repr(row.dati_json),
            )
            for row in rows
        ],
        key=repr,
    )


def _seed(session: Session, distretto: CatDistretto | None, anomalie: list[CatAnomalia]) -> None:
    if distretto is not None:
        session.add(distretto)
    session.add(CatMeterReadingImport(id=IMPORT_ID, anno=2025, filename_originale="l.xlsx"))
    session.add_all(anomalie)
    session.commit()


def _run(
    session: Session, statements: list[str], distretto: CatDistretto | None, items: list
) -> list[str]:
    prepared = service.PreparedMeterReadingsImport(
        filename="letture.xlsx",
        anno=2025,
        distretto=distretto,
        is_generic_project=False,
        items=items,
    )
    import_record = session.get(CatMeterReadingImport, IMPORT_ID)
    statements.clear()
    service._sync_meter_reading_anomalies(session, prepared=prepared, import_record=import_record)
    session.commit()
    return list(statements)


def _new_dati(row_number: int, punto: object, normalized: str, distretto: bool) -> str:
    return repr(
        {
            "import_id": str(IMPORT_ID),
            "filename": "letture.xlsx",
            "row_number": row_number,
            "punto_consegna": punto,
            "matricola": "M" + str(row_number),
            "tipologia_idrante": None,
            "record_type": None,
            "normalized_record_type": normalized,
            "operational_state": "active",
            "codice_fiscale": None,
            "distretto_id": str(DISTRETTO_ID) if distretto else None,
            "distretto_numero": "8" if distretto else None,
            "distretto_nome": "Pauli Bingias" if distretto else None,
        }
    )


def test_sync_with_distretto_creates_keeps_and_closes_by_key(
    db: tuple[Session, list[str]],
) -> None:
    session, statements = db
    distretto = CatDistretto(id=DISTRETTO_ID, num_distretto="8", nome_distretto="Pauli Bingias")
    kept = {"distretto_id": str(DISTRETTO_ID), "punto_consegna": " pc1 ", "row_number": 1}
    stale = {"distretto_id": str(DISTRETTO_ID), "punto_consegna": "PC9", "row_number": "9"}
    other = {"distretto_id": OTHER_DISTRETTO_ID, "punto_consegna": "PC2", "row_number": 2}
    _seed(
        session,
        distretto,
        [
            _anomalia(MR01, kept),
            _anomalia(MR01, stale),
            _anomalia(MR01, other),
            _anomalia(MR02, "not-a-dict"),
            _anomalia(MR01, {"distretto_id": str(DISTRETTO_ID)}, anno=2024),
            _anomalia(MR01, {"distretto_id": str(DISTRETTO_ID)}, status="chiusa"),
            _anomalia("ALTRO", {"distretto_id": str(DISTRETTO_ID)}),
        ],
    )
    executed = _run(
        session,
        statements,
        distretto,
        [
            _item(1, punto_consegna="PC1", normalized_record_type="CONT_TESSER", matricola="M1"),
            _item(2, punto_consegna="pc2", normalized_record_type="CONT_TESSER", matricola="M2"),
            _item(3, punto_consegna=None, normalized_record_type="CONT_NO_TES", matricola="M3"),
            _item(4, normalized_record_type="CONT_TESSER", codice_fiscale_normalizzato="X"),
            _item(5, normalized_record_type="ALTRO"),
        ],
    )

    assert _state(session) == sorted(
        [
            (MR01, 2025, "aperta", None, None, "warning", repr(kept)),
            (MR01, 2025, "chiusa", CLOSE_NOTE, None, "warning", repr(stale)),
            (MR01, 2025, "aperta", None, None, "warning", repr(other)),
            (MR02, 2025, "aperta", None, None, "warning", repr("not-a-dict")),
            (
                MR01,
                2024,
                "aperta",
                None,
                None,
                "warning",
                repr({"distretto_id": str(DISTRETTO_ID)}),
            ),
            (
                MR01,
                2025,
                "chiusa",
                None,
                None,
                "warning",
                repr({"distretto_id": str(DISTRETTO_ID)}),
            ),
            (
                "ALTRO",
                2025,
                "aperta",
                None,
                None,
                "warning",
                repr({"distretto_id": str(DISTRETTO_ID)}),
            ),
            (
                MR01,
                2025,
                "aperta",
                None,
                "Contatore tessera senza codice fiscale utenza",
                "warning",
                _new_dati(2, "pc2", "CONT_TESSER", True),
            ),
            (
                MR02,
                2025,
                "aperta",
                None,
                "Contatore non tessera senza codice fiscale utenza",
                "warning",
                _new_dati(3, None, "CONT_NO_TES", True),
            ),
        ],
        key=repr,
    )
    assert executed == ["SELECT", "SELECT", "UPDATE", "INSERT"]


def test_sync_without_distretto_matches_blank_and_non_dict_payloads(
    db: tuple[Session, list[str]],
) -> None:
    session, statements = db
    blank = {"distretto_id": "", "punto_consegna": "PC1", "row_number": 1}
    _seed(
        session,
        None,
        [
            _anomalia(MR01, blank),
            _anomalia(MR02, None),
            _anomalia(MR01, {"distretto_id": str(DISTRETTO_ID), "row_number": 7}),
        ],
    )
    executed = _run(
        session,
        statements,
        None,
        [
            _item(1, punto_consegna="pc1", normalized_record_type="CONT_TESSER", matricola="M1"),
            _item(6, punto_consegna="PC6", normalized_record_type="CONT_TESSER", matricola="M6"),
        ],
    )

    assert _state(session) == sorted(
        [
            (MR01, 2025, "aperta", None, None, "warning", repr(blank)),
            (MR02, 2025, "chiusa", CLOSE_NOTE, None, "warning", repr(None)),
            (
                MR01,
                2025,
                "aperta",
                None,
                None,
                "warning",
                repr({"distretto_id": str(DISTRETTO_ID), "row_number": 7}),
            ),
            (
                MR01,
                2025,
                "aperta",
                None,
                "Contatore tessera senza codice fiscale utenza",
                "warning",
                _new_dati(6, "PC6", "CONT_TESSER", False),
            ),
        ],
        key=repr,
    )
    assert executed == ["SELECT", "UPDATE", "INSERT"]


@pytest.mark.parametrize(
    ("payload", "expected"),
    [
        ({"record_kind": "reading_note", "normalized_record_type": "CONT_TESSER"}, None),
        ({"operational_state": "inactive", "normalized_record_type": "CONT_TESSER"}, None),
        ({"operational_state": "dismissed_point", "normalized_record_type": "CONT_NO_TES"}, None),
        ({"codice_fiscale_normalizzato": "X", "normalized_record_type": "CONT_TESSER"}, None),
        ({"normalized_record_type": "CONT_TESSER"}, MR01),
        ({"normalized_record_type": "CONT_NO_TES"}, MR02),
        ({"normalized_record_type": "ALTRO"}, None),
    ],
)
def test_desired_anomaly_type_table(payload: dict[str, object], expected: str | None) -> None:
    assert service._desired_anomaly_type(_item(1, **payload)) == expected


class _Scalars:
    def __init__(self, rows: list[object]) -> None:
        self.rows = rows

    def scalars(self) -> "_Scalars":
        return self

    def all(self) -> list[object]:
        return self.rows


class _RecordingSession:
    def __init__(self, existing: list[CatAnomalia]) -> None:
        self.existing = existing
        self.added: list[object] = []

    def execute(self, statement: object) -> _Scalars:
        return _Scalars(self.existing)

    def add(self, value: object) -> None:
        self.added.append(value)


def test_sync_duplicate_keys_and_closure_order() -> None:
    def existing(row_number: int, tipo: str = MR01) -> CatAnomalia:
        dati = {"distretto_id": None, "punto_consegna": f"PC{row_number}", "row_number": row_number}
        return _anomalia(tipo, dati)

    first, stale_a, kept, stale_b = existing(1), existing(2), existing(3), existing(4, MR02)
    session = _RecordingSession([first, stale_a, kept, stale_b])
    prepared = service.PreparedMeterReadingsImport(
        filename="letture.xlsx",
        anno=2025,
        distretto=None,
        is_generic_project=False,
        items=[
            _item(3, punto_consegna="pc3", normalized_record_type="CONT_TESSER"),
            _item(1, punto_consegna="PC1", normalized_record_type="CONT_TESSER"),
            _item(1, punto_consegna="PC1", normalized_record_type="CONT_TESSER"),
            _item(5, punto_consegna="PC5", normalized_record_type="CONT_TESSER"),
            _item(5, punto_consegna="PC5", normalized_record_type="CONT_TESSER"),
            _item(4, punto_consegna="PC4", normalized_record_type="CONT_TESSER"),
        ],
    )

    service._sync_meter_reading_anomalies(
        session, prepared=prepared, import_record=CatMeterReadingImport(id=IMPORT_ID)
    )

    created = session.added[:3]
    assert [(row.tipo, row.status, row.dati_json["row_number"]) for row in created] == [
        (MR01, "aperta", 5),
        (MR01, "aperta", 5),
        (MR01, "aperta", 4),
    ]
    assert session.added[3:] == [stale_a, stale_b]
    assert [(row.status, row.note_operatore) for row in (stale_a, stale_b)] == [
        ("chiusa", CLOSE_NOTE),
        ("chiusa", CLOSE_NOTE),
    ]
    assert [(row.status, row.note_operatore) for row in (first, kept)] == [
        ("aperta", None),
        ("aperta", None),
    ]
