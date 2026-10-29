"""Characterization of ``sync_terreni_for_request`` (R958): synthetic SQLite only.

No network and no Capacitas credential is used: every Capacitas call goes
through ``RecordingClient`` and the database is an in-memory SQLite instance.
"""

from __future__ import annotations

import asyncio
import uuid
from collections.abc import Callable, Generator
from dataclasses import dataclass, field
from typing import Any

import pytest
from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.models.catasto_phase1 import (
    CatCapacitasCertificato,
    CatCapacitasTerrenoDetail,
    CatCapacitasTerrenoRow,
    CatComune,
    CatConsorzioOccupancy,
    CatConsorzioUnitSegment,
    CatParticella,
    CatUtenzaIrrigua,
)
from app.modules.elaborazioni.capacitas.models import (
    CapacitasTerreniSearchRequest,
    CapacitasTerreniSearchResult,
    CapacitasTerrenoCertificato,
    CapacitasTerrenoDetail,
    CapacitasTerrenoRow,
)
from app.services import elaborazioni_capacitas_terreni as terreni

CERT_ROW = {
    "CCO": "0A1",
    "COM": "289",
    "PVC": "097",
    "Belfiore": "L496",
    "Foglio": "1",
    "Partic": "680",
}


@dataclass
class World:
    db: Session
    statements: list[str]
    events: list[tuple[Any, ...]] = field(default_factory=list)


@pytest.fixture()
def world(monkeypatch: pytest.MonkeyPatch) -> Generator[World, None, None]:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(bind=engine)
    statements: list[str] = []

    @event.listens_for(engine, "before_cursor_execute")
    def _capture(
        conn: Any, cursor: Any, statement: str, parameters: Any, context: Any, executemany: bool
    ) -> None:
        statements.append(statement)

    session = sessionmaker(bind=engine, autocommit=False, autoflush=False)()
    built = World(db=session, statements=statements)

    async def fake_sleep(delay: float) -> None:
        built.events.append(("sleep", delay))

    original_commit = session.commit

    def recording_commit() -> None:
        built.events.append(("commit",))
        original_commit()

    monkeypatch.setattr(terreni.asyncio, "sleep", fake_sleep)
    monkeypatch.setattr(session, "commit", recording_commit)
    try:
        yield built
    finally:
        session.close()
        engine.dispose()


class RecordingClient:
    def __init__(
        self,
        world: World,
        searches: list[list[CapacitasTerrenoRow]],
        details: dict[str, CapacitasTerrenoDetail],
        *,
        certificato_error: Exception | None = None,
    ) -> None:
        self._world = world
        self._searches = list(searches)
        self._details = details
        self._certificato_error = certificato_error

    async def search_terreni(
        self, request: CapacitasTerreniSearchRequest
    ) -> CapacitasTerreniSearchResult:
        self._world.events.append(("search", request.sezione, request.foglio, request.particella))
        rows = self._searches.pop(0)
        return CapacitasTerreniSearchResult(total=len(rows) + 10, rows=rows)

    async def fetch_terreno_detail(self, *, external_row_id: str) -> CapacitasTerrenoDetail:
        self._world.events.append(("detail", external_row_id))
        return self._details[external_row_id]

    async def fetch_certificato(self, **kwargs: str) -> CapacitasTerrenoCertificato:
        self._world.events.append(("certificato", tuple(sorted(kwargs.items()))))
        if self._certificato_error is not None:
            raise self._certificato_error
        return CapacitasTerrenoCertificato()


def _uras_world(world: World) -> None:
    comune = CatComune(nome_comune="Uras", codice_catastale="L496", cod_comune_capacitas=289)
    world.db.add(comune)
    world.db.flush()
    world.db.add(
        CatParticella(
            comune_id=comune.id,
            cod_comune_capacitas=289,
            codice_catastale="L496",
            foglio="1",
            particella="680",
            is_current=True,
        )
    )
    world.db.add(
        CatUtenzaIrrigua(
            import_batch_id=uuid.UUID(int=7),
            anno_campagna=2025,
            cco="0A1",
            cod_comune_capacitas=289,
            cod_frazione=38,
            foglio="1",
            particella="680",
        )
    )
    world.db.commit()
    world.events.clear()
    world.statements.clear()


def _empty_world(world: World) -> None:
    return None


def _row(**values: str | None) -> CapacitasTerrenoRow:
    return CapacitasTerrenoRow(**values)


def _cert(fra: str, ccs: str) -> tuple[str, tuple[tuple[str, str], ...]]:
    return (
        "certificato",
        (("cco", "0A1"), ("ccs", ccs), ("com", "289"), ("fra", fra), ("pvc", "097")),
    )


FULL_ROWS = [
    _row(ID="R1", FRA="38", CCS="", Anno="2025", Superficie="1.234,5", **CERT_ROW),
    _row(ID="R2", FRA="38", CCS="", Anno="2025", **CERT_ROW),
    _row(ID="R3", FRA=None, CCS="", **CERT_ROW),
    _row(ID="R4", FRA="", CCS="00", **CERT_ROW),
    _row(FRA="38", CCS=None, **CERT_ROW),
]
FULL_DETAILS = {
    "R1": CapacitasTerrenoDetail(external_row_id=None, riordino_code="RC", irridist="7"),
    "R2": CapacitasTerrenoDetail(external_row_id="D2", riordino_maglia="M"),
    "R3": CapacitasTerrenoDetail(external_row_id="D3"),
    "R4": CapacitasTerrenoDetail(),
}
GUARD_ROWS = [
    _row(ID="G1", FRA="38", CCS="", CCO=None, COM="289", PVC="097"),
    _row(ID="G2", FRA="38", CCS="", CCO="0A1", COM=None, PVC="097"),
    _row(ID="G3", FRA="38", CCS="", CCO="0A1", COM="289", PVC=None),
    _row(ID="G4", FRA="38", CCS="", CCO="", COM="289", PVC="097"),
]


@dataclass(frozen=True)
class Case:
    seed: Callable[[World], None]
    searches: list[list[CapacitasTerrenoRow]]
    kwargs: dict[str, Any]
    events: list[tuple[Any, ...]]
    response: dict[str, Any]
    snapshot_rows: list[tuple[Any, ...]]
    detail_rows: list[tuple[Any, ...]]
    certificati: int
    occupancies: int
    segments: int


CASES = [
    pytest.param(
        Case(
            seed=_uras_world,
            searches=[FULL_ROWS],
            kwargs={"throttle_ms": 25},
            events=[
                ("search", "A", "1", "680"),
                ("detail", "R1"),
                _cert("38", ""),
                ("sleep", 0.025),
                ("detail", "R2"),
                ("sleep", 0.025),
                ("detail", "R3"),
                ("sleep", 0.025),
                ("detail", "R4"),
                _cert("", "00"),
                ("sleep", 0.025),
                ("commit",),
            ],
            response={
                "total_rows": 15,
                "imported_rows": 5,
                "imported_certificati": 2,
                "imported_details": 4,
                "linked_units": 1,
                "linked_occupancies": 3,
                "search_key": "38|A|1|680|",
            },
            snapshot_rows=[
                ("R1", "38", "", 2025, "1234.5", True),
                ("R2", "38", "", 2025, None, True),
                ("R3", None, "", None, None, True),
                ("R4", "", "00", None, None, True),
                (None, "38", None, None, None, True),
            ],
            detail_rows=[
                ("R1", "RC", None, "7"),
                ("D2", None, "M", None),
                ("D3", None, None, None),
                ("R4", None, None, None),
            ],
            certificati=2,
            occupancies=3,
            segments=2,
        ),
        id="units-details-certificati-cache-and-throttle",
    ),
    pytest.param(
        Case(
            seed=_empty_world,
            searches=[[], [_row(ID="N1", FRA="38", CCS="", **CERT_ROW)]],
            kwargs={"fetch_certificati": False, "fetch_details": False},
            events=[("search", "A", "1", "680"), ("search", "", "1", "680"), ("commit",)],
            response={
                "total_rows": 11,
                "imported_rows": 1,
                "imported_certificati": 0,
                "imported_details": 0,
                "linked_units": 1,
                "linked_occupancies": 1,
                "search_key": "38||1|680|",
            },
            snapshot_rows=[("N1", "38", "", None, None, True)],
            detail_rows=[],
            certificati=0,
            occupancies=1,
            segments=0,
        ),
        id="sezione-retry-without-fetches",
    ),
    pytest.param(
        Case(
            seed=_empty_world,
            searches=[GUARD_ROWS],
            kwargs={"fetch_details": False, "throttle_ms": 0},
            events=[("search", "A", "1", "680"), ("commit",)],
            response={
                "total_rows": 14,
                "imported_rows": 4,
                "imported_certificati": 0,
                "imported_details": 0,
                "linked_units": 0,
                "linked_occupancies": 0,
                "search_key": "38|A|1|680|",
            },
            snapshot_rows=[
                ("G1", "38", "", None, None, False),
                ("G2", "38", "", None, None, False),
                ("G3", "38", "", None, None, False),
                ("G4", "38", "", None, None, False),
            ],
            detail_rows=[],
            certificati=0,
            occupancies=0,
            segments=0,
        ),
        id="certificato-guards-skip-incomplete-keys",
    ),
]


def _request() -> CapacitasTerreniSearchRequest:
    return CapacitasTerreniSearchRequest(
        frazione_id="38", sezione="A", foglio="1", particella="680"
    )


@pytest.mark.parametrize("case", CASES)
def test_sync_terreni_for_request_characterization(world: World, case: Case) -> None:
    case.seed(world)
    client = RecordingClient(world, case.searches, FULL_DETAILS)

    response = asyncio.run(
        terreni.sync_terreni_for_request(world.db, client, _request(), **case.kwargs)
    )

    assert response.model_dump() == case.response
    assert world.events == case.events
    snapshots = world.db.scalars(
        select(CatCapacitasTerrenoRow).order_by(CatCapacitasTerrenoRow.id)
    ).all()
    by_external = {row.external_row_id: row for row in snapshots}
    assert len(by_external) == len(snapshots)
    actual_rows = [
        (
            row.external_row_id,
            row.fra,
            row.ccs,
            row.anno,
            None if row.superficie_mq is None else str(row.superficie_mq.normalize()),
            row.unit_id is not None,
        )
        for row in snapshots
    ]
    assert sorted(actual_rows, key=repr) == sorted(case.snapshot_rows, key=repr)
    assert {row.search_key for row in snapshots} == {case.response["search_key"]}
    details = world.db.scalars(select(CatCapacitasTerrenoDetail)).all()
    actual_details = [
        (detail.external_row_id, detail.riordino_code, detail.riordino_maglia, detail.irridist)
        for detail in details
    ]
    assert sorted(actual_details, key=repr) == sorted(case.detail_rows, key=repr)
    snapshot_ids = {row.id for row in snapshots}
    assert {detail.terreno_row_id for detail in details} <= snapshot_ids
    assert len(world.db.scalars(select(CatCapacitasCertificato)).all()) == case.certificati
    assert len(world.db.scalars(select(CatConsorzioOccupancy)).all()) == case.occupancies
    assert len(world.db.scalars(select(CatConsorzioUnitSegment)).all()) == case.segments


def test_sync_terreni_for_request_propagates_certificato_errors_without_commit(
    world: World,
) -> None:
    client = RecordingClient(
        world,
        [[_row(ID="E1", FRA="", CCS="", **CERT_ROW)]],
        FULL_DETAILS,
        certificato_error=RuntimeError("certificato down"),
    )

    with pytest.raises(RuntimeError, match=r"^certificato down$"):
        asyncio.run(
            terreni.sync_terreni_for_request(world.db, client, _request(), fetch_details=False)
        )

    assert world.events == [("search", "A", "1", "680"), _cert("", "")]
    assert [
        statement.split()[2] for statement in world.statements if statement.startswith("INSERT")
    ] == [
        "cat_consorzio_units",
        "cat_capacitas_terreni_rows",
        "cat_consorzio_occupancies",
    ]
