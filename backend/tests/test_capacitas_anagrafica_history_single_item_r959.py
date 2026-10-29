"""R959: characterization of `_import_single_item` on a synthetic in-memory SQLite database.

No network and no real Capacitas: the client is a local fake. The SQL emitted by the
ORM is traced per scenario so that query order, writes and commits stay pinned.
"""

from __future__ import annotations

import asyncio
import re
from collections.abc import Callable, Iterator
from dataclasses import dataclass, field
from datetime import datetime
from uuid import UUID

import pytest
from sqlalchemy import create_engine, event, select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.modules.elaborazioni.capacitas.models import (
    CapacitasAnagraficaDetail,
    CapacitasAnagraficaHistoryImportItem,
    CapacitasSearchResult,
    CapacitasStoricoAnagraficaRow,
)
from app.modules.utenze.models import AnagraficaPerson, AnagraficaPersonSnapshot, AnagraficaSubject
from app.services import elaborazioni_capacitas_anagrafica_history as svc

CF = "RSSMRA80A01H501U"
SUBJECT_ID = UUID("33333333-3333-3333-3333-333333333333")


class FakeClient:
    def __init__(
        self,
        history: dict[str, list[CapacitasStoricoAnagraficaRow]],
        details: dict[str, CapacitasAnagraficaDetail],
    ) -> None:
        self.history = history
        self.details = details
        self.calls: list[tuple[str, str]] = []

    async def fetch_anagrafica_history(self, *, idxana: str) -> list[CapacitasStoricoAnagraficaRow]:
        self.calls.append(("history", idxana))
        return list(self.history[idxana])

    async def fetch_anagrafica_detail(self, *, history_id: str) -> CapacitasAnagraficaDetail:
        self.calls.append(("detail", history_id))
        return self.details[history_id]

    async def search_by_cf(self, codice_fiscale: str) -> CapacitasSearchResult:
        self.calls.append(("search", codice_fiscale))
        return CapacitasSearchResult(total=0, rows=[])


@dataclass
class SqlTrace:
    entries: list[str] = field(default_factory=list)


def _describe(statement: str) -> str:
    verb = statement.split()[0]
    if verb == "SELECT":
        table = re.search(r"FROM (\w+)", statement).group(1)
        return f"SELECT {table}"
    if verb == "INSERT":
        table = re.search(r"INTO (\w+)", statement).group(1)
        return f"INSERT {table}"
    match = re.search(r"UPDATE (\w+) SET (.*?) WHERE", statement)
    columns = ",".join(part.split("=")[0] for part in match.group(2).split(", "))
    return f"UPDATE {match.group(1)} SET {columns}"


@pytest.fixture
def engine() -> Iterator[Engine]:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    tables = [
        AnagraficaSubject.__table__,
        AnagraficaPerson.__table__,
        AnagraficaPersonSnapshot.__table__,
    ]
    AnagraficaSubject.metadata.create_all(engine, tables=tables)
    try:
        yield engine
    finally:
        engine.dispose()


def _trace(engine: Engine) -> SqlTrace:
    trace = SqlTrace()

    def on_execute(conn, cursor, statement, parameters, context, executemany) -> None:
        trace.entries.append(_describe(statement))

    event.listen(engine, "before_cursor_execute", on_execute)
    event.listen(engine, "commit", lambda conn: trace.entries.append("COMMIT"))
    event.listen(engine, "rollback", lambda conn: trace.entries.append("ROLLBACK"))
    return trace


def _row(history_id: str, data_agg: str) -> CapacitasStoricoAnagraficaRow:
    return CapacitasStoricoAnagraficaRow(
        ID=history_id, DataAgg=data_agg, CodFisc=CF, Denominazione="ROSSI MARIO"
    )


def _detail(
    history_id: str, *, cognome: str = "Rossi", is_persona_fisica: bool = True
) -> CapacitasAnagraficaDetail:
    return CapacitasAnagraficaDetail(
        history_id=history_id,
        codice_fiscale=CF,
        cognome=cognome,
        nome="Mario",
        is_persona_fisica=is_persona_fisica,
    )


def _seed_subject(
    db: Session, *, source_system: str, source_external_id: str | None, subject_type: str = "person"
) -> None:
    db.add(
        AnagraficaSubject(
            id=SUBJECT_ID,
            subject_type=subject_type,
            source_system=source_system,
            source_external_id=source_external_id,
            source_name_raw="ROSSI MARIO",
        )
    )
    db.flush()
    db.add(
        AnagraficaPerson(subject_id=SUBJECT_ID, cognome="Rossi", nome="Mario", codice_fiscale=CF)
    )
    db.flush()


def _seed_snapshot(db: Session, source_ref: str) -> None:
    db.add(
        AnagraficaPersonSnapshot(
            subject_id=SUBJECT_ID,
            is_capacitas_history=True,
            source_system="capacitas",
            source_ref=source_ref,
            cognome="Rossi",
            nome="Mario",
            codice_fiscale=CF,
        )
    )


def _gaia_subject(db: Session) -> None:
    _seed_subject(db, source_system="gaia", source_external_id="OLD")


def _capacitas_subject_imported(db: Session) -> None:
    _seed_subject(db, source_system="capacitas", source_external_id="IDX-C")
    _seed_snapshot(db, "H1")


def _capacitas_subject_other_idxana(db: Session) -> None:
    _seed_subject(db, source_system="capacitas", source_external_id="IDX-OLD")
    _seed_snapshot(db, "H1")


def _gaia_subject_same_idxana(db: Session) -> None:
    _seed_subject(db, source_system="gaia", source_external_id="IDX-E")


def _no_seed(db: Session) -> None:
    return None


@dataclass(frozen=True)
class Scenario:
    seed: Callable[[Session], None]
    item: CapacitasAnagraficaHistoryImportItem
    history: dict[str, list[CapacitasStoricoAnagraficaRow]]
    details: dict[str, CapacitasAnagraficaDetail]
    expected_result: dict[str, object]
    expected_sql: list[str]
    expected_calls: list[tuple[str, str]]
    expected_subject: tuple[str, str | None] | None
    expected_snapshot_refs: list[str]


SUCCESS_SCENARIOS = {
    "creates_capacitas_subject": Scenario(
        seed=_no_seed,
        item=CapacitasAnagraficaHistoryImportItem(idxana=" IDX-NEW "),
        history={"IDX-NEW": [_row("H2", "02/02/2021 10:00:00"), _row("H1", "01/01/2020 09:00:00")]},
        details={"H1": _detail("H1", cognome="Rossa"), "H2": _detail("H2")},
        expected_result={
            "subject_id": None,
            "resolved_subject_id": "<created>",
            "idxana": "IDX-NEW",
            "status": "imported",
            "history_records_total": 2,
            "imported_records": 2,
            "skipped_records": 0,
            "message": "Importati 2 record storici.",
            "error": None,
        },
        expected_sql=[
            "SELECT ana_subjects",
            "SELECT ana_persons",
            "INSERT ana_subjects",
            "INSERT ana_persons",
            "SELECT ana_person_snapshots",
            "SELECT ana_person_snapshots",
            "INSERT ana_person_snapshots",
            "COMMIT",
            "SELECT ana_subjects",
        ],
        expected_calls=[("history", "IDX-NEW"), ("detail", "H2"), ("detail", "H1")],
        expected_subject=("capacitas", "IDX-NEW"),
        expected_snapshot_refs=["H1", "H2"],
    ),
    "updates_both_source_fields": Scenario(
        seed=_gaia_subject,
        item=CapacitasAnagraficaHistoryImportItem(subject_id=SUBJECT_ID, idxana="IDX-B"),
        history={"IDX-B": [_row("H1", "01/01/2020 09:00:00")]},
        details={"H1": _detail("H1")},
        expected_result={
            "subject_id": str(SUBJECT_ID),
            "resolved_subject_id": str(SUBJECT_ID),
            "idxana": "IDX-B",
            "status": "imported",
            "history_records_total": 1,
            "imported_records": 1,
            "skipped_records": 0,
            "message": "Importati 1 record storici.",
            "error": None,
        },
        expected_sql=[
            "SELECT ana_subjects",
            "SELECT ana_persons",
            "SELECT ana_person_snapshots",
            "INSERT ana_person_snapshots",
            "UPDATE ana_subjects SET source_system,source_external_id,updated_at",
            "COMMIT",
            "SELECT ana_subjects",
        ],
        expected_calls=[("history", "IDX-B"), ("detail", "H1")],
        expected_subject=("capacitas", "IDX-B"),
        expected_snapshot_refs=["H1"],
    ),
    "already_imported_matching_subject": Scenario(
        seed=_capacitas_subject_imported,
        item=CapacitasAnagraficaHistoryImportItem(idxana="IDX-C"),
        history={"IDX-C": [_row("H1", "01/01/2020 09:00:00")]},
        details={"H1": _detail("H1")},
        expected_result={
            "subject_id": None,
            "resolved_subject_id": str(SUBJECT_ID),
            "idxana": "IDX-C",
            "status": "skipped",
            "history_records_total": 1,
            "imported_records": 0,
            "skipped_records": 1,
            "message": "Storico gia importato.",
            "error": None,
        },
        expected_sql=[
            "SELECT ana_subjects",
            "SELECT ana_persons",
            "SELECT ana_person_snapshots",
            "COMMIT",
            "SELECT ana_subjects",
        ],
        expected_calls=[("history", "IDX-C"), ("detail", "H1")],
        expected_subject=("capacitas", "IDX-C"),
        expected_snapshot_refs=["H1"],
    ),
    "partial_import_updates_external_id_only": Scenario(
        seed=_capacitas_subject_other_idxana,
        item=CapacitasAnagraficaHistoryImportItem(subject_id=SUBJECT_ID, idxana="IDX-D"),
        history={"IDX-D": [_row("H2", "02/02/2021 10:00:00"), _row("H1", "01/01/2020 09:00:00")]},
        details={"H1": _detail("H1"), "H2": _detail("H2")},
        expected_result={
            "subject_id": str(SUBJECT_ID),
            "resolved_subject_id": str(SUBJECT_ID),
            "idxana": "IDX-D",
            "status": "imported",
            "history_records_total": 2,
            "imported_records": 1,
            "skipped_records": 1,
            "message": "Importati 1 record storici.",
            "error": None,
        },
        expected_sql=[
            "SELECT ana_subjects",
            "SELECT ana_persons",
            "SELECT ana_person_snapshots",
            "SELECT ana_person_snapshots",
            "INSERT ana_person_snapshots",
            "UPDATE ana_subjects SET source_external_id,updated_at",
            "COMMIT",
            "SELECT ana_subjects",
        ],
        expected_calls=[("history", "IDX-D"), ("detail", "H2"), ("detail", "H1")],
        expected_subject=("capacitas", "IDX-D"),
        expected_snapshot_refs=["H1", "H2"],
    ),
    "updates_source_system_only": Scenario(
        seed=_gaia_subject_same_idxana,
        item=CapacitasAnagraficaHistoryImportItem(subject_id=SUBJECT_ID, idxana="IDX-E"),
        history={"IDX-E": [_row("H1", "01/01/2020 09:00:00")]},
        details={"H1": _detail("H1")},
        expected_result={
            "subject_id": str(SUBJECT_ID),
            "resolved_subject_id": str(SUBJECT_ID),
            "idxana": "IDX-E",
            "status": "imported",
            "history_records_total": 1,
            "imported_records": 1,
            "skipped_records": 0,
            "message": "Importati 1 record storici.",
            "error": None,
        },
        expected_sql=[
            "SELECT ana_subjects",
            "SELECT ana_persons",
            "SELECT ana_person_snapshots",
            "INSERT ana_person_snapshots",
            "UPDATE ana_subjects SET source_system,updated_at",
            "COMMIT",
            "SELECT ana_subjects",
        ],
        expected_calls=[("history", "IDX-E"), ("detail", "H1")],
        expected_subject=("capacitas", "IDX-E"),
        expected_snapshot_refs=["H1"],
    ),
    "empty_history_with_subject": Scenario(
        seed=_gaia_subject,
        item=CapacitasAnagraficaHistoryImportItem(subject_id=SUBJECT_ID, idxana="IDX-F"),
        history={"IDX-F": []},
        details={},
        expected_result={
            "subject_id": str(SUBJECT_ID),
            "resolved_subject_id": str(SUBJECT_ID),
            "idxana": "IDX-F",
            "status": "skipped",
            "history_records_total": 0,
            "imported_records": 0,
            "skipped_records": 0,
            "message": "Nessuno storico presente.",
            "error": None,
        },
        expected_sql=["SELECT ana_subjects", "SELECT ana_persons"],
        expected_calls=[("history", "IDX-F")],
        expected_subject=("gaia", "OLD"),
        expected_snapshot_refs=[],
    ),
    "empty_history_without_subject": Scenario(
        seed=_no_seed,
        item=CapacitasAnagraficaHistoryImportItem(idxana="IDX-G"),
        history={"IDX-G": []},
        details={},
        expected_result={
            "subject_id": None,
            "resolved_subject_id": None,
            "idxana": "IDX-G",
            "status": "skipped",
            "history_records_total": 0,
            "imported_records": 0,
            "skipped_records": 0,
            "message": "Nessuno storico presente.",
            "error": None,
        },
        expected_sql=["SELECT ana_subjects"],
        expected_calls=[("history", "IDX-G")],
        expected_subject=None,
        expected_snapshot_refs=[],
    ),
}


def _run(engine: Engine, scenario_seed: Callable[[Session], None], item, client: FakeClient):
    db = sessionmaker(bind=engine, autoflush=False)()
    scenario_seed(db)
    db.commit()
    db.expunge_all()
    trace = _trace(engine)
    storico_cache: dict[str, list[CapacitasStoricoAnagraficaRow]] = {}
    detail_cache: dict[str, CapacitasAnagraficaDetail] = {}
    result = asyncio.run(
        svc._import_single_item(
            db, client, item, storico_cache=storico_cache, detail_cache=detail_cache
        )
    )
    return db, list(trace.entries), result, storico_cache, detail_cache


@pytest.mark.parametrize("name", list(SUCCESS_SCENARIOS))
def test_single_item_writes_rows_and_sql_in_order(engine: Engine, name: str) -> None:
    scenario = SUCCESS_SCENARIOS[name]
    client = FakeClient(scenario.history, scenario.details)

    db, observed_sql, result, storico_cache, detail_cache = _run(
        engine, scenario.seed, scenario.item, client
    )

    expected_result = dict(scenario.expected_result)
    subjects = db.scalars(select(AnagraficaSubject)).all()
    if expected_result["resolved_subject_id"] == "<created>":
        expected_result["resolved_subject_id"] = str(subjects[0].id)
    assert result.model_dump() == expected_result
    assert observed_sql == scenario.expected_sql
    assert client.calls == scenario.expected_calls
    assert [(subject.source_system, subject.source_external_id) for subject in subjects] == (
        [] if scenario.expected_subject is None else [scenario.expected_subject]
    )
    snapshots = db.scalars(
        select(AnagraficaPersonSnapshot).order_by(AnagraficaPersonSnapshot.source_ref)
    ).all()
    assert [snapshot.source_ref for snapshot in snapshots] == scenario.expected_snapshot_refs
    history_key = next(iter(scenario.history))
    assert [row.history_id for row in storico_cache[history_key]] == sorted(
        row.history_id for row in scenario.history[history_key]
    )
    assert sorted(detail_cache) == sorted(scenario.details)
    db.close()


def test_single_item_created_subject_rows_carry_history_values(engine: Engine) -> None:
    scenario = SUCCESS_SCENARIOS["creates_capacitas_subject"]
    client = FakeClient(scenario.history, scenario.details)

    db, _sql, result, _storico, _details = _run(engine, scenario.seed, scenario.item, client)

    subject = db.get(AnagraficaSubject, UUID(result.resolved_subject_id))
    person = db.get(AnagraficaPerson, subject.id)
    snapshots = db.scalars(
        select(AnagraficaPersonSnapshot).order_by(AnagraficaPersonSnapshot.source_ref)
    ).all()
    assert (
        subject.subject_type,
        subject.status,
        subject.source_name_raw,
        subject.requires_review,
    ) == (
        "person",
        "active",
        "ROSSI MARIO",
        False,
    )
    assert (person.cognome, person.nome, person.codice_fiscale) == ("Rossi", "Mario", CF)
    assert [
        (
            snapshot.source_system,
            snapshot.is_capacitas_history,
            snapshot.cognome,
            snapshot.valid_from,
            snapshot.collected_at,
        )
        for snapshot in snapshots
    ] == [
        ("capacitas", True, "Rossa", datetime(2020, 1, 1, 9, 0), datetime(2020, 1, 1, 9, 0)),
        ("capacitas", True, "Rossi", datetime(2021, 2, 2, 10, 0), datetime(2021, 2, 2, 10, 0)),
    ]
    db.close()


ERROR_SCENARIOS = {
    "company_subject": (
        lambda db: _seed_subject(
            db, source_system="gaia", source_external_id=None, subject_type="company"
        ),
        CapacitasAnagraficaHistoryImportItem(subject_id=SUBJECT_ID, idxana="IDX-X"),
        {"IDX-X": [_row("H1", "01/01/2020 09:00:00")]},
        {"H1": _detail("H1")},
        "Lo storico anagrafico e supportato solo per soggetti persona.",
        ["SELECT ana_subjects", "SELECT ana_persons"],
        [],
    ),
    "blank_idxana": (
        _no_seed,
        CapacitasAnagraficaHistoryImportItem(idxana="   "),
        {},
        {},
        "Impossibile determinare IDXANA per il soggetto richiesto.",
        ["SELECT ana_subjects"],
        [],
    ),
    "company_history": (
        _no_seed,
        CapacitasAnagraficaHistoryImportItem(idxana="IDX-Y"),
        {"IDX-Y": [_row("H1", "01/01/2020 09:00:00")]},
        {"H1": _detail("H1", is_persona_fisica=False)},
        "Lo storico anagrafico Capacitas non deve creare soggetti azienda come persona.",
        ["SELECT ana_subjects"],
        [("history", "IDX-Y"), ("detail", "H1")],
    ),
}


@pytest.mark.parametrize("name", list(ERROR_SCENARIOS))
def test_single_item_errors_before_any_write(engine: Engine, name: str) -> None:
    seed, item, history, details, message, expected_sql, expected_calls = ERROR_SCENARIOS[name]
    client = FakeClient(history, details)
    db = sessionmaker(bind=engine, autoflush=False)()
    seed(db)
    db.commit()
    db.expunge_all()
    trace = _trace(engine)

    with pytest.raises(svc.CapacitasAnagraficaHistoryImportError) as excinfo:
        asyncio.run(svc._import_single_item(db, client, item, storico_cache={}, detail_cache={}))

    assert str(excinfo.value) == message
    assert trace.entries == expected_sql
    assert client.calls == expected_calls
    assert list(db.new) == []
    assert list(db.dirty) == []
    db.close()
