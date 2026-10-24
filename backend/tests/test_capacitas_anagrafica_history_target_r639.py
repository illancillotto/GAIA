"""R639: characterization of `_resolve_target` on a synthetic in-memory SQLite database."""

from __future__ import annotations

import asyncio
from uuid import UUID

import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base
from app.modules.elaborazioni.capacitas.models import (
    CapacitasAnagrafica,
    CapacitasAnagraficaHistoryImportItem,
    CapacitasSearchResult,
)
from app.modules.utenze.models import AnagraficaPerson, AnagraficaSubject
from app.services import elaborazioni_capacitas_anagrafica_history as svc

CF = "PRCLSN82R27B354B"
GIVEN = UUID("11111111-1111-1111-1111-111111111111")
OTHER = UUID("22222222-2222-2222-2222-222222222222")
LONE = UUID("33333333-3333-3333-3333-333333333333")
BLANK = UUID("44444444-4444-4444-4444-444444444444")
GAIA = UUID("55555555-5555-5555-5555-555555555555")

engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
SessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)
TABLES = [AnagraficaSubject.__table__, AnagraficaPerson.__table__]
STATEMENTS: list[list[str]] = []


@event.listens_for(engine, "before_cursor_execute")
def _capture(conn, cursor, statement, parameters, context, executemany) -> None:
    STATEMENTS.append(statement.partition("FROM")[2].split()[:1] or statement.split()[:1])


class FakeClient:
    def __init__(self, rows: list[CapacitasAnagrafica]) -> None:
        self.rows = rows
        self.calls: list[str] = []

    async def search_by_cf(self, codice_fiscale: str) -> CapacitasSearchResult:
        self.calls.append(codice_fiscale)
        return CapacitasSearchResult(total=len(self.rows), rows=self.rows)


def _subject(subject_id: UUID, source_system: str, external_id: str | None) -> AnagraficaSubject:
    return AnagraficaSubject(
        id=subject_id,
        subject_type="person",
        status="active",
        source_system=source_system,
        source_external_id=external_id,
        source_name_raw=str(subject_id),
    )


def _person(subject_id: UUID, codice_fiscale: str) -> AnagraficaPerson:
    return AnagraficaPerson(
        subject_id=subject_id, cognome="X", nome="Y", codice_fiscale=codice_fiscale
    )


@pytest.fixture
def db() -> Session:
    Base.metadata.drop_all(bind=engine, tables=TABLES)
    Base.metadata.create_all(bind=engine, tables=TABLES)
    with SessionLocal() as seed:
        seed.add_all(
            [
                _subject(GIVEN, "gaia", "IDX-G"),
                _subject(OTHER, "capacitas", "IDX-O"),
                _subject(LONE, "capacitas", "IDX-L"),
                _subject(BLANK, "capacitas", ""),
                _subject(GAIA, "gaia", "IDX-X"),
            ]
        )
        seed.flush()
        seed.add_all(
            [_person(GIVEN, CF.lower()), _person(OTHER, "OTHERCF"), _person(BLANK, "BLANKCF")]
        )
        seed.commit()
    STATEMENTS.clear()
    with SessionLocal() as session:
        yield session


def _resolve(
    db: Session, client: FakeClient, **item: object
) -> tuple[UUID | None, UUID | None, str | None]:
    resolved = asyncio.run(
        svc._resolve_target(db, client, CapacitasAnagraficaHistoryImportItem(**item))
    )
    subject_id = resolved.subject.id if resolved.subject is not None else None
    person_id = resolved.person.subject_id if resolved.person is not None else None
    return subject_id, person_id, resolved.idxana


CF_ROWS = [CapacitasAnagrafica(IDXANA="IDX-O", CodiceFiscale=CF)]
SUBJECTS = [["ana_subjects"]]
PERSONS = [["ana_persons"]]


@pytest.mark.parametrize(
    ("item", "rows", "expected", "statements", "calls"),
    [
        # subject_id given: the target never moves to another subject, even when its idxana belongs to one.
        ({"subject_id": GIVEN}, CF_ROWS, (GIVEN, GIVEN, "IDX-O"), SUBJECTS + PERSONS, [CF]),
        ({"subject_id": GIVEN}, [], (GIVEN, GIVEN, None), SUBJECTS + PERSONS, [CF]),
        (
            {"subject_id": GIVEN, "idxana": " IDX-L "},
            CF_ROWS,
            (GIVEN, GIVEN, "IDX-L"),
            SUBJECTS + PERSONS,
            [],
        ),
        (
            {"subject_id": GIVEN, "idxana": "  "},
            CF_ROWS,
            (GIVEN, GIVEN, ""),
            SUBJECTS + PERSONS,
            [],
        ),
        ({"subject_id": OTHER}, CF_ROWS, (OTHER, OTHER, "IDX-O"), SUBJECTS + PERSONS, []),
        (
            {"subject_id": OTHER, "idxana": "IDX-L"},
            CF_ROWS,
            (OTHER, OTHER, "IDX-L"),
            SUBJECTS + PERSONS,
            [],
        ),
        ({"subject_id": BLANK}, [], (BLANK, BLANK, None), SUBJECTS + PERSONS, ["BLANKCF"]),
        # idxana only: lookup restricted to capacitas subjects with that exact external id.
        ({"idxana": " IDX-O "}, [], (OTHER, OTHER, "IDX-O"), SUBJECTS + PERSONS, []),
        ({"idxana": "IDX-L"}, [], (LONE, None, "IDX-L"), SUBJECTS + PERSONS, []),
        ({"idxana": "IDX-X"}, [], (None, None, "IDX-X"), SUBJECTS, []),
        ({"idxana": "  "}, [], (BLANK, BLANK, ""), SUBJECTS + PERSONS, []),
        ({"idxana": "NOPE"}, [], (None, None, "NOPE"), SUBJECTS, []),
        ({}, CF_ROWS, (None, None, None), [], []),
    ],
)
def test_resolve_target_matrix(
    db: Session,
    item: dict[str, object],
    rows: list[CapacitasAnagrafica],
    expected: tuple[UUID | None, UUID | None, str | None],
    statements: list[list[str]],
    calls: list[str],
) -> None:
    client = FakeClient(rows)

    assert _resolve(db, client, **item) == expected
    assert STATEMENTS == statements
    assert client.calls == calls


@pytest.mark.parametrize(
    ("subject_id", "message", "statements"),
    [
        (UUID("99999999-9999-9999-9999-999999999999"), "non trovato.", SUBJECTS),
        (LONE, "non associato a una persona.", SUBJECTS + PERSONS),
        (GAIA, "non associato a una persona.", SUBJECTS + PERSONS),
    ],
)
def test_resolve_target_errors(
    db: Session, subject_id: UUID, message: str, statements: list[list[str]]
) -> None:
    client = FakeClient(CF_ROWS)

    with pytest.raises(svc.CapacitasAnagraficaHistoryImportError) as excinfo:
        _resolve(db, client, subject_id=subject_id, idxana="IDX-O")

    assert str(excinfo.value) == f"Soggetto {subject_id} {message}"
    assert excinfo.value.__cause__ is None
    assert STATEMENTS == statements
    assert client.calls == []
