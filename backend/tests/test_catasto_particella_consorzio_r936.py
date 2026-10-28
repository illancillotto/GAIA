"""Characterization of GET /catasto/particelle/{id}/consorzio (R936).

Pins comune label resolution (resolved, dangling and missing ids), the exact person and
person snapshot payloads of visible owners and the order of the emitted SQL statements.
Synthetic SQLite only.
"""

from __future__ import annotations

import re
from collections.abc import Generator
from datetime import UTC, date, datetime
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.deps import require_active_user
from app.core.database import get_db
from app.db.base import Base
from app.main import app
from app.models.application_user import ApplicationUser, ApplicationUserRole
from app.models.catasto_phase1 import (
    CatComune,
    CatConsorzioOccupancy,
    CatConsorzioUnit,
    CatImportBatch,
    CatParticella,
    CatUtenzaIntestatario,
    CatUtenzaIrrigua,
)
from app.modules.utenze.models import (
    AnagraficaPerson,
    AnagraficaPersonSnapshot,
    AnagraficaSubject,
)

client = TestClient(app)
_state: dict[str, object] = {}
COLLECTED = datetime(2026, 5, 11, tzinfo=UTC)


def _override_get_db() -> Generator[Session, None, None]:
    db = _state["factory"]()
    try:
        yield db
    finally:
        db.close()


def _active_user() -> ApplicationUser:
    return ApplicationUser(
        id=9,
        username="consorzio-r936",
        email="consorzio-r936@example.local",
        password_hash="unused",
        role=ApplicationUserRole.ADMIN.value,
        is_active=True,
        module_catasto=True,
    )


@pytest.fixture(autouse=True)
def _database() -> Generator[None, None, None]:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(bind=engine)
    _state["engine"] = engine
    _state["factory"] = sessionmaker(bind=engine, autocommit=False, autoflush=False)
    app.dependency_overrides[get_db] = _override_get_db
    app.dependency_overrides[require_active_user] = _active_user
    yield
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)
    engine.dispose()


def _session() -> Session:
    return _state["factory"]()


def _add_particella(db: Session, num_distretto: str) -> CatParticella:
    particella = CatParticella(
        cod_comune_capacitas=165,
        codice_catastale="A357",
        nome_comune="Arborea",
        foglio="5",
        particella="120",
        num_distretto=num_distretto,
        is_current=True,
    )
    db.add(particella)
    db.flush()
    return particella


def _add_utenza(db: Session, particella: CatParticella) -> CatUtenzaIrrigua:
    batch = CatImportBatch(filename="seed.xlsx", tipo="capacitas_ruolo", status="completed")
    db.add(batch)
    db.flush()
    utenza = CatUtenzaIrrigua(
        import_batch_id=batch.id,
        particella_id=particella.id,
        cod_comune_capacitas=165,
        foglio="5",
        particella="120",
        anno_campagna=2025,
    )
    db.add(utenza)
    db.flush()
    return utenza


def _add_subject(db: Session, name: str) -> AnagraficaSubject:
    subject = AnagraficaSubject(
        subject_type="person",
        status="active",
        source_system="manual",
        source_external_id=f"ext-{name}",
        source_name_raw=name,
        requires_review=False,
    )
    db.add(subject)
    db.flush()
    return subject


def _add_comuni(db: Session) -> tuple[UUID, UUID]:
    arborea = CatComune(nome_comune="Arborea", codice_catastale="A357", cod_comune_capacitas=165)
    terralba = CatComune(nome_comune="Terralba", codice_catastale="L122", cod_comune_capacitas=280)
    db.add_all([arborea, terralba])
    db.flush()
    return arborea.id, terralba.id


@pytest.mark.parametrize(
    ("case", "expected_labels"),
    [
        ("resolved", ("Arborea", "Terralba")),
        ("only_source", (None, "Terralba")),
        ("only_comune", ("Arborea", None)),
        ("dangling", (None, None)),
        ("missing", (None, None)),
    ],
)
def test_consorzio_resolves_comune_labels(
    case: str, expected_labels: tuple[str | None, str | None]
) -> None:
    db = _session()
    try:
        particella = _add_particella(db, "08")
        arborea_id, terralba_id = _add_comuni(db)
        ids = {
            "resolved": (arborea_id, terralba_id),
            "only_source": (None, terralba_id),
            "only_comune": (arborea_id, None),
            "dangling": (uuid4(), uuid4()),
            "missing": (None, None),
        }[case]
        db.add(
            CatConsorzioUnit(
                particella_id=particella.id,
                comune_id=ids[0],
                source_comune_id=ids[1],
                foglio="5",
                particella="120",
                source_last_seen=date(2026, 1, 1),
            )
        )
        db.commit()
        particella_id = particella.id
    finally:
        db.close()

    response = client.get(f"/catasto/particelle/{particella_id}/consorzio")

    assert response.status_code == 200
    (unit,) = response.json()["units"]
    assert (unit["comune_label"], unit["source_comune_resolved_label"]) == expected_labels
    assert unit["comune_id"] == (str(ids[0]) if ids[0] else None)
    assert unit["source_comune_id"] == (str(ids[1]) if ids[1] else None)
    assert unit["occupancies"] == []
    assert unit["intestatari_proprietari"] == []


def _seed_owner_with_history(num_distretto: str, snapshot_count: int) -> tuple[UUID, UUID]:
    db = _session()
    try:
        particella = _add_particella(db, num_distretto)
        utenza = _add_utenza(db, particella)
        subject = _add_subject(db, f"Rossi {num_distretto}")
        db.add(
            AnagraficaPerson(
                subject_id=subject.id,
                cognome="Rossi",
                nome="Mario",
                codice_fiscale="RSSMRA80A01H501U",
                data_nascita=date(1980, 1, 1),
                comune_nascita="Oristano",
                indirizzo="Via Roma 1",
                comune_residenza="Arborea",
                cap="09092",
                email="mario@example.local",
                telefono="0783000000",
                note="nota",
                anpr_id="ANPR-1",
                stato_anpr="vivo",
                data_decesso=date(2030, 1, 1),
                luogo_decesso_comune="Cagliari",
                created_at=datetime(2026, 1, 1, tzinfo=UTC),
                updated_at=datetime(2026, 1, 2, tzinfo=UTC),
            )
        )
        for index in range(snapshot_count):
            db.add(
                AnagraficaPersonSnapshot(
                    subject_id=subject.id,
                    is_capacitas_history=index % 2 == 0,
                    source_system="capacitas",
                    source_ref=f"IDX-{index}",
                    cognome="Rossi",
                    nome=f"Mario {index}",
                    codice_fiscale="RSSMRA80A01H501U",
                    comune_residenza=f"Comune {index}",
                    valid_from=datetime(2025, 1, 1 + index, tzinfo=UTC),
                    collected_at=datetime(2026, 1, 1 + index, tzinfo=UTC),
                )
            )
        unit = CatConsorzioUnit(
            particella_id=particella.id, foglio="5", particella="120", descrizione="U"
        )
        db.add(unit)
        db.flush()
        db.add(CatConsorzioOccupancy(unit_id=unit.id, utenza_id=utenza.id, cco="UT-1"))
        db.add(
            CatUtenzaIntestatario(
                utenza_id=utenza.id,
                subject_id=subject.id,
                denominazione="Rossi Mario",
                titoli="Proprieta` 1/1",
                data_agg=datetime(2026, 5, 3, tzinfo=UTC),
                collected_at=COLLECTED,
            )
        )
        db.commit()
        return particella.id, subject.id
    finally:
        db.close()


@pytest.mark.parametrize(
    ("num_distretto", "snapshot_count", "expected_snapshot_names"),
    [
        ("8", 0, []),
        ("08", 2, ["Mario 1", "Mario 0"]),
        ("8", 12, [f"Mario {index}" for index in range(11, 1, -1)]),
    ],
)
def test_consorzio_serializes_person_and_latest_snapshots(
    num_distretto: str, snapshot_count: int, expected_snapshot_names: list[str]
) -> None:
    particella_id, subject_id = _seed_owner_with_history(num_distretto, snapshot_count)

    response = client.get(f"/catasto/particelle/{particella_id}/consorzio")

    assert response.status_code == 200
    (owner,) = response.json()["units"][0]["intestatari_proprietari"]
    assert owner["person"] == {
        "subject_id": str(subject_id),
        "cognome": "Rossi",
        "nome": "Mario",
        "codice_fiscale": "RSSMRA80A01H501U",
        "data_nascita": "1980-01-01",
        "comune_nascita": "Oristano",
        "indirizzo": "Via Roma 1",
        "comune_residenza": "Arborea",
        "cap": "09092",
        "email": "mario@example.local",
        "telefono": "0783000000",
        "note": "nota",
        "anpr_id": None,
        "stato_anpr": None,
        "data_decesso": None,
        "luogo_decesso_comune": None,
        "created_at": "2026-01-01T00:00:00",
        "updated_at": "2026-01-02T00:00:00",
    }
    snapshots = owner["person_snapshots"]
    assert [snapshot["nome"] for snapshot in snapshots] == expected_snapshot_names
    for snapshot in snapshots:
        index = int(snapshot["nome"].removeprefix("Mario "))
        assert set(snapshot) == {
            "id",
            "subject_id",
            "is_capacitas_history",
            "source_system",
            "source_ref",
            "cognome",
            "nome",
            "codice_fiscale",
            "data_nascita",
            "comune_nascita",
            "indirizzo",
            "comune_residenza",
            "cap",
            "email",
            "telefono",
            "note",
            "anpr_id",
            "stato_anpr",
            "data_decesso",
            "luogo_decesso_comune",
            "valid_from",
            "collected_at",
        }
        UUID(snapshot["id"])
        assert snapshot["subject_id"] == str(subject_id)
        assert snapshot["is_capacitas_history"] is (index % 2 == 0)
        assert snapshot["source_ref"] == f"IDX-{index}"
        assert snapshot["comune_residenza"] == f"Comune {index}"
        assert snapshot["anpr_id"] is None
        assert snapshot["valid_from"] == f"2025-01-{1 + index:02d}T00:00:00"
        assert snapshot["collected_at"] == f"2026-01-{1 + index:02d}T00:00:00"


def _statement_tables(statements: list[str]) -> list[str]:
    return [re.search(r"FROM (\w+)", sql).group(1) for sql in statements]


def test_consorzio_emits_queries_in_stable_order() -> None:
    particella_id, _ = _seed_owner_with_history("08", 1)
    db = _session()
    try:
        arborea_id, terralba_id = _add_comuni(db)
        unit = db.query(CatConsorzioUnit).one()
        unit.comune_id = arborea_id
        unit.source_comune_id = terralba_id
        db.add(
            CatConsorzioUnit(
                particella_id=particella_id,
                foglio="5",
                particella="120",
                descrizione="Vuota",
                source_last_seen=date(2020, 1, 1),
            )
        )
        db.commit()
    finally:
        db.close()
    statements: list[str] = []

    def _record(_conn, _cursor, statement, _params, _context, _many) -> None:
        statements.append(statement)

    event.listen(_state["engine"], "before_cursor_execute", _record)
    try:
        response = client.get(f"/catasto/particelle/{particella_id}/consorzio")
    finally:
        event.remove(_state["engine"], "before_cursor_execute", _record)

    assert response.status_code == 200
    assert _statement_tables(statements) == [
        "cat_particelle",
        "cat_consorzio_units",
        "cat_consorzio_occupancies",
        "cat_comuni",
        "cat_comuni",
        "cat_consorzio_occupancies",
        "cat_utenza_intestatari",
        "ana_persons",
        "ana_person_snapshots",
    ]


def test_consorzio_requires_an_authenticated_user() -> None:
    app.dependency_overrides.pop(require_active_user)

    response = client.get(f"/catasto/particelle/{uuid4()}/consorzio")

    assert response.status_code == 401
