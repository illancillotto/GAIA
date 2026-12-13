"""Characterization of the Catasto dashboard routes (R518)."""

from collections.abc import Generator
from datetime import UTC, datetime
from types import SimpleNamespace

import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.models.catasto_phase1 import (
    CatAnomalia,
    CatDistretto,
    CatImportBatch,
    CatUtenzaIrrigua,
)
from app.modules.catasto.routes import dashboard as dashboard_module

EXPECTED_QUERY_TABLES = [
    "cat_import_batches",  # _latest_imported_anno
    "cat_import_batches",  # active_capacitas_batch_id
    "cat_import_batches",  # latest_import
    "cat_import_batches",  # latest_completed
    "cat_import_batches",  # import_counts
    "cat_particelle",  # particelle_row
    "cat_utenza_intestatari",  # utenze_row (correlated titolare EXISTS comes first)
    "ruolo_avvisi",  # importo_totale_0668
    "cat_anomalie",  # anomalie_row
    "cat_anomalie",  # tipo_rows
    "cat_particelle",  # particelle_by_distretto
    "cat_utenze_irrigue",  # utenze_by_distretto
    "cat_anomalie",  # anomalie_by_distretto
    "cat_distretti",  # distretti loop
    "cat_import_batches",  # latest_imported_anno in the response
]


@pytest.fixture
def db() -> Generator[Session, None, None]:
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    session = sessionmaker(bind=engine, autocommit=False, autoflush=False)()
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


def _first_from_table(statement: str) -> str:
    return statement.split("FROM ", 1)[1].split()[0]


def _seed(db: Session) -> None:
    batch = CatImportBatch(
        filename="capacitas.xlsx",
        tipo="capacitas_ruolo",
        anno_campagna=2025,
        status="completed",
        completed_at=datetime(2025, 3, 1, tzinfo=UTC),
    )
    db.add(batch)
    db.flush()
    db.add_all(
        [
            CatDistretto(num_distretto="07", nome_distretto="Senza utenze", attivo=True),
            CatDistretto(num_distretto="10", nome_distretto="Dieci", attivo=True),
            CatDistretto(num_distretto="29a", nome_distretto="Ventinove A", attivo=False),
            CatDistretto(num_distretto="FD", nome_distretto="Fuori distretto", attivo=True),
        ]
    )
    utenza_291 = CatUtenzaIrrigua(
        import_batch_id=batch.id,
        anno_campagna=2025,
        num_distretto=291,
        sup_irrigabile_mq=100,
        importo_0648=10,
        importo_0985=20,
    )
    utenza_10 = CatUtenzaIrrigua(
        import_batch_id=batch.id,
        anno_campagna=2025,
        num_distretto=10,
        sup_irrigabile_mq=50,
        importo_0648=1,
        importo_0985=2,
    )
    db.add_all([utenza_291, utenza_10])
    db.flush()
    db.add_all(
        [
            CatAnomalia(utenza_id=utenza_291.id, tipo="VAL-A", severita="error", status="aperta"),
            CatAnomalia(utenza_id=utenza_291.id, tipo="VAL-B", severita="warning", status="aperta"),
            CatAnomalia(utenza_id=utenza_10.id, tipo="VAL-A", severita="error", status="chiusa"),
        ]
    )
    db.commit()


def test_summary_distretti_resolve_special_and_non_numeric_codes(db: Session) -> None:
    _seed(db)
    statements: list[str] = []

    def record(conn, cursor, statement, parameters, context, executemany) -> None:
        statements.append(statement)

    event.listen(db.get_bind(), "before_cursor_execute", record)
    try:
        response = dashboard_module.get_dashboard_summary(anno=None, db=db, _=None)
    finally:
        event.remove(db.get_bind(), "before_cursor_execute", record)

    assert [_first_from_table(statement) for statement in statements] == EXPECTED_QUERY_TABLES
    assert response.anno == 2025
    assert response.imports.latest_imported_anno == 2025
    assert response.utenze.totale_utenze == 2
    assert response.utenze.importo_totale == 33.0
    assert response.anomalie.aperte == 2
    assert [
        (
            item.num_distretto,
            item.nome_distretto,
            item.attivo,
            item.totale_particelle,
            item.totale_utenze,
            item.totale_anomalie_aperte,
            item.anomalie_error,
            item.superficie_irrigabile_mq,
            item.importo_totale,
        )
        for item in response.distretti
    ] == [
        ("07", "Senza utenze", True, 0, 0, 0, 0, 0.0, 0.0),
        ("10", "Dieci", True, 0, 1, 0, 0, 50.0, 3.0),
        ("29a", "Ventinove A", False, 0, 1, 2, 1, 100.0, 30.0),
        ("FD", "Fuori distretto", True, 0, 0, 0, 0, 0.0, 0.0),
    ]


def test_capacitas_distretto_num_maps_special_codes() -> None:
    assert dashboard_module._capacitas_distretto_num(" 29b ") == 292
    assert dashboard_module._capacitas_distretto_num("08") == 8
    assert dashboard_module._capacitas_distretto_num("FD") is None


class _Result:
    def __init__(self, value: object) -> None:
        self._value = value

    def one(self) -> object:
        return self._value

    def first(self) -> object:
        return self._value


class _FakePostgresSession:
    bind = SimpleNamespace(dialect=SimpleNamespace(name="postgresql"))

    def __init__(self, *results: object) -> None:
        self._results = list(results)
        self.params: list[object] = []

    def execute(self, statement: object, params: object = None) -> _Result:
        self.params.append(params)
        return _Result(self._results.pop(0))


def _tables(particelle: bool = True, runs: bool = True) -> SimpleNamespace:
    return SimpleNamespace(particelle_exists=particelle, runs_exists=runs)


def test_ade_alignment_route_requires_postgresql() -> None:
    summary = dashboard_module.get_dashboard_ade_alignment(db=SimpleNamespace(bind=None), _=None)
    assert summary.checked is False
    assert summary.message == "Controllo allineamento AdE disponibile su PostgreSQL/PostGIS."

    sqlite_db = SimpleNamespace(bind=SimpleNamespace(dialect=SimpleNamespace(name="sqlite")))
    assert dashboard_module._get_ade_alignment_summary(sqlite_db).message == summary.message


@pytest.mark.parametrize("tables", [_tables(particelle=False), _tables(runs=False)])
def test_ade_alignment_without_staging_tables(tables: SimpleNamespace) -> None:
    summary = dashboard_module._get_ade_alignment_summary(_FakePostgresSession(tables))
    assert summary.checked is False
    assert summary.message == "Staging AdE non ancora inizializzato."


def test_ade_alignment_without_completed_run() -> None:
    summary = dashboard_module._get_ade_alignment_summary(_FakePostgresSession(_tables(), None))
    assert summary.checked is False
    assert summary.message == "Nessun download AdE completato."


def test_ade_alignment_reports_differences() -> None:
    fetched_at = datetime(2026, 1, 2, tzinfo=UTC)
    session = _FakePostgresSession(
        _tables(),
        SimpleNamespace(id="run-1", completed_at=datetime(2026, 1, 1, tzinfo=UTC)),
        SimpleNamespace(
            staged_particelle=5, latest_fetched_at=fetched_at, nuove_in_ade=0, geometrie_variate=2
        ),
    )
    summary = dashboard_module._get_ade_alignment_summary(session)
    assert session.params[2] == {"run_id": "run-1"}
    assert summary.model_dump() == {
        "checked": True,
        "has_disallineamenti": True,
        "staged_particelle": 5,
        "nuove_in_ade": 0,
        "geometrie_variate": 2,
        "mancanti_in_ade": 0,
        "latest_fetched_at": fetched_at,
        "message": "Sono presenti differenze tra staging AdE e particelle GAIA.",
    }


def test_ade_alignment_without_differences_falls_back_to_run_completion() -> None:
    completed_at = datetime(2026, 1, 1, tzinfo=UTC)
    session = _FakePostgresSession(
        _tables(),
        SimpleNamespace(id="run-2", completed_at=completed_at),
        SimpleNamespace(
            staged_particelle=None,
            latest_fetched_at=None,
            nuove_in_ade=None,
            geometrie_variate=None,
        ),
    )
    summary = dashboard_module._get_ade_alignment_summary(session)
    assert summary.has_disallineamenti is False
    assert summary.staged_particelle == 0
    assert summary.latest_fetched_at == completed_at
    assert summary.message == "Nessun disallineamento rilevato nell'ultimo download AdE."


def test_ade_alignment_counts_new_parcels_as_differences() -> None:
    session = _FakePostgresSession(
        _tables(),
        SimpleNamespace(id="run-3", completed_at=None),
        SimpleNamespace(
            staged_particelle=1, latest_fetched_at=None, nuove_in_ade=1, geometrie_variate=0
        ),
    )
    assert dashboard_module._get_ade_alignment_summary(session).has_disallineamenti is True
