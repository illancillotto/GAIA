"""Verifica territoriale: perimetro, storico, salvataggi versionati, permessi e integrità del ruolo.

Dati sintetici su SQLite isolato: nessun dato operativo viene letto o modificato.
"""

from __future__ import annotations

import json
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.core.database import Base, get_db
from app.core.security import create_access_token
from app.main import app
from app.models.application_user import ApplicationUser
from app.models.catasto import CatastoBatch, CatastoDocument, CatastoVisuraRequest
from app.models.catasto_phase1 import CatAnomalia, CatImportBatch, CatParticella, CatUtenzaIrrigua
from app.modules.catasto.verifiche.models import (
    CatVerificaTerritoriale,
    CatVerificaTerritorialeEvento,
)
from app.modules.ruolo.models import (
    RuoloAvviso,
    RuoloImportJob,
    RuoloParticella,
    RuoloPartita,
    RuoloTributiAvvisoStatus,
)
from app.modules.ruolo.parcel_control_models import (
    ParcelControlCase,
    ParcelControlIndex,
    ParcelControlState,
)
from app.modules.ruolo.services.parcel_control_identity import source_identity
from app.scripts.bootstrap_sections import ensure_default_sections

READER, WRITER, OTHER_WRITER, NO_CATASTO = 1, 2, 3, 4
URL = "/catasto/verifiche"


def _square(x: float, y: float) -> str:
    ring = [[x, y], [x + 0.001, y], [x + 0.001, y + 0.001], [x, y + 0.001], [x, y]]
    return json.dumps({"type": "MultiPolygon", "coordinates": [[ring]]})


def square_ewkt(x: float, y: float) -> str:
    """Stessa geometria in EWKT, il formato che PostGIS accetta in scrittura."""
    corners = [(x, y), (x + 0.001, y), (x + 0.001, y + 0.001), (x, y + 0.001), (x, y)]
    return "SRID=4326;MULTIPOLYGON(((" + ",".join(f"{a} {b}" for a, b in corners) + ")))"


GEOMETRY = {"factory": _square}


def sqlite_engine():
    return create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )


@pytest.fixture
def engine_factory():
    return sqlite_engine


TABLES = (
    "cat_accorpamenti",
    "cat_verifiche_territoriali_eventi",
    "cat_utenze_irrigue",
    "cat_anomalie",
    "catasto_documents",
    "ruolo_tributi_avviso_status",
    "ruolo_parcel_control_state",
    "ruolo_particelle",
    "ruolo_parcel_control_proposals",
    "user_section_permissions",
    "role_section_permissions",
)


def required_tables():
    """Le tabelle usate dalla verifica e quelle a cui rimandano le loro chiavi esterne."""
    selected, pending = set(), [Base.metadata.tables[name] for name in TABLES]
    while pending:
        table = pending.pop()
        if table.name in selected:
            continue
        selected.add(table.name)
        pending.extend(fk.column.table for fk in table.foreign_keys)
    return [table for table in Base.metadata.sorted_tables if table.name in selected]


@pytest.fixture
def env(engine_factory):
    engine = engine_factory()
    Base.metadata.create_all(engine, tables=required_tables())

    def override_db():
        with Session(engine) as session:
            yield session

    with Session(engine) as db:
        _seed_users(db)
        ensure_default_sections(db)
        data = _seed_territory(db)
        db.commit()
        client = TestClient(app)
        app.dependency_overrides[get_db] = override_db
        try:
            yield db, client, data
        finally:
            app.dependency_overrides.pop(get_db)
            client.close()
    engine.dispose()


def _seed_users(db: Session) -> None:
    users = [
        (READER, "viewer", True, "Lettrice"),
        (WRITER, "reviewer", True, "Anna Operatrice"),
        (OTHER_WRITER, "reviewer", True, "Bruna Operatrice"),
        (NO_CATASTO, "reviewer", False, "Senza catasto"),
    ]
    for user_id, role, catasto, name in users:
        db.add(
            ApplicationUser(
                id=user_id,
                username=f"user-{user_id}",
                email=f"{user_id}@test.local",
                password_hash="unused",
                role=role,
                full_name=name,
                module_catasto=catasto,
            )
        )
    db.flush()


def _particella(db: Session, numero: str, distretto: str = "8", x: float = 8.6) -> CatParticella:
    particella = CatParticella(
        cod_comune_capacitas=165,
        codice_catastale="A357",
        nome_comune="ARBOREA",
        foglio="12",
        particella=numero,
        num_distretto=distretto,
        superficie_mq=1500,
        geometry=GEOMETRY["factory"](x, 39.8),
    )
    db.add(particella)
    db.flush()
    return particella


def _ruolo_row(
    db: Session, job: RuoloImportJob, anno: int, numero: str, **link
) -> tuple[RuoloParticella, RuoloPartita]:
    avviso = RuoloAvviso(
        import_job_id=job.id,
        codice_cnc=f"CNC-{anno}-{numero}-{uuid4().hex[:4]}",
        anno_tributario=anno,
        nominativo_raw="ROSSI MARIO",
        codice_fiscale_raw="RSSMRA80A01G113X",
    )
    db.add(avviso)
    db.flush()
    partita = RuoloPartita(
        avviso_id=avviso.id, codice_partita="P1", comune_nome="ARBOREA", comune_codice="A357"
    )
    db.add(partita)
    db.flush()
    riga = RuoloParticella(
        partita_id=partita.id,
        anno_tributario=anno,
        foglio="012",
        particella=numero,
        importo_manut=12.5,
        importo_irrig=None,
        importo_ist=3,
        **link,
    )
    db.add(riga)
    db.flush()
    return riga, partita


def _seed_territory(db: Session) -> dict:
    jobs = {}
    for anno in (2021, 2023, 2024, 2025):
        jobs[anno] = RuoloImportJob(anno_tributario=anno, status="completed")
        db.add(jobs[anno])
    db.flush()
    target = _particella(db, "100")
    present_2025 = _particella(db, "200", x=8.61)
    other_district = _particella(db, "300", distretto="11", x=8.62)
    _ruolo_row(
        db,
        jobs[2025],
        2025,
        "200",
        cat_particella_id=present_2025.id,
        cat_particella_match_status="matched",
    )
    linked, partita = _ruolo_row(
        db,
        jobs[2024],
        2024,
        "100",
        cat_particella_id=target.id,
        cat_particella_match_status="matched",
    )
    _ruolo_row(db, jobs[2021], 2021, "0100", cat_particella_match_status="ambiguous")
    db.add(
        RuoloTributiAvvisoStatus(avviso_id=partita.avviso_id, payment_status="paid", saldo_amount=0)
    )
    db.add(
        ParcelControlState(
            id=1,
            actor_id=WRITER,
            signatures={"2023": "sig-2023", "2025": "sig-2025-new"},
            coverage={"2023": {"signature": "sig-2023"}, "2025": {"signature": "sig-2025-old"}},
        )
    )
    identity = source_identity(linked, partita)
    index = ParcelControlIndex(
        identity_key=identity["key"], label="ARBOREA Fg.12 Part.100", original=identity
    )
    db.add(index)
    db.flush()
    case = ParcelControlCase(parcel_id=index.id, responsible_id=WRITER, original={}, status="open")
    stranger_index = ParcelControlIndex(identity_key="altro", label="Altra", original={})
    db.add_all([case, stranger_index])
    db.flush()
    stranger_case = ParcelControlCase(
        parcel_id=stranger_index.id, responsible_id=WRITER, original={}
    )
    db.add(stranger_case)
    _seed_links(db, target)
    db.flush()
    return {
        "target": target,
        "present_2025": present_2025,
        "other_district": other_district,
        "case": case,
        "stranger_case": stranger_case,
        "document": _document(db),
    }


def _seed_links(db: Session, target: CatParticella) -> None:
    batch = CatImportBatch(filename="utenze.xlsx", tipo="capacitas_ruolo", status="completed")
    db.add(batch)
    db.flush()
    db.add(
        CatUtenzaIrrigua(
            import_batch_id=batch.id,
            anno_campagna=2025,
            particella_id=target.id,
            denominazione="ROSSI MARIO",
            codice_fiscale="RSSMRA80A01G113X",
        )
    )
    db.add(
        CatAnomalia(
            particella_id=target.id,
            tipo="sup_eccede",
            severita="warning",
            descrizione="Superficie da controllare",
        )
    )


def _document(db: Session) -> CatastoDocument:
    batch = CatastoBatch(user_id=WRITER, total_items=1)
    db.add(batch)
    db.flush()
    request = CatastoVisuraRequest(
        batch_id=batch.id, user_id=WRITER, row_index=1, comune_codice="A357", status="completed"
    )
    db.add(request)
    db.flush()
    document = CatastoDocument(
        request_id=request.id,
        user_id=WRITER,
        search_mode="immobile",
        catasto="Terreni",
        comune="ARBOREA",
        foglio="12",
        particella="100",
        tipo_visura="Sintetica",
        filename="visura.pdf",
        filepath="/tmp/non-esiste.pdf",
    )
    db.add(document)
    db.flush()
    return document


def _headers(user_id: int) -> dict[str, str]:
    return {"Authorization": f"Bearer {create_access_token(str(user_id), 'viewer', ['catasto'])}"}


def _save(client: TestClient, particella_id, version: int = 0, user: int = WRITER, **overrides):
    body = {
        "expected_version": version,
        "stato": "in_lavorazione",
        "motivazione": "non_rilevata_ruolo",
        **overrides,
    }
    return client.put(f"{URL}/particelle/{particella_id}", json=body, headers=_headers(user))


def _ruolo_snapshot(db: Session) -> list:
    db.expire_all()
    rows = db.execute(select(RuoloParticella).order_by(RuoloParticella.id)).scalars()
    return [(row.id, row.cat_particella_id, row.anno_tributario, row.importo_manut) for row in rows]


def test_perimeter_needs_district_and_never_lists_parcels_present_in_the_year(env):
    _, client, data = env
    response = client.get(URL, headers=_headers(READER))
    assert response.status_code == 200, response.text
    unscoped = response.json()
    assert unscoped["items"] == [] and unscoped["perimetro_richiesto"] is True

    body = client.get(URL, params={"distretto": "08"}, headers=_headers(READER)).json()
    ids = {item["particella_id"] for item in body["items"]}
    assert ids == {str(data["target"].id)}
    assert body["items"][0]["stato"] == "da_verificare" and body["items"][0]["registrata"] is False

    other_year = client.get(
        URL, params={"distretto": "8", "anno": 2024}, headers=_headers(READER)
    ).json()
    assert {item["particella_id"] for item in other_year["items"]} == {str(data["present_2025"].id)}


def test_saved_verification_persists_and_is_versioned(env):
    db, client, data = env
    target = data["target"]
    # L'operatore è sempre l'utente collegato: un valore inviato dal client viene ignorato.
    created = _save(client, target.id, note="Primo controllo", assegnataria_id=OTHER_WRITER)
    assert created.status_code == 200, created.text
    assert created.json()["version"] == 1 and created.json()["assegnataria"] == "Anna Operatrice"

    updated = _save(
        client,
        target.id,
        version=1,
        azione="completa",
        note="Concluso",
        user=OTHER_WRITER,
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["stato"] == "verificata" and updated.json()["version"] == 2

    detail = client.get(f"{URL}/particelle/{target.id}", headers=_headers(READER)).json()
    assert (
        detail["verifica"]["note"] == "Concluso"
        and detail["verifica"]["aggiornata_da"] == "Bruna Operatrice"
        and detail["verifica"]["assegnataria"] == "Bruna Operatrice"
        and detail["verifica"]["aperta_da"] == "Anna Operatrice"
    )
    assert [event["azione"] for event in detail["eventi"]] == ["completa", "apertura"]
    assert detail["eventi"][0]["modifiche"]["stato"] == ["in_lavorazione", "verificata"]
    assert db.scalar(select(func.count()).select_from(CatVerificaTerritorialeEvento)) == 2

    listed = client.get(URL, headers=_headers(READER), params={"stato": "verificata"}).json()
    assert [item["particella_id"] for item in listed["items"]] == [str(target.id)]
    by_user = client.get(
        URL, headers=_headers(READER), params={"assegnataria_id": OTHER_WRITER}
    ).json()
    assert by_user["total"] == 1
    first_user = client.get(URL, headers=_headers(READER), params={"assegnataria_id": WRITER})
    assert first_user.json()["total"] == 0


def test_concurrent_save_is_rejected_with_the_current_state(env):
    _, client, data = env
    target = data["target"]
    assert _save(client, target.id).status_code == 200
    assert _save(client, target.id, version=1, user=OTHER_WRITER, note="Bruna").status_code == 200

    stale = _save(client, target.id, version=1, note="Anna arriva tardi")
    assert stale.status_code == 409
    assert stale.json()["detail"]["verifica"]["note"] == "Bruna"
    duplicate_create = _save(client, target.id, version=0)
    assert duplicate_create.status_code == 409


def test_history_distinguishes_presence_absence_and_unverifiable_years(env):
    _, client, data = env
    detail = client.get(f"{URL}/particelle/{data['target'].id}", headers=_headers(READER)).json()
    esiti = {item["anno"]: item["esito"] for item in detail["storico"]}
    assert esiti == {
        2025: "non_verificabile",  # attestazione superata da nuove firme: non vale più
        2024: "presente",
        2023: "assente_attestata",
        2022: "non_disponibile",
        2021: "ambiguo",
    }
    assert detail["presenza_anno"] == "non_verificabile"
    assert detail["righe_ambigue"] == 1
    row = detail["righe_ruolo"][0]
    assert row["importo_manutenzione"] == 12.5 and row["importo_irrigazione"] is None
    assert row["stato_pagamento_avviso"] == "paid"
    assert row["riferimento_diverso"] is False and "Collegata" in row["abbinamento"]
    assert detail["intestatari"][0]["nome"] == "ROSSI MARIO" and detail["utenze"] == 1
    assert detail["anomalie_aperte"] == ["Superficie da controllare"]
    assert detail["documenti"][0]["id"] == str(data["document"].id)
    assert detail["geometria"]["type"] == "MultiPolygon"


def test_parcel_without_ruolo_identity_cannot_open_a_case(env):
    _, client, data = env
    detail = client.get(
        f"{URL}/particelle/{data['other_district'].id}", headers=_headers(READER)
    ).json()
    assert detail["pratiche"] == [] and detail["pratiche_apribili"] == []
    assert {item["esito"] for item in detail["storico"]} <= {
        "non_verificabile",
        "non_disponibile",
        "assente_attestata",
    }


def test_case_link_only_for_cases_of_the_same_parcel(env):
    _, client, data = env
    target = data["target"]
    detail = client.get(f"{URL}/particelle/{target.id}", headers=_headers(READER)).json()
    assert [item["id"] for item in detail["pratiche"]] == [str(data["case"].id)]

    stranger = _save(client, target.id, pratica_id=str(data["stranger_case"].id))
    assert stranger.status_code == 422
    linked = _save(
        client, target.id, pratica_id=str(data["case"].id), documento_ids=[str(data["document"].id)]
    )
    assert linked.status_code == 200, linked.text
    summary = client.get(
        f"{URL}/riepilogo", params={"distretto": "8"}, headers=_headers(READER)
    ).json()
    assert summary["pratiche_in_attesa"] == 1 and summary["in_lavorazione"] == 1


def test_validation_messages_for_incomplete_actions(env):
    _, client, data = env
    target = data["target"]
    assert _save(client, target.id, azione="approfondimento").status_code == 422
    assert _save(client, target.id, azione="completa", motivazione=None).status_code == 422
    assert _save(client, target.id, documento_ids=[str(uuid4())]).status_code == 422
    assert _save(client, uuid4()).status_code == 404
    request = _save(
        client, target.id, azione="approfondimento", prossima_attivita="Chiedere visura storica"
    )
    assert request.status_code == 200 and request.json()["stato"] == "attesa_documenti"


def test_summary_and_layer_follow_saved_status(env):
    _, client, data = env
    _save(client, data["target"].id, azione="non_verificabile")
    summary = client.get(
        f"{URL}/riepilogo", params={"distretto": "8"}, headers=_headers(READER)
    ).json()
    assert (
        summary["totale"] == 1
        and summary["non_verificabile"] == 1
        and summary["avanzamento_pct"] == 100.0
    )

    layer = client.get(f"{URL}/layer", params={"distretto": "8"}, headers=_headers(READER))
    assert layer.headers["cache-control"] == "private, no-store"
    feature = layer.json()["features"][0]
    assert feature["properties"] == {
        "id": str(data["target"].id),
        "stato": "non_verificabile",
        "registrata": True,
    }
    empty = client.get(f"{URL}/riepilogo", headers=_headers(READER)).json()
    assert empty["totale"] == 1 and empty["perimetro_richiesto"] is True


def test_layer_is_capped_and_bbox_is_validated(env):
    db, client, _ = env
    for index in range(5):
        _particella(db, f"9{index}", distretto="40", x=8.7 + index / 100)
    db.commit()
    layer = client.get(
        f"{URL}/layer", params={"distretto": "40", "limit": 3}, headers=_headers(READER)
    ).json()
    assert len(layer["features"]) == 3 and layer["truncated"] is True
    assert (
        client.get(f"{URL}/layer", params={"bbox": "1,2,3"}, headers=_headers(READER)).status_code
        == 422
    )
    assert (
        client.get(f"{URL}/layer", params={"bbox": "a,b,c,d"}, headers=_headers(READER)).status_code
        == 422
    )
    ok = client.get(
        f"{URL}/layer", params={"bbox": "8,39,9,40", "distretto": "40"}, headers=_headers(READER)
    )
    assert ok.status_code == 200


def test_permissions_separate_reading_from_writing(env):
    _, client, data = env
    target = data["target"]
    assert client.get(URL, headers=_headers(READER)).status_code == 200
    assert _save(client, target.id, user=READER).status_code == 403
    assert client.get(URL, headers=_headers(NO_CATASTO)).status_code == 403
    assert client.get(URL).status_code == 401
    names = client.get(f"{URL}/operatori", headers=_headers(READER)).json()
    assert {item["nome"] for item in names} == {"Lettrice", "Anna Operatrice", "Bruna Operatrice"}


def test_tracking_never_changes_ruolo_rows(env):
    db, client, data = env
    before = _ruolo_snapshot(db)
    _save(client, data["target"].id, pratica_id=str(data["case"].id))
    _save(client, data["target"].id, version=1, azione="completa")
    case = db.get(ParcelControlCase, data["case"].id)
    db.refresh(case)
    assert _ruolo_snapshot(db) == before
    assert case.status == "open" and case.version == 1


def test_search_by_sheet_and_parcel_ignores_leading_zeros(env):
    _, client, data = env
    params = {"comune": "arborea", "foglio": "012", "particella": "0100"}
    body = client.get(URL, params=params, headers=_headers(READER)).json()
    assert [item["particella_id"] for item in body["items"]] == [str(data["target"].id)]


def test_edge_cases_never_invent_links_or_geometries(env):
    db, client, data = env
    from app.modules.catasto.verifiche import collegamenti, dettaglio, perimetro, storico

    incomplete = CatParticella(
        cod_comune_capacitas=0, foglio="1", particella="1", suppressed=True, geometry="non json"
    )
    db.add(incomplete)
    db.commit()
    detail = client.get(f"{URL}/particelle/{incomplete.id}", headers=_headers(READER)).json()
    assert detail["documenti"] == [] and detail["geometria"] is None
    assert detail["stato_catastale"] == "soppressa" and detail["righe_ambigue"] == 0
    assert "assente_attestata" not in {item["esito"] for item in detail["storico"]}
    assert client.get(f"{URL}/particelle/{uuid4()}", headers=_headers(READER)).status_code == 404

    incomplete.geometry = None
    assert collegamenti.geometria(db, incomplete) is None
    assert perimetro._feature(incomplete.id, "da_verificare", False, None) is None
    assert perimetro._feature(incomplete.id, "da_verificare", False, "{") is None
    assert (
        dettaglio._stato_catastale(CatParticella(is_current=False, suppressed=False))
        == "non più corrente"
    )
    linked, openable = collegamenti.pratiche(db, [], data["stranger_case"].id)
    assert [item.id for item in linked] == [data["stranger_case"].id] and openable == []
    riga = RuoloParticella(foglio="12", particella="100", cat_particella_id=None)
    assert "non collegata" in storico._abbinamento(data["target"], riga)
    db.delete(db.get(ParcelControlState, 1))
    db.commit()
    assert storico._anni_attestati(db) == set()


def test_database_race_on_save_becomes_a_conflict(env, monkeypatch):
    _, client, data = env
    from sqlalchemy.exc import IntegrityError

    import app.modules.catasto.verifiche.routes as routes

    def race(*_args, **_kwargs):
        raise IntegrityError("insert", {}, Exception("duplicate"))

    monkeypatch.setattr(routes, "salva", race)
    response = _save(client, data["target"].id)
    assert response.status_code == 409 and response.json()["detail"]["verifica"] is None


def _tracce(db: Session) -> tuple[int, int, list]:
    db.expire_all()
    eventi = db.scalars(select(CatVerificaTerritorialeEvento.version)).all()
    return (
        db.scalar(select(func.count()).select_from(CatVerificaTerritoriale)),
        len(eventi),
        sorted(eventi),
    )


def test_rejected_saves_leave_no_trace(env):
    """Controprova: nessun salvataggio respinto scrive verifiche o eventi."""
    db, client, data = env
    target = data["target"]
    rifiutati = [
        _save(client, target.id, user=READER),
        _save(client, target.id, azione="completa", motivazione=None),
        _save(client, target.id, documento_ids=[str(uuid4())]),
        _save(client, target.id, pratica_id=str(data["stranger_case"].id)),
        _save(client, target.id, version=3),
    ]
    assert [r.status_code for r in rifiutati] == [403, 422, 422, 422, 409]
    assert _tracce(db) == (0, 0, [])

    assert _save(client, target.id).status_code == 200
    assert _tracce(db) == (1, 1, [1])
    assert (
        _save(client, target.id, version=1, azione="completa", motivazione=None).status_code == 422
    )
    assert _save(client, target.id, version=0).status_code == 409
    assert _tracce(db) == (1, 1, [1])
    assert (
        client.get(f"{URL}/particelle/{target.id}", headers=_headers(READER)).json()["verifica"][
            "version"
        ]
        == 1
    )


@pytest.mark.parametrize(
    ("path", "params"),
    [
        ("", {"anno": 1999}),
        ("", {"page_size": 101}),
        ("", {"page": 0}),
        ("", {"stato": "chiusa"}),
        ("/layer", {"limit": 8001}),
        ("/riepilogo", {"anno": 2101}),
    ],
)
def test_out_of_range_filters_are_refused(env, path, params):
    _, client, _ = env
    assert client.get(f"{URL}{path}", params=params, headers=_headers(READER)).status_code == 422


@pytest.mark.parametrize(
    "overrides",
    [
        {"stato": "chiusa"},
        {"azione": "elimina"},
        {"motivazione": "inventata"},
        {"expected_version": -1},
        {"particella_id": "non-un-uuid"},
    ],
)
def test_out_of_range_payloads_are_refused(env, overrides):
    db, client, data = env
    if "particella_id" in overrides:
        response = client.put(
            f"{URL}/particelle/{overrides['particella_id']}",
            json={"expected_version": 0, "stato": "in_lavorazione"},
            headers=_headers(WRITER),
        )
    else:
        version = overrides.pop("expected_version", 0)
        response = _save(client, data["target"].id, version=version, **overrides)
    assert response.status_code == 422
    assert _tracce(db) == (0, 0, [])
