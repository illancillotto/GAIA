"""Characterization of the detail routes of /catasto/particelle (routes/particelle.py).

Covers detail, capacitas-sync, consorzio, geojson, history, utenze and anomalie plus the
private helpers they rely on. Synthetic SQLite only; Capacitas is replaced by fakes.
"""

from __future__ import annotations

import json
from collections.abc import Generator
from datetime import UTC, date, datetime
from decimal import Decimal
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.deps import require_active_user
from app.core.database import get_db
from app.db.base import Base
from app.main import app
from app.models.application_user import ApplicationUser, ApplicationUserRole
from app.models.catasto import CatastoParcel
from app.models.catasto_phase1 import (
    CatAnomalia,
    CatComune,
    CatConsorzioOccupancy,
    CatConsorzioUnit,
    CatImportBatch,
    CatParticella,
    CatParticellaHistory,
    CatUtenzaIntestatario,
    CatUtenzaIrrigua,
)
from app.modules.catasto.routes import particelle as particelle_routes
from app.modules.ruolo.models import RuoloAvviso, RuoloImportJob, RuoloParticella, RuoloPartita
from app.modules.utenze.models import (
    AnagraficaCompany,
    AnagraficaPerson,
    AnagraficaPersonSnapshot,
    AnagraficaSubject,
)

client = TestClient(app)
_state: dict[str, sessionmaker] = {}

POLYGON_WKT = "SRID=4326;MULTIPOLYGON(((8.0 39.0,8.2 39.0,8.2 39.2,8.0 39.2,8.0 39.0)))"
ST_GEOJSON = '{"type":"MultiPolygon","coordinates":[[[[1,2],[3,4],[1,2]]]]}'
ST_CENTROID = '{"type":"Point","coordinates":[2,3]}'


def _override_get_db() -> Generator[Session, None, None]:
    db = _state["factory"]()
    try:
        yield db
    finally:
        db.close()


def _active_user() -> ApplicationUser:
    return ApplicationUser(
        id=7,
        username="particelle-detail",
        email="particelle-detail@example.local",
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


def _register_sqlite_function(name: str, func: object) -> None:
    # geoalchemy2 compiles ST_AsGeoJSON to AsGeoJSON on SQLite; the others keep their name.
    raw = _state["engine"].raw_connection()
    try:
        raw.create_function(name, 1, func)
    finally:
        raw.close()


def _add_particella(db: Session, **fields: object) -> CatParticella:
    values: dict[str, object] = {
        "cod_comune_capacitas": 165,
        "codice_catastale": "A357",
        "nome_comune": "Arborea",
        "foglio": "5",
        "particella": "120",
        "num_distretto": "8",
        "nome_distretto": "Distretto Otto",
        "is_current": True,
    }
    values.update(fields)
    particella = CatParticella(**values)
    db.add(particella)
    db.flush()
    return particella


def _add_partita(db: Session, anno: int) -> RuoloPartita:
    job = RuoloImportJob(anno_tributario=anno, status="completed")
    db.add(job)
    db.flush()
    avviso = RuoloAvviso(
        import_job_id=job.id, codice_cnc=f"CNC-{anno}", anno_tributario=anno, nominativo_raw="X"
    )
    db.add(avviso)
    db.flush()
    partita = RuoloPartita(avviso_id=avviso.id, codice_partita=f"P-{anno}", comune_nome="Arborea")
    db.add(partita)
    db.flush()
    return partita


def _add_utenza(db: Session, particella: CatParticella, **fields: object) -> CatUtenzaIrrigua:
    batch = db.query(CatImportBatch).first()
    if batch is None:
        batch = CatImportBatch(filename="seed.xlsx", tipo="capacitas_ruolo", status="completed")
        db.add(batch)
        db.flush()
    values: dict[str, object] = {
        "import_batch_id": batch.id,
        "particella_id": particella.id,
        "cod_comune_capacitas": particella.cod_comune_capacitas,
        "foglio": particella.foglio,
        "particella": particella.particella,
        "anno_campagna": 2025,
    }
    values.update(fields)
    utenza = CatUtenzaIrrigua(**values)
    db.add(utenza)
    db.flush()
    return utenza


def _add_subject(db: Session, subject_type: str, name: str) -> AnagraficaSubject:
    subject = AnagraficaSubject(
        subject_type=subject_type,
        status="active",
        source_system="manual",
        source_external_id=f"ext-{name}",
        source_name_raw=name,
        requires_review=False,
    )
    db.add(subject)
    db.flush()
    return subject


# --------------------------------------------------------------------------- helpers


def test_normalize_identifier_strips_spaces_and_uppercases() -> None:
    assert particelle_routes._normalize_identifier(None) is None
    assert particelle_routes._normalize_identifier("   ") is None
    assert particelle_routes._normalize_identifier(" rss mra 80 ") == "RSSMRA80"


def test_is_visible_owner_title_hides_only_zero_share_titles() -> None:
    assert particelle_routes._is_visible_owner_title(None) is True
    assert particelle_routes._is_visible_owner_title("   ") is True
    assert particelle_routes._is_visible_owner_title("Proprieta` 1/1") is True
    assert particelle_routes._is_visible_owner_title("Proprieta` 0 / 0") is False


def test_build_subject_display_name_prefers_names_then_identifiers() -> None:
    build = particelle_routes._build_subject_display_name
    person = SimpleNamespace(cognome="Rossi", nome="Mario", codice_fiscale="RSSMRA80A01H501U")
    nameless = SimpleNamespace(cognome=" ", nome="", codice_fiscale="NMLSSS80A01H501U")
    assert build(person=person) == "Rossi Mario"
    assert build(person=nameless) == "NMLSSS80A01H501U"
    company = SimpleNamespace(ragione_sociale="", partita_iva="01234567890", codice_fiscale=None)
    assert build(company=company) == "01234567890"
    assert build() is None


def test_load_latest_ruolo_rows_short_circuits_on_empty_ids() -> None:
    db = _session()
    try:
        assert particelle_routes._load_latest_ruolo_rows_by_particella_ids(db, []) == {}
    finally:
        db.close()


def test_resolve_subject_preview_returns_empty_map_without_identifiers() -> None:
    db = _session()
    try:
        utenze = [SimpleNamespace(codice_fiscale=None), SimpleNamespace(codice_fiscale="  ")]
        assert particelle_routes._resolve_subject_preview_by_identifier_map(db, utenze) == {}
    finally:
        db.close()


def test_resolve_subject_preview_matches_only_requested_identifiers() -> None:
    # The SQL filters only return persons/companies whose normalized identifier was requested:
    # blank identifiers on either side never reach the map, and every matched row has a
    # non-empty display name (CF / P.IVA fallback), so no subject_id fallback is needed.
    db = _session()
    try:
        blank_person = _add_subject(db, "person", "Blank")
        named_person = _add_subject(db, "person", "Rossi")
        unnamed_person = _add_subject(db, "person", "Unnamed")
        twin_a = _add_subject(db, "person", "TwinA")
        twin_b = _add_subject(db, "person", "TwinB")
        piva_company = _add_subject(db, "company", "PivaOnly")
        cf_company = _add_subject(db, "company", "CfOnly")
        same_company = _add_subject(db, "company", "Same")
        db.add_all(
            [
                AnagraficaPerson(
                    subject_id=blank_person.id, cognome="X", nome="Y", codice_fiscale="  "
                ),
                AnagraficaPerson(
                    subject_id=named_person.id,
                    cognome="Rossi",
                    nome="Mario",
                    codice_fiscale="rss mra 01",
                ),
                AnagraficaPerson(
                    subject_id=unnamed_person.id, cognome=" ", nome="", codice_fiscale="unn 02"
                ),
                AnagraficaPerson(
                    subject_id=twin_a.id, cognome="A", nome="A", codice_fiscale="TWIN03"
                ),
                AnagraficaPerson(
                    subject_id=twin_b.id, cognome="B", nome="B", codice_fiscale="twin03"
                ),
                AnagraficaCompany(
                    subject_id=piva_company.id,
                    ragione_sociale="",
                    partita_iva="111 222",
                    codice_fiscale="  ",
                ),
                AnagraficaCompany(
                    subject_id=cf_company.id,
                    ragione_sociale="",
                    partita_iva="",
                    codice_fiscale="cf company",
                ),
                AnagraficaCompany(
                    subject_id=same_company.id,
                    ragione_sociale="Same Spa",
                    partita_iva="333",
                    codice_fiscale="3 33",
                ),
            ]
        )
        db.flush()
        utenze = [
            SimpleNamespace(codice_fiscale=value)
            for value in [
                None,
                "",
                "   ",
                "RSSMRA01",
                "rss mra 01",
                "UNN02",
                "TWIN03",
                "111222",
                "CFCOMPANY",
                "333",
                "MISSING",
            ]
        ]

        resolved = particelle_routes._resolve_subject_preview_by_identifier_map(db, utenze)
    finally:
        db.close()

    assert resolved == {
        "RSSMRA01": (named_person.id, "Rossi Mario"),
        "UNN02": (unnamed_person.id, "unn 02"),
        "TWIN03": None,
        "111222": (piva_company.id, "111 222"),
        "CFCOMPANY": (cf_company.id, "cf company"),
        "333": (same_company.id, "Same Spa"),
        "MISSING": None,
    }


# --------------------------------------------------------------------------- detail


def test_detail_returns_404_for_unknown_particella() -> None:
    response = client.get(f"/catasto/particelle/{uuid4()}")

    assert response.status_code == 404
    assert response.json() == {"detail": "Particella not found"}


def test_detail_without_ruolo_keeps_num_distretto_raw_and_default_multiplier() -> None:
    db = _session()
    try:
        particella = _add_particella(db, nome_comune="Terralba", codice_catastale="L122")
        db.commit()
        particella_id = particella.id
    finally:
        db.close()

    payload = client.get(f"/catasto/particelle/{particella_id}").json()

    assert payload["num_distretto"] == "8"
    assert payload["fuori_distretto"] is False
    assert payload["swapped_capacitas"] is None
    assert payload["indice_irriguo_base"] is None
    assert Decimal(payload["indice_irriguo_moltiplicatore"]) == Decimal("1")
    assert payload["indice_irriguo_comune_arborea"] is False
    assert payload["indice_irriguo_anno_riferimento"] is None
    assert payload["indice_irriguo_sup_irrigata_ha"] is None
    assert payload["indice_irriguo_importo_stimato"] is None


def test_detail_uses_latest_ruolo_row_and_reports_swapped_capacitas_source() -> None:
    db = _session()
    try:
        particella = _add_particella(db, num_distretto="FD")
        parcel = CatastoParcel(
            comune_codice="L122",
            comune_nome="Terralba",
            foglio="5",
            particella="120",
            subalterno=None,
            valid_from=2020,
        )
        db.add(parcel)
        db.flush()
        partita_old = _add_partita(db, 2023)
        partita_new = _add_partita(db, 2024)
        common = {
            "foglio": "5",
            "particella": "120",
            "cat_particella_id": particella.id,
            "catasto_parcel_id": parcel.id,
            "cat_particella_match_reason": "swapped_arborea_terralba",
            "cat_particella_match_confidence": "medium",
        }
        db.add_all(
            [
                RuoloParticella(
                    partita_id=partita_old.id,
                    anno_tributario=2023,
                    coltura="GRANO",
                    sup_irrigata_ha=Decimal("1.0000"),
                    **common,
                ),
                RuoloParticella(
                    partita_id=partita_new.id,
                    anno_tributario=2024,
                    coltura="MAIS",
                    sup_irrigata_ha=Decimal("2.5000"),
                    **common,
                ),
            ]
        )
        db.commit()
        particella_id = particella.id
    finally:
        db.close()

    payload = client.get(f"/catasto/particelle/{particella_id}").json()

    assert payload["num_distretto"] == "FD"
    assert payload["fuori_distretto"] is True
    assert payload["swapped_capacitas"] == {
        "source_codice_catastale": "L122",
        "source_comune_nome": "Terralba",
        "source_foglio": "5",
        "source_particella": "120",
        "source_subalterno": None,
        "anno_tributario_latest": 2024,
        "match_confidence": "medium",
        "match_reason": "swapped_arborea_terralba",
        "n_righe_ruolo": 2,
    }
    assert payload["indice_irriguo_anno_riferimento"] == 2024
    assert payload["indice_irriguo_coltura"] == "MAIS"
    assert payload["indice_irriguo_gruppo_coltura"] == "Erbai, Medica, Mais, Sorgo"
    assert Decimal(payload["indice_irriguo_base"]) == Decimal("80.00")
    assert Decimal(payload["indice_irriguo_moltiplicatore"]) == Decimal("1.24")
    assert payload["indice_irriguo_comune_arborea"] is True
    assert Decimal(payload["indice_irriguo_finale"]) == Decimal("99.2")
    assert Decimal(payload["indice_irriguo_sup_irrigata_ha"]) == Decimal("2.5")
    assert Decimal(payload["indice_irriguo_euro_mc"]) == Decimal("0.0186")
    assert Decimal(payload["indice_irriguo_importo_stimato"]) == Decimal("248")


def test_detail_ignores_swapped_rows_without_catasto_parcel() -> None:
    db = _session()
    try:
        particella = _add_particella(db)
        partita = _add_partita(db, 2024)
        db.add(
            RuoloParticella(
                partita_id=partita.id,
                anno_tributario=2024,
                foglio="5",
                particella="120",
                coltura="MAIS",
                sup_irrigata_ha=None,
                cat_particella_id=particella.id,
                cat_particella_match_reason="swapped_arborea_terralba",
            )
        )
        db.commit()
        particella_id = particella.id
    finally:
        db.close()

    payload = client.get(f"/catasto/particelle/{particella_id}").json()

    assert payload["swapped_capacitas"] is None
    assert payload["indice_irriguo_anno_riferimento"] == 2024
    assert payload["indice_irriguo_sup_irrigata_ha"] is None
    assert payload["indice_irriguo_importo_stimato"] is None


# --------------------------------------------------------------------------- capacitas-sync


class _FakeSessionManager:
    instances: list[_FakeSessionManager] = []
    fail_on: str | None = None

    def __init__(self, username: str, password: str) -> None:
        self.username = username
        self.password = password
        self.calls: list[str] = []
        _FakeSessionManager.instances.append(self)

    async def login(self) -> None:
        self.calls.append("login")
        if self.fail_on == "login":
            raise RuntimeError("login rifiutato")

    async def activate_app(self, app_name: str) -> None:
        self.calls.append(f"activate:{app_name}")

    async def close(self) -> None:
        self.calls.append("close")


class _FakeInVoltureClient:
    def __init__(self, manager: _FakeSessionManager) -> None:
        self.manager = manager


@pytest.fixture
def capacitas_fakes(monkeypatch: pytest.MonkeyPatch) -> dict[str, list]:
    calls: dict[str, list] = {"pick": [], "used": [], "error": [], "sync": []}
    _FakeSessionManager.instances = []
    _FakeSessionManager.fail_on = None

    def fake_pick(db: Session, credential_id: int | None) -> tuple[object, str]:
        calls["pick"].append(credential_id)
        if credential_id == 404:
            raise RuntimeError("Credenziale 404 non trovata")
        return SimpleNamespace(id=31, username="capacitas-user"), "capacitas-secret"

    monkeypatch.setattr(particelle_routes, "pick_credential", fake_pick)
    monkeypatch.setattr(
        particelle_routes, "mark_credential_used", lambda db, cid: calls["used"].append(cid)
    )
    monkeypatch.setattr(
        particelle_routes,
        "mark_credential_error",
        lambda db, cid, message: calls["error"].append((cid, message)),
    )
    monkeypatch.setattr(particelle_routes, "CapacitasSessionManager", _FakeSessionManager)
    monkeypatch.setattr(particelle_routes, "InVoltureClient", _FakeInVoltureClient)
    return calls


def _install_fake_sync(
    monkeypatch: pytest.MonkeyPatch, calls: dict[str, list], item_result: dict[str, object]
) -> None:
    async def fake_sync(db: Session, client_: _FakeInVoltureClient, **kwargs: object):
        calls["sync"].append({"client": client_, **kwargs})
        refreshed = db.get(CatParticella, kwargs["particella_id"])
        refreshed.capacitas_last_sync_status = "synced"
        db.commit()
        return SimpleNamespace(id=55), item_result, refreshed

    monkeypatch.setattr(particelle_routes, "sync_single_particella", fake_sync)


def _seed_sync_particella() -> UUID:
    db = _session()
    try:
        particella_id = _add_particella(db, num_distretto="08").id
        db.commit()
        return particella_id
    finally:
        db.close()


def test_capacitas_sync_returns_404_before_picking_credentials(capacitas_fakes) -> None:
    response = client.post(f"/catasto/particelle/{uuid4()}/capacitas-sync", json={})

    assert response.status_code == 404
    assert response.json() == {"detail": "Particella not found"}
    assert capacitas_fakes["pick"] == []


def test_capacitas_sync_maps_credential_errors_to_503(capacitas_fakes) -> None:
    particella_id = _seed_sync_particella()

    response = client.post(
        f"/catasto/particelle/{particella_id}/capacitas-sync", json={"credential_id": 404}
    )

    assert response.status_code == 503
    assert response.json() == {"detail": "Credenziale 404 non trovata"}
    assert _FakeSessionManager.instances == []


def test_capacitas_sync_success_returns_refreshed_detail(
    capacitas_fakes, monkeypatch: pytest.MonkeyPatch
) -> None:
    _install_fake_sync(monkeypatch, capacitas_fakes, {"status": "", "message": None})
    particella_id = _seed_sync_particella()

    response = client.post(
        f"/catasto/particelle/{particella_id}/capacitas-sync",
        json={"credential_id": 31, "fetch_certificati": False, "fetch_details": True},
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "synced"
    assert payload["message"] == "Sync completata."
    assert payload["job_id"] == 55
    assert payload["particella"]["id"] == str(particella_id)
    assert payload["particella"]["num_distretto"] == "08"
    assert payload["particella"]["swapped_capacitas"] is None
    manager = _FakeSessionManager.instances[0]
    assert (manager.username, manager.password) == ("capacitas-user", "capacitas-secret")
    assert manager.calls == ["login", "activate:involture", "close"]
    sync_call = capacitas_fakes["sync"][0]
    assert sync_call["client"].manager is manager
    assert sync_call["particella_id"] == particella_id
    assert sync_call["requested_by_user_id"] == 7
    assert sync_call["credential_id"] == 31
    assert sync_call["fetch_certificati"] is False
    assert sync_call["fetch_details"] is True
    assert capacitas_fakes["used"] == [31]
    assert capacitas_fakes["error"] == []


def test_capacitas_sync_prefers_item_result_status_and_message(
    capacitas_fakes, monkeypatch: pytest.MonkeyPatch
) -> None:
    _install_fake_sync(
        monkeypatch, capacitas_fakes, {"status": "skipped", "message": "Nessuna variazione"}
    )
    particella_id = _seed_sync_particella()

    payload = client.post(f"/catasto/particelle/{particella_id}/capacitas-sync", json={}).json()

    assert payload["status"] == "skipped"
    assert payload["message"] == "Nessuna variazione"
    assert capacitas_fakes["pick"] == [None]


def test_capacitas_sync_failure_marks_credential_and_closes_session(capacitas_fakes) -> None:
    _FakeSessionManager.fail_on = "login"
    particella_id = _seed_sync_particella()

    response = client.post(f"/catasto/particelle/{particella_id}/capacitas-sync", json={})

    assert response.status_code == 502
    assert response.json() == {"detail": "Errore sync particella Capacitas: login rifiutato"}
    assert capacitas_fakes["error"] == [(31, "login rifiutato")]
    assert capacitas_fakes["used"] == []
    assert _FakeSessionManager.instances[0].calls == ["login", "close"]


# --------------------------------------------------------------------------- consorzio


def test_consorzio_returns_404_for_unknown_particella() -> None:
    response = client.get(f"/catasto/particelle/{uuid4()}/consorzio")

    assert response.status_code == 404
    assert response.json() == {"detail": "Particella not found"}


def test_consorzio_builds_units_owners_and_person_snapshots() -> None:
    db = _session()
    try:
        particella = _add_particella(db)
        arborea = CatComune(
            nome_comune="Arborea", codice_catastale="A357", cod_comune_capacitas=165
        )
        terralba = CatComune(
            nome_comune="Terralba", codice_catastale="L122", cod_comune_capacitas=280
        )
        db.add_all([arborea, terralba])
        db.flush()
        utenza = _add_utenza(db, particella, codice_fiscale="RSSMRA80A01H501U")
        subject_with_person = _add_subject(db, "person", "Rossi Mario")
        subject_without_person = _add_subject(db, "person", "Senza Anagrafica")
        db.add(
            AnagraficaPerson(
                subject_id=subject_with_person.id,
                cognome="Rossi",
                nome="Mario",
                codice_fiscale="RSSMRA80A01H501U",
                comune_residenza="Oristano",
            )
        )
        db.add(
            AnagraficaPersonSnapshot(
                subject_id=subject_with_person.id,
                source_system="capacitas",
                source_ref="IDX-1",
                cognome="Rossi",
                nome="Mario",
                codice_fiscale="RSSMRA80A01H501U",
                comune_residenza="Uras",
                collected_at=datetime(2026, 5, 1, tzinfo=UTC),
            )
        )
        resolved_unit = CatConsorzioUnit(
            particella_id=particella.id,
            comune_id=arborea.id,
            source_comune_id=terralba.id,
            foglio="5",
            particella="120",
            descrizione="Unita risolta",
            source_last_seen=date(2026, 1, 1),
        )
        bare_unit = CatConsorzioUnit(
            particella_id=particella.id,
            foglio="5",
            particella="120",
            descrizione="Unita senza comune",
            source_last_seen=date(2025, 1, 1),
        )
        db.add_all([resolved_unit, bare_unit])
        db.flush()
        db.add_all(
            [
                CatConsorzioOccupancy(unit_id=resolved_unit.id, utenza_id=utenza.id, cco="UT-1"),
                CatConsorzioOccupancy(unit_id=resolved_unit.id, utenza_id=None, cco="UT-ORPHAN"),
                CatConsorzioOccupancy(unit_id=bare_unit.id, utenza_id=None, cco="UT-BARE"),
            ]
        )
        collected = datetime(2026, 5, 11, tzinfo=UTC)
        db.add_all(
            [
                CatUtenzaIntestatario(
                    utenza_id=utenza.id,
                    subject_id=subject_with_person.id,
                    codice_fiscale="RSSMRA80A01H501U",
                    denominazione="Rossi Mario",
                    titoli="Proprieta` 1/1",
                    data_agg=datetime(2026, 5, 3, tzinfo=UTC),
                    collected_at=collected,
                ),
                CatUtenzaIntestatario(
                    utenza_id=utenza.id,
                    subject_id=subject_without_person.id,
                    denominazione="Senza Anagrafica",
                    titoli=None,
                    data_agg=datetime(2026, 5, 2, tzinfo=UTC),
                    collected_at=collected,
                ),
                CatUtenzaIntestatario(
                    utenza_id=utenza.id,
                    subject_id=None,
                    denominazione="Anonimo",
                    titoli="",
                    data_agg=datetime(2026, 5, 1, tzinfo=UTC),
                    collected_at=collected,
                ),
                CatUtenzaIntestatario(
                    utenza_id=utenza.id,
                    denominazione="Quota Zero",
                    titoli="Proprieta` 0/0",
                    data_agg=datetime(2026, 5, 4, tzinfo=UTC),
                    collected_at=collected,
                ),
            ]
        )
        db.commit()
        particella_id = particella.id
        person_subject_id = subject_with_person.id
    finally:
        db.close()

    response = client.get(f"/catasto/particelle/{particella_id}/consorzio")

    assert response.status_code == 200
    payload = response.json()
    assert payload["particella_id"] == str(particella_id)
    assert [unit["descrizione"] for unit in payload["units"]] == [
        "Unita risolta",
        "Unita senza comune",
    ]
    resolved, bare = payload["units"]
    assert resolved["comune_label"] == "Arborea"
    assert resolved["source_comune_resolved_label"] == "Terralba"
    assert sorted(occ["cco"] for occ in resolved["occupancies"]) == ["UT-1", "UT-ORPHAN"]
    owners = resolved["intestatari_proprietari"]
    assert [owner["denominazione"] for owner in owners] == [
        "Rossi Mario",
        "Senza Anagrafica",
        "Anonimo",
    ]
    assert owners[0]["subject_id"] == str(person_subject_id)
    assert owners[0]["person"]["cognome"] == "Rossi"
    assert owners[0]["person"]["comune_residenza"] == "Oristano"
    assert [snap["comune_residenza"] for snap in owners[0]["person_snapshots"]] == ["Uras"]
    assert owners[1]["person"] is None
    assert owners[1]["person_snapshots"] == []
    assert owners[2]["subject_id"] is None
    assert owners[2]["person"] is None
    assert owners[2]["person_snapshots"] == []
    assert bare["comune_label"] is None
    assert bare["source_comune_resolved_label"] is None
    assert [occ["cco"] for occ in bare["occupancies"]] == ["UT-BARE"]
    assert bare["intestatari_proprietari"] == []


# --------------------------------------------------------------------------- geojson


def _seed_geo_particella(geometry: str | None) -> UUID:
    db = _session()
    try:
        particella_id = _add_particella(db, geometry=geometry, subalterno="2").id
        db.commit()
        return particella_id
    finally:
        db.close()


def test_geojson_returns_404_for_unknown_particella() -> None:
    response = client.get(f"/catasto/particelle/{uuid4()}/geojson")

    assert response.status_code == 404
    assert response.json() == {"detail": "Particella o geometria non trovata"}


def test_geojson_returns_404_when_geometry_is_missing() -> None:
    particella_id = _seed_geo_particella(None)

    response = client.get(f"/catasto/particelle/{particella_id}/geojson")

    assert response.status_code == 404
    assert response.json() == {"detail": "Particella o geometria non trovata"}


def test_geojson_uses_spatial_functions_when_available() -> None:
    _register_sqlite_function(
        "AsGeoJSON", lambda value: ST_CENTROID if value == "C" else ST_GEOJSON
    )
    _register_sqlite_function("ST_GeometryType", lambda value: "ST_MultiPolygon")
    _register_sqlite_function("ST_Centroid", lambda value: "C")
    particella_id = _seed_geo_particella(POLYGON_WKT)

    response = client.get(f"/catasto/particelle/{particella_id}/geojson")

    assert response.status_code == 200
    assert response.json() == {
        "type": "Feature",
        "geometry": json.loads(ST_GEOJSON),
        "properties": {
            "id": str(particella_id),
            "foglio": "5",
            "particella": "120",
            "subalterno": "2",
            "cod_comune_capacitas": 165,
            "nome_comune": "Arborea",
            "num_distretto": "8",
            "nome_distretto": "Distretto Otto",
            "source_type": "shapefile",
            "geometry_type": "ST_MultiPolygon",
            "centroid": json.loads(ST_CENTROID),
        },
    }


def test_geojson_keeps_feature_without_centroid() -> None:
    _register_sqlite_function("AsGeoJSON", lambda value: "" if value == "C" else ST_GEOJSON)
    _register_sqlite_function("ST_GeometryType", lambda value: None)
    _register_sqlite_function("ST_Centroid", lambda value: "C")
    particella_id = _seed_geo_particella(POLYGON_WKT)

    payload = client.get(f"/catasto/particelle/{particella_id}/geojson").json()

    assert payload["geometry"] == json.loads(ST_GEOJSON)
    assert payload["properties"]["geometry_type"] is None
    assert payload["properties"]["centroid"] is None


def test_geojson_returns_404_when_spatial_function_yields_no_geometry() -> None:
    _register_sqlite_function("AsGeoJSON", lambda value: None)
    _register_sqlite_function("ST_GeometryType", lambda value: None)
    _register_sqlite_function("ST_Centroid", lambda value: None)
    particella_id = _seed_geo_particella(POLYGON_WKT)

    response = client.get(f"/catasto/particelle/{particella_id}/geojson")

    assert response.status_code == 404
    assert response.json() == {"detail": "Particella o geometria non trovata"}


def test_geojson_falls_back_to_python_serialization_without_spatial_functions() -> None:
    particella_id = _seed_geo_particella(POLYGON_WKT)

    response = client.get(f"/catasto/particelle/{particella_id}/geojson")

    assert response.status_code == 200
    payload = response.json()
    assert payload["geometry"] == {
        "type": "MultiPolygon",
        "coordinates": [[[[8.0, 39.0], [8.2, 39.0], [8.2, 39.2], [8.0, 39.2], [8.0, 39.0]]]],
    }
    assert payload["properties"]["geometry_type"] == "MultiPolygon"
    assert payload["properties"]["centroid"]["type"] == "Point"
    assert payload["properties"]["num_distretto"] == "8"


def test_geojson_fallback_returns_404_for_unparsable_geometry() -> None:
    particella_id = _seed_geo_particella("POINT(1 2)")

    response = client.get(f"/catasto/particelle/{particella_id}/geojson")

    assert response.status_code == 404
    assert response.json() == {"detail": "Particella o geometria non trovata"}


# --------------------------------------------------------------------------- history / utenze / anomalie


def test_history_lists_versions_newest_first() -> None:
    db = _session()
    try:
        particella = _add_particella(db)
        for changed_at, distretto in [
            (datetime(2024, 1, 1, tzinfo=UTC), "08"),
            (datetime(2025, 1, 1, tzinfo=UTC), "8"),
        ]:
            db.add(
                CatParticellaHistory(
                    particella_id=particella.id,
                    cod_comune_capacitas=165,
                    foglio="5",
                    particella="120",
                    num_distretto=distretto,
                    valid_from=date(2020, 1, 1),
                    valid_to=date(2024, 12, 31),
                    changed_at=changed_at,
                )
            )
        db.add(
            CatParticellaHistory(
                particella_id=uuid4(),
                cod_comune_capacitas=165,
                foglio="9",
                particella="9",
                valid_from=date(2020, 1, 1),
                valid_to=date(2024, 12, 31),
            )
        )
        db.commit()
        particella_id = particella.id
    finally:
        db.close()

    payload = client.get(f"/catasto/particelle/{particella_id}/history").json()

    assert [row["num_distretto"] for row in payload] == ["8", "08"]
    assert {row["particella_id"] for row in payload} == {str(particella_id)}


def _seed_utenze() -> tuple[UUID, UUID]:
    db = _session()
    try:
        particella = _add_particella(db)
        person_subject = _add_subject(db, "person", "Rossi Mario")
        company_subject = _add_subject(db, "company", "Coop Sud")
        db.add(
            AnagraficaPerson(
                subject_id=person_subject.id,
                cognome="Rossi",
                nome="Mario",
                codice_fiscale="RSSMRA80A01H501U",
            )
        )
        db.add(
            AnagraficaCompany(
                subject_id=company_subject.id,
                ragione_sociale="Coop Sud",
                partita_iva="00588230953",
                codice_fiscale=None,
            )
        )
        db.add(
            AnagraficaCompany(
                subject_id=_add_subject(db, "company", "Altra").id,
                ragione_sociale="Altra",
                partita_iva="99999999999",
                codice_fiscale="00588230953",
            )
        )
        _add_utenza(db, particella, anno_campagna=2024, codice_fiscale="rss mra80a01h501u", cco="A")
        _add_utenza(db, particella, anno_campagna=2025, codice_fiscale="00588230953", cco="B")
        _add_utenza(db, particella, anno_campagna=2025, codice_fiscale=None, cco="C")
        _add_utenza(db, _add_particella(db, foglio="99"), anno_campagna=2025, cco="OTHER")
        db.commit()
        return particella.id, person_subject.id
    finally:
        db.close()


def test_utenze_resolve_subject_preview_and_filter_by_year() -> None:
    particella_id, person_subject_id = _seed_utenze()

    all_rows = client.get(f"/catasto/particelle/{particella_id}/utenze").json()
    rows_2024 = client.get(f"/catasto/particelle/{particella_id}/utenze?anno=2024").json()

    assert [row["anno_campagna"] for row in all_rows] == [2025, 2025, 2024]
    by_cco = {row["cco"]: row for row in all_rows}
    assert set(by_cco) == {"A", "B", "C"}
    assert by_cco["A"]["subject_id"] == str(person_subject_id)
    assert by_cco["A"]["subject_display_name"] == "Rossi Mario"
    # P.IVA matches one company and CF matches another: ambiguous, left unresolved.
    assert by_cco["B"]["subject_id"] is None
    assert by_cco["B"]["subject_display_name"] is None
    assert by_cco["C"]["subject_id"] is None
    assert [row["cco"] for row in rows_2024] == ["A"]
    assert rows_2024[0]["subject_display_name"] == "Rossi Mario"


def test_utenze_resolve_company_by_partita_iva() -> None:
    db = _session()
    try:
        particella = _add_particella(db)
        company_subject = _add_subject(db, "company", "Coop Nord")
        db.add(
            AnagraficaCompany(
                subject_id=company_subject.id,
                ragione_sociale="Coop Nord",
                partita_iva="01234567890",
                codice_fiscale="NOTREQUESTED",
            )
        )
        _add_utenza(db, particella, codice_fiscale="01234567890", cco="N")
        db.commit()
        particella_id = particella.id
        company_subject_id = company_subject.id
    finally:
        db.close()

    rows = client.get(f"/catasto/particelle/{particella_id}/utenze").json()

    assert len(rows) == 1
    assert rows[0]["subject_id"] == str(company_subject_id)
    assert rows[0]["subject_display_name"] == "Coop Nord"


def test_anomalie_match_particella_or_utenza_and_filter_by_year() -> None:
    db = _session()
    try:
        particella = _add_particella(db)
        other = _add_particella(db, foglio="77")
        utenza = _add_utenza(db, particella)
        db.add_all(
            [
                CatAnomalia(
                    particella_id=particella.id,
                    anno_campagna=2024,
                    tipo="VAL-01-direct",
                    severita="error",
                    dati_json={"nota": "diretta"},
                    created_at=datetime(2024, 1, 1, tzinfo=UTC),
                ),
                CatAnomalia(
                    utenza_id=utenza.id,
                    anno_campagna=2025,
                    tipo="VAL-06-imponibile",
                    severita="warning",
                    descrizione="Imponibile incoerente",
                    created_at=datetime(2025, 1, 1, tzinfo=UTC),
                ),
                CatAnomalia(
                    particella_id=other.id,
                    anno_campagna=2025,
                    tipo="VAL-99-other",
                    severita="info",
                ),
            ]
        )
        db.commit()
        particella_id = particella.id
        utenza_id = utenza.id
    finally:
        db.close()

    all_rows = client.get(f"/catasto/particelle/{particella_id}/anomalie").json()
    rows_2024 = client.get(f"/catasto/particelle/{particella_id}/anomalie?anno=2024").json()

    assert [row["tipo"] for row in all_rows] == ["VAL-06-imponibile", "VAL-01-direct"]
    assert all_rows[0]["utenza_id"] == str(utenza_id)
    assert all_rows[0]["descrizione"] == "Imponibile incoerente"
    assert all_rows[0]["status"] == "aperta"
    assert all_rows[0]["dati_json"] is None
    assert all_rows[1]["dati_json"] == {"nota": "diretta"}
    assert all_rows[1]["particella_id"] == str(particella_id)
    assert [row["tipo"] for row in rows_2024] == ["VAL-01-direct"]


# --------------------------------------------------------------------------- list (Q3)


def test_list_distretto_filter_matches_unpadded_codes_without_rewriting_them() -> None:
    db = _session()
    try:
        _add_particella(db, foglio="1", num_distretto="8")
        _add_particella(db, foglio="2", num_distretto="08")
        _add_particella(db, foglio="3", num_distretto="18")
        db.commit()
    finally:
        db.close()

    padded = client.get("/catasto/particelle/?distretto=08").json()
    unpadded = client.get("/catasto/particelle/?distretto=8").json()

    assert [(row["foglio"], row["num_distretto"]) for row in padded] == [("1", "8"), ("2", "08")]
    assert [(row["foglio"], row["num_distretto"]) for row in unpadded] == [
        ("1", "8"),
        ("2", "08"),
    ]


def test_list_filters_by_normalized_codice_catastale_and_partial_comune_name() -> None:
    db = _session()
    try:
        _add_particella(db, foglio="1")
        _add_particella(
            db,
            foglio="2",
            cod_comune_capacitas=280,
            codice_catastale="L122",
            nome_comune="Terralba",
        )
        db.commit()
    finally:
        db.close()

    by_code = client.get("/catasto/particelle/?codice_catastale=%20a357%20").json()
    by_name = client.get("/catasto/particelle/?nome_comune=%20ralb%20").json()

    assert [row["foglio"] for row in by_code] == ["1"]
    assert [row["foglio"] for row in by_name] == ["2"]


def test_list_short_circuits_when_filters_cannot_match() -> None:
    db = _session()
    try:
        _add_particella(db)
        db.commit()
    finally:
        db.close()

    unknown_indice = client.get("/catasto/particelle/?indice=sconosciuto")
    coltura_without_ruolo = client.get("/catasto/particelle/?coltura=MAIS")
    solo_a_ruolo_without_ruolo = client.get("/catasto/particelle/?solo_a_ruolo=true")
    unfiltered = client.get("/catasto/particelle/")

    assert unknown_indice.status_code == 200
    assert unknown_indice.json() == []
    assert coltura_without_ruolo.json() == []
    assert solo_a_ruolo_without_ruolo.json() == []
    assert [row["num_distretto"] for row in unfiltered.json()] == ["8"]
