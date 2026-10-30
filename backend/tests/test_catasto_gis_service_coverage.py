"""Full-file characterization of ``app.modules.catasto.services.gis_service``.

Raw SQL (``text()``: PostGIS ``ST_Intersects``/``ST_AsGeoJSON``/``ST_Transform``,
``SET LOCAL statement_timeout``, ``= ANY(:ids)``) is intercepted by
``PgRecordingSession``: every ``execute``/``scalar``/``scalars`` is compiled with
the PostgreSQL dialect and recorded; raw SQL gets scripted results while ORM
statements run against an in-memory SQLite session. No PostgreSQL, no network.
"""

from __future__ import annotations

import asyncio
import json
import logging
import re
import uuid
from collections.abc import Callable, Generator
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi import HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy import create_engine
from sqlalchemy.dialects import postgresql, sqlite
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool
from sqlalchemy.sql.elements import TextClause

from app.db.base import Base
from app.models.application_user import ApplicationUser, ApplicationUserRole
from app.models.catasto import CatastoParcel
from app.models.catasto_phase1 import (
    CatAnomalia,
    CatComune,
    CatDeliveryPoint,
    CatGisSavedSelection,
    CatImportBatch,
    CatMeterReading,
    CatParticella,
    CatUtenzaIntestatario,
    CatUtenzaIrrigua,
)
from app.modules.catasto.routes import anagrafica as anagrafica_routes
from app.modules.catasto.schemas.gis_schemas import (
    GisExportFormat,
    GisFilters,
    GisParticellaRef,
    GisResolveRefsRequest,
    GisSavedSelectionCreate,
    GisSavedSelectionItemInput,
    GisSavedSelectionUpdate,
    GisSearchMode,
    GisSearchRequest,
    ParticellaPopupRuoloSummary,
)
from app.modules.catasto.services import gis_service
from app.modules.operazioni.models.reports import (
    FieldReport,
    FieldReportCategory,
    FieldReportSeverity,
)
from app.modules.ruolo.models import RuoloAvviso, RuoloParticella, RuoloPartita

engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)

TAX_CODE = "RSSMRA80A01H501U"
VAT_CODE = "03122560927"
POLYGON = {"type": "Polygon", "coordinates": [[[8.5, 39.8], [8.6, 39.8], [8.6, 39.9], [8.5, 39.8]]]}


@pytest.fixture(autouse=True)
def setup_database() -> Generator[None, None, None]:
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield
    Base.metadata.drop_all(bind=engine)


@pytest.fixture
def db() -> Generator[Session, None, None]:
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()


@dataclass
class ExecutedStatement:
    kind: str
    sql: str
    bind_names: set[str]
    params: dict[str, Any] | None


class FakeResult:
    def __init__(self, *, rows: list[dict[str, Any]] | None = None, first: Any = None) -> None:
        self._rows = rows or []
        self._first = first

    def mappings(self) -> FakeResult:
        return self

    def all(self) -> list[dict[str, Any]]:
        return list(self._rows)

    def first(self) -> Any:
        return self._first


class PgRecordingSession:
    def __init__(
        self,
        inner: Session,
        results: list[Any] | None = None,
        *,
        orm_overrides: dict[str, Any] | None = None,
    ) -> None:
        self._inner = inner
        self._results = list(results or [])
        self._orm_overrides = dict(orm_overrides or {})
        self.statements: list[ExecutedStatement] = []
        self.commits = 0
        self.rollbacks = 0

    def _record(self, statement: Any, params: dict[str, Any] | None) -> ExecutedStatement:
        compiled = statement.compile(dialect=postgresql.dialect())
        kind = "text" if isinstance(statement, TextClause) else "orm"
        executed = ExecutedStatement(kind, str(compiled), set(compiled.binds), params)
        self.statements.append(executed)
        return executed

    def execute(self, statement: Any, params: dict[str, Any] | None = None) -> Any:
        executed = self._record(statement, params)
        if executed.kind == "orm":
            for marker, outcome in list(self._orm_overrides.items()):
                if marker in executed.sql:
                    del self._orm_overrides[marker]
                    return outcome
            return self._inner.execute(statement, params)
        assert self._results, f"unexpected raw statement: {executed.sql[:200]}"
        return self._results.pop(0)

    def scalar(self, statement: Any) -> Any:
        self._record(statement, None)
        return self._inner.scalar(statement)

    def scalars(self, statement: Any) -> Any:
        self._record(statement, None)
        return self._inner.scalars(statement)

    def commit(self) -> None:
        self.commits += 1
        self._inner.commit()

    def rollback(self) -> None:
        self.rollbacks += 1
        self._inner.rollback()

    def __getattr__(self, name: str) -> Any:
        return getattr(self._inner, name)

    @property
    def raw_statements(self) -> list[ExecutedStatement]:
        return [statement for statement in self.statements if statement.kind == "text"]

    @property
    def remaining_results(self) -> int:
        return len(self._results) + len(self._orm_overrides)


def _assert_binds_supplied(statement: ExecutedStatement) -> None:
    assert statement.kind == "text"
    assert statement.bind_names <= set(statement.params or {})
    for name in statement.bind_names:
        assert f"%({name})s" in statement.sql
    assert re.findall(r"(?<![:\w]):[A-Za-z_]\w*", statement.sql) == []


def _flat(sql: str) -> str:
    return " ".join(sql.split())


def _batch(db: Session) -> uuid.UUID:
    batch = CatImportBatch(
        id=uuid.uuid4(), filename="batch.csv", tipo="utenze", anno_campagna=2025, status="completed"
    )
    db.add(batch)
    return batch.id


def _particella(db: Session, **overrides: Any) -> CatParticella:
    values: dict[str, Any] = {
        "id": uuid.uuid4(),
        "cod_comune_capacitas": 95,
        "codice_catastale": "A357",
        "nome_comune": "ARBOREA",
        "foglio": "5",
        "particella": "50",
        "num_distretto": "08",
        "nome_distretto": "Distretto 8",
        "source_type": "test",
        "valid_from": date(2025, 1, 1),
        "is_current": True,
        "suppressed": False,
    }
    values.update(overrides)
    particella = CatParticella(**values)
    db.add(particella)
    db.flush()
    return particella


def _utenza(db: Session, particella_id: uuid.UUID | None, **overrides: Any) -> CatUtenzaIrrigua:
    values: dict[str, Any] = {
        "id": uuid.uuid4(),
        "import_batch_id": _batch(db),
        "anno_campagna": 2025,
        "particella_id": particella_id,
    }
    values.update(overrides)
    utenza = CatUtenzaIrrigua(**values)
    db.add(utenza)
    db.flush()
    return utenza


def _intestatario(db: Session, utenza_id: uuid.UUID, **overrides: Any) -> CatUtenzaIntestatario:
    values: dict[str, Any] = {
        "id": uuid.uuid4(),
        "utenza_id": utenza_id,
        "collected_at": datetime(2025, 5, 1, 8, 0),
    }
    values.update(overrides)
    intestatario = CatUtenzaIntestatario(**values)
    db.add(intestatario)
    db.flush()
    return intestatario


def _avviso_partita(
    db: Session,
    *,
    codice_partita: str,
    anno: int = 2025,
    codice_fiscale: str = TAX_CODE,
    comune_nome: str = "ARBOREA",
    **importi: Any,
) -> uuid.UUID:
    avviso = RuoloAvviso(
        id=uuid.uuid4(),
        import_job_id=uuid.uuid4(),
        codice_cnc=f"CNC-{codice_partita}",
        anno_tributario=anno,
        codice_fiscale_raw=codice_fiscale,
    )
    partita = RuoloPartita(
        id=uuid.uuid4(),
        avviso_id=avviso.id,
        codice_partita=codice_partita,
        comune_nome=comune_nome,
        **importi,
    )
    db.add_all([avviso, partita])
    db.flush()
    return partita.id


def _parcel(db: Session, *, subalterno: str | None = None, **overrides: Any) -> uuid.UUID:
    values: dict[str, Any] = {
        "id": uuid.uuid4(),
        "comune_codice": "A357",
        "comune_nome": "ARBOREA",
        "foglio": "5",
        "particella": "50",
        "subalterno": subalterno,
        "valid_from": 2020,
    }
    values.update(overrides)
    parcel = CatastoParcel(**values)
    db.add(parcel)
    db.flush()
    return parcel.id


def _riga(
    db: Session, *, partita_id: uuid.UUID, parcel_id: uuid.UUID | None, **values: Any
) -> RuoloParticella:
    riga = RuoloParticella(
        id=uuid.uuid4(),
        partita_id=partita_id,
        anno_tributario=values.pop("anno", 2025),
        foglio="5",
        particella="50",
        catasto_parcel_id=parcel_id,
        **values,
    )
    db.add(riga)
    db.flush()
    return riga


def _http_error(call: Callable[[], Any]) -> HTTPException:
    with pytest.raises(HTTPException) as exc_info:
        call()
    return exc_info.value


def _body(response: StreamingResponse) -> str:
    async def collect() -> str:
        chunks = [
            chunk if isinstance(chunk, str) else chunk.decode()
            async for chunk in response.body_iterator
        ]
        return "".join(chunks)

    return asyncio.run(collect())


# --------------------------------------------------------------------------- pure helpers


def test_norm_catasto_num_strips_zero_padding_only_for_numbers() -> None:
    assert gis_service._norm_catasto_num(None) is None
    assert gis_service._norm_catasto_num("   ") is None
    assert gis_service._norm_catasto_num(" 0042 ") == "42"
    assert gis_service._norm_catasto_num("12A") == "12A"
    assert gis_service._looks_like_int("0012") is True
    assert gis_service._looks_like_int("A357") is False


def test_escape_ilike_escapes_backslash_percent_and_underscore() -> None:
    assert gis_service._escape_ilike("a\\b%c_d") == "a\\\\b\\%c\\_d"


@pytest.mark.parametrize(
    ("query", "requested", "expected"),
    [
        ("rossi", GisSearchMode.particella, GisSearchMode.particella),
        ("rssmra80a01h501u", GisSearchMode.auto, GisSearchMode.codice_fiscale),
        (VAT_CODE, GisSearchMode.auto, GisSearchMode.codice_fiscale),
        ("RSSMRA80A01H501-", GisSearchMode.auto, GisSearchMode.particella),
        ("Arborea 5 50", GisSearchMode.auto, GisSearchMode.particella),
        ("Mario Rossi", GisSearchMode.auto, GisSearchMode.denominazione),
    ],
)
def test_resolve_search_mode(query: str, requested: GisSearchMode, expected: GisSearchMode) -> None:
    assert gis_service._resolve_search_mode(query, requested) == expected


@pytest.mark.parametrize(
    ("query", "expected"),
    [
        ("   ", (None, None, None)),
        ("A357/0012/034", ("A357", "12", "34")),
        ("San Nicolo d Arcidano 3 045", ("San Nicolo d Arcidano", "3", "45")),
        ("12-0034", (None, "12", "34")),
        ("A357 10", ("A357", None, "10")),
        ("Arborea 10", ("Arborea", None, "10")),
        ("95 10", (None, "95", "10")),
        ("0042", (None, None, "42")),
    ],
)
def test_parse_particella_search_query(query: str, expected: tuple[str | None, ...]) -> None:
    parsed = gis_service._parse_particella_search_query(query)
    assert (parsed["comune"], parsed["foglio"], parsed["particella"]) == expected


def test_parse_uuid_returns_uuid_or_named_400() -> None:
    value = uuid.uuid4()
    assert gis_service._parse_uuid(str(value)) == value
    error = _http_error(lambda: gis_service._parse_uuid("not-a-uuid", "selection_id"))
    assert (error.status_code, error.detail) == (400, "selection_id non valido")
    assert _http_error(lambda: gis_service._parse_uuid(None)).detail == "id non valido"  # type: ignore[arg-type]


def test_to_float_and_visible_owner_title() -> None:
    assert gis_service._to_float(None) is None
    assert gis_service._to_float(Decimal("1.23456")) == 1.23456
    assert gis_service._to_float(Decimal("1.23456"), 2) == 1.23
    assert gis_service._is_visible_owner_title(None) is True
    assert gis_service._is_visible_owner_title("   ") is True
    assert gis_service._is_visible_owner_title("Proprieta 1/2") is True
    assert gis_service._is_visible_owner_title("Proprieta 0 / 0") is False


def _bounds_shape(geometry: dict[str, Any]) -> SimpleNamespace:
    points = [point for ring in geometry["coordinates"] for point in ring]
    lons = [point[0] for point in points]
    lats = [point[1] for point in points]
    return SimpleNamespace(bounds=(min(lons), min(lats), max(lons), max(lats)))


def _box(min_lon: float, min_lat: float, max_lon: float, max_lat: float) -> dict[str, Any]:
    ring = [[min_lon, min_lat], [max_lon, min_lat], [max_lon, max_lat], [min_lon, min_lat]]
    return {"type": "Polygon", "coordinates": [ring]}


@pytest.fixture
def bounds_shape(monkeypatch: pytest.MonkeyPatch) -> list[Any]:
    seen: list[Any] = []

    def fake_shape(geometry: Any) -> SimpleNamespace:
        seen.append(geometry)
        return _bounds_shape(geometry)

    monkeypatch.setattr(gis_service, "shape", fake_shape)
    return seen


def test_validate_geometry_bbox_accepts_sardinia_edges(bounds_shape: list[Any]) -> None:
    geometry = _box(7.8, 38.5, 10.0, 41.5)
    gis_service._validate_geometry_bbox(geometry)
    assert bounds_shape == [geometry]


@pytest.mark.parametrize(
    "geometry",
    [_box(7.79, 39, 9, 40), _box(8, 38.49, 9, 40), _box(8, 39, 10.01, 40), _box(8, 39, 9, 41.51)],
)
def test_validate_geometry_bbox_rejects_each_side_outside_sardinia(
    bounds_shape: list[Any], geometry: dict[str, Any]
) -> None:
    error = _http_error(lambda: gis_service._validate_geometry_bbox(geometry))
    assert (error.status_code, error.detail) == (
        400,
        "La geometria di selezione è fuori dall'area di interesse (Sardegna).",
    )


@pytest.mark.parametrize(
    "exception", [AttributeError("no bounds"), ValueError("bad ring"), TypeError("bad type")]
)
def test_validate_geometry_bbox_wraps_shape_errors(
    monkeypatch: pytest.MonkeyPatch, exception: Exception
) -> None:
    def broken_shape(geometry: Any) -> Any:
        raise exception

    monkeypatch.setattr(gis_service, "shape", broken_shape)
    error = _http_error(lambda: gis_service._validate_geometry_bbox({"type": "Polygon"}))
    assert (error.status_code, error.detail) == (400, f"Geometria GeoJSON non valida: {exception}")


def test_build_where_clause_without_filters_keeps_current_and_intersection() -> None:
    for filters in (None, GisFilters()):
        where, params = gis_service._build_where_clause(filters, '{"type":"Polygon"}')
        assert where == (
            "p.is_current = TRUE AND "
            "ST_Intersects(p.geometry, ST_SetSRID(ST_GeomFromGeoJSON(:geojson_str), 4326))"
        )
        assert params == {"geojson_str": '{"type":"Polygon"}'}


def test_build_where_clause_with_all_filters() -> None:
    filters = GisFilters(
        comune=0, codice_catastale=" a357 ", foglio="5", num_distretto="08", solo_anomalie=True
    )
    where, params = gis_service._build_where_clause(filters, "{}")
    conditions = [_flat(part) for part in where.split(" AND ")]
    assert conditions[:6] == [
        "p.is_current = TRUE",
        "ST_Intersects(p.geometry, ST_SetSRID(ST_GeomFromGeoJSON(:geojson_str), 4326))",
        "p.cod_comune_capacitas = :comune",
        "p.codice_catastale = :codice_catastale",
        "p.foglio = :foglio",
        "p.num_distretto = :num_distretto",
    ]
    assert "EXISTS( SELECT 1 FROM cat_anomalie a WHERE a.particella_id = p.id" in _flat(where)
    assert "a.status = 'aperta'" in where
    assert params == {
        "geojson_str": "{}",
        "comune": 0,
        "codice_catastale": "A357",
        "foglio": "5",
        "num_distretto": "08",
    }


# --------------------------------------------------------------------------- select_by_geometry


def test_select_by_geometry_sets_timeout_then_aggregates_selection(
    db: Session, bounds_shape: list[Any]
) -> None:
    row = {
        "n_totale": 201,
        "superficie_ha_totale": Decimal("12.345678"),
        "per_foglio": [
            {"foglio": 5, "n_particelle": 2, "superficie_ha": 1.236},
            {"foglio": "6", "n_particelle": "1", "superficie_ha": None},
        ],
        "per_distretto": [
            {
                "num_distretto": "08",
                "nome_distretto": "Distretto 8",
                "n_particelle": 3,
                "superficie_ha": 2.004,
            },
            {"num_distretto": 11, "n_particelle": 1, "superficie_ha": None},
        ],
        "particelle_preview": [
            {"id": "p-1", "foglio": "5", "particella": "50", "ha_anomalie": True}
        ],
        "truncated": 1,
    }
    session = PgRecordingSession(db, [FakeResult(), FakeResult(first=row)])
    filters = GisFilters(comune=95, foglio="5", num_distretto="08", solo_anomalie=True)

    result = gis_service.select_by_geometry(session, POLYGON, filters)  # type: ignore[arg-type]

    assert bounds_shape == [POLYGON]
    timeout, selection = session.statements
    assert (timeout.kind, timeout.sql, timeout.params) == (
        "text",
        "SET LOCAL statement_timeout = '10000'",
        None,
    )
    _assert_binds_supplied(timeout)
    _assert_binds_supplied(selection)
    sql = _flat(selection.sql)
    assert "ST_Intersects(p.geometry, ST_SetSRID(ST_GeomFromGeoJSON(%(geojson_str)s), 4326))" in sql
    assert "COALESCE(ST_Area(ST_Transform(p.geometry, 32632)) / 10000.0, 0) AS sup_ha" in sql
    assert (
        "p.cod_comune_capacitas = %(comune)s AND p.foglio = %(foglio)s AND p.num_distretto = %(num_distretto)s"
        in sql
    )
    assert (
        "ORDER BY codice_catastale, foglio, particella, subalterno LIMIT %(preview_limit)s" in sql
    )
    assert "t.n_totale > %(preview_limit)s AS truncated" in sql
    assert selection.params == {
        "geojson_str": json.dumps(POLYGON),
        "comune": 95,
        "foglio": "5",
        "num_distretto": "08",
        "preview_limit": 200,
    }
    assert result.n_particelle == 201
    assert result.superficie_ha == 12.35
    assert [(f.foglio, f.n_particelle, f.superficie_ha) for f in result.per_foglio] == [
        ("5", 2, 1.24),
        ("6", 1, 0.0),
    ]
    assert [
        (d.num_distretto, d.nome_distretto, d.n_particelle, d.superficie_ha)
        for d in result.per_distretto
    ] == [
        ("08", "Distretto 8", 3, 2.0),
        ("11", None, 1, 0.0),
    ]
    assert [(p.id, p.foglio, p.particella, p.ha_anomalie) for p in result.particelle] == [
        ("p-1", "5", "50", True)
    ]
    assert result.truncated is True
    assert session.remaining_results == 0


def test_select_by_geometry_handles_missing_or_empty_aggregates(
    db: Session, bounds_shape: list[Any]
) -> None:
    empty_row = {
        "n_totale": None,
        "superficie_ha_totale": None,
        "per_foglio": None,
        "per_distretto": [],
        "particelle_preview": None,
        "truncated": None,
    }
    session = PgRecordingSession(
        db, [FakeResult(), FakeResult(first=None), FakeResult(), FakeResult(first=empty_row)]
    )

    no_row = gis_service.select_by_geometry(session, POLYGON, None)  # type: ignore[arg-type]
    empty = gis_service.select_by_geometry(session, POLYGON, None)  # type: ignore[arg-type]

    for result in (no_row, empty):
        assert (result.n_particelle, result.superficie_ha, result.truncated) == (0, 0.0, False)
        assert (result.per_foglio, result.per_distretto, result.particelle) == ([], [], [])
    assert session.statements[1].params == {
        "geojson_str": json.dumps(POLYGON),
        "preview_limit": 200,
    }
    assert session.remaining_results == 0


def test_select_by_geometry_rejects_outside_sardinia_without_querying(
    db: Session, bounds_shape: list[Any]
) -> None:
    session = PgRecordingSession(db)
    error = _http_error(lambda: gis_service.select_by_geometry(session, _box(11, 39, 12, 40), None))  # type: ignore[arg-type]
    assert error.status_code == 400
    assert session.statements == []


# --------------------------------------------------------------------------- search


def _search_row(particella_id: uuid.UUID, **overrides: Any) -> dict[str, Any]:
    row: dict[str, Any] = {
        "id": str(particella_id),
        "foglio": "5",
        "particella": "50",
        "ha_anomalie": False,
    }
    row.update(overrides)
    return row


def test_search_particelle_rejects_blank_query(db: Session) -> None:
    session = PgRecordingSession(db)
    error = _http_error(
        lambda: gis_service.search_particelle(session, GisSearchRequest(query="   "))
    )  # type: ignore[arg-type]
    assert (error.status_code, error.detail) == (400, "Inserisci un termine di ricerca.")
    assert session.statements == []


def test_search_particelle_auto_tax_code_prioritizes_ruolo_and_builds_geojson(db: Session) -> None:
    by_utenza = _particella(db, foglio="1", particella="10")
    by_intestatario = _particella(db, foglio="2", particella="20")
    historic = _particella(db, foglio="3", particella="30", is_current=False)
    _utenza(db, by_utenza.id, codice_fiscale="rssmra80a01h501u ", created_at=datetime(2025, 3, 1))
    _utenza(db, historic.id, codice_fiscale=TAX_CODE, created_at=datetime(2025, 2, 1))
    _utenza(db, None, codice_fiscale=TAX_CODE)
    owner_utenza = _utenza(db, by_intestatario.id, codice_fiscale="OTHER")
    _intestatario(db, owner_utenza.id, codice_fiscale=TAX_CODE)
    _riga(db, partita_id=uuid.uuid4(), parcel_id=None, cat_particella_id=by_intestatario.id)
    db.commit()
    rows = [_search_row(by_intestatario.id, utenza_cf="OTHER"), _search_row(by_utenza.id)]
    features = [
        {
            **_search_row(by_intestatario.id),
            "geometry_json": {"type": "MultiPolygon", "coordinates": []},
        },
        {**_search_row(by_utenza.id), "geometry_json": None},
    ]
    session = PgRecordingSession(db, [FakeResult(rows=rows), FakeResult(rows=features)])

    response = gis_service.search_particelle(  # type: ignore[arg-type]
        session, GisSearchRequest(query="  rssmra80a01h501u ", limit=5)
    )

    assert response.query == "rssmra80a01h501u"
    assert (response.mode_requested, response.mode_resolved) == (
        GisSearchMode.auto,
        GisSearchMode.codice_fiscale,
    )
    assert response.total == 2
    assert [(item.id, item.match_source, item.match_value) for item in response.results] == [
        (str(by_intestatario.id), "codice_fiscale", "  rssmra80a01h501u "),
        (str(by_utenza.id), "codice_fiscale", "  rssmra80a01h501u "),
    ]
    assert response.results[0].utenza_cf == "OTHER"
    assert response.geojson == {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "geometry": {"type": "MultiPolygon", "coordinates": []},
                "properties": _search_row(by_intestatario.id),
            },
            {"type": "Feature", "geometry": None, "properties": _search_row(by_utenza.id)},
        ],
    }
    assert [statement.kind for statement in session.statements] == [
        "orm",
        "orm",
        "orm",
        "orm",
        "text",
        "text",
    ]
    assert "upper(replace(coalesce(cat_utenze_irrigue.codice_fiscale" in session.statements[0].sql
    assert "JOIN cat_utenza_intestatari" in session.statements[1].sql
    search_rows, feature_collection = session.raw_statements
    expected_ids = [str(by_intestatario.id), str(by_utenza.id)]
    for statement in (search_rows, feature_collection):
        _assert_binds_supplied(statement)
        assert statement.params == {"ids": expected_ids}
    assert "DISTINCT ON (u.particella_id)" in search_rows.sql
    assert "WHERE p.id::text = ANY(%(ids)s)" in search_rows.sql
    assert "ORDER BY array_position(%(ids)s, p.id::text)" in search_rows.sql
    assert "ST_AsGeoJSON(geometry)::json AS geometry_json" in feature_collection.sql
    assert "ORDER BY array_position(%(ids)s, id::text)" in feature_collection.sql


def test_search_particelle_auto_falls_back_to_next_mode_with_results(db: Session) -> None:
    particella = _particella(db)
    _utenza(db, particella.id, denominazione="Societa Rossi 12 Srl")
    db.commit()
    session = PgRecordingSession(
        db, [FakeResult(rows=[_search_row(particella.id)]), FakeResult(rows=[])]
    )

    response = gis_service.search_particelle(session, GisSearchRequest(query="Rossi 12"))  # type: ignore[arg-type]

    assert response.mode_resolved == GisSearchMode.denominazione
    assert [item.match_source for item in response.results] == ["denominazione"]
    assert response.geojson == {"type": "FeatureCollection", "features": []}
    assert any("ILIKE" in statement.sql for statement in session.statements)


def test_search_particelle_auto_without_matches_keeps_preferred_mode(db: Session) -> None:
    _particella(db)
    db.commit()
    session = PgRecordingSession(db)

    response = gis_service.search_particelle(session, GisSearchRequest(query="Nessuno"))  # type: ignore[arg-type]

    assert (response.mode_resolved, response.total, response.results, response.geojson) == (
        GisSearchMode.denominazione,
        0,
        [],
        None,
    )
    assert session.raw_statements == []


def test_search_particelle_explicit_mode_skips_other_modes(db: Session) -> None:
    particella = _particella(db)
    _utenza(db, particella.id, denominazione="ARBOREA 50")
    db.commit()
    session = PgRecordingSession(
        db, [FakeResult(rows=[_search_row(particella.id)]), FakeResult(rows=[])]
    )

    response = gis_service.search_particelle(  # type: ignore[arg-type]
        session, GisSearchRequest(query="95 5 50", mode=GisSearchMode.particella)
    )

    assert (response.mode_requested, response.mode_resolved) == (
        GisSearchMode.particella,
        GisSearchMode.particella,
    )
    assert [item.id for item in response.results] == [str(particella.id)]
    assert [item.match_source for item in response.results] == ["particella"]


def test_search_by_cadastral_ref_filters_comune_variants(db: Session) -> None:
    comune = CatComune(
        id=uuid.uuid4(), nome_comune="TERRALBA", codice_catastale="L122", cod_comune_capacitas=280
    )
    db.add(comune)
    arborea = _particella(db, foglio="5", particella="50")
    via_comune = _particella(
        db,
        cod_comune_capacitas=280,
        codice_catastale=None,
        nome_comune=None,
        comune_id=comune.id,
        foglio="7",
    )
    sub_b = _particella(db, foglio="5", particella="50", subalterno="2", nome_comune="ARBOREA")
    _particella(db, foglio="5", particella="50", suppressed=True)
    _particella(db, foglio="5", particella="50", is_current=False)
    _particella(db, foglio="5", particella="51")
    db.commit()

    def search(query: str, limit: int = 10) -> list[str]:
        return gis_service._search_particelle_by_cadastral_ref(db, query, limit)

    assert search("   ") == []
    arborea_ids = [str(sub_b.id), str(arborea.id)]
    assert search("95/5/50") == arborea_ids
    assert search("l122 7 50") == [str(via_comune.id)]
    assert search("terr 7 50") == [str(via_comune.id)]
    assert search("Arbo 5 50") == arborea_ids
    assert search("ARBOREA 50") == arborea_ids
    assert search("50") == [*arborea_ids, str(via_comune.id)]
    assert search("50", limit=1) == [str(sub_b.id)]


def test_search_by_denominazione_merges_sources_dedups_and_limits(db: Session) -> None:
    first = _particella(db, nome_comune="ROSSIANA", foglio="1")
    second = _particella(db, nome_comune="ARBOREA", foglio="2", cfm="X-ROSSI")
    historic = _particella(db, nome_comune="ROSSIANA", foglio="3", is_current=False)
    _utenza(db, first.id, denominazione="Rossi Mario", created_at=datetime(2025, 1, 1))
    _utenza(db, historic.id, denominazione="Rossi Luigi")
    owner_utenza = _utenza(db, second.id, denominazione="Verdi")
    _intestatario(db, owner_utenza.id, denominazione="Bianchi", comune_residenza="Rossi di sopra")
    db.commit()
    session = PgRecordingSession(db)

    ids = gis_service._search_particelle_by_denominazione(session, "rossi", 10)  # type: ignore[arg-type]

    assert ids == [str(first.id), str(second.id)]
    assert gis_service._search_particelle_by_denominazione(session, "rossi", 1) == [str(first.id)]  # type: ignore[arg-type]
    assert gis_service._search_particelle_by_denominazione(session, "  ", 10) == []  # type: ignore[arg-type]
    utenze, intestatari, particelle, current = session.statements[:4]
    assert "cat_utenze_irrigue.denominazione ILIKE" in utenze.sql
    assert "ESCAPE" in utenze.sql
    assert "cat_utenza_intestatari.comune_residenza ILIKE" in intestatari.sql
    assert "coalesce(cat_particelle.cfm" in particelle.sql
    assert "NULLS LAST" in particelle.sql
    assert "cat_particelle.is_current IS true" in current.sql


def test_search_by_denominazione_matches_partial_tax_codes(db: Session) -> None:
    by_utenza = _particella(db, foglio="1")
    by_vat = _particella(db, foglio="2")
    _utenza(db, by_utenza.id, codice_fiscale="xx 03122560927")
    owner_utenza = _utenza(db, by_vat.id)
    _intestatario(db, owner_utenza.id, partita_iva="IT03122560927")
    db.commit()

    assert gis_service._search_particelle_by_denominazione(db, "0312 2560927", 10) == [
        str(by_utenza.id),
        str(by_vat.id),
    ]


@pytest.mark.parametrize(
    ("query", "tax_pattern"),
    [
        ("rossi", "%ROSSI%"),
        ("x", "%X%"),
        ("0312\u00a02560927", "%03122560927%"),
        ("\u2003ab\u3000c_d%\t", "%ABC\\_D\\%%"),
        ("stra\u00dfe", "%STRASSE%"),
    ],
)
def test_search_by_denominazione_always_filters_by_tax_pattern(
    db: Session, monkeypatch: pytest.MonkeyPatch, query: str, tax_pattern: str
) -> None:
    statements: list[Any] = []

    def capture(_db: Session, statement: Any) -> list[str]:
        statements.append(statement)
        return []

    monkeypatch.setattr(gis_service, "_particella_id_strings", capture)

    assert gis_service._search_particelle_by_denominazione(db, query, 10) == []

    utenze, intestatari, particelle = statements
    for statement, expected_tax_clauses in ((utenze, 1), (intestatari, 2), (particelle, 0)):
        compiled = statement.compile(dialect=postgresql.dialect())
        assert list(compiled.params.values()).count(tax_pattern) == expected_tax_clauses
        assert str(compiled).count("upper(replace(coalesce(") == expected_tax_clauses
    for statement in (utenze, intestatari):
        assert "false" not in str(statement.compile(dialect=postgresql.dialect()))


def test_search_by_tax_code_limits_after_ruolo_priority(db: Session) -> None:
    plain = _particella(db, foglio="1")
    with_ruolo = _particella(db, foglio="2")
    _utenza(db, plain.id, codice_fiscale=VAT_CODE, created_at=datetime(2025, 6, 1))
    owner_utenza = _utenza(db, with_ruolo.id)
    _intestatario(db, owner_utenza.id, partita_iva=VAT_CODE)
    _riga(db, partita_id=uuid.uuid4(), parcel_id=with_ruolo.id, cat_particella_id=None)
    db.commit()

    assert gis_service._search_particelle_by_tax_code(db, "   ", 5) == []
    assert gis_service._search_particelle_by_tax_code(db, VAT_CODE, 5) == [
        str(with_ruolo.id),
        str(plain.id),
    ]
    assert gis_service._search_particelle_by_tax_code(db, VAT_CODE, 1) == [str(with_ruolo.id)]


def test_filter_current_particella_ids_dedups_caps_candidates_and_limits(db: Session) -> None:
    current = _particella(db)
    other = _particella(db, foglio="6")
    db.commit()
    session = PgRecordingSession(db)

    assert gis_service._filter_current_particella_ids(session, [], 5) == []  # type: ignore[arg-type]
    assert session.statements == []
    candidates = [str(current.id), str(uuid.uuid4()), str(current.id), str(other.id)]
    assert gis_service._filter_current_particella_ids(session, candidates, 5) == [
        str(current.id),
        str(other.id),
    ]  # type: ignore[arg-type]
    assert gis_service._filter_current_particella_ids(session, candidates, 1) == [str(current.id)]  # type: ignore[arg-type]
    assert gis_service.GIS_SEARCH_MAX_CANDIDATES == 250
    beyond_cap = [str(uuid.uuid4()) for _ in range(gis_service.GIS_SEARCH_MAX_CANDIDATES)] + [
        str(current.id)
    ]
    assert gis_service._filter_current_particella_ids(session, beyond_cap, 500) == []  # type: ignore[arg-type]
    error = _http_error(lambda: gis_service._filter_current_particella_ids(db, ["bad"], 5))
    assert (error.status_code, error.detail) == (400, "particella_id non valido")


def test_prioritize_ruolo_particella_ids_is_stable(db: Session) -> None:
    first = _particella(db, foglio="1")
    second = _particella(db, foglio="2")
    third = _particella(db, foglio="3")
    _riga(db, partita_id=uuid.uuid4(), parcel_id=None, cat_particella_id=third.id)
    _riga(db, partita_id=uuid.uuid4(), parcel_id=second.id, cat_particella_id=None)
    db.commit()

    assert gis_service._prioritize_ruolo_particella_ids(db, []) == []
    ordered = gis_service._prioritize_ruolo_particella_ids(
        db, [str(first.id), str(third.id), str(second.id)]
    )
    assert ordered == [str(third.id), str(second.id), str(first.id)]


def test_load_particelle_search_rows_skips_query_for_empty_ids(db: Session) -> None:
    session = PgRecordingSession(db)
    assert gis_service._load_particelle_search_rows(session, []) == []  # type: ignore[arg-type]
    assert session.statements == []


# --------------------------------------------------------------------------- popup: titolare


def test_load_popup_titolare_prefers_visible_intestatario(db: Session) -> None:
    particella = _particella(db)
    older = _utenza(db, particella.id, cco="CCO-OLD", anno_campagna=2024)
    latest = _utenza(db, particella.id, cco="CCO-NEW", denominazione="Utenza Rossi")
    subject_id = uuid.uuid4()
    _intestatario(
        db, latest.id, denominazione="Quota zero", titoli="Proprieta 0/0", anno_riferimento=2026
    )
    _intestatario(db, latest.id, titoli="Proprieta 1/1", anno_riferimento=2026)
    _intestatario(
        db,
        older.id,
        subject_id=subject_id,
        denominazione="Bianchi Anna",
        codice_fiscale=TAX_CODE,
        partita_iva=VAT_CODE,
        titoli="Proprieta 1/2",
        anno_riferimento=2025,
    )
    db.commit()

    titolare = gis_service._load_popup_titolare(db, particella.id)

    assert titolare is not None
    assert titolare.model_dump() == {
        "subject_id": str(subject_id),
        "subject_display_name": "Bianchi Anna",
        "cco": "CCO-OLD",
        "codice_fiscale": TAX_CODE,
        "partita_iva": VAT_CODE,
        "denominazione": "Bianchi Anna",
        "titoli": "Proprieta 1/2",
        "source": "intestatario",
    }


def test_load_popup_titolare_falls_back_to_latest_utenza(db: Session) -> None:
    particella = _particella(db)
    _utenza(db, particella.id, anno_campagna=2024, denominazione="Vecchia")
    latest = _utenza(db, particella.id, cco="CCO-1", codice_fiscale=TAX_CODE, denominazione=None)
    _intestatario(db, latest.id, partita_iva=VAT_CODE, titoli="Proprieta 0/0")
    db.commit()

    titolare = gis_service._load_popup_titolare(db, particella.id)

    assert titolare is not None
    assert titolare.model_dump() == {
        "subject_id": None,
        "subject_display_name": None,
        "cco": "CCO-1",
        "codice_fiscale": TAX_CODE,
        "partita_iva": None,
        "denominazione": None,
        "titoli": None,
        "source": "utenza",
    }


def test_load_popup_titolare_returns_none_without_identities(db: Session) -> None:
    empty = _particella(db)
    anonymous = _particella(db, foglio="6")
    _utenza(db, anonymous.id, cco="CCO-1")
    db.commit()

    assert gis_service._load_popup_titolare(db, empty.id) is None
    assert gis_service._load_popup_titolare(db, anonymous.id) is None


def test_load_popup_titolare_reads_owners_only_of_the_latest_25_utenze(db: Session) -> None:
    particella = _particella(db)
    beyond_limit = _utenza(db, particella.id, anno_campagna=1999, cco="CCO-OUT")
    _intestatario(db, beyond_limit.id, denominazione="Fuori limite", anno_riferimento=2030)
    for year in range(2000, 2025):
        _utenza(db, particella.id, anno_campagna=year, cco=f"CCO-{year}")
    _utenza(db, particella.id, anno_campagna=2025, cco="CCO-LAST", codice_fiscale=TAX_CODE)
    db.commit()
    session = PgRecordingSession(db)

    titolare = gis_service._load_popup_titolare(session, particella.id)  # type: ignore[arg-type]

    assert titolare is not None
    assert titolare.model_dump() == {
        "subject_id": None,
        "subject_display_name": None,
        "cco": "CCO-LAST",
        "codice_fiscale": TAX_CODE,
        "partita_iva": None,
        "denominazione": None,
        "titoli": None,
        "source": "utenza",
    }
    assert [statement.kind for statement in session.statements] == ["orm", "orm"]
    utenze_sql, intestatari_sql = (_flat(statement.sql) for statement in session.statements)
    assert "FROM cat_utenze_irrigue" in utenze_sql
    assert utenze_sql.endswith(
        "ORDER BY cat_utenze_irrigue.anno_campagna DESC, cat_utenze_irrigue.created_at DESC "
        "LIMIT %(param_1)s"
    )
    assert "FROM cat_utenza_intestatari" in intestatari_sql
    assert "cat_utenza_intestatari.utenza_id IN (__[POSTCOMPILE_utenza_id_1])" in intestatari_sql
    assert intestatari_sql.endswith(
        "ORDER BY cat_utenza_intestatari.anno_riferimento DESC, "
        "cat_utenza_intestatari.data_agg DESC, cat_utenza_intestatari.collected_at DESC"
    )


def test_popup_titolare_from_anagrafica_owner_variants() -> None:
    company = gis_service._popup_titolare_from_anagrafica_owner(
        SimpleNamespace(codice_fiscale=f" {VAT_CODE} ", ragione_sociale="Laore Sardegna")
    )
    assert company is not None
    assert company.model_dump() == {
        "subject_id": None,
        "subject_display_name": "Laore Sardegna",
        "cco": None,
        "codice_fiscale": VAT_CODE,
        "partita_iva": VAT_CODE,
        "denominazione": "Laore Sardegna",
        "titoli": None,
        "source": "capacitas",
    }
    person = gis_service._popup_titolare_from_anagrafica_owner(
        SimpleNamespace(
            codice_fiscale=TAX_CODE, cognome="Rossi", nome=" Mario ", source="anagrafica"
        )
    )
    assert person is not None
    assert (person.subject_id, person.denominazione, person.partita_iva, person.source) == (
        None,
        "Rossi Mario",
        None,
        "anagrafica",
    )
    surname_only = gis_service._popup_titolare_from_anagrafica_owner(
        SimpleNamespace(denominazione=None, cognome="Verdi")
    )
    assert surname_only is not None
    assert (surname_only.codice_fiscale, surname_only.subject_display_name) == (None, "Verdi")
    named = gis_service._popup_titolare_from_anagrafica_owner(
        SimpleNamespace(denominazione="Ditta", ragione_sociale="X")
    )
    assert named is not None and named.denominazione == "Ditta"
    assert (
        gis_service._popup_titolare_from_anagrafica_owner(
            SimpleNamespace(nome="  ", codice_fiscale="")
        )
        is None
    )


@dataclass
class LiveScenario:
    owners: list[Any]
    dirty: bool = False
    error: Exception | None = None
    on_enrich: Callable[[CatParticella], None] | None = None


@pytest.fixture
def capacitas_live(monkeypatch: pytest.MonkeyPatch) -> dict[str, Any]:
    state: dict[str, Any] = {
        "scenario": LiveScenario(owners=[]),
        "resolvers": [],
        "build_calls": [],
    }

    class FakeResolver:
        def __init__(self, session: Any) -> None:
            self.session = session
            self.dirty = False
            self.closed = False
            self.enriched: list[Any] = []
            state["resolvers"].append(self)

        async def enrich_match(self, particella: CatParticella, match: Any) -> Any:
            scenario: LiveScenario = state["scenario"]
            self.enriched.append((particella.id, match))
            self.dirty = scenario.dirty
            if scenario.on_enrich is not None:
                scenario.on_enrich(particella)
            if scenario.error is not None:
                raise scenario.error
            return SimpleNamespace(intestatari=scenario.owners)

        async def close(self) -> None:
            self.closed = True

    def fake_build_match(
        session: Any, particella: CatParticella, *, presente_in_catasto_consorzio: bool
    ) -> Any:
        state["build_calls"].append((particella.id, presente_in_catasto_consorzio))
        return SimpleNamespace(intestatari=[], base=True)

    def fake_presence(session: Any, particella_ids: set[uuid.UUID]) -> set[uuid.UUID]:
        state["presence_ids"] = set(particella_ids)
        return set(particella_ids)

    monkeypatch.setattr(anagrafica_routes, "_CapacitasLiveResolver", FakeResolver)
    monkeypatch.setattr(anagrafica_routes, "_build_match", fake_build_match)
    monkeypatch.setattr(
        anagrafica_routes, "_load_consorzio_presence_by_particella_ids", fake_presence
    )
    return state


def test_capacitas_live_commits_dirty_resolver_and_returns_first_valid_owner(
    db: Session, capacitas_live: dict[str, Any]
) -> None:
    particella = _particella(db)
    db.commit()
    capacitas_live["scenario"] = LiveScenario(
        owners=[
            SimpleNamespace(nome=" "),
            SimpleNamespace(denominazione="Rossi Mario", codice_fiscale=TAX_CODE),
        ],
        dirty=True,
    )
    session = PgRecordingSession(db)

    titolare = asyncio.run(gis_service._load_popup_titolare_capacitas_live(session, particella))  # type: ignore[arg-type]

    assert titolare is not None
    assert (titolare.denominazione, titolare.codice_fiscale, titolare.source) == (
        "Rossi Mario",
        TAX_CODE,
        "capacitas",
    )
    (resolver,) = capacitas_live["resolvers"]
    assert resolver.session is session
    assert (resolver.dirty, resolver.closed) == (False, True)
    assert capacitas_live["build_calls"] == [(particella.id, True)]
    assert capacitas_live["presence_ids"] == {particella.id}
    assert resolver.enriched[0][1].base is True
    assert (session.commits, session.rollbacks) == (1, 0)


def test_capacitas_live_returns_none_when_no_owner_is_usable(
    db: Session, capacitas_live: dict[str, Any]
) -> None:
    particella = _particella(db)
    db.commit()
    capacitas_live["scenario"] = LiveScenario(owners=[SimpleNamespace(cognome=None)])
    session = PgRecordingSession(db)

    assert asyncio.run(gis_service._load_popup_titolare_capacitas_live(session, particella)) is None  # type: ignore[arg-type]
    assert (session.commits, session.rollbacks) == (0, 0)
    assert capacitas_live["resolvers"][0].closed is True


@pytest.mark.parametrize(("dirty", "expected_rollbacks"), [(True, 1), (False, 0)])
def test_capacitas_live_failure_rolls_back_dirty_state_and_logs(
    db: Session,
    capacitas_live: dict[str, Any],
    caplog: pytest.LogCaptureFixture,
    dirty: bool,
    expected_rollbacks: int,
) -> None:
    particella = _particella(db)
    db.commit()
    capacitas_live["scenario"] = LiveScenario(
        owners=[], dirty=dirty, error=RuntimeError("capacitas down")
    )
    session = PgRecordingSession(db)

    with caplog.at_level(logging.WARNING, logger=gis_service.__name__):
        result = asyncio.run(gis_service._load_popup_titolare_capacitas_live(session, particella))  # type: ignore[arg-type]

    assert result is None
    assert (session.commits, session.rollbacks) == (0, expected_rollbacks)
    (resolver,) = capacitas_live["resolvers"]
    assert (resolver.dirty, resolver.closed) == (False, True)
    assert (
        f"Capacitas live popup fallback failed: particella_id={particella.id} err=capacitas down"
        in caplog.messages
    )


# --------------------------------------------------------------------------- popup: ruolo


def test_ruolo_summary_exact_rows_accumulate_and_count_subalterni(db: Session) -> None:
    particella = _particella(db, subalterno="7")
    parcel_id = _parcel(db, subalterno="7")
    partita_id = _avviso_partita(db, codice_partita="000000001/00000")
    _riga(
        db,
        partita_id=partita_id,
        parcel_id=parcel_id,
        subalterno="7",
        coltura="MAIS",
        domanda_irrigua="D1",
        sup_catastale_ha=Decimal("0.1234"),
        sup_irrigata_ha=Decimal("0.1"),
        importo_manut=Decimal("10.10"),
        importo_irrig=Decimal("5.05"),
        importo_ist=Decimal("1.00"),
    )
    _riga(db, partita_id=partita_id, parcel_id=parcel_id, subalterno="", coltura="ERBA")
    _riga(
        db,
        partita_id=partita_id,
        parcel_id=_parcel(db, subalterno="8"),
        importo_manut=Decimal("99"),
    )
    db.commit()

    summary = gis_service._load_particella_ruolo_summary(db, particella)

    assert summary is not None
    assert (
        summary.source_mode,
        summary.anno_tributario_latest,
        summary.n_righe,
        summary.n_subalterni,
    ) == (
        "exact",
        2025,
        2,
        1,
    )
    assert summary.anno_tributario_richiesto == datetime.now().year
    assert (summary.sup_catastale_ha_totale, summary.sup_irrigata_ha_totale) == (0.1234, 0.1)
    assert (
        summary.importo_manut_euro_totale,
        summary.importo_irrig_euro_totale,
        summary.importo_ist_euro_totale,
        summary.importo_totale_euro,
    ) == (10.1, 5.05, 1.0, 16.15)
    assert [
        (item.coltura, item.importo_totale_euro, item.codice_cnc) for item in summary.items
    ] == [
        ("ERBA", None, "CNC-000000001/00000"),
        ("MAIS", 16.15, "CNC-000000001/00000"),
    ]


def test_ruolo_summary_exact_without_values_returns_null_totals(db: Session) -> None:
    particella = _particella(db)
    partita_id = _avviso_partita(db, codice_partita="000000001/00000")
    _riga(db, partita_id=partita_id, parcel_id=_parcel(db), cat_particella_id=particella.id)
    db.commit()

    summary = gis_service._load_particella_ruolo_summary(db, particella)

    assert summary is not None
    assert summary.source_mode == "exact"
    assert summary.n_subalterni == 0
    assert (
        summary.sup_catastale_ha_totale,
        summary.sup_irrigata_ha_totale,
        summary.importo_manut_euro_totale,
        summary.importo_irrig_euro_totale,
        summary.importo_ist_euro_totale,
        summary.importo_totale_euro,
    ) == (None, None, None, None, None, None)


def test_ruolo_summary_falls_back_when_exact_year_has_no_joinable_rows(db: Session) -> None:
    particella = _particella(db)
    _riga(db, partita_id=uuid.uuid4(), parcel_id=_parcel(db), cat_particella_id=particella.id)
    _utenza(db, particella.id, codice_fiscale=TAX_CODE)
    _avviso_partita(db, codice_partita="000000009/00000", importo_0648=Decimal("12.34"))
    db.commit()

    summary = gis_service._load_particella_ruolo_summary(db, particella)

    assert summary is not None
    assert summary.source_mode == "subject_comune_fallback"
    assert summary.importo_manut_euro_totale == 12.34


def test_ruolo_summary_fallback_by_subject_and_comune(db: Session) -> None:
    particella = _particella(db, nome_comune=" arborea ")
    _utenza(db, particella.id, codice_fiscale="   ", created_at=datetime(2025, 3, 1))
    _utenza(db, particella.id, codice_fiscale=TAX_CODE.lower(), created_at=datetime(2025, 2, 1))
    owner_utenza = _utenza(db, particella.id)
    _intestatario(
        db, owner_utenza.id, codice_fiscale=f"{TAX_CODE[:6]} {TAX_CODE[6:]}", partita_iva=None
    )
    _intestatario(db, owner_utenza.id, codice_fiscale=None, partita_iva=VAT_CODE)
    _avviso_partita(db, codice_partita="000000002/00000", codice_fiscale=VAT_CODE)
    _avviso_partita(
        db,
        codice_partita="000000001/00000",
        codice_fiscale=TAX_CODE,
        importo_0648=Decimal("10.10"),
        importo_0668=Decimal("2.20"),
        importo_0985=Decimal("0.30"),
    )
    _avviso_partita(db, codice_partita="000000003/00000", anno=2024, importo_0648=Decimal("99"))
    _avviso_partita(
        db, codice_partita="000000004/00000", comune_nome="TERRALBA", importo_0648=Decimal("99")
    )
    with_detail = _avviso_partita(db, codice_partita="000000005/00000", importo_0648=Decimal("99"))
    _riga(db, partita_id=with_detail, parcel_id=None, cat_particella_id=None)
    db.commit()

    assert gis_service._load_particella_tax_identifiers(db, particella.id) == [TAX_CODE, VAT_CODE]
    summary = gis_service._load_particella_ruolo_summary(db, particella)

    assert summary is not None
    assert (
        summary.source_mode,
        summary.anno_tributario_latest,
        summary.n_righe,
        summary.n_subalterni,
    ) == (
        "subject_comune_fallback",
        2025,
        2,
        0,
    )
    assert (
        summary.source_note
        == "Dettaglio particelle assente nel file ruolo; match inferito per soggetto e comune."
    )
    assert (
        summary.importo_manut_euro_totale,
        summary.importo_irrig_euro_totale,
        summary.importo_ist_euro_totale,
        summary.importo_totale_euro,
    ) == (10.1, 2.2, 0.3, 12.6)
    assert [
        (item.codice_partita, item.importo_totale_euro, item.anno_tributario)
        for item in summary.items
    ] == [
        ("000000001/00000", 12.6, 2025),
        ("000000002/00000", None, 2025),
    ]


def test_ruolo_summary_fallback_totals_accumulate_per_column_in_row_order(db: Session) -> None:
    particella = _particella(db)
    _utenza(db, particella.id, codice_fiscale=TAX_CODE)
    _avviso_partita(db, codice_partita="000000001/00000", importo_0648=Decimal("0.1"))
    _avviso_partita(
        db,
        codice_partita="000000002/00000",
        importo_0648=Decimal("0.2"),
        importo_0668=Decimal("1.005"),
    )
    _avviso_partita(db, codice_partita="000000003/00000")
    _avviso_partita(db, codice_partita="000000004/00000", importo_0648=Decimal("0.7"))
    db.commit()

    summary = gis_service._load_particella_ruolo_summary(db, particella)

    assert summary is not None
    assert (
        summary.source_mode,
        summary.n_righe,
        summary.sup_catastale_ha_totale,
        summary.sup_irrigata_ha_totale,
    ) == ("subject_comune_fallback", 4, None, None)
    assert (
        summary.importo_manut_euro_totale,
        summary.importo_irrig_euro_totale,
        summary.importo_ist_euro_totale,
        summary.importo_totale_euro,
    ) == (1.0, 1.0, None, 2.0)
    assert [
        (
            item.codice_partita,
            item.importo_manut_euro,
            item.importo_irrig_euro,
            item.importo_totale_euro,
        )
        for item in summary.items
    ] == [
        ("000000001/00000", 0.1, None, 0.1),
        ("000000002/00000", 0.2, 1.0, 1.2),
        ("000000003/00000", None, None, None),
        ("000000004/00000", 0.7, None, 0.7),
    ]


def test_ruolo_summary_fallback_returns_none_without_match(db: Session) -> None:
    no_identifiers = _particella(db, foglio="1")
    no_comune = _particella(db, foglio="2", nome_comune="  ")
    no_avvisi = _particella(db, foglio="3")
    for particella in (no_comune, no_avvisi):
        _utenza(db, particella.id, codice_fiscale=TAX_CODE)
    _avviso_partita(db, codice_partita="000000001/00000", codice_fiscale=VAT_CODE)
    db.commit()

    for particella in (no_identifiers, no_comune, no_avvisi):
        assert gis_service._load_particella_ruolo_summary(db, particella) is None


def test_ruolo_summary_fallback_returns_none_when_selected_year_rows_disappear(db: Session) -> None:
    """Defensive guard: the rows query runs after MAX(anno) and can see a concurrent delete."""
    particella = _particella(db)
    _utenza(db, particella.id, codice_fiscale=TAX_CODE)
    _avviso_partita(db, codice_partita="000000001/00000", importo_0648=Decimal("1"))
    db.commit()
    session = PgRecordingSession(db, orm_overrides={"SELECT ruolo_partite.id": FakeResult(rows=[])})

    assert gis_service._load_particella_ruolo_summary(session, particella) is None  # type: ignore[arg-type]
    assert session.remaining_results == 0
    assert "max(ruolo_avvisi.anno_tributario)" in session.statements[-2].sql


# --------------------------------------------------------------------------- popup: composition


def test_load_popup_swapped_capacitas(db: Session) -> None:
    swapped = _particella(db, foglio="1")
    orphan = _particella(db, foglio="2")
    plain = _particella(db, foglio="3")
    parcel_old = _parcel(db, comune_codice="L122", comune_nome="TERRALBA", subalterno="2")
    parcel_new = _parcel(db, comune_codice="L122", comune_nome="TERRALBA", subalterno=None)
    for anno, parcel_id in ((2024, parcel_old), (2025, parcel_old), (2025, parcel_new)):
        _riga(
            db,
            partita_id=uuid.uuid4(),
            parcel_id=parcel_id,
            anno=anno,
            cat_particella_id=swapped.id,
            cat_particella_match_reason="swapped_arborea_terralba",
            cat_particella_match_confidence="high",
        )
    _riga(
        db,
        partita_id=uuid.uuid4(),
        parcel_id=None,
        cat_particella_id=orphan.id,
        cat_particella_match_reason="swapped_arborea_terralba",
    )
    _riga(
        db,
        partita_id=uuid.uuid4(),
        parcel_id=parcel_new,
        cat_particella_id=plain.id,
        cat_particella_match_reason="x",
    )
    db.commit()

    result = gis_service._load_popup_swapped_capacitas(db, swapped.id)

    assert result is not None
    assert result.model_dump() == {
        "source_codice_catastale": "L122",
        "source_comune_nome": "TERRALBA",
        "source_foglio": "5",
        "source_particella": "50",
        "source_subalterno": None,
        "anno_tributario_latest": 2025,
        "match_confidence": "high",
        "match_reason": "swapped_arborea_terralba",
        "n_righe_ruolo": 3,
    }
    assert gis_service._load_popup_swapped_capacitas(db, orphan.id) is None
    assert gis_service._load_popup_swapped_capacitas(db, plain.id) is None


@pytest.mark.parametrize(
    ("overrides", "particella_id", "status_code", "detail"),
    [
        ({}, "not-a-uuid", 400, "particella_id non valido"),
        ({}, str(uuid.UUID(int=1)), 404, "Particella non trovata"),
        ({"is_current": False}, None, 404, "Particella non trovata"),
        ({"suppressed": True}, None, 404, "Particella GIS soppressa"),
        ({"cod_comune_capacitas": 0}, None, 404, "Particella GIS incompleta o non operativa"),
        ({"codice_catastale": None}, None, 404, "Particella GIS incompleta o non operativa"),
        ({"foglio": " "}, None, 404, "Particella GIS incompleta o non operativa"),
        ({"particella": ""}, None, 404, "Particella GIS incompleta o non operativa"),
    ],
)
def test_get_popup_data_rejects_invalid_or_non_operational_particelle(
    db: Session, overrides: dict[str, Any], particella_id: str | None, status_code: int, detail: str
) -> None:
    particella = _particella(db, **overrides)
    db.commit()
    target = particella_id or str(particella.id)

    error = _http_error(lambda: asyncio.run(gis_service.get_popup_data(db, target)))

    assert (error.status_code, error.detail) == (status_code, detail)


def test_get_popup_data_composes_exact_ruolo_anomalie_and_swapped(
    db: Session, capacitas_live: dict[str, Any]
) -> None:
    particella = _particella(
        db,
        cfm="CFM-1",
        subalterno="7",
        superficie_mq=Decimal("1234.50"),
        superficie_grafica_mq=Decimal("1200.25"),
    )
    utenza = _utenza(
        db, particella.id, cco="CCO-9", denominazione="Rossi Mario", codice_fiscale=TAX_CODE
    )
    other_utenza = _utenza(db, None)
    anomalie = [
        CatAnomalia(
            id=uuid.uuid4(),
            particella_id=particella.id if index % 2 == 0 else None,
            utenza_id=utenza.id if index % 2 else None,
            anno_campagna=2025,
            tipo=f"TIPO-{index}",
            severita="alta",
            status="aperta",
            created_at=datetime(2025, 1, 1 + index),
        )
        for index in range(7)
    ]
    closed = CatAnomalia(
        id=uuid.uuid4(),
        particella_id=particella.id,
        tipo="CHIUSA",
        severita="bassa",
        status="chiusa",
    )
    elsewhere = CatAnomalia(
        id=uuid.uuid4(), utenza_id=other_utenza.id, tipo="ALTRA", severita="bassa", status="aperta"
    )
    db.add_all([*anomalie, closed, elsewhere])
    partita_id = _avviso_partita(db, codice_partita="000000001/00000")
    _riga(
        db,
        partita_id=partita_id,
        parcel_id=_parcel(db, subalterno="7"),
        importo_manut=Decimal("3.50"),
    )
    _riga(
        db,
        partita_id=uuid.uuid4(),
        parcel_id=_parcel(db, comune_codice="L122"),
        cat_particella_id=particella.id,
        cat_particella_match_reason="swapped_arborea_terralba",
    )
    db.commit()
    session = PgRecordingSession(db)

    popup = asyncio.run(gis_service.get_popup_data(session, str(particella.id)))  # type: ignore[arg-type]

    assert (popup.id, popup.cfm, popup.cod_comune_capacitas, popup.cod_comune_istat) == (
        str(particella.id),
        "CFM-1",
        95,
        95,
    )
    assert (popup.superficie_mq, popup.superficie_grafica_mq, popup.source_type) == (
        1234.5,
        1200.25,
        "test",
    )
    assert (popup.is_current, popup.suppressed, popup.num_distretto, popup.nome_distretto) == (
        True,
        False,
        "08",
        "Distretto 8",
    )
    assert popup.missing_fields == []
    assert popup.n_anomalie_aperte == 7
    assert [item.tipo for item in popup.anomalie_aperte] == [
        f"TIPO-{index}" for index in range(6, 0, -1)
    ]
    assert popup.titolare is not None
    assert (popup.titolare.source, popup.titolare.cco) == ("utenza", "CCO-9")
    assert (popup.ha_ruolo, popup.ha_ruolo_inferito) == (True, False)
    assert popup.ruolo_summary is not None
    assert (popup.ruolo_summary.source_mode, popup.ruolo_summary.importo_totale_euro) == (
        "exact",
        3.5,
    )
    assert popup.swapped_capacitas is not None
    assert (
        popup.swapped_capacitas.source_codice_catastale,
        popup.swapped_capacitas.n_righe_ruolo,
    ) == ("L122", 1)
    assert capacitas_live["resolvers"] == []
    assert session.raw_statements == []
    count_statement = session.statements[0]
    assert "count(cat_anomalie.id)" in count_statement.sql
    assert "LEFT OUTER JOIN cat_utenze_irrigue" in count_statement.sql
    assert "LIMIT %(param_1)s" in session.statements[1].sql


def test_get_popup_data_marks_inferred_ruolo_and_missing_distretto(
    db: Session, capacitas_live: dict[str, Any]
) -> None:
    particella = _particella(db, num_distretto=" ", superficie_mq=None, superficie_grafica_mq=None)
    _utenza(db, particella.id, codice_fiscale=TAX_CODE, denominazione="Rossi Mario")
    _avviso_partita(db, codice_partita="000000001/00000", importo_0648=Decimal("4"))
    db.commit()

    popup = asyncio.run(gis_service.get_popup_data(db, str(particella.id)))

    assert (popup.superficie_mq, popup.superficie_grafica_mq) == (None, None)
    assert popup.missing_fields == ["distretto"]
    assert (popup.ha_ruolo, popup.ha_ruolo_inferito) == (False, True)
    assert (
        popup.ruolo_summary is not None
        and popup.ruolo_summary.source_mode == "subject_comune_fallback"
    )
    assert (popup.n_anomalie_aperte, popup.anomalie_aperte, popup.swapped_capacitas) == (
        0,
        [],
        None,
    )
    assert capacitas_live["resolvers"] == []


def test_get_popup_data_uses_capacitas_live_titolare_when_local_owner_missing(
    db: Session, capacitas_live: dict[str, Any]
) -> None:
    particella = _particella(db, nome_comune=None)
    db.commit()
    capacitas_live["scenario"] = LiveScenario(owners=[SimpleNamespace(denominazione="Live Owner")])

    popup = asyncio.run(gis_service.get_popup_data(db, str(particella.id)))

    assert popup.titolare is not None
    assert (popup.titolare.denominazione, popup.titolare.source) == ("Live Owner", "capacitas")
    assert popup.missing_fields == ["comune"]
    assert (popup.ha_ruolo, popup.ha_ruolo_inferito, popup.ruolo_summary) == (False, False, None)


def test_get_popup_data_reports_fields_cleared_by_live_sync(
    db: Session, capacitas_live: dict[str, Any]
) -> None:
    """Defensive post-sync check: today no live writer clears the cadastral key (the resolver
    and the SCD2 imports never mutate it), so this state is simulated by the fake resolver.
    The test pins how missing fields are reported if a future sync ever did."""
    particella = _particella(db, num_distretto=None)
    db.commit()

    def clear_cadastral_key(target: CatParticella) -> None:
        target.codice_catastale = None
        target.foglio = " "
        target.particella = ""

    capacitas_live["scenario"] = LiveScenario(owners=[], dirty=True, on_enrich=clear_cadastral_key)
    session = PgRecordingSession(db)

    popup = asyncio.run(gis_service.get_popup_data(session, str(particella.id)))  # type: ignore[arg-type]

    assert popup.missing_fields == [
        "codice catastale",
        "foglio",
        "particella",
        "distretto",
        "titolare",
    ]
    assert (popup.codice_catastale, popup.foglio, popup.particella) == (None, " ", "")
    assert popup.titolare is None
    assert session.commits == 1


def test_get_popup_data_lists_every_missing_field_in_order_and_floats_surfaces(
    db: Session, capacitas_live: dict[str, Any]
) -> None:
    """Pins the full missing_fields order (same simulated live-sync state as above) and the
    Decimal -> float conversion of both surfaces, with num_distretto passed through as stored."""
    particella = _particella(
        db,
        nome_comune="  ",
        num_distretto="",
        superficie_mq=Decimal("10.25"),
        superficie_grafica_mq=Decimal("0"),
    )
    db.commit()

    def clear_cadastral_key(target: CatParticella) -> None:
        target.codice_catastale = " "
        target.foglio = ""
        target.particella = "  "

    capacitas_live["scenario"] = LiveScenario(owners=[], dirty=True, on_enrich=clear_cadastral_key)

    popup = asyncio.run(gis_service.get_popup_data(db, str(particella.id)))

    assert popup.missing_fields == [
        "comune",
        "codice catastale",
        "foglio",
        "particella",
        "distretto",
        "titolare",
    ]
    assert (popup.nome_comune, popup.num_distretto) == ("  ", "")
    assert (popup.superficie_mq, popup.superficie_grafica_mq) == (10.25, 0.0)
    assert type(popup.superficie_mq) is float
    assert type(popup.superficie_grafica_mq) is float


@pytest.mark.parametrize(
    ("source_mode", "expected_flags"),
    [
        (None, (False, False)),
        ("exact", (True, False)),
        ("subject_comune_fallback", (False, True)),
        ("EXACT", (False, True)),
        ("", (False, True)),
    ],
)
def test_get_popup_data_derives_ruolo_flags_from_summary_source_mode(
    db: Session,
    capacitas_live: dict[str, Any],
    monkeypatch: pytest.MonkeyPatch,
    source_mode: str | None,
    expected_flags: tuple[bool, bool],
) -> None:
    """None summary -> no flags; only the literal "exact" mode is an exact match, any other
    mode (case-sensitive) is inferred. Flags are real bools; payload key order is pinned."""
    summary = (
        None
        if source_mode is None
        else ParticellaPopupRuoloSummary(
            anno_tributario_latest=2025, source_mode=source_mode, n_righe=1, n_subalterni=0
        )
    )
    monkeypatch.setattr(gis_service, "_load_particella_ruolo_summary", lambda _db, _p: summary)
    particella = _particella(db, num_distretto="8")
    _utenza(db, particella.id, codice_fiscale=TAX_CODE, denominazione="Rossi Mario")
    db.commit()

    popup = asyncio.run(gis_service.get_popup_data(db, str(particella.id)))

    assert (popup.ha_ruolo, popup.ha_ruolo_inferito) == expected_flags
    assert type(popup.ha_ruolo) is bool
    assert type(popup.ha_ruolo_inferito) is bool
    assert popup.ruolo_summary is summary
    assert popup.num_distretto == "8"
    assert popup.missing_fields == []
    assert list(popup.model_dump()) == [
        "id",
        "cfm",
        "cod_comune_capacitas",
        "cod_comune_istat",
        "codice_catastale",
        "nome_comune",
        "foglio",
        "particella",
        "subalterno",
        "superficie_mq",
        "superficie_grafica_mq",
        "source_type",
        "is_current",
        "suppressed",
        "num_distretto",
        "nome_distretto",
        "missing_fields",
        "n_anomalie_aperte",
        "titolare",
        "ha_ruolo",
        "ha_ruolo_inferito",
        "ruolo_summary",
        "swapped_capacitas",
        "anomalie_aperte",
    ]


# --------------------------------------------------------------------------- delivery points


def test_get_delivery_point_popup_data(db: Session) -> None:
    point = CatDeliveryPoint(
        id=uuid.uuid4(),
        distretto_code="08",
        punto_consegna_code="PC-1",
        tipologia="Idrante",
        tipo="A",
        cod_cont="C-1",
        photo_ref="photo.jpg",
        has_meter=True,
        source_file="punti.xlsx",
        source_updated_at=datetime(2026, 1, 2, 3, 4),
        source_x=Decimal("1489123.456"),
        source_y=Decimal("4412345.678"),
        source_payload_json={"raw": 1},
    )
    bare = CatDeliveryPoint(
        id=uuid.uuid4(), distretto_code="11", punto_consegna_code="PC-2", has_meter=False
    )
    inactive = CatDeliveryPoint(
        id=uuid.uuid4(), distretto_code="18", punto_consegna_code="PC-3", is_active=False
    )
    db.add_all([point, bare, inactive])
    db.add_all(
        [
            CatMeterReading(
                id=uuid.uuid4(), anno=2025, punto_consegna="PC-1", delivery_point_id=point.id
            ),
            CatMeterReading(
                id=uuid.uuid4(), anno=2026, punto_consegna="PC-1", delivery_point_id=point.id
            ),
            CatMeterReading(
                id=uuid.uuid4(), anno=2026, punto_consegna="PC-2", delivery_point_id=None
            ),
        ]
    )
    db.commit()

    popup = gis_service.get_delivery_point_popup_data(db, str(point.id))
    assert popup.model_dump() == {
        "id": str(point.id),
        "distretto_code": "08",
        "punto_consegna_code": "PC-1",
        "tipologia": "Idrante",
        "tipo": "A",
        "cod_cont": "C-1",
        "photo_ref": "photo.jpg",
        "has_meter": True,
        "source_dataset": "2026_DEF",
        "source_file": "punti.xlsx",
        "source_updated_at": datetime(2026, 1, 2, 3, 4),
        "source_x": 1489123.456,
        "source_y": 4412345.678,
        "linked_meter_readings_count": 2,
        "source_payload_json": {"raw": 1},
    }
    bare_popup = gis_service.get_delivery_point_popup_data(db, str(bare.id))
    assert (bare_popup.source_x, bare_popup.source_y, bare_popup.has_meter) == (None, None, False)
    assert bare_popup.linked_meter_readings_count == 0
    for target, status_code, detail in (
        ("bad", 400, "delivery_point_id non valido"),
        (str(uuid.uuid4()), 404, "Punto di consegna non trovato"),
        (str(inactive.id), 404, "Punto di consegna non trovato"),
    ):
        error = _http_error(
            lambda target=target: gis_service.get_delivery_point_popup_data(db, target)
        )
        assert (error.status_code, error.detail) == (status_code, detail)


# --------------------------------------------------------------------------- white company reports


def test_whitecompany_filter_conditions_ignore_blank_filters() -> None:
    assert (
        len(
            gis_service._whitecompany_report_filter_conditions(
                date_from=None, date_to=None, tipologia="  ", operatore=None
            )
        )
        == 1
    )
    conditions = gis_service._whitecompany_report_filter_conditions(
        date_from=date(2026, 7, 1),
        date_to=date(2026, 7, 31),
        tipologia=" Sfalcio ",
        operatore=" Mario ",
    )
    compiled = [
        str(condition.compile(dialect=postgresql.dialect(), compile_kwargs={"literal_binds": True}))
        for condition in conditions
    ]
    assert compiled == [
        "field_report.source_system = 'white'",
        "field_report.created_at >= '2026-07-01 00:00:00'",
        "field_report.created_at < '2026-08-01 00:00:00'",
        "lower(field_report_category.name) = 'sfalcio'",
        "lower(field_report.reporter_name) = 'mario'",
    ]


def test_whitecompany_reports_layer_without_filters_truncates_and_lists_options(
    db: Session,
) -> None:
    user = ApplicationUser(
        username="gis-reports",
        email="gis-reports@example.local",
        password_hash="hash",
        role=ApplicationUserRole.ADMIN.value,
        is_active=True,
    )
    perdita = FieldReportCategory(code="perdita", name="perdita", is_active=True)
    blank = FieldReportCategory(code="blank", name="  ", is_active=True)
    severity = FieldReportSeverity(code="normal", name="Normale", rank_order=10, is_active=True)
    db.add_all([user, perdita, blank, severity])
    db.flush()
    case_id = uuid.uuid4()
    newest_id = uuid.uuid4()

    def report(number: str, category: FieldReportCategory, **values: Any) -> FieldReport:
        return FieldReport(
            report_number=number,
            reporter_user_id=user.id,
            category_id=category.id,
            severity_id=severity.id,
            title=f"Report {number}",
            status="open",
            **values,
        )

    db.add_all(
        [
            report(
                "W-1",
                perdita,
                id=newest_id,
                source_system="white",
                reporter_name="zeta",
                latitude=Decimal("39.9"),
                longitude=Decimal("8.6"),
                internal_case_id=case_id,
                created_at=datetime(2026, 7, 12, 8, 0),
            ),
            report(
                "W-2",
                blank,
                source_system="white",
                reporter_name="Alfa",
                latitude=Decimal("39.8"),
                longitude=Decimal("8.5"),
                created_at=datetime(2026, 7, 11, 8, 0),
            ),
            report(
                "W-3",
                perdita,
                source_system="white",
                reporter_name=None,
                created_at=datetime(2026, 7, 10),
            ),
            report(
                "W-4",
                perdita,
                source_system="white",
                latitude=Decimal("95"),
                longitude=Decimal("8.5"),
            ),
            report(
                "G-1",
                perdita,
                source_system="gaia",
                reporter_name="Gaia",
                latitude=Decimal("1"),
                longitude=Decimal("1"),
            ),
        ]
    )
    db.commit()

    result = gis_service.get_whitecompany_reports_layer(db, limit=1)

    assert (
        result.stats.total,
        result.stats.mapped,
        result.stats.unmapped,
        result.stats.truncated,
    ) == (4, 2, 2, True)
    assert result.tipologie == ["perdita"]
    assert result.operatori == ["Alfa", "zeta"]
    (feature,) = result.geojson["features"]
    assert feature["geometry"] == {"type": "Point", "coordinates": [8.6, 39.9]}
    assert feature["properties"]["id"] == str(newest_id)
    assert feature["properties"]["case_id"] == str(case_id)
    assert feature["properties"]["created_at"].startswith("2026-07-12T08:00:00")
    second_page = gis_service.get_whitecompany_reports_layer(db, date_to=date(2026, 7, 11), limit=5)
    assert [item["properties"]["report_number"] for item in second_page.geojson["features"]] == [
        "W-2"
    ]
    assert second_page.geojson["features"][0]["properties"]["case_id"] is None
    assert second_page.stats.truncated is False


# --------------------------------------------------------------------------- saved selections


def _selection_payload(*particella_ids: str, **overrides: Any) -> GisSavedSelectionCreate:
    values: dict[str, Any] = {
        "name": "  Campagna 2026  ",
        "color": "#abcdef",
        "source_filename": "particelle.xlsx",
        "import_summary": {"rows": len(particella_ids)},
        "items": [
            GisSavedSelectionItemInput(
                particella_id=value, source_row_index=index, source_ref={"row": index}
            )
            for index, value in enumerate(particella_ids)
        ],
    }
    values.update(overrides)
    return GisSavedSelectionCreate(**values)


def test_create_saved_selection_dedups_skips_missing_and_counts_geometry(db: Session) -> None:
    first = _particella(db, foglio="1")
    second = _particella(db, foglio="2")
    historic = _particella(db, foglio="3", is_current=False)
    db.commit()
    feature_rows = [
        {"id": str(first.id), "foglio": "1", "geometry_json": {"type": "MultiPolygon"}},
        {"id": str(second.id), "foglio": "2", "geometry_json": None},
    ]
    session = PgRecordingSession(db, [FakeResult(first={"n": 1}), FakeResult(rows=feature_rows)])
    payload = _selection_payload(
        str(first.id), str(first.id), str(uuid.uuid4()), str(historic.id), str(second.id)
    )

    detail = gis_service.create_saved_selection(session, payload, user_id=7)  # type: ignore[arg-type]

    assert (detail.name, detail.color, detail.source_filename) == (
        "Campagna 2026",
        "#ABCDEF",
        "particelle.xlsx",
    )
    assert (detail.n_particelle, detail.n_with_geometry, detail.import_summary) == (
        2,
        1,
        {"rows": 5},
    )
    assert detail.geojson == {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "geometry": {"type": "MultiPolygon"},
                "properties": {"id": str(first.id), "foglio": "1"},
            },
            {
                "type": "Feature",
                "geometry": None,
                "properties": {"id": str(second.id), "foglio": "2"},
            },
        ],
    }
    count_statement, feature_statement = session.raw_statements
    for statement in (count_statement, feature_statement):
        _assert_binds_supplied(statement)
    assert "AND geometry IS NOT NULL" in count_statement.sql
    assert sorted(count_statement.params["ids"]) == sorted([str(first.id), str(second.id)])  # type: ignore[index]
    assert feature_statement.params == {"ids": [str(first.id), str(second.id)]}
    stored = db.get(CatGisSavedSelection, uuid.UUID(detail.id))
    assert stored is not None and stored.created_by == 7
    assert [
        (item.particella_id, item.position, item.source_row_index, item.source_ref)
        for item in stored.items
    ] == [
        (first.id, 0, 0, {"row": 0}),
        (second.id, 1, 4, {"row": 4}),
    ]


def test_create_saved_selection_rejects_invalid_payloads(db: Session) -> None:
    historic = _particella(db, is_current=False)
    db.commit()
    session = PgRecordingSession(db)
    cases = [
        (_selection_payload("bad-id"), "particella_id non valido"),
        (_selection_payload(), "La selezione non contiene particelle valide"),
        (
            _selection_payload(str(historic.id), str(uuid.uuid4())),
            "Nessuna particella corrente trovata per la selezione",
        ),
    ]
    for payload, detail in cases:
        error = _http_error(
            lambda payload=payload: gis_service.create_saved_selection(session, payload, user_id=1)
        )  # type: ignore[arg-type]
        assert (error.status_code, error.detail) == (400, detail)
    assert session.statements == []
    assert db.query(CatGisSavedSelection).count() == 0


def test_saved_selection_list_get_update_delete_are_scoped_to_owner(db: Session) -> None:
    older = CatGisSavedSelection(
        name="Vecchia",
        created_by=1,
        created_at=datetime(2026, 1, 1),
        updated_at=datetime(2026, 1, 1),
    )
    newer = CatGisSavedSelection(
        name="Nuova",
        color="#FFF",
        created_by=1,
        created_at=datetime(2026, 1, 1),
        updated_at=datetime(2026, 2, 1),
    )
    foreign = CatGisSavedSelection(name="Altrui", created_by=2)
    db.add_all([older, newer, foreign])
    db.commit()
    session = PgRecordingSession(db)

    assert [item.name for item in gis_service.list_saved_selections(session, 1)] == [
        "Nuova",
        "Vecchia",
    ]  # type: ignore[arg-type]
    detail = gis_service.get_saved_selection(session, str(older.id), 1)  # type: ignore[arg-type]
    assert (detail.name, detail.color, detail.n_particelle, detail.geojson) == (
        "Vecchia",
        "#10B981",
        0,
        None,
    )
    unchanged = gis_service.update_saved_selection(  # type: ignore[arg-type]
        session, str(older.id), GisSavedSelectionUpdate(), 1
    )
    assert (unchanged.name, unchanged.color) == ("Vecchia", "#10B981")
    updated = gis_service.update_saved_selection(  # type: ignore[arg-type]
        session, str(older.id), GisSavedSelectionUpdate(name="  Rinominata ", color="#0a0"), 1
    )
    assert (updated.name, updated.color) == ("Rinominata", "#0A0")
    gis_service.delete_saved_selection(session, str(newer.id), 1)  # type: ignore[arg-type]
    assert db.get(CatGisSavedSelection, newer.id) is None
    assert session.commits == 3
    assert session.raw_statements == []
    for call, detail_text in (
        (
            lambda: gis_service.get_saved_selection(db, str(foreign.id), 1),
            "Selezione GIS non trovata",
        ),
        (
            lambda: gis_service.delete_saved_selection(db, str(newer.id), 1),
            "Selezione GIS non trovata",
        ),
        (
            lambda: gis_service.update_saved_selection(db, "bad", GisSavedSelectionUpdate(), 1),
            "selection_id non valido",
        ),
    ):
        error = _http_error(call)
        assert error.detail == detail_text
    assert db.get(CatGisSavedSelection, foreign.id) is not None


def test_count_particelle_with_geometry_handles_empty_and_missing_rows(db: Session) -> None:
    session = PgRecordingSession(
        db, [FakeResult(first=None), FakeResult(first={"n": None}), FakeResult(first={"n": 3})]
    )

    assert gis_service._count_particelle_with_geometry(session, []) == 0  # type: ignore[arg-type]
    assert session.statements == []
    assert [gis_service._count_particelle_with_geometry(session, ["a", "b"]) for _ in range(3)] == [
        0,
        0,
        3,
    ]  # type: ignore[arg-type]
    for statement in session.raw_statements:
        _assert_binds_supplied(statement)
        assert statement.params == {"ids": ["a", "b"]}
        assert "WHERE id::text = ANY(%(ids)s)" in statement.sql


# --------------------------------------------------------------------------- export


def test_export_particelle_validates_id_list(db: Session) -> None:
    session = PgRecordingSession(db)
    empty = _http_error(lambda: gis_service.export_particelle(session, [], GisExportFormat.csv))  # type: ignore[arg-type]
    too_many = _http_error(
        lambda: gis_service.export_particelle(session, ["x"] * 10001, GisExportFormat.geojson)  # type: ignore[arg-type]
    )
    assert (empty.status_code, empty.detail) == (400, "Lista ID vuota")
    assert (too_many.status_code, too_many.detail) == (400, "Massimo 10000 particelle per export")
    assert session.statements == []


def test_export_particelle_geojson_streams_feature_collection(db: Session) -> None:
    rows = [
        {
            "id": "p-1",
            "nome_comune": "SAN NICOLÒ D'ARCIDANO",
            "geometry_json": {"type": "MultiPolygon"},
        },
        {"id": "p-2", "nome_comune": None, "geometry_json": None},
    ]
    session = PgRecordingSession(db, [FakeResult(rows=rows)])

    response = gis_service.export_particelle(session, ["p-2", "p-1"], GisExportFormat.geojson)  # type: ignore[arg-type]

    body = _body(response)
    assert response.media_type == "application/geo+json"
    assert (
        response.headers["content-disposition"] == "attachment; filename=selezione_catasto.geojson"
    )
    assert "SAN NICOLÒ" in body
    assert json.loads(body) == {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "geometry": {"type": "MultiPolygon"},
                "properties": {"id": "p-1", "nome_comune": "SAN NICOLÒ D'ARCIDANO"},
            },
            {"type": "Feature", "geometry": None, "properties": {"id": "p-2", "nome_comune": None}},
        ],
    }
    (statement,) = session.statements
    _assert_binds_supplied(statement)
    assert statement.params == {"ids": ["p-2", "p-1"]}
    assert "ST_AsGeoJSON(geometry)::json AS geometry_json" in statement.sql
    assert "ORDER BY codice_catastale, foglio, particella, subalterno" in statement.sql


@pytest.mark.parametrize("fmt", [GisExportFormat.csv, GisExportFormat.xlsx])
def test_export_particelle_csv_for_csv_and_xlsx_formats(db: Session, fmt: GisExportFormat) -> None:
    columns = [
        "id",
        "cfm",
        "cod_comune_capacitas",
        "codice_catastale",
        "nome_comune",
        "foglio",
        "particella",
        "subalterno",
        "superficie_mq",
        "superficie_grafica_mq",
        "num_distretto",
        "nome_distretto",
    ]
    values = [
        "p-1",
        None,
        95,
        "A357",
        "ARBOREA",
        "5",
        "50",
        None,
        Decimal("1234.50"),
        1200.25,
        "08",
        "Distretto 8",
    ]
    session = PgRecordingSession(db, [FakeResult(rows=[dict(zip(columns, values, strict=True))])])

    response = gis_service.export_particelle(session, ["p-1"], fmt)  # type: ignore[arg-type]

    assert response.media_type == "text/csv; charset=utf-8"
    assert response.headers["content-disposition"] == "attachment; filename=selezione_catasto.csv"
    assert _body(response).splitlines() == [
        ",".join(columns),
        "p-1,,95,A357,ARBOREA,5,50,,1234.50,1200.25,08,Distretto 8",
    ]
    (statement,) = session.statements
    _assert_binds_supplied(statement)
    assert statement.params == {"ids": ["p-1"]}
    assert "ST_AsGeoJSON" not in statement.sql


# --------------------------------------------------------------------------- resolve refs


def test_resolve_particelle_refs_classifies_rows_and_loads_geometry(db: Session) -> None:
    comune = CatComune(
        id=uuid.uuid4(), nome_comune="TERRALBA", codice_catastale="L122", cod_comune_capacitas=280
    )
    db.add(comune)
    by_code = _particella(db, foglio="5", particella="50")
    by_belfiore = _particella(
        db,
        cod_comune_capacitas=280,
        codice_catastale=None,
        nome_comune=None,
        comune_id=comune.id,
        sezione_catastale="B",
        foglio="7",
        particella="70",
        subalterno="2",
    )
    _particella(
        db,
        cod_comune_capacitas=280,
        comune_id=comune.id,
        codice_catastale="L122",
        foglio="7",
        particella="70",
    )
    _particella(db, foglio="9", particella="1")
    _particella(db, foglio="9", particella="1", subalterno="1")
    db.commit()
    geometry_rows = [
        {
            "id": str(by_code.id),
            "foglio": "5",
            "geometry_json": {"type": "MultiPolygon"},
            "extent_wkb": "BOX(...)",
        },
        {"id": str(by_belfiore.id), "foglio": "7", "geometry_json": None},
    ]
    session = PgRecordingSession(db, [FakeResult(), FakeResult(rows=geometry_rows)])
    body = GisResolveRefsRequest(
        items=[
            GisParticellaRef(comune=None, foglio="5", particella="50"),
            GisParticellaRef(comune="95", foglio="005", particella="050", row_index=41),
            GisParticellaRef(comune="l122", sezione="B", foglio="7", particella="70", sub="02"),
            GisParticellaRef(comune="arborea", foglio="9", particella="1"),
            GisParticellaRef(comune="Cabras", foglio="1", particella="1"),
            GisParticellaRef(comune="95", foglio="5", particella="50"),
            GisParticellaRef(comune="95", foglio="5", particella="50", row_index=99),
        ],
        limit=6,
    )

    response = gis_service.resolve_particelle_refs(session, body)  # type: ignore[arg-type]

    assert (
        response.processed,
        response.found,
        response.not_found,
        response.multiple,
        response.invalid,
    ) == (
        6,
        3,
        1,
        1,
        1,
    )
    assert [(r.row_index, r.esito, r.message, r.particella_id) for r in response.results] == [
        (0, "INVALID_ROW", "Campi obbligatori mancanti (comune/foglio/particella).", None),
        (41, "FOUND", "OK", str(by_code.id)),
        (2, "FOUND", "OK", str(by_belfiore.id)),
        (3, "MULTIPLE_MATCHES", "Trovate 2 particelle. Specifica meglio comune/sezione/sub.", None),
        (4, "NOT_FOUND", "Nessuna particella trovata.", None),
        (5, "FOUND", "OK", str(by_code.id)),
    ]
    assert (
        response.results[2].comune_input,
        response.results[2].sezione_input,
        response.results[2].sub_input,
    ) == (
        "l122",
        "B",
        "02",
    )
    assert response.geojson == {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "geometry": {"type": "MultiPolygon"},
                "properties": {"id": str(by_code.id), "foglio": "5"},
            },
            {
                "type": "Feature",
                "geometry": None,
                "properties": {"id": str(by_belfiore.id), "foglio": "7"},
            },
        ],
    }
    timeout, geometry = session.raw_statements
    assert (timeout.sql, timeout.params) == ("SET LOCAL statement_timeout = '15000'", None)
    _assert_binds_supplied(timeout)
    _assert_binds_supplied(geometry)
    assert geometry.params == {"ids": [str(by_code.id), str(by_belfiore.id)]}
    assert "ST_Extent(geometry) OVER () AS extent_wkb" in geometry.sql
    assert session.statements[-2:] == [timeout, geometry]


def test_resolve_particelle_refs_skips_geometry_when_disabled_or_nothing_found(db: Session) -> None:
    particella = _particella(db)
    db.commit()
    session = PgRecordingSession(db)

    without_geometry = gis_service.resolve_particelle_refs(  # type: ignore[arg-type]
        session,
        GisResolveRefsRequest(
            items=[GisParticellaRef(comune="ARBOREA", foglio="5", particella="50")],
            include_geometry=False,
        ),
    )
    nothing_found = gis_service.resolve_particelle_refs(  # type: ignore[arg-type]
        session,
        GisResolveRefsRequest(
            items=[GisParticellaRef(comune="ARBOREA", foglio="6", particella="60")]
        ),
    )

    assert (without_geometry.found, without_geometry.geojson) == (1, None)
    assert without_geometry.results[0].particella_id == str(particella.id)
    assert (nothing_found.not_found, nothing_found.geojson) == (1, None)
    assert session.statements == []


def test_resolve_particelle_refs_echoes_inputs_for_every_outcome(db: Session) -> None:
    _particella(db, foglio="5", particella="50")
    _particella(db, foglio="9", particella="1")
    _particella(db, foglio="9", particella="1", subalterno="1")
    db.commit()
    body = GisResolveRefsRequest(
        items=[
            GisParticellaRef(comune=" ", sezione="A", foglio="5", particella="50", sub="3"),
            GisParticellaRef(comune="ARBOREA", foglio="6", particella="60", sub="4", row_index=7),
            GisParticellaRef(comune="ARBOREA", foglio="9", particella="1"),
            GisParticellaRef(comune="ARBOREA", foglio="005", particella="050", row_index=0),
        ],
        include_geometry=False,
    )

    response = gis_service.resolve_particelle_refs(PgRecordingSession(db), body)  # type: ignore[arg-type]

    echoed = [
        (
            r.row_index,
            r.comune_input,
            r.sezione_input,
            r.foglio_input,
            r.particella_input,
            r.sub_input,
            r.esito,
        )
        for r in response.results
    ]
    assert echoed == [
        (0, " ", "A", "5", "50", "3", "INVALID_ROW"),
        (7, "ARBOREA", None, "6", "60", "4", "NOT_FOUND"),
        (2, "ARBOREA", None, "9", "1", None, "MULTIPLE_MATCHES"),
        (0, "ARBOREA", None, "005", "050", None, "FOUND"),
    ]
    echoed_fields = {
        "row_index",
        "comune_input",
        "sezione_input",
        "foglio_input",
        "particella_input",
        "sub_input",
        "esito",
        "message",
    }
    assert [r.model_fields_set for r in response.results] == [
        echoed_fields,
        echoed_fields,
        echoed_fields,
        echoed_fields | {"particella_id"},
    ]


# R1054: exact geometry SQL and table-driven reference resolution of resolve_particelle_refs.

_RESOLVE_GEOMETRY_SQL = "\n".join(
    [
        "",
        "            SELECT",
        "                id::text,",
        "                cfm,",
        "                cod_comune_capacitas,",
        "                codice_catastale,",
        "                nome_comune,",
        "                sezione_catastale,",
        "                foglio,",
        "                particella,",
        "                subalterno,",
        "                num_distretto,",
        "                nome_distretto,",
        "                ST_AsGeoJSON(geometry)::json AS geometry_json,",
        "                ST_Extent(geometry) OVER () AS extent_wkb",
        "            FROM cat_particelle",
        "            WHERE id::text = ANY(:ids)",
        "              AND is_current = TRUE",
        "            ORDER BY codice_catastale, foglio, particella, subalterno",
        "            ",
    ]
)


def test_resolve_particelle_refs_geometry_sql_text_is_exact(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    found = _particella(db)
    db.commit()
    raw_texts: list[str] = []
    real_text = gis_service.text

    def spy_text(sql: str) -> TextClause:
        raw_texts.append(sql)
        return real_text(sql)

    monkeypatch.setattr(gis_service, "text", spy_text)
    session = PgRecordingSession(db, [FakeResult(), FakeResult()])

    gis_service.resolve_particelle_refs(  # type: ignore[arg-type]
        session,
        GisResolveRefsRequest(
            items=[
                GisParticellaRef(comune="95", foglio="5", particella="50"),
                GisParticellaRef(comune="A357", foglio="5", particella="50"),
            ]
        ),
    )

    assert raw_texts == ["SET LOCAL statement_timeout = '15000'", _RESOLVE_GEOMETRY_SQL]
    geometry = session.raw_statements[1]
    assert geometry.sql == _RESOLVE_GEOMETRY_SQL.replace(":ids", "%(ids)s")
    assert geometry.params == {"ids": [str(found.id)]}
    sqlite_sql = str(real_text(_RESOLVE_GEOMETRY_SQL).compile(dialect=sqlite.dialect()))
    assert sqlite_sql == _RESOLVE_GEOMETRY_SQL.replace(":ids", "?")


_RESOLVE_CASES: list[tuple[str, dict[str, Any], str, str | None]] = [
    ("capacitas code", {"comune": "95", "foglio": "5", "particella": "50"}, "FOUND", "a8"),
    (
        "padded capacitas code",
        {"comune": " 095 ", "foglio": "05", "particella": "050"},
        "FOUND",
        "a8",
    ),
    ("other capacitas code", {"comune": "280", "foglio": "5", "particella": "50"}, "FOUND", "t08"),
    ("belfiore lowercase", {"comune": " a357 ", "foglio": "5", "particella": "50"}, "FOUND", "a8"),
    (
        "belfiore from comune row",
        {"comune": "L122", "foglio": "5", "particella": "50"},
        "FOUND",
        "t08",
    ),
    (
        "name case insensitive",
        {"comune": "Arborea", "foglio": "5", "particella": "50"},
        "FOUND",
        "a8",
    ),
    (
        "name from comune row",
        {"comune": "terralba", "foglio": "5", "particella": "50"},
        "FOUND",
        "t08",
    ),
    ("unknown name", {"comune": "Cabras", "foglio": "5", "particella": "50"}, "NOT_FOUND", None),
    (
        "no sezione is multiple",
        {"comune": "95", "foglio": "7", "particella": "70"},
        "MULTIPLE_MATCHES",
        None,
    ),
    (
        "sezione narrows",
        {"comune": "95", "sezione": " B ", "foglio": "7", "particella": "70"},
        "FOUND",
        "a7b",
    ),
    (
        "sezione mismatch",
        {"comune": "95", "sezione": "C", "foglio": "7", "particella": "70"},
        "NOT_FOUND",
        None,
    ),
    (
        "sub narrows",
        {"comune": "95", "sezione": "A", "foglio": "7", "particella": "70", "sub": "02"},
        "FOUND",
        "a7s",
    ),
    (
        "blank sub ignored",
        {"comune": "95", "sezione": "B", "foglio": "7", "particella": "70", "sub": " "},
        "FOUND",
        "a7b",
    ),
    (
        "non numeric particella",
        {"comune": "95", "foglio": "5", "particella": "50A"},
        "FOUND",
        "a50a",
    ),
    ("missing foglio", {"comune": "95", "foglio": " ", "particella": "50"}, "INVALID_ROW", None),
    (
        "missing particella",
        {"comune": "95", "foglio": "5", "particella": None},
        "INVALID_ROW",
        None,
    ),
    ("historic only", {"comune": "95", "foglio": "8", "particella": "80"}, "NOT_FOUND", None),
]


@pytest.mark.parametrize(
    ("label", "ref", "esito", "expected_key"),
    _RESOLVE_CASES,
    ids=[case[0] for case in _RESOLVE_CASES],
)
def test_resolve_particelle_refs_matching_table(
    db: Session, label: str, ref: dict[str, Any], esito: str, expected_key: str | None
) -> None:
    comune = CatComune(
        id=uuid.uuid4(), nome_comune="TERRALBA", codice_catastale="L122", cod_comune_capacitas=280
    )
    db.add(comune)
    particelle = {
        "a8": _particella(db, num_distretto="8"),
        "t08": _particella(
            db,
            cod_comune_capacitas=280,
            codice_catastale=None,
            nome_comune=None,
            comune_id=comune.id,
            num_distretto="08",
        ),
        "a7b": _particella(db, sezione_catastale="B", foglio="7", particella="70"),
        "a7s": _particella(db, sezione_catastale="A", foglio="7", particella="70", subalterno="2"),
        "a50a": _particella(db, particella="50A"),
        "old": _particella(db, foglio="8", particella="80", is_current=False),
    }
    db.commit()
    session = PgRecordingSession(db)

    response = gis_service.resolve_particelle_refs(  # type: ignore[arg-type]
        session, GisResolveRefsRequest(items=[GisParticellaRef(**ref)], include_geometry=False)
    )

    expected_id = str(particelle[expected_key].id) if expected_key else None
    assert [(r.esito, r.particella_id) for r in response.results] == [(esito, expected_id)], label
    assert session.raw_statements == []


def test_resolve_particelle_refs_keeps_input_order_and_counts(db: Session) -> None:
    first = _particella(db, num_distretto="8")
    second = _particella(db, foglio="6", particella="60", num_distretto="08")
    db.commit()
    items = [
        GisParticellaRef(comune="95", foglio="6", particella="60"),
        GisParticellaRef(comune="", foglio="5", particella="50"),
        GisParticellaRef(comune="95", foglio="5", particella="50"),
        GisParticellaRef(comune="95", foglio="9", particella="90"),
        GisParticellaRef(comune="95", foglio="6", particella="60"),
    ]

    response = gis_service.resolve_particelle_refs(  # type: ignore[arg-type]
        PgRecordingSession(db), GisResolveRefsRequest(items=items, include_geometry=False)
    )

    assert [(r.row_index, r.esito, r.particella_id) for r in response.results] == [
        (0, "FOUND", str(second.id)),
        (1, "INVALID_ROW", None),
        (2, "FOUND", str(first.id)),
        (3, "NOT_FOUND", None),
        (4, "FOUND", str(second.id)),
    ]
    assert (
        response.processed,
        response.found,
        response.not_found,
        response.multiple,
        response.invalid,
    ) == (5, 3, 1, 0, 1)
