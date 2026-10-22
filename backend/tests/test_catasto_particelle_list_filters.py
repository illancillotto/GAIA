"""Characterization of the utenze filters of GET /catasto/particelle/ (list_particelle)."""

from __future__ import annotations

from collections.abc import Generator
from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import get_db
from app.core.security import hash_password
from app.db.base import Base
from app.main import app
from app.models.application_user import ApplicationUser, ApplicationUserRole
from app.models.catasto_phase1 import (
    CatAnomalia,
    CatImportBatch,
    CatParticella,
    CatUtenzaIntestatario,
    CatUtenzaIrrigua,
)

engine = create_engine(
    "sqlite://",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)
client = TestClient(app)

KEY_A = (165, "5", "120")
KEY_B = (212, "9", "401")
KEY_C = (280, "31", "77")
KEY_D = (280, "40", "12")


def override_get_db() -> Generator[Session, None, None]:
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


def _particella(cod: int, foglio: str, particella: str, num_distretto: str) -> CatParticella:
    return CatParticella(
        cod_comune_capacitas=cod,
        foglio=foglio,
        particella=particella,
        num_distretto=num_distretto,
        is_current=True,
    )


def _utenza(batch: CatImportBatch, particella: CatParticella, **fields: object) -> CatUtenzaIrrigua:
    return CatUtenzaIrrigua(
        import_batch_id=batch.id,
        particella_id=particella.id,
        cod_comune_capacitas=particella.cod_comune_capacitas,
        foglio=particella.foglio,
        particella=particella.particella,
        **fields,
    )


def _seed(db: Session) -> None:
    db.add(
        ApplicationUser(
            username="particelle-admin",
            email="particelle@example.local",
            password_hash=hash_password("secret123"),
            role=ApplicationUserRole.ADMIN.value,
            is_active=True,
            module_catasto=True,
        )
    )
    batch = CatImportBatch(filename="seed.xlsx", tipo="capacitas_ruolo", status="completed")
    part_a = _particella(*KEY_A, "10")
    part_a.codice_catastale = "A357"
    part_a.nome_comune = "Arborea"
    part_b = _particella(*KEY_B, "20")
    part_c = _particella(*KEY_C, "10")
    part_d = _particella(*KEY_D, "8")
    db.add_all([batch, part_a, part_b, part_c, part_d])
    db.flush()
    utenza_a = _utenza(
        batch,
        part_a,
        anno_campagna=2025,
        codice_fiscale="RSSMRA80A01H501U",
        denominazione="Rossi Mario",
    )
    utenza_b = _utenza(
        batch, part_b, anno_campagna=2024, codice_fiscale="00588230953", denominazione="Coop Sud"
    )
    db.add_all([utenza_a, utenza_b])
    db.flush()
    db.add(CatAnomalia(utenza_id=utenza_a.id, tipo="VAL-06-imponibile", severita="warning"))
    db.add(
        CatUtenzaIntestatario(
            utenza_id=utenza_b.id,
            codice_fiscale="VRDLGI80A01H501V",
            partita_iva="01234567890",
            denominazione="Verdi Luigi",
            collected_at=datetime(2026, 5, 11, 10, 0, tzinfo=UTC),
        )
    )
    db.commit()


@pytest.fixture(autouse=True)
def _database() -> Generator[None, None, None]:
    app.dependency_overrides[get_db] = override_get_db
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    db = TestingSessionLocal()
    try:
        _seed(db)
    finally:
        db.close()
    yield
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)


def _keys(query: str) -> list[tuple[int, str, str]]:
    login = client.post(
        "/auth/login", json={"username": "particelle-admin", "password": "secret123"}
    )
    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}
    response = client.get(f"/catasto/particelle/{query}", headers=headers)
    assert response.status_code == 200
    return [
        (row["cod_comune_capacitas"], row["foglio"], row["particella"]) for row in response.json()
    ]


def test_list_particelle_requires_authentication() -> None:
    assert client.get("/catasto/particelle/").status_code == 401


def test_without_utenze_filters_returns_every_current_particella_in_order() -> None:
    assert _keys("") == [KEY_A, KEY_B, KEY_C, KEY_D]


def test_anno_alone_does_not_restrict_to_particelle_with_utenze() -> None:
    assert _keys("?anno=2025") == [KEY_A, KEY_B, KEY_C, KEY_D]


@pytest.mark.parametrize(
    ("query", "expected"),
    [
        ("?ha_anomalie=true", [KEY_A]),
        ("?ha_anomalie=false", [KEY_B]),
        ("?anno=2024&ha_anomalie=true", []),
        ("?anno=2024&ha_anomalie=false", [KEY_B]),
        ("?anno=2025&ha_anomalie=false", []),
    ],
)
def test_ha_anomalie_alone_applies_the_utenze_exists_filter(query: str, expected: list) -> None:
    assert _keys(query) == expected


@pytest.mark.parametrize(
    ("query", "expected"),
    [
        ("?search=%20rss%20", [KEY_A]),
        ("?search=verdi", [KEY_B]),
        ("?search=0123456", [KEY_B]),
        ("?anno=2024&search=rss", []),
        ("?anno=2025&search=rss", [KEY_A]),
        ("?cf=%20rssmra80a01h501u", [KEY_A]),
        ("?cf=VRDLGI80A01H501V", [KEY_B]),
        ("?cf=01234567890", [KEY_B]),
        ("?cf=RSSMRA", []),
        ("?intestatario=coop", [KEY_B]),
        ("?intestatario=%20luigi%20", [KEY_B]),
        ("?intestatario=mario&anno=2024", []),
    ],
)
def test_text_utenze_filters_match_utenza_and_intestatari(query: str, expected: list) -> None:
    assert _keys(query) == expected


def test_utenze_filters_are_combined_with_and() -> None:
    assert _keys("?search=rss&ha_anomalie=true&cf=RSSMRA80A01H501U&intestatario=rossi") == [KEY_A]
    assert _keys("?search=rss&ha_anomalie=false") == []
    assert _keys("?search=rss&intestatario=verdi") == []


@pytest.mark.parametrize(
    ("query", "expected"),
    [
        ("?distretto=8", [KEY_D]),
        ("?distretto=08", [KEY_D]),
        ("?distretto=10", [KEY_A, KEY_C]),
        ("?distretto=10&search=rss", [KEY_A]),
    ],
)
def test_distretto_filter_matches_unpadded_code_variants(query: str, expected: list) -> None:
    assert _keys(query) == expected


@pytest.mark.parametrize(
    ("query", "expected"),
    [
        ("?codice_catastale=%20a357%20", [KEY_A]),
        ("?nome_comune=%20borea%20", [KEY_A]),
        ("?indice=sconosciuto", []),
        ("?indice=canaletta", [KEY_D]),
        ("?coltura=mais", []),
        ("?solo_a_ruolo=true", []),
    ],
)
def test_comune_indice_and_ruolo_filters(query: str, expected: list) -> None:
    assert _keys(query) == expected
