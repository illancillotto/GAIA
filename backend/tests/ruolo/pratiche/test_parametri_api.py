"""API e servizi di parametri versionati e serie Euribor 3M delle pratiche tributi."""

from __future__ import annotations

import json
from collections.abc import Iterator
from datetime import date
from decimal import Decimal
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import get_db
from app.core.security import create_access_token
from app.db.base import Base
from app.models.application_user import ApplicationUser
from app.models.section_permission import Section
from app.modules.ruolo.models import RuoloTributiCalculationPolicy
from app.modules.ruolo.pratiche import euribor_store, parametri_store
from app.modules.ruolo.pratiche.engine import calcola_pratica
from app.modules.ruolo.pratiche.models import RuoloEuribor, RuoloPraticheParametri
from app.modules.ruolo.pratiche.registro_legacy import (
    LISTE_BOLLETTINI_DEFAULT,
    pratica_da_legacy,
)
from app.modules.ruolo.router import router as ruolo_router

URL = "/ruolo/pratiche"
ADMIN, VIEWER = 1, 2
ORACOLO = json.loads(
    (Path(__file__).parent / "fixtures" / "oracolo_calcolo_tributi.json").read_text("utf-8")
)
SECTIONS = {
    "ruolo.tributi.view": "viewer",
    "ruolo.tributi.manage_status": "admin",
    "ruolo.tributi.admin": "admin",
}


@pytest.fixture
def engine():
    engine = create_engine(
        "sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False}
    )
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        for user_id, role in ((ADMIN, "admin"), (VIEWER, "viewer")):
            db.add(
                ApplicationUser(
                    id=user_id,
                    username=f"pratiche-{user_id}",
                    email=f"pratiche-{user_id}@example.test",
                    password_hash="not-used-with-token-auth",
                    role=role,
                    module_ruolo=True,
                    is_active=True,
                )
            )
        db.add_all(
            Section(key=key, label=key, module="ruolo", min_role=role)
            for key, role in SECTIONS.items()
        )
        db.commit()
    yield engine
    engine.dispose()


@pytest.fixture
def api(engine) -> Iterator[SimpleNamespace]:
    app = FastAPI()
    app.include_router(ruolo_router, prefix="/ruolo")
    factory = sessionmaker(bind=engine, autoflush=False)

    def database():
        db = factory()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = database
    with TestClient(app) as client:
        client.headers.update(_headers(ADMIN))
        yield SimpleNamespace(client=client, factory=factory)


def _headers(user_id: int) -> dict[str, str]:
    token = create_access_token(str(user_id), "admin", ["ruolo"])
    return {"Authorization": f"Bearer {token}"}


def _legacy(valido_dal: str = "2026-01-01", **config) -> dict:
    return {
        "valido_dal": valido_dal,
        "note": "parametri.json",
        "config": ORACOLO["parametri"] | config,
    }


def _config(**overrides) -> dict:
    base = {
        "spread_pre": "0.035",
        "spread_post": "0.025",
        "primo_ruolo_ridotto": 2024,
        "spread_rate": "0.025",
        "spese_rata": "2.50",
        "ruoli": [{"ruolo": "2022", "scadenza": "2024-05-31", "maggiorazione": "0.06"}],
        "fasce": [{"da": "0", "rate": 0}, {"da": "100", "rate": 2}],
    }
    return base | overrides


def test_import_legacy_creates_version_and_vigenti_resolves_gaia_rates(api) -> None:
    with api.factory() as db:
        db.add(
            RuoloTributiCalculationPolicy(
                name="Ruoli 2019-2021",
                year_from=2019,
                year_to=2021,
                euribor_6m_rate_percent=Decimal("2.5"),
                interest_rate_percent=Decimal("1.0"),
                is_active=True,
            )
        )
        db.commit()

    created = api.client.post(f"{URL}/parametri/import-legacy", json=_legacy())
    assert created.status_code == 201, created.text
    body = created.json()
    assert body["valido_dal"] == "2026-01-01"
    assert body["created_by"] == ADMIN
    assert [r["ruolo"] for r in body["config"]["ruoli"]][:2] == ["AdE-R", "2018"]
    assert body["config"]["base"] == 360

    vigenti = api.client.get(f"{URL}/parametri/vigenti", params={"data": "2026-06-30"})
    assert vigenti.status_code == 200
    tassi = vigenti.json()["tassi_regole_gaia"]
    assert Decimal(tassi["2020"]) == Decimal("0.035")
    assert tassi["2018"] is None
    assert tassi["AdE-R"] is None

    lista = api.client.get(f"{URL}/parametri")
    assert [v["valido_dal"] for v in lista.json()] == ["2026-01-01"]


def test_parametri_versions_are_unique_and_picked_by_date(api) -> None:
    first = api.client.post(
        f"{URL}/parametri", json={"valido_dal": "2025-01-01", "config": _config()}
    )
    assert first.status_code == 201
    second = api.client.post(
        f"{URL}/parametri",
        json={"valido_dal": "2026-01-01", "config": _config(spread_rate="0.03")},
    )
    assert second.status_code == 201
    duplicate = api.client.post(
        f"{URL}/parametri", json={"valido_dal": "2026-01-01", "config": _config()}
    )
    assert duplicate.status_code == 409
    assert "2026-01-01" in duplicate.json()["detail"]

    old = api.client.get(f"{URL}/parametri/vigenti", params={"data": "2025-12-31"}).json()
    assert Decimal(old["versione"]["config"]["spread_rate"]) == Decimal("0.025")
    assert old["tassi_regole_gaia"] == {"2022": None}
    assert api.client.get(f"{URL}/parametri/vigenti").json()["versione"]["valido_dal"] == (
        "2026-01-01"
    )
    missing = api.client.get(f"{URL}/parametri/vigenti", params={"data": "2024-12-31"})
    assert missing.status_code == 404


@pytest.mark.parametrize(
    "config",
    [
        _config(ruoli=[{"ruolo": "2022"}, {"ruolo": "2022"}]),
        _config(fasce=[{"da": "100", "rate": 2}, {"da": "100", "rate": 4}]),
        _config(fasce=[]),
        _config(spread_pre="0.5"),
    ],
)
def test_parametri_reject_inconsistent_config(api, config) -> None:
    response = api.client.post(
        f"{URL}/parametri", json={"valido_dal": "2026-01-01", "config": config}
    )
    assert response.status_code == 422


def test_import_legacy_rejects_malformed_config(api) -> None:
    response = api.client.post(
        f"{URL}/parametri/import-legacy", json=_legacy(ruoli=[{"scadenza": "2020-01-01"}])
    )
    assert response.status_code == 422
    assert response.json()["detail"].startswith("Parametri dell'app non validi")
    empty = api.client.post(f"{URL}/parametri/import-legacy", json=_legacy(fasce=[]))
    assert empty.status_code == 422


def test_viewer_reads_but_cannot_write(api) -> None:
    viewer = _headers(VIEWER)
    assert api.client.get(f"{URL}/parametri", headers=viewer).status_code == 200
    assert api.client.get(f"{URL}/euribor-3m", headers=viewer).status_code == 200
    writes = [
        ("post", f"{URL}/parametri", {"valido_dal": "2026-01-01", "config": _config()}),
        ("post", f"{URL}/parametri/import-legacy", _legacy()),
        ("put", f"{URL}/euribor-3m/2026-10-28", {"valore": "0.02618"}),
        ("delete", f"{URL}/euribor-3m/2026-10-28", None),
        ("post", f"{URL}/euribor-3m/import-legacy", {"serie": ORACOLO["serie"]}),
    ]
    for method, url, payload in writes:
        kwargs = {"json": payload} if payload is not None else {}
        response = api.client.request(method, url, headers=viewer, **kwargs)
        assert response.status_code == 403, (method, url)


def test_euribor_manual_value_update_and_delete(api) -> None:
    created = api.client.put(
        f"{URL}/euribor-3m/2026-10-28", json={"valore": "0.02618", "fonte": "inserito a mano"}
    )
    assert created.status_code == 200
    assert created.json()["fonte"] == "inserito a mano"
    updated = api.client.put(f"{URL}/euribor-3m/2026-10-28", json={"valore": "0.0262"})
    assert Decimal(updated.json()["valore"]) == Decimal("0.0262")
    assert updated.json()["fonte"] is None
    assert len(api.client.get(f"{URL}/euribor-3m").json()) == 1

    assert api.client.put(f"{URL}/euribor-3m/2026-10-29", json={"valore": "0.5"}).status_code == 422
    assert api.client.delete(f"{URL}/euribor-3m/2026-10-28").status_code == 204
    assert api.client.delete(f"{URL}/euribor-3m/2026-10-28").status_code == 404
    assert api.client.get(f"{URL}/euribor-3m").json() == []


def test_euribor_import_counts_and_keeps_unchanged_points(api) -> None:
    serie = ORACOLO["serie"]
    first = api.client.post(f"{URL}/euribor-3m/import-legacy", json={"serie": serie})
    assert first.json() == {"inseriti": len(serie), "aggiornati": 0, "invariati": 0, "scartati": 0}

    with api.factory() as db:
        db.get(RuoloEuribor, _id(db, date(2020, 1, 2))).fonte = "fonte originale"
        db.commit()
    changed = [
        {"date": "2020-01-02", "value": -0.00393, "fonte": "altra fonte"},
        {"date": "2026-10-28", "value": 0.03, "fonte": "corretto"},
        {"date": "2026-12-01", "value": "0,025", "fonte": "nuovo"},
        {"date": "2026-12-02", "value": 0.02, "fonte": "x" * 200},
        {"date": "data sbagliata", "value": 0.02},
        {"date": "2026-12-03"},
        {"date": "2026-12-04", "value": 0.9},
    ]
    second = api.client.post(f"{URL}/euribor-3m/import-legacy", json={"serie": changed})
    assert second.json() == {"inseriti": 0, "aggiornati": 1, "invariati": 1, "scartati": 5}
    by_date = {p["data"]: p for p in api.client.get(f"{URL}/euribor-3m").json()}
    assert by_date["2020-01-02"]["fonte"] == "fonte originale"
    assert Decimal(by_date["2026-10-28"]["valore"]) == Decimal("0.03")
    assert "2026-12-01" not in by_date


def test_euribor_import_keeps_last_point_of_a_date(api) -> None:
    punti = [{"date": "2026-12-01", "value": 0.025}, {"date": "2026-12-01", "value": 0.026}]
    response = api.client.post(f"{URL}/euribor-3m/import-legacy", json={"serie": punti})
    assert response.json()["inseriti"] == 1
    assert Decimal(api.client.get(f"{URL}/euribor-3m").json()[0]["valore"]) == Decimal("0.026")


def test_db_parameters_and_series_reproduce_the_oracle(api) -> None:
    """Parametri ed Euribor letti dal DB danno al motore gli stessi totali dell'app."""
    assert (
        api.client.post(f"{URL}/parametri/import-legacy", json=_legacy("2020-01-01")).status_code
        == 201
    )
    api.client.post(f"{URL}/euribor-3m/import-legacy", json={"serie": ORACOLO["serie"]})
    liste = frozenset(ORACOLO["liste_bollettini"]) or LISTE_BOLLETTINI_DEFAULT
    with api.factory() as db:
        serie = euribor_store.serie_motore(db)
        for caso in ORACOLO["casi"][:10]:
            pratica = pratica_da_legacy(caso["input"], liste)
            versione, parametri = parametri_store.parametri_motore(db, pratica.data_calcolo)
            assert isinstance(versione, RuoloPraticheParametri)
            risultato = calcola_pratica(pratica, parametri, serie)
            assert float(risultato.totale) == pytest.approx(caso["expected"]["totale"], abs=0.005)


def _id(db: Session, giorno: date):
    return next(p.id for p in euribor_store.lista(db) if p.data == giorno)


def test_euribor_durations_share_the_table_without_mixing(api) -> None:
    giorno = date(2026, 10, 28)
    with api.factory() as db:
        db.add(RuoloEuribor(durata="6M", data=giorno, valore=Decimal("0.03")))
        db.commit()
    assert api.client.get(f"{URL}/euribor-3m").json() == []
    assert api.client.delete(f"{URL}/euribor-3m/{giorno}").status_code == 404
    api.client.put(f"{URL}/euribor-3m/{giorno}", json={"valore": "0.02618"})
    with api.factory() as db:
        assert {p.durata: p.valore for p in db.query(RuoloEuribor)} == {
            "3M": Decimal("0.026180"),
            "6M": Decimal("0.030000"),
        }
