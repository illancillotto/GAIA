"""Caratterizzazione di ``app.modules.catasto.routes.distretti``.

Fissa i KPI di ``_build_kpi`` (valori, tipi, arrotondamenti, chiavi) su un DB SQLite
sintetico e copre le route del router con sessioni stub, senza servizi reali.
"""

from __future__ import annotations

import json
import uuid
from collections.abc import Iterator
from decimal import Decimal
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.models.catasto_phase1 import CatAnomalia, CatDistretto, CatImportBatch, CatUtenzaIrrigua
from app.modules.catasto.routes import distretti as routes
from app.modules.catasto.schemas.gis_schemas import GisExportFormat

KPI_KEYS = {
    "distretto_id",
    "anno",
    "num_distretto",
    "totale_particelle",
    "totale_utenze",
    "totale_anomalie",
    "anomalie_error",
    "importo_totale_0648",
    "importo_totale_0985",
    "superficie_irrigabile_mq",
}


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


def _seed_batch(db: Session, anno: int) -> CatImportBatch:
    batch = CatImportBatch(
        filename=f"ruolo-{anno}.xlsx",
        tipo="capacitas_ruolo",
        anno_campagna=anno,
        status="completed",
    )
    db.add(batch)
    db.flush()
    return batch


def _seed_utenza(
    db: Session, batch: CatImportBatch, num: int, importo: str, anomalie: list[tuple[str, str]]
) -> None:
    utenza = CatUtenzaIrrigua(
        import_batch_id=batch.id,
        anno_campagna=batch.anno_campagna,
        num_distretto=num,
        importo_0648=Decimal(importo),
        importo_0985=Decimal(importo) * 2,
        sup_irrigabile_mq=Decimal(importo) * 10,
    )
    db.add(utenza)
    db.flush()
    for severita, status in anomalie:
        db.add(CatAnomalia(utenza_id=utenza.id, tipo="VAL-X", severita=severita, status=status))
    db.flush()


@pytest.mark.parametrize(
    ("raw", "expected"), [("29a", 291), ("29b", 292), ("29c", 293), (" 08 ", 8), ("x1", None)]
)
def test_capacitas_distretto_num(raw: str, expected: int | None) -> None:
    assert routes._capacitas_distretto_num(raw) == expected


def test_build_kpi_aggregates_active_batch_and_open_anomalie(db: Session) -> None:
    distretto = CatDistretto(num_distretto="20", nome_distretto="Distretto 20")
    db.add(distretto)
    batch = _seed_batch(db, 2025)
    _seed_utenza(
        db, batch, 20, "100.50", [("error", "aperta"), ("warning", "aperta"), ("error", "chiusa")]
    )
    _seed_utenza(db, batch, 20, "49.25", [("error", "aperta")])
    _seed_utenza(db, batch, 21, "999.00", [("error", "aperta")])
    _seed_utenza(db, _seed_batch(db, 2024), 20, "7.00", [("error", "aperta")])

    kpi = routes._build_kpi(db, distretto, 2025)

    assert set(kpi.model_dump()) == KPI_KEYS
    assert kpi.distretto_id == distretto.id
    assert kpi.anno == 2025
    assert kpi.num_distretto == "20"
    assert kpi.totale_particelle == 0
    assert kpi.totale_utenze == 2
    assert type(kpi.totale_anomalie) is int and kpi.totale_anomalie == 3
    assert type(kpi.anomalie_error) is int and kpi.anomalie_error == 2
    assert str(kpi.importo_totale_0648) == "149.75"
    assert str(kpi.importo_totale_0985) == "299.50"
    assert str(kpi.superficie_irrigabile_mq) == "1497.50"


def test_build_kpi_zero_amounts_collapse_to_plain_zero(db: Session) -> None:
    distretto = CatDistretto(num_distretto="08")
    db.add(distretto)
    _seed_utenza(db, _seed_batch(db, 2025), 8, "0.00", [])

    kpi = routes._build_kpi(db, distretto, 2025)

    assert kpi.num_distretto == "08"
    assert kpi.totale_utenze == 1
    assert (kpi.totale_anomalie, kpi.anomalie_error) == (0, 0)
    assert type(kpi.totale_anomalie) is int and type(kpi.anomalie_error) is int
    assert [
        str(v)
        for v in (kpi.importo_totale_0648, kpi.importo_totale_0985, kpi.superficie_irrigabile_mq)
    ] == ["0"] * 3


@pytest.mark.parametrize(("num", "anno"), [("20", None), ("20", 2030), ("abc", 2025)])
def test_build_kpi_without_batch_or_numeric_code_returns_zeroes(
    db: Session, num: str, anno: int | None
) -> None:
    distretto = CatDistretto(num_distretto=num)
    db.add(distretto)
    _seed_utenza(db, _seed_batch(db, 2025), 20, "5.00", [("error", "aperta")])

    kpi = routes._build_kpi(db, distretto, anno)

    assert kpi.model_dump() == {
        "distretto_id": distretto.id,
        "anno": anno,
        "num_distretto": num,
        "totale_particelle": 0,
        "totale_utenze": 0,
        "totale_anomalie": 0,
        "anomalie_error": 0,
        "importo_totale_0648": Decimal(0),
        "importo_totale_0985": Decimal(0),
        "superficie_irrigabile_mq": Decimal(0),
    }
    assert str(kpi.importo_totale_0648) == "0"


def test_list_get_and_kpi_routes(db: Session) -> None:
    second = CatDistretto(num_distretto="20")
    first = CatDistretto(num_distretto="10")
    db.add_all([second, first])
    db.flush()

    assert [d.num_distretto for d in routes.list_distretti(db=db, _=None)] == ["10", "20"]
    assert routes.get_distretto(first.id, db=db, _=None) is first
    assert routes.get_distretto_kpi(first.id, anno=None, db=db, _=None).num_distretto == "10"
    for call in (routes.get_distretto, routes.get_distretto_kpi):
        kwargs: dict[str, Any] = {"anno": None} if call is routes.get_distretto_kpi else {}
        with pytest.raises(HTTPException) as exc:
            call(uuid.uuid4(), db=db, _=None, **kwargs)
        assert (exc.value.status_code, exc.value.detail) == (404, "Distretto not found")


class _StubSession:
    def __init__(self, distretto: Any, results: list[Any]) -> None:
        self.distretto = distretto
        self.results = results
        self.rollbacks = 0

    def get(self, _model: Any, _id: Any) -> Any:
        return self.distretto

    def execute(self, _stmt: Any) -> Any:
        result = self.results.pop(0)
        if isinstance(result, Exception):
            raise result
        return SimpleNamespace(scalar_one_or_none=lambda: result)

    def rollback(self) -> None:
        self.rollbacks += 1


def _operational_error() -> OperationalError:
    return OperationalError("stmt", {}, Exception("no such function"))


@pytest.mark.parametrize(
    "loader", [routes._load_particelle_bounds_geometry, routes._load_particelle_preview_geometry]
)
def test_particelle_geometry_loaders(loader: Any) -> None:
    point = {"type": "Point", "coordinates": [8.5, 39.7]}
    stub = _StubSession(None, [json.dumps(point), None, _operational_error()])

    assert loader(stub, "8") == point
    assert loader(stub, "8") is None
    assert loader(stub, "8") is None
    assert stub.rollbacks == 1


def _distretto_stub(geometry: object | None = "WKB") -> SimpleNamespace:
    return SimpleNamespace(
        id=uuid.uuid4(), num_distretto="08", nome_distretto="Distretto 8", geometry=geometry
    )


def test_geojson_route_success_and_fallback(monkeypatch: pytest.MonkeyPatch) -> None:
    polygon = {"type": "Polygon", "coordinates": []}
    distretto = _distretto_stub()
    stub = _StubSession(distretto, [json.dumps(polygon), None, None])

    payload = routes.get_distretto_geojson(distretto.id, db=stub, _=None)

    assert payload == {
        "type": "Feature",
        "geometry": polygon,
        "properties": {
            "id": str(distretto.id),
            "num_distretto": "08",
            "nome_distretto": "Distretto 8",
            "particelle_bounds_geometry": None,
            "particelle_preview_geometry": None,
        },
    }

    monkeypatch.setattr(routes, "geometry_to_geojson_dict", lambda geometry: {"fallback": geometry})
    fallback = _StubSession(distretto, [_operational_error(), None, None])
    assert routes.get_distretto_geojson(distretto.id, db=fallback, _=None)["geometry"] == {
        "fallback": "WKB"
    }
    assert fallback.rollbacks == 1


@pytest.mark.parametrize(
    ("distretto", "results"), [(None, []), (_distretto_stub(None), []), (_distretto_stub(), [None])]
)
def test_geojson_route_not_found(distretto: Any, results: list[Any]) -> None:
    with pytest.raises(HTTPException) as exc:
        routes.get_distretto_geojson(uuid.uuid4(), db=_StubSession(distretto, results), _=None)
    assert (exc.value.status_code, exc.value.detail) == (404, "Distretto o geometria non trovata")


def test_export_route(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[tuple[Any, str, GisExportFormat]] = []
    monkeypatch.setattr(
        routes.gis_export_service,
        "export_particelle_by_distretto",
        lambda db, num, fmt: calls.append((db, num, fmt)) or "exported",
    )
    stub = _StubSession(_distretto_stub(), [])

    assert (
        routes.export_distretto_particelle(
            uuid.uuid4(), format=GisExportFormat.xlsx, db=stub, _=None
        )
        == "exported"
    )
    assert calls == [(stub, "08", GisExportFormat.xlsx)]

    with pytest.raises(HTTPException) as exc:
        routes.export_distretto_particelle(
            uuid.uuid4(), format=GisExportFormat.csv, db=_StubSession(None, []), _=None
        )
    assert (exc.value.status_code, exc.value.detail) == (404, "Distretto not found")
