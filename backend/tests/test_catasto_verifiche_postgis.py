"""Verifica territoriale su PostgreSQL/PostGIS reale: geometrie, riquadro mappa e carico.

Richiede un database sintetico isolato chiamato `verifiche_territoriali_test`, indicato
da `VERIFICHE_TEST_POSTGRES_URL`; senza variabile i test vengono saltati.
"""

from __future__ import annotations

import os
import time
from uuid import uuid4

import pytest
from sqlalchemy import create_engine, insert, text

import tests.test_catasto_verifiche_territoriali as base
from app.core.database import Base
from app.models.catasto_phase1 import CatParticella
from tests.test_catasto_verifiche_territoriali import (  # noqa: F401 - stessi scenari su PostGIS
    _headers,
    _save,
    env,
    test_case_link_only_for_cases_of_the_same_parcel,
    test_concurrent_save_is_rejected_with_the_current_state,
    test_history_distinguishes_presence_absence_and_unverifiable_years,
    test_perimeter_needs_district_and_never_lists_parcels_present_in_the_year,
    test_saved_verification_persists_and_is_versioned,
    test_search_by_sheet_and_parcel_ignores_leading_zeros,
    test_summary_and_layer_follow_saved_status,
    test_tracking_never_changes_ruolo_rows,
)

pytestmark = pytest.mark.postgres
URL = "/catasto/verifiche"
LOAD_PARCELS = 20_000


def _postgres_engine():
    url = os.getenv("VERIFICHE_TEST_POSTGRES_URL")
    if not url:
        pytest.skip("Richiede PostgreSQL isolato: VERIFICHE_TEST_POSTGRES_URL")
    engine = create_engine(url)
    assert engine.url.database == "verifiche_territoriali_test", "Solo database sintetico isolato"
    with engine.begin() as connection:
        connection.execute(text("DROP SCHEMA IF EXISTS public CASCADE"))
        connection.execute(text("CREATE SCHEMA public"))
        connection.execute(text("CREATE EXTENSION IF NOT EXISTS postgis"))
    return engine


@pytest.fixture
def engine_factory(monkeypatch):
    monkeypatch.setitem(base.GEOMETRY, "factory", base.square_ewkt)
    return _postgres_engine


def test_bbox_limits_the_layer_to_the_visible_area(env):  # noqa: F811 - fixture importata sopra
    _, client, data = env
    inside = client.get(
        f"{URL}/layer",
        params={"distretto": "8", "bbox": "8.59,39.79,8.605,39.81"},
        headers=_headers(1),
    )
    assert inside.status_code == 200, inside.text
    assert [feature["properties"]["id"] for feature in inside.json()["features"]] == [
        str(data["target"].id)
    ]
    assert inside.json()["features"][0]["geometry"]["type"] in {"Polygon", "MultiPolygon"}
    outside = client.get(
        f"{URL}/layer", params={"distretto": "8", "bbox": "9.0,40.0,9.1,40.1"}, headers=_headers(1)
    )
    assert outside.json()["features"] == []


def test_large_district_stays_within_interactive_times(env):  # noqa: F811 - fixture importata sopra
    db, client, _ = env
    rows = [
        {
            "id": uuid4(),
            "cod_comune_capacitas": 165,
            "codice_catastale": "A357",
            "nome_comune": "ARBOREA",
            "foglio": str(index // 500),
            "particella": str(index),
            "num_distretto": "50",
            "geometry": base.square_ewkt(8.5 + (index % 200) / 1000, 39.7 + (index // 200) / 1000),
        }
        for index in range(LOAD_PARCELS)
    ]
    db.execute(insert(CatParticella), rows)
    db.commit()
    db.execute(text("ANALYZE"))
    timings = {}
    for name, path, params in (
        ("riepilogo", f"{URL}/riepilogo", {"distretto": "50"}),
        ("elenco", URL, {"distretto": "50"}),
        ("layer_vista", f"{URL}/layer", {"distretto": "50", "bbox": "8.5,39.7,8.55,39.75"}),
        ("layer_limite", f"{URL}/layer", {"distretto": "50"}),
    ):
        started = time.perf_counter()
        response = client.get(path, params=params, headers=_headers(1))
        timings[name] = time.perf_counter() - started
        assert response.status_code == 200, response.text
    layer = client.get(f"{URL}/layer", params={"distretto": "50"}, headers=_headers(1)).json()
    assert layer["truncated"] is True and len(layer["features"]) == 4000
    print(
        f"tempi su {LOAD_PARCELS} particelle: "
        + ", ".join(f"{k} {v:.3f}s" for k, v in timings.items())
    )
    assert max(timings.values()) < 5, timings
    assert Base.metadata.tables["cat_verifiche_territoriali"] is not None
