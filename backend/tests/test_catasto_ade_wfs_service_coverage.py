"""Full-file characterization of ``app.modules.catasto.services.ade_wfs``.

The PostGIS-only statements are exercised through ``PgRecordingSession``: it
delegates ORM work (get/add/query/commit/flush) to an in-memory SQLite session
and intercepts raw ``db.execute`` calls, compiling each statement with the
PostgreSQL dialect and returning scripted results. No PostgreSQL, no network.
"""

from __future__ import annotations

import re
from collections.abc import Generator
from dataclasses import dataclass
from datetime import UTC, datetime
from decimal import Decimal
from types import SimpleNamespace
from typing import Any
from uuid import UUID, uuid4

import pytest
from sqlalchemy import create_engine
from sqlalchemy.dialects import postgresql
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.models.catasto_phase1 import (
    CatAdeAlignmentAuditChange,
    CatAdeAlignmentAuditRun,
    CatAdeSyncRun,
)
from app.modules.catasto.services import ade_wfs
from app.modules.catasto.services.ade_wfs import (
    AdeAlignmentAuditCandidate,
    AdeCadastralReference,
    AdeParcelFeature,
    AdeWfsBbox,
    AdeWfsClient,
)

engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)

BBOX_PAYLOAD = {"min_lon": 8.5, "min_lat": 39.8, "max_lon": 8.52, "max_lat": 39.82}
CP_NS = "http://mapserver.gis.umn.edu/mapserver"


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
    sql: str
    bind_names: set[str]
    params: dict[str, Any] | None


class FakeResult:
    def __init__(
        self,
        *,
        one: Any = None,
        rows: list[dict[str, Any]] | None = None,
        first: Any = None,
        rowcount: int | None = None,
    ) -> None:
        self._one = one
        self._rows = rows or []
        self._first = first
        self.rowcount = rowcount

    def one(self) -> Any:
        return self._one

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
        dialect_name: str | None = "postgresql",
        missing_get_calls: set[int] | None = None,
    ) -> None:
        self._inner = inner
        self.bind = (
            None
            if dialect_name is None
            else SimpleNamespace(dialect=SimpleNamespace(name=dialect_name))
        )
        self._results = list(results or [])
        self._missing_get_calls = missing_get_calls or set()
        self.statements: list[ExecutedStatement] = []
        self.get_calls = 0
        self.commits = 0
        self.rollbacks = 0

    def execute(self, statement: Any, params: dict[str, Any] | None = None) -> Any:
        compiled = statement.compile(dialect=postgresql.dialect())
        self.statements.append(ExecutedStatement(str(compiled), set(compiled.binds), params))
        assert self._results, f"unexpected statement: {str(compiled)[:200]}"
        outcome = self._results.pop(0)
        if isinstance(outcome, Exception):
            raise outcome
        return outcome

    def get(self, entity: Any, ident: Any) -> Any:
        self.get_calls += 1
        if self.get_calls in self._missing_get_calls:
            return None
        return self._inner.get(entity, ident)

    def commit(self) -> None:
        self.commits += 1
        self._inner.commit()

    def rollback(self) -> None:
        self.rollbacks += 1
        self._inner.rollback()

    def __getattr__(self, name: str) -> Any:
        return getattr(self._inner, name)

    @property
    def remaining_results(self) -> int:
        return len(self._results)


def _assert_binds_supplied(statement: ExecutedStatement) -> None:
    assert statement.params is not None
    assert statement.bind_names <= set(statement.params)
    for name in statement.bind_names:
        assert f"%({name})s" in statement.sql
    assert re.findall(r"(?<![:\w]):[A-Za-z_]\w*", statement.sql) == []


def _make_run(db: Session, *, status: str = "completed", **overrides: Any) -> CatAdeSyncRun:
    values: dict[str, Any] = {
        "status": status,
        "progress_phase": status,
        "request_bbox_json": dict(BBOX_PAYLOAD),
        "max_tile_km2": Decimal("4"),
        "max_tiles": 25,
        "count_per_page": 1000,
        "max_pages_per_tile": 20,
        "tiles": 1,
        "tiles_completed": 0,
    }
    values.update(overrides)
    run = CatAdeSyncRun(**values)
    db.add(run)
    db.commit()
    db.refresh(run)
    return run


def _feature(ref: str, *, geometry: str | None = None) -> AdeParcelFeature:
    return AdeParcelFeature(
        national_cadastral_reference=ref,
        inspire_id_local_id=f"IT.AGE.PLA.{ref}",
        inspire_id_namespace="IT.AGE.PLA.",
        administrative_unit=ref[:4],
        label=ref.rsplit(".", 1)[-1],
        cadastral_reference=ade_wfs.parse_national_cadastral_reference(ref),
        geometry_wkt_6706=geometry,
        raw_payload={"national_cadastral_reference": ref},
    )


def _parcel_xml(ref: str | None, geometry_xml: str = "") -> str:
    ref_xml = (
        ""
        if ref is None
        else f"<CP:NATIONALCADASTRALREFERENCE>{ref}</CP:NATIONALCADASTRALREFERENCE>"
    )
    return (
        "<wfs:member><CP:CadastralParcel>"
        f"<CP:msGeometry>{geometry_xml}</CP:msGeometry>"
        "<CP:INSPIREID_LOCALID>  </CP:INSPIREID_LOCALID>"
        f"{ref_xml}"
        "</CP:CadastralParcel></wfs:member>"
    )


def _collection_xml(*members: str) -> bytes:
    return (
        "<wfs:FeatureCollection"
        f' xmlns:CP="{CP_NS}"'
        ' xmlns:gml="http://www.opengis.net/gml/3.2"'
        ' xmlns:wfs="http://www.opengis.net/wfs/2.0">'
        + "".join(members)
        + "</wfs:FeatureCollection>"
    ).encode()


def _polygon_xml(exterior: str | None, *interiors: str) -> str:
    exterior_xml = (
        ""
        if exterior is None
        else f"<gml:exterior><gml:LinearRing><gml:posList>{exterior}</gml:posList></gml:LinearRing></gml:exterior>"
    )
    interior_xml = "".join(
        f"<gml:interior><gml:LinearRing><gml:posList>{ring}</gml:posList></gml:LinearRing></gml:interior>"
        for ring in interiors
    )
    return f"<gml:Polygon>{exterior_xml}{interior_xml}</gml:Polygon>"


# --- Pure helpers ---------------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("bbox", "message"),
    [
        (AdeWfsBbox(8.6, 39.8, 8.5, 39.9), "BBox non valida: min deve essere minore di max."),
        (AdeWfsBbox(8.5, 39.9, 8.6, 39.8), "BBox non valida: min deve essere minore di max."),
        (AdeWfsBbox(-181.0, 39.8, 8.6, 39.9), "Longitudine bbox fuori range."),
        (AdeWfsBbox(8.5, -91.0, 8.6, 39.9), "Latitudine bbox fuori range."),
    ],
)
def test_bbox_validate_rejects_inverted_or_out_of_range_coordinates(
    bbox: AdeWfsBbox, message: str
) -> None:
    with pytest.raises(ValueError, match=re.escape(message)):
        bbox.validate()


def test_bbox_validate_accepts_valid_bbox_and_exposes_lat_lon_wfs_bbox() -> None:
    bbox = AdeWfsBbox(8.5, 39.8, 8.6, 39.9)

    assert bbox.validate() is None
    assert (
        bbox.wfs_bbox == "39.80000000,8.50000000,39.90000000,8.60000000,urn:ogc:def:crs:EPSG::6706"
    )


@pytest.mark.parametrize(
    ("value", "expected"),
    [(None, None), ("   ", None), (" 0042 ", "42"), ("12A", "12A")],
)
def test_normalize_catasto_number(value: str | None, expected: str | None) -> None:
    assert ade_wfs.normalize_catasto_number(value) == expected


def test_parse_national_cadastral_reference_handles_empty_short_and_full_keys() -> None:
    assert ade_wfs.parse_national_cadastral_reference(None) == AdeCadastralReference(
        None, None, None, None, None, None, None, None
    )
    assert ade_wfs.parse_national_cadastral_reference("") == AdeCadastralReference(
        None, None, None, None, None, None, None, None
    )

    short = ade_wfs.parse_national_cadastral_reference("G11")
    assert short == AdeCadastralReference(None, None, None, None, None, None, None, None)

    full = ade_wfs.parse_national_cadastral_reference(" g113_0027B1.012A ")
    assert full.codice_catastale == "G113"
    assert full.sezione_catastale is None
    assert full.foglio_raw == "0027"
    assert full.foglio == "27"
    assert full.allegato == "B"
    assert full.sviluppo == "1"
    assert full.particella_raw == "012A"
    assert full.particella == "012A"

    zero_flags = ade_wfs.parse_national_cadastral_reference("G113A002700.5")
    assert zero_flags.allegato is None
    assert zero_flags.sviluppo is None
    assert zero_flags.particella == "5"


def test_split_bbox_returns_single_tile_or_square_grid_covering_bbox() -> None:
    small = AdeWfsBbox(8.5, 39.8, 8.51, 39.81)
    assert ade_wfs.split_bbox(small) == [small]

    bbox = AdeWfsBbox(**BBOX_PAYLOAD)
    area = ade_wfs.estimate_bbox_area_km2(bbox)
    assert 3.0 < area < 4.0

    tiles = ade_wfs.split_bbox(bbox, max_tile_km2=1.0)
    assert len(tiles) == 4
    assert tiles[0] == AdeWfsBbox(8.5, 39.8, 8.51, 39.81)
    assert tiles[-1].max_lon == bbox.max_lon
    assert tiles[-1].max_lat == bbox.max_lat
    assert {tile.min_lat for tile in tiles} == {39.8, 39.81}

    with pytest.raises(ValueError, match=re.escape("BBox non valida")):
        ade_wfs.split_bbox(AdeWfsBbox(8.6, 39.8, 8.5, 39.9))


def test_parse_wfs_feature_collection_handles_missing_refs_rings_and_multipolygons() -> None:
    single_with_hole = _polygon_xml("40 8 40 9 41 9 40 8", "", "40.1 8.1 40.2 8.2 40.1 8.1")
    without_exterior = _polygon_xml(None)
    second = _polygon_xml("42 10 42 11 43 11 42 10")
    xml = _collection_xml(
        _parcel_xml(None, single_with_hole),
        _parcel_xml("G113A002700.100", without_exterior + single_with_hole),
        _parcel_xml("G113A002700.101", single_with_hole + second),
        _parcel_xml("G113A002700.102", without_exterior),
    )

    features = ade_wfs.parse_wfs_feature_collection(xml)

    assert [item.national_cadastral_reference for item in features] == [
        "G113A002700.100",
        "G113A002700.101",
        "G113A002700.102",
    ]
    assert (
        features[0].geometry_wkt_6706
        == "POLYGON((8 40, 9 40, 9 41, 8 40), (8.1 40.1, 8.2 40.2, 8.1 40.1))"
    )
    assert features[1].geometry_wkt_6706 == (
        "MULTIPOLYGON(((8 40, 9 40, 9 41, 8 40), (8.1 40.1, 8.2 40.2, 8.1 40.1)), ((10 42, 11 42, 11 43, 10 42)))"
    )
    assert features[2].geometry_wkt_6706 is None
    assert features[0].inspire_id_local_id is None
    assert features[0].label is None
    assert features[0].raw_payload == {
        "inspire_id_local_id": None,
        "inspire_id_namespace": None,
        "national_cadastral_reference": "G113A002700.100",
        "administrative_unit": None,
        "label": None,
    }


def test_parse_wfs_feature_collection_rejects_odd_pos_list() -> None:
    xml = _collection_xml(_parcel_xml("G113A002700.100", _polygon_xml("40 8 40")))

    with pytest.raises(
        ValueError, match=re.escape("posList GML con numero dispari di coordinate.")
    ):
        ade_wfs.parse_wfs_feature_collection(xml)


@pytest.mark.parametrize(
    ("completed", "total", "phase", "expected"),
    [
        (0, 0, "completed", 100.0),
        (0, 0, "fetching", 0.0),
        (1, 4, "completed", 100.0),
        (1, 4, "persisting", 99.0),
        (1, 3, "fetching", 33.3),
        (4, 4, "fetching", 99.0),
        (-1, 4, "fetching", 0.0),
    ],
)
def test_run_progress_percent(completed: int, total: int, phase: str, expected: float) -> None:
    assert ade_wfs._run_progress_percent(completed, total, phase) == expected


def test_normalize_ade_apply_categories_dedupes_and_rejects_unknown() -> None:
    assert ade_wfs.normalize_ade_apply_categories(None) == []
    assert ade_wfs.normalize_ade_apply_categories(
        [" Nuove_in_ADE ", "nuove_in_ade", "mancanti_in_ade"]
    ) == [
        "nuove_in_ade",
        "mancanti_in_ade",
    ]
    assert ade_wfs._normalize_apply_categories(["geometrie_variate"]) == ["geometrie_variate"]
    with pytest.raises(
        ValueError, match=re.escape("Categoria allineamento AdE non applicabile: allineate")
    ):
        ade_wfs.normalize_ade_apply_categories(["allineate"])


def test_json_ready_converts_nested_values() -> None:
    uid = uuid4()
    moment = datetime(2026, 10, 22, 8, 30, tzinfo=UTC)

    assert ade_wfs._json_ready(
        {1: [Decimal("1.5"), uid, moment, {"inner": None}], "text": "x"}
    ) == {"1": [1.5, str(uid), "2026-10-22T08:30:00+00:00", {"inner": None}], "text": "x"}


def test_build_alignment_state_returns_none_when_prefix_absent() -> None:
    row = {
        "after_national_cadastral_reference": "G113A002700.100",
        "after_source_type": "ade_wfs",
        "after_superficie_mq": Decimal("10.25"),
    }

    assert ade_wfs._build_alignment_state(row, "before") is None
    assert ade_wfs._build_alignment_state(row, "after") == {
        "national_cadastral_reference": "G113A002700.100",
        "source_type": "ade_wfs",
        "suppressed": None,
        "superficie_mq": 10.25,
        "superficie_grafica_mq": None,
        "valid_from": None,
        "valid_to": None,
    }


def test_build_ade_autosync_bbox_from_settings(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(ade_wfs.settings, "catasto_ade_autosync_min_lon", 8.5)
    monkeypatch.setattr(ade_wfs.settings, "catasto_ade_autosync_min_lat", None)
    monkeypatch.setattr(ade_wfs.settings, "catasto_ade_autosync_max_lon", 8.6)
    monkeypatch.setattr(ade_wfs.settings, "catasto_ade_autosync_max_lat", None)
    with pytest.raises(
        ValueError,
        match=re.escape(
            "Config autosync AdE incompleta: impostare CATASTO_ADE_AUTOSYNC_MIN_LAT, CATASTO_ADE_AUTOSYNC_MAX_LAT."
        ),
    ):
        ade_wfs._build_ade_autosync_bbox_from_settings()

    monkeypatch.setattr(ade_wfs.settings, "catasto_ade_autosync_min_lat", 39.8)
    monkeypatch.setattr(ade_wfs.settings, "catasto_ade_autosync_max_lat", 39.9)
    assert ade_wfs._build_ade_autosync_bbox_from_settings() == AdeWfsBbox(8.5, 39.8, 8.6, 39.9)


# --- WFS client -----------------------------------------------------------------------------------------------------


class FakeHttpResponse:
    def __init__(self, content: bytes) -> None:
        self.content = content
        self.raised = False

    def raise_for_status(self) -> None:
        self.raised = True


class FakeHttpClientFactory:
    def __init__(self, pages: list[bytes]) -> None:
        self.pages = list(pages)
        self.init_kwargs: list[dict[str, Any]] = []
        self.requests: list[tuple[str, dict[str, str]]] = []
        self.responses: list[FakeHttpResponse] = []
        self.closed = 0

    def __call__(self, **kwargs: Any) -> FakeHttpClientFactory:
        self.init_kwargs.append(kwargs)
        return self

    def __enter__(self) -> FakeHttpClientFactory:
        return self

    def __exit__(self, *exc: object) -> None:
        self.closed += 1

    def get(self, url: str, params: dict[str, str]) -> FakeHttpResponse:
        self.requests.append((url, params))
        response = FakeHttpResponse(self.pages.pop(0))
        self.responses.append(response)
        return response


def test_wfs_client_fetches_pages_until_short_page(monkeypatch: pytest.MonkeyPatch) -> None:
    square = _polygon_xml("40 8 40 9 41 9 40 8")
    factory = FakeHttpClientFactory(
        [
            _collection_xml(_parcel_xml("G113A002700.1", square), _parcel_xml("G113A002700.2")),
            _collection_xml(_parcel_xml("G113A002700.3")),
        ]
    )
    monkeypatch.setattr(ade_wfs.httpx, "Client", factory)
    bbox = AdeWfsBbox(8.5, 39.8, 8.6, 39.9)

    features = AdeWfsClient(base_url="https://wfs.invalid/ows", timeout=5.0).fetch_parcels_bbox(
        bbox, count=2, max_pages=5
    )

    assert [item.national_cadastral_reference for item in features] == [
        "G113A002700.1",
        "G113A002700.2",
        "G113A002700.3",
    ]
    assert factory.init_kwargs == [
        {"timeout": 5.0, "headers": {"User-Agent": "GAIA-GIS/1.0"}},
        {"timeout": 5.0, "headers": {"User-Agent": "GAIA-GIS/1.0"}},
    ]
    assert [url for url, _ in factory.requests] == [
        "https://wfs.invalid/ows",
        "https://wfs.invalid/ows",
    ]
    assert factory.requests[0][1] == {
        "service": "WFS",
        "request": "GetFeature",
        "version": "2.0.0",
        "typeNames": "CP:CadastralParcel",
        "count": "2",
        "bbox": bbox.wfs_bbox,
    }
    assert factory.requests[1][1]["startIndex"] == "2"
    assert all(response.raised for response in factory.responses)
    assert factory.closed == 2


def test_wfs_client_stops_at_max_pages(monkeypatch: pytest.MonkeyPatch) -> None:
    factory = FakeHttpClientFactory(
        [
            _collection_xml(_parcel_xml("G113A002700.1")),
            _collection_xml(_parcel_xml("G113A002700.2")),
        ]
    )
    monkeypatch.setattr(ade_wfs.httpx, "Client", factory)

    client = AdeWfsClient()
    features = client.fetch_parcels_bbox(AdeWfsBbox(8.5, 39.8, 8.6, 39.9), count=1, max_pages=2)

    assert client.base_url == ade_wfs.ADE_WFS_URL
    assert client.timeout == 60.0
    assert len(features) == 2
    assert [params.get("startIndex") for _, params in factory.requests] == [None, "1"]


# --- Sync runs (ORM on SQLite) --------------------------------------------------------------------------------------


def test_create_ade_sync_run_rejects_too_many_tiles(db: Session) -> None:
    with pytest.raises(ValueError, match=re.escape("Area troppo ampia: 4 tile stimati, limite 3.")):
        ade_wfs.create_ade_sync_run(db, AdeWfsBbox(**BBOX_PAYLOAD), max_tile_km2=1.0, max_tiles=3)

    assert db.query(CatAdeSyncRun).count() == 0


def test_prepare_ade_sync_runs_for_recovery_without_processing_runs(db: Session) -> None:
    _make_run(db, status="queued")

    assert ade_wfs.prepare_ade_sync_runs_for_recovery(db) == 0
    assert db.query(CatAdeSyncRun).one().status == "queued"


def test_prepare_ade_sync_runs_for_recovery_requeues_only_processing_runs(db: Session) -> None:
    processing = _make_run(db, status="processing", progress_phase="fetching", error="boom")
    processing.completed_at = datetime(2026, 10, 22, tzinfo=UTC)
    db.commit()
    done = _make_run(db, status="completed")

    assert ade_wfs.prepare_ade_sync_runs_for_recovery(db, recovery_message="ripresa") == 1

    db.expire_all()
    recovered = db.get(CatAdeSyncRun, processing.id)
    assert recovered is not None
    assert (recovered.status, recovered.progress_phase, recovered.error) == (
        "queued",
        "queued",
        None,
    )
    assert recovered.progress_message == "ripresa"
    assert recovered.completed_at is None
    untouched = db.get(CatAdeSyncRun, done.id)
    assert untouched is not None
    assert untouched.status == "completed"


def test_mark_ade_sync_run_failed_guards_and_success(db: Session) -> None:
    with pytest.raises(ValueError, match=re.escape("Run AdE non valido.")):
        ade_wfs.mark_ade_sync_run_failed(db, "not-a-uuid")
    with pytest.raises(ValueError, match=re.escape("Run AdE non trovato.")):
        ade_wfs.mark_ade_sync_run_failed(db, str(uuid4()))

    completed = _make_run(db, status="completed")
    with pytest.raises(
        ValueError, match=re.escape("Run AdE non interrompibile dallo stato corrente: completed.")
    ):
        ade_wfs.mark_ade_sync_run_failed(db, str(completed.id))

    active = _make_run(db, status="processing", tiles=4, tiles_completed=1)
    status = ade_wfs.mark_ade_sync_run_failed(
        db, str(active.id), interruption_reason="stop operatore"
    )

    assert status["status"] == "failed"
    assert status["progress_phase"] == "failed"
    assert status["error"] == "stop operatore"
    assert status["progress_message"] == (
        "Run AdE interrotto manualmente dopo 1/4 tile. Rilanciare il comprensorio."
    )
    assert status["progress_percent"] == 25.0
    assert status["completed_at"] is not None


def test_get_ade_sync_run_status_guards_and_payload(db: Session) -> None:
    with pytest.raises(ValueError, match=re.escape("Run AdE non valido.")):
        ade_wfs.get_ade_sync_run_status(db, "bad")
    with pytest.raises(ValueError, match=re.escape("Run AdE non trovato.")):
        ade_wfs.get_ade_sync_run_status(db, str(uuid4()))

    run = _make_run(
        db, status="processing", progress_phase="fetching", tiles=4, tiles_completed=2, features=7
    )
    status = ade_wfs.get_ade_sync_run_status(db, str(run.id))

    assert status["run_id"] == str(run.id)
    assert status["requested_bbox"] == BBOX_PAYLOAD
    assert status["tiles"] == 4
    assert status["tiles_completed"] == 2
    assert status["progress_percent"] == 50.0
    assert status["features"] == 7
    assert status["upserted"] == 0
    assert status["with_geometry"] == 0
    assert status["error"] is None


def test_get_latest_ade_sync_run_status(db: Session) -> None:
    with pytest.raises(ValueError, match=re.escape("Nessun run AdE disponibile.")):
        ade_wfs.get_latest_ade_sync_run_status(db)

    _make_run(db, status="completed", started_at=datetime(2026, 1, 1, tzinfo=UTC))
    latest = _make_run(
        db,
        status="processing",
        progress_phase="persisting",
        started_at=datetime(2026, 2, 1, tzinfo=UTC),
    )

    status = ade_wfs.get_latest_ade_sync_run_status(db)

    assert status["run_id"] == str(latest.id)
    assert status["status"] == "processing"
    assert status["progress_percent"] == 99.0


def test_has_active_ade_sync_run(db: Session) -> None:
    _make_run(db, status="completed")
    assert ade_wfs.has_active_ade_sync_run(db) is False

    _make_run(db, status="queued")
    assert ade_wfs.has_active_ade_sync_run(db) is True


# --- Upsert (PostgreSQL SQL) ----------------------------------------------------------------------------------------


def test_upsert_ade_parcels_without_features_executes_nothing(db: Session) -> None:
    session = PgRecordingSession(db)

    assert ade_wfs.upsert_ade_parcels(session, []) == {"upserted": 0, "with_geometry": 0}
    assert session.statements == []


def test_upsert_ade_parcels_emits_postgis_upsert_per_feature(db: Session) -> None:
    session = PgRecordingSession(db, [FakeResult(), FakeResult()])
    run_id = str(uuid4())
    features = [
        _feature("G113_0027B1.0012", geometry="POLYGON((8 40, 9 40, 9 41, 8 40))"),
        _feature("G113A002700.13"),
    ]

    result = ade_wfs.upsert_ade_parcels(session, features, run_id=run_id)

    assert result == {"upserted": 2, "with_geometry": 1}
    assert session.commits == 0
    assert len(session.statements) == 2
    first, second = session.statements
    assert "INSERT INTO cat_ade_particelle" in first.sql
    assert "CAST(%(source_run_id)s AS uuid)" in first.sql
    assert (
        "ST_Multi(ST_Transform(ST_SetSRID(ST_GeomFromText(CAST(%(geometry_wkt_6706)s AS text)), 6706), 4326))"
        in (first.sql)
    )
    assert "ON CONFLICT (national_cadastral_reference) DO UPDATE SET" in first.sql
    _assert_binds_supplied(first)
    assert first.params is not None
    assert first.params["source_run_id"] == run_id
    assert first.params["codice_catastale"] == "G113"
    assert first.params["sezione_catastale"] is None
    assert first.params["foglio"] == "27"
    assert first.params["foglio_raw"] == "0027"
    assert first.params["allegato"] == "B"
    assert first.params["sviluppo"] == "1"
    assert first.params["particella"] == "12"
    assert first.params["particella_raw"] == "0012"
    assert first.params["geometry_wkt_6706"] == "POLYGON((8 40, 9 40, 9 41, 8 40))"
    assert first.params["source_crs"] == "EPSG:6706"
    assert (
        first.params["raw_payload_json"] == '{"national_cadastral_reference": "G113_0027B1.0012"}'
    )
    assert isinstance(first.params["fetched_at"], datetime)
    assert second.params is not None
    assert second.params["geometry_wkt_6706"] is None
    assert second.params["sezione_catastale"] == "A"
    assert second.params["fetched_at"] == first.params["fetched_at"]


UPSERT_PARAM_KEYS = [
    "source_run_id",
    "inspire_id_local_id",
    "inspire_id_namespace",
    "national_cadastral_reference",
    "administrative_unit",
    "codice_catastale",
    "sezione_catastale",
    "foglio",
    "foglio_raw",
    "allegato",
    "sviluppo",
    "particella",
    "particella_raw",
    "label",
    "geometry_wkt_6706",
    "source_crs",
    "raw_payload_json",
    "fetched_at",
]


@pytest.mark.parametrize(
    ("refs_and_geometries", "run_id", "expected_with_geometry", "expected_parts"),
    [
        (
            [("G113A002700.13", "POLYGON((1 1))"), ("G113_0027B1.0012", None)],
            None,
            1,
            [
                ("G113", "A", "27", "0027", None, None, "13", "13"),
                ("G113", None, "27", "0027", "B", "1", "12", "0012"),
            ],
        ),
        (
            [("G113_0005.0007", "")],
            "run-1",
            0,
            [("G113", None, "5", "0005", None, None, "7", "0007")],
        ),
        (
            [("G113_0001.0001", "POINT(1 1)"), ("G113_0001.0002", "POINT(2 2)")],
            "run-2",
            2,
            [
                ("G113", None, "1", "0001", None, None, "1", "0001"),
                ("G113", None, "1", "0001", None, None, "2", "0002"),
            ],
        ),
    ],
)
def test_upsert_ade_parcels_table_driven_params_order_and_counters(
    db: Session,
    refs_and_geometries: list[tuple[str, str | None]],
    run_id: str | None,
    expected_with_geometry: int,
    expected_parts: list[tuple[str | None, ...]],
) -> None:
    features = [_feature(ref, geometry=geometry) for ref, geometry in refs_and_geometries]
    session = PgRecordingSession(db, [FakeResult() for _ in features])

    result = ade_wfs.upsert_ade_parcels(session, features, run_id=run_id)

    assert result == {"upserted": len(features), "with_geometry": expected_with_geometry}
    assert list(result) == ["upserted", "with_geometry"]
    assert all(type(value) is int for value in result.values())
    assert session.commits == 0
    assert session.rollbacks == 0
    assert len(session.statements) == len(features)
    assert len({statement.sql for statement in session.statements}) == 1
    first_params = session.statements[0].params
    assert first_params is not None
    fetched_at = first_params["fetched_at"]
    assert fetched_at.tzinfo is UTC
    for statement, feature, (ref, geometry), parts in zip(
        session.statements, features, refs_and_geometries, expected_parts, strict=True
    ):
        _assert_binds_supplied(statement)
        assert statement.params is not None
        assert list(statement.params) == UPSERT_PARAM_KEYS
        assert statement.params == {
            "source_run_id": run_id,
            "inspire_id_local_id": f"IT.AGE.PLA.{ref}",
            "inspire_id_namespace": "IT.AGE.PLA.",
            "national_cadastral_reference": ref,
            "administrative_unit": ref[:4],
            **dict(zip(UPSERT_PARAM_KEYS[5:13], parts, strict=True)),
            "label": feature.label,
            "geometry_wkt_6706": geometry,
            "source_crs": "EPSG:6706",
            "raw_payload_json": f'{{"national_cadastral_reference": "{ref}"}}',
            "fetched_at": fetched_at,
        }


# --- Execute sync run -----------------------------------------------------------------------------------------------


class FakeAdeClient:
    def __init__(
        self, pages: list[list[AdeParcelFeature]] | None = None, error: Exception | None = None
    ) -> None:
        self.pages = list(pages or [])
        self.error = error
        self.calls: list[tuple[AdeWfsBbox, int, int]] = []

    def fetch_parcels_bbox(
        self, bbox: AdeWfsBbox, *, count: int, max_pages: int
    ) -> list[AdeParcelFeature]:
        self.calls.append((bbox, count, max_pages))
        if self.error is not None:
            raise self.error
        return self.pages.pop(0) if self.pages else []


def test_execute_ade_sync_run_guards(db: Session) -> None:
    with pytest.raises(ValueError, match=re.escape("Run AdE non valido.")):
        ade_wfs.execute_ade_sync_run(db, "bad")
    with pytest.raises(ValueError, match=re.escape("Run AdE non trovato.")):
        ade_wfs.execute_ade_sync_run(db, str(uuid4()))

    run = _make_run(db, status="queued", max_tile_km2=Decimal("1"), max_tiles=3)
    with pytest.raises(ValueError, match=re.escape("Area troppo ampia: 4 tile stimati, limite 3.")):
        ade_wfs.execute_ade_sync_run(db, str(run.id), client=FakeAdeClient())

    db.refresh(run)
    assert run.status == "queued"


def test_execute_ade_sync_run_dedupes_tiles_and_persists_staging(db: Session) -> None:
    run = _make_run(
        db,
        status="queued",
        max_tile_km2=Decimal("1"),
        count_per_page=50,
        max_pages_per_tile=3,
        tiles=4,
        error="old",
    )
    geom = "POLYGON((8 40, 9 40, 9 41, 8 40))"
    client = FakeAdeClient(
        [
            [_feature("G113A002700.1", geometry=geom), _feature("G113A002700.2")],
            [_feature("G113A002700.1"), _feature("G113A002700.2"), _feature("G113A002700.3")],
            [],
            [_feature("G113A002700.4", geometry=geom)],
        ]
    )
    session = PgRecordingSession(db, [FakeResult()] * 4)

    result = ade_wfs.execute_ade_sync_run(session, str(run.id), client=client)

    assert [call[1:] for call in client.calls] == [(50, 3)] * 4
    assert [call[0] for call in client.calls] == ade_wfs.split_bbox(
        AdeWfsBbox(**BBOX_PAYLOAD), max_tile_km2=1.0
    )
    assert result == {
        "run_id": str(run.id),
        "status": "completed",
        "progress_phase": "completed",
        "progress_message": "Run AdE completato: 4 particelle, 1 con geometria, 4 upsert.",
        "requested_bbox": BBOX_PAYLOAD,
        "tiles": 4,
        "tiles_completed": 4,
        "progress_percent": 100.0,
        "features": 4,
        "upserted": 4,
        "with_geometry": 1,
    }
    upserted_refs = [
        statement.params["national_cadastral_reference"] for statement in session.statements
    ]
    assert upserted_refs == ["G113A002700.1", "G113A002700.2", "G113A002700.3", "G113A002700.4"]
    assert all(statement.params["source_run_id"] == str(run.id) for statement in session.statements)
    assert session.statements[0].params["geometry_wkt_6706"] is None
    assert session.commits == 1 + 4 + 1 + 1
    assert session.rollbacks == 0

    db.expire_all()
    stored = db.get(CatAdeSyncRun, run.id)
    assert stored is not None
    assert stored.status == "completed"
    assert stored.error is None
    assert stored.tiles_completed == 4
    assert stored.features == 4
    assert stored.upserted == 4
    assert stored.with_geometry == 1
    assert stored.completed_at is not None


def test_execute_ade_sync_run_uses_defaults_when_run_parameters_are_missing(db: Session) -> None:
    run = _make_run(
        db,
        status="queued",
        max_tile_km2=None,
        count_per_page=None,
        max_tiles=None,
        max_pages_per_tile=None,
    )
    client = FakeAdeClient()

    result = ade_wfs.execute_ade_sync_run(PgRecordingSession(db), str(run.id), client=client)

    assert client.calls == [(AdeWfsBbox(**BBOX_PAYLOAD), 1000, 20)]
    assert result["features"] == 0
    assert result["upserted"] == 0
    assert (
        result["progress_message"] == "Run AdE completato: 0 particelle, 0 con geometria, 0 upsert."
    )


def test_sync_ade_parcels_bbox_creates_and_executes_run(db: Session) -> None:
    client = FakeAdeClient([[_feature("G113A002700.9")]])
    session = PgRecordingSession(db, [FakeResult()])

    result = ade_wfs.sync_ade_parcels_bbox(
        session,
        AdeWfsBbox(**BBOX_PAYLOAD),
        client=client,
        max_tile_km2=10.0,
        count=10,
        max_tiles=2,
        max_pages_per_tile=4,
    )

    run = db.query(CatAdeSyncRun).one()
    assert result["run_id"] == str(run.id)
    assert result["upserted"] == 1
    assert client.calls[0][1:] == (10, 4)
    assert run.max_tiles == 2
    assert run.count_per_page == 10
    assert run.max_pages_per_tile == 4
    assert run.created_by is None
    assert run.status == "completed"


@pytest.mark.parametrize(
    ("missing_get_calls", "message", "expected_status"),
    [
        ({2}, "Run AdE non trovato durante l'aggiornamento progresso.", "failed"),
        ({3}, "Run AdE non trovato prima della persistenza.", "failed"),
        ({4}, "Run AdE non trovato dopo persistenza.", "failed"),
        ({2, 3}, "Run AdE non trovato durante l'aggiornamento progresso.", "processing"),
    ],
)
def test_execute_ade_sync_run_marks_failure_when_run_disappears(
    db: Session, missing_get_calls: set[int], message: str, expected_status: str
) -> None:
    run = _make_run(db, status="queued", tiles=1)
    session = PgRecordingSession(db, [FakeResult()], missing_get_calls=missing_get_calls)

    with pytest.raises(ValueError, match=re.escape(message)):
        ade_wfs.execute_ade_sync_run(
            session, str(run.id), client=FakeAdeClient([[_feature("G113A002700.1")]])
        )

    assert session.rollbacks == 1
    db.expire_all()
    stored = db.get(CatAdeSyncRun, run.id)
    assert stored is not None
    assert stored.status == expected_status
    if expected_status == "failed":
        assert stored.progress_phase == "failed"
        assert stored.error == message
        assert stored.progress_message.startswith("Run AdE fallito dopo ")
        assert stored.progress_message.endswith(f"/1 tile: {message}")
        assert stored.completed_at is not None
    else:
        assert stored.progress_phase == "fetching"
        assert stored.error is None


def test_execute_ade_sync_run_records_client_failure(db: Session) -> None:
    run = _make_run(db, status="queued", tiles=1)
    session = PgRecordingSession(db)

    with pytest.raises(RuntimeError, match=re.escape("WFS down")):
        ade_wfs.execute_ade_sync_run(
            session, str(run.id), client=FakeAdeClient(error=RuntimeError("WFS down"))
        )

    assert session.statements == []
    db.expire_all()
    stored = db.get(CatAdeSyncRun, run.id)
    assert stored is not None
    assert stored.status == "failed"
    assert stored.error == "WFS down"
    assert stored.progress_message == "Run AdE fallito dopo 0/1 tile: WFS down"


# --- Alignment report / preview -------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("function", "message"),
    [
        (
            ade_wfs.get_ade_alignment_report,
            "Report allineamento AdE disponibile solo su PostgreSQL/PostGIS.",
        ),
        (
            ade_wfs.preview_ade_alignment_apply,
            "Preview applicazione AdE disponibile solo su PostgreSQL/PostGIS.",
        ),
    ],
)
@pytest.mark.parametrize("dialect_name", [None, "sqlite"])
def test_report_and_preview_require_postgresql(
    db: Session, function: Any, message: str, dialect_name: str | None
) -> None:
    session = PgRecordingSession(db, dialect_name=dialect_name)

    with pytest.raises(ValueError, match=re.escape(message)):
        function(session, str(uuid4()))
    assert session.statements == []


@pytest.mark.parametrize(
    ("function", "not_completed_message"),
    [
        (ade_wfs.get_ade_alignment_report, "Report disponibile solo per run AdE completati."),
        (ade_wfs.preview_ade_alignment_apply, "Preview disponibile solo per run AdE completati."),
    ],
)
def test_report_and_preview_validate_run(
    db: Session, function: Any, not_completed_message: str
) -> None:
    session = PgRecordingSession(db)
    with pytest.raises(ValueError, match=re.escape("Run AdE non valido.")):
        function(session, "bad")
    with pytest.raises(ValueError, match=re.escape("Run AdE non trovato.")):
        function(session, str(uuid4()))
    run = _make_run(db, status="processing")
    with pytest.raises(ValueError, match=re.escape(not_completed_message)):
        function(session, str(run.id))
    assert session.statements == []


@pytest.mark.parametrize(
    ("geojson", "expected_geojson"),
    [
        (
            '{"type": "FeatureCollection", "features": []}',
            {"type": "FeatureCollection", "features": []},
        ),
        (
            {"type": "FeatureCollection", "features": [{"id": 1}]},
            {"type": "FeatureCollection", "features": [{"id": 1}]},
        ),
    ],
)
def test_get_ade_alignment_report_runs_three_postgis_queries(
    db: Session, geojson: Any, expected_geojson: dict[str, Any]
) -> None:
    run = _make_run(db)
    counters = SimpleNamespace(
        staged_particelle=6,
        allineate=2,
        nuove_in_ade=1,
        geometrie_variate=None,
        match_ambiguo=1,
        mancanti_in_ade=2,
    )
    sample = {
        "category": "nuove_in_ade",
        "codice_catastale": "G113",
        "foglio": "27",
        "particella": "100",
    }
    session = PgRecordingSession(
        db,
        [
            FakeResult(one=counters),
            FakeResult(rows=[sample]),
            FakeResult(one=SimpleNamespace(geojson=geojson)),
        ],
    )

    report = ade_wfs.get_ade_alignment_report(session, str(run.id), geometry_threshold_m=2.5)

    assert report["run_id"] == str(run.id)
    assert report["status"] == "completed"
    assert report["requested_bbox"] == BBOX_PAYLOAD
    assert report["geometry_threshold_m"] == 2.5
    assert report["counters"] == {
        "staged_particelle": 6,
        "allineate": 2,
        "nuove_in_ade": 1,
        "geometrie_variate": 0,
        "match_ambiguo": 1,
        "mancanti_in_ade": 2,
    }
    assert report["samples"] == [sample]
    assert report["geojson"] == expected_geojson
    assert session.commits == 0

    expected_params = {"run_id": str(run.id), "threshold_m": 2.5, **BBOX_PAYLOAD}
    assert len(session.statements) == 3
    for statement in session.statements:
        assert statement.params == expected_params
        _assert_binds_supplied(statement)
        assert "DISTINCT ON" in statement.sql
        assert "WHERE source_run_id = %(run_id)s" in statement.sql
    counters_sql, samples_sql, geojson_sql = (statement.sql for statement in session.statements)
    assert (
        "ST_MakeEnvelope(%(min_lon)s, %(min_lat)s, %(max_lon)s, %(max_lat)s, 4326)" in counters_sql
    )
    assert "COUNT(*) AS staged_particelle" in counters_sql
    assert "LIMIT 50" in samples_sql
    assert "> %(threshold_m)s" in samples_sql
    assert "'FeatureCollection'" in geojson_sql


@pytest.mark.parametrize(
    ("categories", "expected_categories", "expects_missing_warning"),
    [
        (["Nuove_in_ade", "geometrie_variate"], ["nuove_in_ade", "geometrie_variate"], False),
        (["mancanti_in_ade"], ["mancanti_in_ade"], True),
    ],
)
def test_preview_ade_alignment_apply_reports_counters_without_writing(
    db: Session,
    categories: list[str],
    expected_categories: list[str],
    expects_missing_warning: bool,
) -> None:
    run = _make_run(db)
    summary = SimpleNamespace(
        insert_new=3,
        update_geometry=2,
        suppress_missing=None,
        skipped_ambiguous=1,
        skipped_not_selected=4,
        affected_particelle=5,
        utenze_collegate=6,
        consorzio_units_collegate=None,
        saved_selection_items=7,
        ruolo_particelle_collegate=8,
    )
    sample = {"category": "geometrie_variate", "particella": "12"}
    session = PgRecordingSession(db, [FakeResult(one=summary), FakeResult(rows=[sample])])

    preview = ade_wfs.preview_ade_alignment_apply(
        session, str(run.id), categories=categories, geometry_threshold_m=3.0
    )

    expected_warnings = [
        "Preview non applica modifiche a cat_particelle.",
        "I match ambigui non sono applicabili automaticamente e richiedono revisione manuale.",
    ]
    if expects_missing_warning:
        expected_warnings.append(
            "La soppressione delle particelle mancanti in AdE va validata sul confine bbox del run."
        )
    assert preview == {
        "run_id": str(run.id),
        "status": "preview",
        "selected_categories": expected_categories,
        "geometry_threshold_m": 3.0,
        "counters": {
            "insert_new": 3,
            "update_geometry": 2,
            "suppress_missing": 0,
            "skipped_ambiguous": 1,
            "skipped_not_selected": 4,
        },
        "impact": {
            "affected_particelle": 5,
            "utenze_collegate": 6,
            "consorzio_units_collegate": 0,
            "saved_selection_items": 7,
            "ruolo_particelle_collegate": 8,
        },
        "warnings": expected_warnings,
        "samples": [sample],
    }
    assert session.commits == 0
    assert len(session.statements) == 2
    for statement in session.statements:
        assert statement.params == {
            "run_id": str(run.id),
            "threshold_m": 3.0,
            "selected_categories": expected_categories,
            **BBOX_PAYLOAD,
        }
        _assert_binds_supplied(statement)
        assert "INSERT" not in statement.sql
        assert "UPDATE cat_particelle" not in statement.sql
    assert "ruolo_particelle_collegate" in session.statements[0].sql
    assert "ANY(%(selected_categories)s)" in session.statements[1].sql


PREVIEW_COUNTER_KEYS = [
    "insert_new",
    "update_geometry",
    "suppress_missing",
    "skipped_ambiguous",
    "skipped_not_selected",
]
PREVIEW_IMPACT_KEYS = [
    "affected_particelle",
    "utenze_collegate",
    "consorzio_units_collegate",
    "saved_selection_items",
    "ruolo_particelle_collegate",
]


@pytest.mark.parametrize(
    ("raw_value", "expected_value"),
    [
        (None, 0),
        (0, 0),
        (7, 7),
        (Decimal("12"), 12),
        (2**40, 2**40),
    ],
)
def test_preview_ade_alignment_apply_normalizes_every_count_to_int_in_order(
    db: Session, raw_value: Any, expected_value: int
) -> None:
    run = _make_run(db)
    summary = SimpleNamespace(
        **dict.fromkeys(PREVIEW_COUNTER_KEYS + PREVIEW_IMPACT_KEYS, raw_value)
    )
    samples = [
        {"category": "nuove_in_ade", "particella": "1"},
        {"category": "nuove_in_ade", "particella": "2"},
    ]
    session = PgRecordingSession(db, [FakeResult(one=summary), FakeResult(rows=samples)])

    preview = ade_wfs.preview_ade_alignment_apply(session, str(run.id))

    assert list(preview) == [
        "run_id",
        "status",
        "selected_categories",
        "geometry_threshold_m",
        "counters",
        "impact",
        "warnings",
        "samples",
    ]
    assert preview["selected_categories"] == []
    assert preview["geometry_threshold_m"] == 1.0
    assert list(preview["counters"]) == PREVIEW_COUNTER_KEYS
    assert list(preview["impact"]) == PREVIEW_IMPACT_KEYS
    for value in [*preview["counters"].values(), *preview["impact"].values()]:
        assert type(value) is int
        assert value == expected_value
    assert preview["samples"] == samples
    assert all(type(item) is dict for item in preview["samples"])
    assert len(preview["warnings"]) == 2
    assert session.remaining_results == 0
    assert session.commits == 0
    summary_sql, samples_sql = (statement.sql for statement in session.statements)
    assert "AS ruolo_particelle_collegate" in summary_sql
    assert "LIMIT 50" not in summary_sql
    assert "ORDER BY category, codice_catastale, foglio, particella" in samples_sql
    assert "LIMIT 50" in samples_sql


def test_preview_ade_alignment_apply_rejects_unknown_category_before_sql(db: Session) -> None:
    run = _make_run(db)
    session = PgRecordingSession(db)

    with pytest.raises(
        ValueError, match=re.escape("Categoria allineamento AdE non applicabile: match_ambiguo")
    ):
        ade_wfs.preview_ade_alignment_apply(session, str(run.id), categories=["match_ambiguo"])
    assert session.statements == []


# --- Alignment apply + audit ----------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("kwargs", "dialect_name", "message"),
    [
        (
            {"confirm": False},
            "postgresql",
            "Conferma esplicita richiesta per applicare l'allineamento AdE.",
        ),
        (
            {"confirm": True},
            None,
            "Applicazione allineamento AdE disponibile solo su PostgreSQL/PostGIS.",
        ),
        (
            {"confirm": True},
            "sqlite",
            "Applicazione allineamento AdE disponibile solo su PostgreSQL/PostGIS.",
        ),
    ],
)
def test_apply_ade_alignment_requires_confirmation_and_postgresql(
    db: Session, kwargs: dict[str, Any], dialect_name: str | None, message: str
) -> None:
    session = PgRecordingSession(db, dialect_name=dialect_name)

    with pytest.raises(ValueError, match=re.escape(message)):
        ade_wfs.apply_ade_alignment(session, str(uuid4()), **kwargs)
    assert session.statements == []


def test_apply_ade_alignment_validates_run_and_suppression_flag(db: Session) -> None:
    session = PgRecordingSession(db)
    with pytest.raises(ValueError, match=re.escape("Run AdE non valido.")):
        ade_wfs.apply_ade_alignment(session, "bad", confirm=True)
    with pytest.raises(ValueError, match=re.escape("Run AdE non trovato.")):
        ade_wfs.apply_ade_alignment(session, str(uuid4()), confirm=True)
    pending = _make_run(db, status="queued")
    with pytest.raises(
        ValueError, match=re.escape("Applicazione disponibile solo per run AdE completati.")
    ):
        ade_wfs.apply_ade_alignment(session, str(pending.id), confirm=True)
    completed = _make_run(db)
    with pytest.raises(
        ValueError,
        match=re.escape(
            "Soppressione mancanti in AdE non abilitata: impostare allow_suppress_missing=true."
        ),
    ):
        ade_wfs.apply_ade_alignment(
            session, str(completed.id), categories=["mancanti_in_ade"], confirm=True
        )

    assert session.statements == []
    assert session.commits == 0
    assert db.query(CatAdeAlignmentAuditRun).count() == 0


@pytest.mark.parametrize(
    ("function", "kwargs"),
    [
        (ade_wfs.preview_ade_alignment_apply, {}),
        (ade_wfs.apply_ade_alignment, {"confirm": True}),
    ],
)
def test_preview_and_apply_chain_invalid_run_id_error(
    db: Session, function: Any, kwargs: dict[str, Any]
) -> None:
    session = PgRecordingSession(db)

    with pytest.raises(ValueError, match=re.escape("Run AdE non valido.")) as excinfo:
        function(session, "bad", **kwargs)

    assert isinstance(excinfo.value.__cause__, ValueError)
    assert str(excinfo.value.__cause__) != "Run AdE non valido."
    assert session.statements == []
    assert session.commits == 0


def _candidate_row(operation: str, category: str, **overrides: Any) -> dict[str, Any]:
    row: dict[str, Any] = {
        "operation": operation,
        "category": category,
        "particella_id": None,
        "comune_id": None,
        "national_cadastral_reference": "G113A002700.100",
        "codice_catastale": "G113",
        "sezione_catastale": "A",
        "foglio": "27",
        "particella": "100",
        "distance_m": None,
    }
    row.update(overrides)
    return row


def test_apply_ade_alignment_applies_all_categories_and_writes_audit(db: Session) -> None:
    run = _make_run(db)
    updated_id = str(uuid4())
    suppressed_id = str(uuid4())
    comune_id = str(uuid4())
    resolved_id = str(uuid4())
    resolved_comune_id = str(uuid4())
    candidate_rows = [
        _candidate_row(
            "insert_new",
            "nuove_in_ade",
            after_national_cadastral_reference="G113A002700.100",
            after_source_type="ade_wfs",
            after_suppressed=False,
        ),
        _candidate_row(
            "update_geometry",
            "geometrie_variate",
            particella_id=updated_id,
            comune_id=comune_id,
            particella="101",
            distance_m=Decimal("3.250"),
            before_source_type="capacitas",
            before_superficie_mq=Decimal("120.5"),
            after_source_type="ade_wfs",
        ),
        _candidate_row(
            "suppress_missing",
            "mancanti_in_ade",
            particella_id=suppressed_id,
            comune_id=comune_id,
            particella="102",
            before_suppressed=False,
            after_suppressed=True,
        ),
    ]
    session = PgRecordingSession(
        db,
        [
            FakeResult(
                one=SimpleNamespace(
                    skipped_ambiguous=2, skipped_not_selected=0, skipped_missing_comune=1
                )
            ),
            FakeResult(rows=candidate_rows),
            FakeResult(rowcount=2),
            FakeResult(rowcount=1),
            FakeResult(rowcount=1),
            FakeResult(rowcount=1),
            FakeResult(rowcount=0),
            FakeResult(first={"particella_id": resolved_id, "comune_id": resolved_comune_id}),
        ],
    )

    result = ade_wfs.apply_ade_alignment(
        session,
        str(run.id),
        categories=["nuove_in_ade", "geometrie_variate", "mancanti_in_ade"],
        geometry_threshold_m=1.5,
        confirm=True,
        allow_suppress_missing=True,
        execution_mode="scheduler",
        triggered_by_user_id=None,
    )

    audit_run = db.query(CatAdeAlignmentAuditRun).one()
    assert result == {
        "run_id": str(run.id),
        "status": "applied",
        "selected_categories": ["nuove_in_ade", "geometrie_variate", "mancanti_in_ade"],
        "geometry_threshold_m": 1.5,
        "counters": {
            "inserted_new": 1,
            "updated_geometry": 1,
            "suppressed_missing": 0,
            "skipped_ambiguous": 2,
            "skipped_not_selected": 0,
            "skipped_missing_comune": 1,
        },
        "warnings": [
            "Geometrie variate aggiornate in-place per preservare i collegamenti FK esistenti.",
            "I match ambigui non sono stati applicati.",
            "Conteggio history diverso dagli update geometria: verificare il run.",
            "Alcune nuove particelle AdE sono state saltate perché il codice catastale non è mappato in cat_comuni.",
        ],
        "audit_run_id": str(audit_run.id),
    }
    assert session.commits == 1
    assert session.rollbacks == 0
    assert session.remaining_results == 0

    statements = session.statements
    assert len(statements) == 8
    base_params = {
        "run_id": str(run.id),
        "threshold_m": 1.5,
        "selected_categories": ["nuove_in_ade", "geometrie_variate", "mancanti_in_ade"],
        **BBOX_PAYLOAD,
    }
    for statement in statements[:7]:
        assert statement.params == base_params
        _assert_binds_supplied(statement)
        assert "DISTINCT ON" in statement.sql
    assert "AS skipped_missing_comune" in statements[0].sql
    assert "ORDER BY operation, codice_catastale, foglio, particella" in statements[1].sql
    assert "INSERT INTO cat_particelle_history" in statements[2].sql
    assert "'ade_wfs_alignment'" in statements[2].sql
    assert "UPDATE cat_particelle p" in statements[3].sql
    assert "SET geometry = a.geometry" in statements[3].sql
    assert "INSERT INTO cat_particelle (" in statements[4].sql
    assert "'ade_wfs_alignment_missing'" in statements[5].sql
    assert "SET suppressed = true" in statements[6].sql
    resolve = statements[7]
    _assert_binds_supplied(resolve)
    assert "FROM cat_particelle" in resolve.sql
    assert "LIMIT 1" in resolve.sql
    assert resolve.params == {
        "codice_catastale": "G113",
        "sezione_catastale": "A",
        "foglio": "27",
        "particella": "100",
    }

    assert audit_run.ade_run_id == run.id
    assert audit_run.execution_mode == "scheduler"
    assert audit_run.status == "applied"
    assert audit_run.triggered_by_user_id is None
    assert audit_run.requested_bbox_json == BBOX_PAYLOAD
    assert audit_run.selected_categories_json == [
        "nuove_in_ade",
        "geometrie_variate",
        "mancanti_in_ade",
    ]
    assert audit_run.geometry_threshold_m == Decimal("1.5")
    assert audit_run.allow_suppress_missing is True
    assert audit_run.counters_json == result["counters"]
    assert audit_run.warnings_json == result["warnings"]

    detail = ade_wfs.get_ade_alignment_audit_run_detail(db, str(audit_run.id))
    assert detail["audit_run_id"] == str(audit_run.id)
    assert detail["ade_run_id"] == str(run.id)
    assert detail["selected_categories"] == ["nuove_in_ade", "geometrie_variate", "mancanti_in_ade"]
    assert detail["geometry_threshold_m"] == 1.5
    assert detail["counters"] == result["counters"]
    changes = {change["operation"]: change for change in detail["changes"]}
    assert [change["operation"] for change in detail["changes"]] == [
        "insert_new",
        "suppress_missing",
        "update_geometry",
    ]
    assert changes["insert_new"]["particella_id"] == resolved_id
    assert changes["insert_new"]["comune_id"] == resolved_comune_id
    assert changes["insert_new"]["distance_m"] is None
    assert changes["insert_new"]["before_state"] is None
    assert changes["insert_new"]["after_state"] == {
        "national_cadastral_reference": "G113A002700.100",
        "source_type": "ade_wfs",
        "suppressed": False,
        "superficie_mq": None,
        "superficie_grafica_mq": None,
        "valid_from": None,
        "valid_to": None,
    }
    assert changes["update_geometry"]["particella_id"] == updated_id
    assert changes["update_geometry"]["comune_id"] == comune_id
    assert changes["update_geometry"]["distance_m"] == 3.25
    assert changes["update_geometry"]["before_state"]["superficie_mq"] == 120.5
    assert changes["suppress_missing"]["particella_id"] == suppressed_id
    assert changes["suppress_missing"]["after_state"]["suppressed"] is True

    listed = ade_wfs.list_ade_alignment_audit_runs(db)
    assert len(listed) == 1
    assert listed[0]["audit_run_id"] == str(audit_run.id)
    assert listed[0]["execution_mode"] == "scheduler"
    assert listed[0]["counters"] == result["counters"]
    assert listed[0]["warnings"] == result["warnings"]
    assert listed[0]["allow_suppress_missing"] is True


def test_apply_ade_alignment_without_missing_category_skips_suppression(db: Session) -> None:
    run = _make_run(db)
    preset_id = str(uuid4())
    candidate_rows = [
        _candidate_row("insert_new", "nuove_in_ade", particella="200"),
        _candidate_row("insert_new", "nuove_in_ade", particella="201", particella_id=preset_id),
        _candidate_row("update_geometry", "geometrie_variate", particella="202"),
    ]
    session = PgRecordingSession(
        db,
        [
            FakeResult(
                one=SimpleNamespace(
                    skipped_ambiguous=0, skipped_not_selected=3, skipped_missing_comune=0
                )
            ),
            FakeResult(rows=candidate_rows),
            FakeResult(rowcount=0),
            FakeResult(rowcount=0),
            FakeResult(rowcount=0),
            FakeResult(first=None),
        ],
    )

    result = ade_wfs.apply_ade_alignment(
        session, str(run.id), categories=["nuove_in_ade"], confirm=True, triggered_by_user_id=None
    )

    assert result["counters"] == {
        "inserted_new": 0,
        "updated_geometry": 0,
        "suppressed_missing": 0,
        "skipped_ambiguous": 0,
        "skipped_not_selected": 3,
        "skipped_missing_comune": 0,
    }
    assert result["warnings"] == [
        "Geometrie variate aggiornate in-place per preservare i collegamenti FK esistenti.",
        "I match ambigui non sono stati applicati.",
    ]
    assert len(session.statements) == 6
    assert not any("SET suppressed = true" in statement.sql for statement in session.statements)
    assert session.statements[5].params is not None
    assert session.statements[5].params["particella"] == "200"
    assert session.commits == 1

    audit_run = db.query(CatAdeAlignmentAuditRun).one()
    assert audit_run.execution_mode == "manual"
    assert audit_run.allow_suppress_missing is False
    changes = (
        db.query(CatAdeAlignmentAuditChange)
        .filter(CatAdeAlignmentAuditChange.audit_run_id == audit_run.id)
        .order_by(CatAdeAlignmentAuditChange.particella.asc())
        .all()
    )
    assert [(change.particella, change.particella_id) for change in changes] == [
        ("200", None),
        ("201", UUID(preset_id)),
        ("202", None),
    ]


def test_apply_ade_alignment_rolls_back_when_a_write_fails(db: Session) -> None:
    run = _make_run(db)
    session = PgRecordingSession(
        db,
        [
            FakeResult(
                one=SimpleNamespace(
                    skipped_ambiguous=0, skipped_not_selected=0, skipped_missing_comune=0
                )
            ),
            FakeResult(rows=[]),
            RuntimeError("history insert failed"),
        ],
    )

    with pytest.raises(RuntimeError, match=re.escape("history insert failed")):
        ade_wfs.apply_ade_alignment(
            session, str(run.id), categories=["geometrie_variate"], confirm=True
        )

    assert session.rollbacks == 1
    assert session.commits == 0
    assert len(session.statements) == 3
    assert db.query(CatAdeAlignmentAuditRun).count() == 0


APPLY_ALL_CATEGORIES = ["nuove_in_ade", "geometrie_variate", "mancanti_in_ade"]
HISTORY_MISMATCH_WARNING = "Conteggio history diverso dagli update geometria: verificare il run."
MISSING_COMUNE_WARNING = "Alcune nuove particelle AdE sono state saltate perché il codice catastale non è mappato in cat_comuni."


@pytest.mark.parametrize(
    ("categories", "skipped", "rowcounts", "expected_counters", "extra_warnings"),
    [
        (APPLY_ALL_CATEGORIES, (0, 0, 0), (2, 2, 3, 9, 4), (3, 2, 4, 0, 0, 0), []),
        (
            APPLY_ALL_CATEGORIES,
            (1, 5, 2),
            (0, 0, 0, 0, 0),
            (0, 0, 0, 1, 5, 2),
            [MISSING_COMUNE_WARNING],
        ),
        (
            APPLY_ALL_CATEGORIES,
            (0, 0, 0),
            (3, 1, -1, -1, -1),
            (-1, 1, -1, 0, 0, 0),
            [HISTORY_MISMATCH_WARNING],
        ),
        (["geometrie_variate", "nuove_in_ade"], (4, 3, 0), (1, 1, 7), (7, 1, 0, 4, 3, 0), []),
        (
            ["nuove_in_ade"],
            (0, 2, 1),
            (0, 5, 1),
            (1, 5, 0, 0, 2, 1),
            [HISTORY_MISMATCH_WARNING, MISSING_COMUNE_WARNING],
        ),
    ],
)
def test_apply_ade_alignment_counters_warnings_and_statement_order(
    db: Session,
    categories: list[str],
    skipped: tuple[int, int, int],
    rowcounts: tuple[int, ...],
    expected_counters: tuple[int, ...],
    extra_warnings: list[str],
) -> None:
    run = _make_run(db)
    skipped_ambiguous, skipped_not_selected, skipped_missing_comune = skipped
    session = PgRecordingSession(
        db,
        [
            FakeResult(
                one=SimpleNamespace(
                    skipped_ambiguous=skipped_ambiguous,
                    skipped_not_selected=skipped_not_selected,
                    skipped_missing_comune=skipped_missing_comune,
                )
            ),
            FakeResult(rows=[]),
            *(FakeResult(rowcount=rowcount) for rowcount in rowcounts),
        ],
    )

    result = ade_wfs.apply_ade_alignment(
        session,
        str(run.id),
        categories=categories,
        geometry_threshold_m=1.25,
        confirm=True,
        allow_suppress_missing=True,
    )

    assert list(result) == [
        "run_id",
        "status",
        "selected_categories",
        "geometry_threshold_m",
        "counters",
        "warnings",
        "audit_run_id",
    ]
    assert list(result["counters"]) == [
        "inserted_new",
        "updated_geometry",
        "suppressed_missing",
        "skipped_ambiguous",
        "skipped_not_selected",
        "skipped_missing_comune",
    ]
    assert list(result["counters"].values()) == list(expected_counters)
    assert all(type(value) is int for value in result["counters"].values())
    assert result["warnings"] == [
        "Geometrie variate aggiornate in-place per preservare i collegamenti FK esistenti.",
        "I match ambigui non sono stati applicati.",
        *extra_warnings,
    ]
    assert result["selected_categories"] == categories
    assert result["geometry_threshold_m"] == 1.25
    assert (session.commits, session.rollbacks, session.remaining_results) == (1, 0, 0)

    expected_markers = [
        "AS skipped_missing_comune",
        "ORDER BY operation, codice_catastale, foglio, particella",
        "'ade_wfs_alignment'",
        "SET geometry = a.geometry",
        "INSERT INTO cat_particelle (",
    ]
    if "mancanti_in_ade" in categories:
        expected_markers += ["'ade_wfs_alignment_missing'", "SET suppressed = true"]
    expected_params = {
        "run_id": str(run.id),
        "threshold_m": 1.25,
        "selected_categories": categories,
        **BBOX_PAYLOAD,
    }
    for statement, marker in zip(session.statements, expected_markers, strict=True):
        assert marker in statement.sql
        assert statement.params == expected_params
        _assert_binds_supplied(statement)

    audit_run = db.query(CatAdeAlignmentAuditRun).one()
    assert result["audit_run_id"] == str(audit_run.id)
    assert audit_run.counters_json == result["counters"]
    assert audit_run.warnings_json == result["warnings"]


def test_create_ade_alignment_audit_run_defaults_status_and_counters(db: Session) -> None:
    run = _make_run(db)
    started_at = datetime(2026, 10, 22, 7, 0, tzinfo=UTC)
    candidate = AdeAlignmentAuditCandidate(
        operation="update_geometry",
        category="geometrie_variate",
        particella_id=None,
        comune_id=None,
        national_cadastral_reference=None,
        codice_catastale="G113",
        sezione_catastale=None,
        foglio="1",
        particella="2",
        distance_m=0.5,
        before_state=None,
        after_state=None,
    )

    audit_run = ade_wfs._create_ade_alignment_audit_run(
        db,
        run=run,
        execution_mode="manual",
        triggered_by_user_id=None,
        selected_categories=["geometrie_variate"],
        geometry_threshold_m=1.0,
        allow_suppress_missing=False,
        started_at=started_at,
        result={},
        candidates=[candidate],
    )

    assert audit_run.status == "applied"
    assert audit_run.counters_json == {}
    assert audit_run.warnings_json == []
    change = db.query(CatAdeAlignmentAuditChange).one()
    assert change.audit_run_id == audit_run.id
    assert change.distance_m == Decimal("0.5")
    assert change.particella_id is None


def test_get_ade_alignment_audit_run_detail_guards(db: Session) -> None:
    with pytest.raises(ValueError, match=re.escape("Run storico allineamento AdE non valido.")):
        ade_wfs.get_ade_alignment_audit_run_detail(db, "bad")
    with pytest.raises(ValueError, match=re.escape("Run storico allineamento AdE non trovato.")):
        ade_wfs.get_ade_alignment_audit_run_detail(db, str(uuid4()))


# --- Autosync job ---------------------------------------------------------------------------------------------------


def _configure_autosync(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(ade_wfs.settings, "catasto_ade_autosync_min_lon", BBOX_PAYLOAD["min_lon"])
    monkeypatch.setattr(ade_wfs.settings, "catasto_ade_autosync_min_lat", BBOX_PAYLOAD["min_lat"])
    monkeypatch.setattr(ade_wfs.settings, "catasto_ade_autosync_max_lon", BBOX_PAYLOAD["max_lon"])
    monkeypatch.setattr(ade_wfs.settings, "catasto_ade_autosync_max_lat", BBOX_PAYLOAD["max_lat"])


def test_run_ade_autosync_job_skips_when_a_run_is_active(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    _configure_autosync(monkeypatch)
    _make_run(db, status="processing")

    def fail_sync(*_args: Any, **_kwargs: Any) -> None:
        raise AssertionError("sync must not run")

    monkeypatch.setattr(ade_wfs, "sync_ade_parcels_bbox", fail_sync)

    assert ade_wfs.run_ade_autosync_job(db) == {
        "status": "skipped",
        "reason": "active_run",
        "message": "Autosync AdE saltato: esiste gia un run AdE attivo.",
    }


def test_run_ade_autosync_job_syncs_then_applies_with_settings(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    _configure_autosync(monkeypatch)
    monkeypatch.setattr(
        ade_wfs.settings, "catasto_ade_autosync_categories", "nuove_in_ade,geometrie_variate"
    )
    monkeypatch.setattr(ade_wfs.settings, "catasto_ade_autosync_max_tile_km2", 2.0)
    monkeypatch.setattr(ade_wfs.settings, "catasto_ade_autosync_max_tiles", 9)
    monkeypatch.setattr(ade_wfs.settings, "catasto_ade_autosync_count", 100)
    monkeypatch.setattr(ade_wfs.settings, "catasto_ade_autosync_max_pages_per_tile", 7)
    monkeypatch.setattr(ade_wfs.settings, "catasto_ade_autosync_geometry_threshold_m", 4.0)
    monkeypatch.setattr(ade_wfs.settings, "catasto_ade_autosync_allow_suppress_missing", False)
    calls: list[tuple[str, tuple[Any, ...], dict[str, Any]]] = []

    def fake_sync(*args: Any, **kwargs: Any) -> dict[str, Any]:
        calls.append(("sync", args, kwargs))
        return {"run_id": "run-1", "status": "completed"}

    def fake_apply(*args: Any, **kwargs: Any) -> dict[str, Any]:
        calls.append(("apply", args, kwargs))
        return {"status": "applied"}

    monkeypatch.setattr(ade_wfs, "sync_ade_parcels_bbox", fake_sync)
    monkeypatch.setattr(ade_wfs, "apply_ade_alignment", fake_apply)

    result = ade_wfs.run_ade_autosync_job(db)

    assert result == {
        "status": "completed",
        "sync": {"run_id": "run-1", "status": "completed"},
        "apply": {"status": "applied"},
    }
    assert calls == [
        (
            "sync",
            (db, AdeWfsBbox(**BBOX_PAYLOAD)),
            {
                "max_tile_km2": 2.0,
                "max_tiles": 9,
                "count": 100,
                "max_pages_per_tile": 7,
                "created_by": None,
            },
        ),
        (
            "apply",
            (db, "run-1"),
            {
                "categories": ["nuove_in_ade", "geometrie_variate"],
                "geometry_threshold_m": 4.0,
                "confirm": True,
                "allow_suppress_missing": False,
                "execution_mode": "scheduler",
            },
        ),
    ]
