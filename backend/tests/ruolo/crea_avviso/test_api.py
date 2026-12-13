"""HTTP layer of «Crea avviso»: routing, guards, status codes, error mapping, transactions."""

from __future__ import annotations

from collections.abc import Iterator
from datetime import UTC, datetime
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import Mock
from uuid import UUID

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
from app.models.section_permission import Section, UserSectionPermission
from app.modules.ruolo.crea_avviso.errors import Conflict, CreaAvvisoError, Invalid, NotFound
from app.modules.ruolo.crea_avviso.schemas import (
    DraftOut,
    DraftSummary,
    ParcelOption,
    SubjectDetail,
    SubjectOption,
    SubjectYearCheck,
)
from app.modules.ruolo.router import router as ruolo_router
from app.modules.ruolo.routes import crea_avviso_routes as routes

from .fixtures_parcels import add_capacitas_batch, add_parcel, add_utenza
from .test_drafts import add_person, add_rate

URL = "/ruolo/crea-avviso"
ADMIN, VIEWER, NO_MODULE, NO_RATES = 1, 2, 3, 4
SUBJECT_ID = UUID("11111111-1111-1111-1111-111111111111")
DRAFT_ID = UUID("22222222-2222-2222-2222-222222222222")
PARCEL_ID = UUID("33333333-3333-3333-3333-333333333333")
SECTIONS = {
    "ruolo.tributi.view": "viewer",
    "ruolo.tributi.manage_status": "admin",
    "ruolo.tributi.admin": "admin",
}


def _engine():
    engine = create_engine(
        "sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False}
    )
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        _seed_auth(db)
    return engine


@pytest.fixture(scope="module")
def engine():
    engine = _engine()
    yield engine
    engine.dispose()


def _seed_auth(db: Session) -> None:
    for user_id, role, module in (
        (ADMIN, "admin", True),
        (VIEWER, "viewer", True),
        (NO_MODULE, "admin", False),
        (NO_RATES, "admin", True),
    ):
        db.add(
            ApplicationUser(
                id=user_id,
                username=f"crea-avviso-{user_id}",
                email=f"crea-avviso-{user_id}@example.test",
                password_hash="not-used-with-token-auth",
                role=role,
                module_ruolo=module,
                is_active=True,
            )
        )
    sections = [
        Section(key=key, label=key, module="ruolo", min_role=role) for key, role in SECTIONS.items()
    ]
    db.add_all(sections)
    db.flush()
    rates_section = next(s for s in sections if s.key == "ruolo.tributi.admin")
    db.add(UserSectionPermission(user_id=NO_RATES, section_id=rates_section.id, is_granted=False))
    db.commit()


@pytest.fixture
def api(engine) -> Iterator[SimpleNamespace]:
    yield from _api(engine)


def _api(engine) -> Iterator[SimpleNamespace]:
    app = FastAPI()
    app.include_router(ruolo_router, prefix="/ruolo")
    factory = sessionmaker(bind=engine, autoflush=False)
    sessions: list[Session] = []

    def database():
        db = factory()
        db.commit = Mock(wraps=db.commit)
        db.rollback = Mock(wraps=db.rollback)
        sessions.append(db)
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = database
    with TestClient(app) as client:
        client.headers.update(_headers(ADMIN))
        yield SimpleNamespace(client=client, sessions=sessions, factory=factory)


def _headers(user_id: int) -> dict[str, str]:
    token = create_access_token(str(user_id), "admin", ["ruolo"])
    return {"Authorization": f"Bearer {token}"}


def _subject(**overrides) -> SubjectOption:
    values = {
        "subject_id": SUBJECT_ID,
        "subject_type": "person",
        "codice_fiscale": "RSSMRA80A01H501U",
        "partita_iva": None,
        "display_name": "ROSSI MARIO",
        "indirizzo": "VIA ROMA 1",
        "comune": "ORISTANO",
        "cap": "09170",
    }
    return SubjectOption(**(values | overrides))


def _draft(status: str = "draft") -> DraftOut:
    zero = Decimal("0.00")
    return DraftOut(
        id=DRAFT_ID,
        status=status,
        anno_tributario=2025,
        subject=_subject(),
        aliquota_0648=Decimal("0.003042"),
        aliquota_0985=Decimal("0.002172"),
        partite=[],
        totale_0648=zero,
        totale_0985=zero,
        totale_0668=zero,
        totale=zero,
    )


def _rate() -> SimpleNamespace:
    return SimpleNamespace(
        anno_tributario=2025,
        aliquota_0648=Decimal("0.003042"),
        aliquota_0985=Decimal("0.002172"),
        costo_0668=Decimal("40.743"),
        notes=None,
        updated_at=datetime(2026, 12, 10, tzinfo=UTC),
    )


def _draft_payload() -> dict:
    return {
        "anno_tributario": 2025,
        "subject_id": str(SUBJECT_ID),
        "lines": [{"cat_particella_id": str(PARCEL_ID), "distretto": "8"}],
    }


def _patch(monkeypatch, module, name, result=None, error: Exception | None = None) -> Mock:
    mock = Mock(side_effect=error, return_value=result)
    monkeypatch.setattr(getattr(routes, module), name, mock)
    return mock


def _committed(api) -> bool:
    return any(db.commit.called for db in api.sessions)


def _rolled_back(api) -> bool:
    return any(db.rollback.called for db in api.sessions)


# --- Guards ------------------------------------------------------------------------------------


def test_requires_authentication(api):
    response = api.client.get(f"{URL}/aliquote", headers={"Authorization": ""})
    assert response.status_code == 401


def test_requires_ruolo_module(api, monkeypatch):
    _patch(monkeypatch, "rates", "list_rates", [])
    response = api.client.get(f"{URL}/aliquote", headers=_headers(NO_MODULE))
    assert response.status_code == 403


def test_viewer_can_read_but_not_write(api, monkeypatch):
    _patch(monkeypatch, "rates", "list_rates", [_rate()])
    create = _patch(monkeypatch, "drafts", "create_draft", _draft())
    assert api.client.get(f"{URL}/aliquote", headers=_headers(VIEWER)).status_code == 200
    response = api.client.post(f"{URL}/bozze", json=_draft_payload(), headers=_headers(VIEWER))
    assert response.status_code == 403
    create.assert_not_called()


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("post", "/soggetti"),
        ("get", f"/soggetti/{SUBJECT_ID}/anagrafica"),
        ("put", f"/soggetti/{SUBJECT_ID}"),
        ("post", "/calcolo"),
        ("post", "/bozze"),
        ("put", f"/bozze/{DRAFT_ID}"),
        ("delete", f"/bozze/{DRAFT_ID}"),
        ("post", f"/bozze/{DRAFT_ID}/conferma"),
        ("put", "/aliquote/2025"),
    ],
)
def test_writes_need_manage_section(api, method, path):
    response = api.client.request(method, f"{URL}{path}", headers=_headers(VIEWER), json={})
    assert response.status_code == 403


def test_rate_write_needs_admin_section(api, monkeypatch):
    upsert = _patch(monkeypatch, "rates", "upsert_rate", _rate())
    body = {"aliquota_0648": "0.003042", "aliquota_0985": "0.002172"}
    response = api.client.put(f"{URL}/aliquote/2025", json=body, headers=_headers(NO_RATES))
    assert response.status_code == 403
    upsert.assert_not_called()


# --- Aliquote ----------------------------------------------------------------------------------


def test_list_rates(api, monkeypatch):
    _patch(monkeypatch, "rates", "list_rates", [_rate()])
    response = api.client.get(f"{URL}/aliquote")
    assert response.status_code == 200
    assert response.json()[0]["anno_tributario"] == 2025
    assert response.json()[0]["aliquota_0648"] == "0.003042"


def test_put_rate_commits(api, monkeypatch):
    upsert = _patch(monkeypatch, "rates", "upsert_rate", _rate())
    body = {"aliquota_0648": "0.003042", "aliquota_0985": "0.002172", "notes": "Delibera"}
    response = api.client.put(f"{URL}/aliquote/2025", json=body)
    assert response.status_code == 200
    _db, anno, data = upsert.call_args.args
    assert anno == 2025 and data.notes == "Delibera"
    assert upsert.call_args.kwargs == {"actor_id": ADMIN}
    assert _committed(api) and not _rolled_back(api)


def test_put_rate_rejects_year_out_of_bounds(api, monkeypatch):
    upsert = _patch(monkeypatch, "rates", "upsert_rate", _rate())
    body = {"aliquota_0648": "0.003042", "aliquota_0985": "0.002172"}
    assert api.client.put(f"{URL}/aliquote/1800", json=body).status_code == 422
    upsert.assert_not_called()


def test_tariff_options_are_readable(api):
    response = api.client.get(f"{URL}/tariffe", headers=_headers(VIEWER))
    assert response.status_code == 200
    body = response.json()
    assert {"codice": "08", "nome": None, "gruppo": "Canaletta"} in body["distretti"]
    assert {"nome": "MAIS", "indice": "1.6"} in body["colture"]


# --- Contribuente ------------------------------------------------------------------------------


def test_search_subjects_strips_query(api, monkeypatch):
    search = _patch(monkeypatch, "subjects", "search_subjects", [_subject()])
    response = api.client.get(f"{URL}/soggetti", params={"q": "  rossi "})
    assert response.status_code == 200
    assert response.json()[0]["display_name"] == "ROSSI MARIO"
    assert search.call_args.args[1] == "rossi"


def test_search_subjects_requires_query(api):
    assert api.client.get(f"{URL}/soggetti").status_code == 422


def test_create_subject_returns_201(api, monkeypatch):
    create = _patch(monkeypatch, "subjects", "create_subject", _subject())
    body = {
        "subject_type": "person",
        "codice_fiscale": "rssmra80a01h501u",
        "cognome": "Rossi",
        "nome": "Mario",
    }
    response = api.client.post(f"{URL}/soggetti", json=body)
    assert response.status_code == 201
    assert create.call_args.args[1].codice_fiscale == "RSSMRA80A01H501U"
    assert create.call_args.kwargs == {"actor_id": ADMIN}
    assert _committed(api)


def test_create_subject_conflict_rolls_back(api, monkeypatch):
    error = Conflict("Soggetto gia presente", detail={"subject_id": str(SUBJECT_ID)})
    _patch(monkeypatch, "subjects", "create_subject", error=error)
    body = {"subject_type": "company", "partita_iva": "01234567890", "ragione_sociale": "ACME"}
    response = api.client.post(f"{URL}/soggetti", json=body)
    assert response.status_code == 409
    assert response.json()["detail"] == {
        "message": "Soggetto gia presente",
        "detail": {"subject_id": str(SUBJECT_ID)},
    }
    assert _rolled_back(api) and not _committed(api)


def test_get_subject_detail(api, monkeypatch):
    detail = SubjectDetail(subject_id=SUBJECT_ID, subject_type="person", type_locked=False)
    read = _patch(monkeypatch, "subject_completion", "get_detail", detail)
    response = api.client.get(f"{URL}/soggetti/{SUBJECT_ID}/anagrafica")
    assert response.status_code == 200
    assert response.json()["type_locked"] is False
    assert read.call_args.args[1] == SUBJECT_ID


def test_complete_subject_commits(api, monkeypatch):
    complete = _patch(monkeypatch, "subject_completion", "complete_subject", _subject())
    body = {
        "subject_type": "person",
        "codice_fiscale": "rssmra80a01h501u",
        "cognome": "Rossi",
        "nome": "Mario",
    }
    response = api.client.put(f"{URL}/soggetti/{SUBJECT_ID}", json=body)
    assert response.status_code == 200
    assert complete.call_args.args[1] == SUBJECT_ID
    assert complete.call_args.args[2].codice_fiscale == "RSSMRA80A01H501U"
    assert complete.call_args.kwargs == {"actor_id": ADMIN}
    assert _committed(api)


def test_complete_subject_conflict_rolls_back(api, monkeypatch):
    error = Conflict("Soggetto gia presente", detail={"subject_id": str(DRAFT_ID)})
    _patch(monkeypatch, "subject_completion", "complete_subject", error=error)
    body = {"subject_type": "company", "partita_iva": "01234567890", "ragione_sociale": "ACME"}
    response = api.client.put(f"{URL}/soggetti/{SUBJECT_ID}", json=body)
    assert response.status_code == 409
    assert response.json()["detail"]["detail"] == {"subject_id": str(DRAFT_ID)}
    assert _rolled_back(api) and not _committed(api)


def test_check_subject_year(api, monkeypatch):
    _patch(monkeypatch, "subjects", "get_subject_option", _subject())
    _patch(monkeypatch, "subjects", "tax_key", "RSSMRA80A01H501U")
    check = SubjectYearCheck(
        codice_fiscale="RSSMRA80A01H501U", anno_tributario=2025, allowed=True, issues=[]
    )
    eligibility = _patch(monkeypatch, "eligibility", "check_subject_year", check)
    response = api.client.get(f"{URL}/soggetti/{SUBJECT_ID}/verifica", params={"anno": 2025})
    assert response.status_code == 200
    assert response.json()["allowed"] is True
    assert eligibility.call_args.args[1:] == ("RSSMRA80A01H501U", 2025)


def test_check_subject_without_tax_key(api, monkeypatch):
    _patch(monkeypatch, "subjects", "get_subject_option", _subject(codice_fiscale=None))
    _patch(monkeypatch, "subjects", "tax_key", None)
    eligibility = _patch(monkeypatch, "eligibility", "check_subject_year")
    response = api.client.get(f"{URL}/soggetti/{SUBJECT_ID}/verifica", params={"anno": 2025})
    assert response.status_code == 422
    assert "codice fiscale" in response.json()["detail"]["message"]
    eligibility.assert_not_called()


def test_check_subject_not_found(api, monkeypatch):
    _patch(monkeypatch, "subjects", "get_subject_option", error=NotFound("Soggetto non trovato"))
    response = api.client.get(f"{URL}/soggetti/{SUBJECT_ID}/verifica", params={"anno": 2025})
    assert response.status_code == 404
    assert response.json()["detail"] == {"message": "Soggetto non trovato", "detail": None}


@pytest.mark.parametrize("params", [{}, {"anno": 1800}, {"anno": 2300}])
def test_check_subject_validates_year(api, params):
    response = api.client.get(f"{URL}/soggetti/{SUBJECT_ID}/verifica", params=params)
    assert response.status_code == 422


# --- Particelle --------------------------------------------------------------------------------


def _parcel() -> ParcelOption:
    return ParcelOption(
        cat_particella_id=PARCEL_ID,
        comune_nome="ORISTANO",
        codice_catastale="G113",
        cod_comune_capacitas=None,
        sezione_catastale=None,
        foglio="12",
        particella="34",
        subalterno=None,
        superficie_mq=Decimal("1000"),
        num_distretto=None,
        utenza=None,
        available=True,
        conflicts=[],
    )


def test_search_parcels(api, monkeypatch):
    search = _patch(monkeypatch, "eligibility", "search_parcels", [_parcel()])
    params = {"anno": 2025, "comune": " G113 ", "foglio": " 12 ", "particella": "34"}
    response = api.client.get(f"{URL}/particelle", params=params)
    assert response.status_code == 200
    assert response.json()[0]["available"] is True
    assert search.call_args.args[1:] == (2025,)
    assert search.call_args.kwargs == {"comune": "G113", "foglio": "12", "particella": "34"}


def test_search_parcels_particella_optional(api, monkeypatch):
    search = _patch(monkeypatch, "eligibility", "search_parcels", [])
    params = {"anno": 2025, "comune": "G113", "foglio": "12"}
    assert api.client.get(f"{URL}/particelle", params=params).json() == []
    assert search.call_args.kwargs["particella"] is None


@pytest.mark.parametrize(
    "params",
    [
        {"anno": 2025, "comune": "G113"},
        {"anno": 2025, "foglio": "12"},
        {"comune": "G", "foglio": "1"},
    ],
)
def test_search_parcels_requires_filters(api, params):
    assert api.client.get(f"{URL}/particelle", params=params).status_code == 422


def test_search_parcels_maps_domain_error(api, monkeypatch):
    _patch(monkeypatch, "eligibility", "search_parcels", error=Invalid("Comune sconosciuto"))
    params = {"anno": 2025, "comune": "XXXX", "foglio": "12"}
    response = api.client.get(f"{URL}/particelle", params=params)
    assert response.status_code == 422
    assert response.json()["detail"]["message"] == "Comune sconosciuto"


# --- Calcolo e bozze ---------------------------------------------------------------------------


def test_calculate_does_not_commit(api, monkeypatch):
    preview = _patch(monkeypatch, "drafts", "preview", _draft(status="preview"))
    response = api.client.post(f"{URL}/calcolo", json=_draft_payload())
    assert response.status_code == 200
    assert response.json()["status"] == "preview"
    assert preview.call_args.args[1].anno_tributario == 2025
    assert not _committed(api)


def test_calculate_conflict(api, monkeypatch):
    detail = {"conflicts": [{"cat_particella_id": str(PARCEL_ID)}]}
    _patch(monkeypatch, "drafts", "preview", error=Conflict("Particella a ruolo", detail=detail))
    response = api.client.post(f"{URL}/calcolo", json=_draft_payload())
    assert response.status_code == 409
    assert response.json()["detail"]["detail"] == detail
    assert _rolled_back(api)


def test_calculate_validates_body(api, monkeypatch):
    preview = _patch(monkeypatch, "drafts", "preview", _draft())
    body = _draft_payload() | {"lines": []}
    assert api.client.post(f"{URL}/calcolo", json=body).status_code == 422
    preview.assert_not_called()


def test_list_drafts_filters(api, monkeypatch):
    summary = DraftSummary(
        id=DRAFT_ID,
        status="draft",
        anno_tributario=2025,
        codice_fiscale="RSSMRA80A01H501U",
        display_name="ROSSI MARIO",
        totale=Decimal("12.34"),
        notice_number=None,
        avviso_id=None,
        created_at=datetime(2026, 12, 10, tzinfo=UTC),
        confirmed_at=None,
    )
    listing = _patch(monkeypatch, "drafts", "list_drafts", [summary])
    response = api.client.get(f"{URL}/bozze", params={"status": "draft", "anno": 2025})
    assert response.status_code == 200
    assert response.json()[0]["totale"] == "12.34"
    assert listing.call_args.kwargs == {"status": "draft", "anno": 2025}


def test_list_drafts_without_filters(api, monkeypatch):
    listing = _patch(monkeypatch, "drafts", "list_drafts", [])
    assert api.client.get(f"{URL}/bozze").json() == []
    assert listing.call_args.kwargs == {"status": None, "anno": None}


def test_list_drafts_rejects_unknown_status(api):
    assert api.client.get(f"{URL}/bozze", params={"status": "boh"}).status_code == 422


def test_create_draft_returns_201_and_commits(api, monkeypatch):
    create = _patch(monkeypatch, "drafts", "create_draft", _draft())
    response = api.client.post(f"{URL}/bozze", json=_draft_payload())
    assert response.status_code == 201
    assert response.json()["id"] == str(DRAFT_ID)
    assert create.call_args.kwargs == {"actor_id": ADMIN}
    assert _committed(api)


def test_get_draft(api, monkeypatch):
    get = _patch(monkeypatch, "drafts", "get_draft", _draft())
    response = api.client.get(f"{URL}/bozze/{DRAFT_ID}")
    assert response.status_code == 200
    assert get.call_args.args[1] == DRAFT_ID


def test_get_draft_not_found(api, monkeypatch):
    _patch(monkeypatch, "drafts", "get_draft", error=NotFound("Bozza non trovata"))
    assert api.client.get(f"{URL}/bozze/{DRAFT_ID}").status_code == 404


def test_get_draft_rejects_bad_id(api):
    assert api.client.get(f"{URL}/bozze/not-a-uuid").status_code == 422


def test_update_draft_commits(api, monkeypatch):
    update = _patch(monkeypatch, "drafts", "update_draft", _draft())
    response = api.client.put(f"{URL}/bozze/{DRAFT_ID}", json=_draft_payload())
    assert response.status_code == 200
    assert update.call_args.args[1] == DRAFT_ID
    assert update.call_args.kwargs == {"actor_id": ADMIN}
    assert _committed(api)


def test_discard_draft_commits(api, monkeypatch):
    discard = _patch(monkeypatch, "drafts", "discard_draft", _draft(status="discarded"))
    response = api.client.delete(f"{URL}/bozze/{DRAFT_ID}")
    assert response.status_code == 200
    assert response.json()["status"] == "discarded"
    assert discard.call_args.kwargs == {"actor_id": ADMIN}
    assert _committed(api)


def test_confirm_draft_commits(api, monkeypatch):
    confirm = _patch(monkeypatch, "confirmation", "confirm_draft", _draft(status="confirmed"))
    response = api.client.post(f"{URL}/bozze/{DRAFT_ID}/conferma")
    assert response.status_code == 200
    assert response.json()["status"] == "confirmed"
    assert confirm.call_args.kwargs == {"actor_id": ADMIN}
    assert _committed(api)


@pytest.mark.parametrize(
    ("module", "name", "method", "path", "error", "code"),
    [
        ("drafts", "create_draft", "post", "/bozze", Conflict("Avviso esistente"), 409),
        ("drafts", "update_draft", "put", f"/bozze/{DRAFT_ID}", Invalid("Bozza confermata"), 422),
        ("drafts", "discard_draft", "delete", f"/bozze/{DRAFT_ID}", NotFound("Assente"), 404),
        (
            "confirmation",
            "confirm_draft",
            "post",
            f"/bozze/{DRAFT_ID}/conferma",
            Conflict("X"),
            409,
        ),
        ("rates", "upsert_rate", "put", "/aliquote/2025", CreaAvvisoError("Generico"), 422),
    ],
)
def test_write_errors_roll_back(api, monkeypatch, module, name, method, path, error, code):
    _patch(monkeypatch, module, name, error=error)
    body = _draft_payload()
    if module == "rates":
        body = {"aliquota_0648": "0.003042", "aliquota_0985": "0.002172"}
    response = api.client.request(method, f"{URL}{path}", json=body)
    assert response.status_code == code
    assert response.json()["detail"]["message"] == error.message
    assert _rolled_back(api) and not _committed(api)


# --- Documento ---------------------------------------------------------------------------------


def test_download_document(api, monkeypatch):
    _patch(monkeypatch, "confirmation", "document", (b"%PDF-1.4 avviso", "avviso 2025 è.pdf"))
    response = api.client.get(f"{URL}/bozze/{DRAFT_ID}/documento", headers=_headers(VIEWER))
    assert response.status_code == 200
    assert response.content == b"%PDF-1.4 avviso"
    assert response.headers["content-type"] == "application/pdf"
    assert response.headers["content-disposition"] == (
        "attachment; filename*=UTF-8''avviso%202025%20%C3%A8.pdf"
    )
    assert response.headers["cache-control"] == "private, no-store"


def test_download_document_not_confirmed(api, monkeypatch):
    _patch(monkeypatch, "confirmation", "document", error=NotFound("Avviso non confermato"))
    response = api.client.get(f"{URL}/bozze/{DRAFT_ID}/documento")
    assert response.status_code == 404
    assert response.json()["detail"]["message"] == "Avviso non confermato"


def test_routes_registered_under_ruolo_prefix():
    paths = {route.path for route in ruolo_router.routes}
    assert {"/crea-avviso/aliquote", "/crea-avviso/bozze/{draft_id}/documento"} <= paths


# --- End to end (real services) ----------------------------------------------------------------


@pytest.fixture
def e2e(tmp_path) -> Iterator[SimpleNamespace]:
    engine = _engine()
    try:
        for api in _api(engine):
            with api.factory() as db:
                subject = add_person(db, tmp_path)
                add_rate(db, 2025)
                batch = add_capacitas_batch(db, 2025)
                parcel = add_parcel(db, "1", "100")
                add_utenza(db, batch, parcel, sup_irrigabile_mq=Decimal("100000.00"))
                db.commit()
                api.subject_id, api.parcel_id = subject.id, parcel.id
            yield api
    finally:
        engine.dispose()


def test_end_to_end_calculation_and_draft(e2e):
    body = {
        "anno_tributario": 2025,
        "subject_id": str(e2e.subject_id),
        "lines": [{"cat_particella_id": str(e2e.parcel_id)}],
    }
    check = e2e.client.get(f"{URL}/soggetti/{e2e.subject_id}/verifica", params={"anno": 2025})
    assert check.status_code == 200, check.text
    assert check.json()["allowed"] is True

    preview = e2e.client.post(f"{URL}/calcolo", json=body)
    assert preview.status_code == 200, preview.text
    assert preview.json()["status"] == "preview"
    assert (preview.json()["totale_0648"], preview.json()["totale_0985"]) == ("304.20", "217.20")

    created = e2e.client.post(f"{URL}/bozze", json=body)
    assert created.status_code == 201, created.text
    draft_id = created.json()["id"]
    assert created.json()["status"] == "draft"

    listing = e2e.client.get(f"{URL}/bozze", params={"anno": 2025, "status": "draft"})
    assert listing.status_code == 200, listing.text
    assert [row["id"] for row in listing.json()] == [draft_id]
    assert e2e.client.get(f"{URL}/bozze/{draft_id}").json()["totale"] == preview.json()["totale"]

    again = e2e.client.post(f"{URL}/bozze", json=body)
    assert again.status_code == 409, again.text
    assert again.json()["detail"]["message"]
