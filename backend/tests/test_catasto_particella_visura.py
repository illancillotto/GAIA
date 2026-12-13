from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.core.database import Base, get_db
from app.core.security import create_access_token
from app.main import app
from app.models.application_user import ApplicationUser
from app.models.catasto import CatastoBatch, CatastoDocument, CatastoVisuraRequest
from app.models.catasto_phase1 import CatParticella


@pytest.fixture
def archive():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)

    def override_db():
        with Session(engine) as db:
            yield db

    with Session(engine) as db:
        db.add_all(
            ApplicationUser(
                id=user_id,
                username=f"user-{user_id}",
                email=f"{user_id}@test.local",
                password_hash="unused",
            )
            for user_id in (1, 2)
        )
        db.commit()
        client = TestClient(app)
        app.dependency_overrides[get_db] = override_db
        try:
            yield db, client
        finally:
            app.dependency_overrides.pop(get_db)
            client.close()
    engine.dispose()


def _headers(user_id: int) -> dict[str, str]:
    return {"Authorization": f"Bearer {create_access_token(str(user_id), 'viewer', ['catasto'])}"}


def _archive_document(
    db: Session,
    path: Path,
    *,
    age: int = 0,
    user_id: int = 1,
    code: str = "E972#MARRUBIU#0#0",
    section: str | None = None,
    search_mode: str = "immobile",
    catasto: str = "Terreni",
    foglio: str = "012",
    particella: str = "0494",
    subalterno: str | None = None,
) -> CatastoDocument:
    batch_id = uuid4()
    request_id = uuid4()
    db.add(CatastoBatch(id=batch_id, user_id=user_id, total_items=1))
    db.add(
        CatastoVisuraRequest(
            id=request_id,
            batch_id=batch_id,
            user_id=user_id,
            row_index=1,
            comune_codice=code,
            sezione=section,
            search_mode=search_mode,
            status="completed",
        )
    )
    document = CatastoDocument(
        request_id=request_id,
        user_id=user_id,
        search_mode=search_mode,
        catasto=catasto,
        foglio=foglio,
        particella=particella,
        subalterno=subalterno,
        tipo_visura="Sintetica",
        filename=path.name,
        filepath=str(path),
        created_at=datetime.now(UTC) - timedelta(days=age),
    )
    db.add(document)
    return document


def test_particella_returns_latest_available_authorized_sister_pdf(archive, tmp_path):
    db, client = archive
    parcel = CatParticella(
        cod_comune_capacitas=1, codice_catastale="E972", foglio="12", particella="494"
    )
    pdf = tmp_path / "visura.pdf"
    pdf.write_bytes(b"%PDF-1.4 fixture")
    db.add(parcel)
    latest = _archive_document(db, pdf, age=1, code="e972 ")
    _archive_document(db, pdf, age=2)
    _archive_document(db, tmp_path / "missing.pdf")
    for unrelated in (
        {"code": "E972A#MARRUBIU#0#0"},
        {"code": "L122#TERRALBA#0#0"},
        {"section": "A"},
        {"subalterno": "1"},
        {"foglio": "13"},
        {"particella": "495"},
        {"search_mode": "soggetto"},
        {"catasto": "Fabbricati"},
        {"user_id": 2},
    ):
        _archive_document(db, pdf, **unrelated)
    db.commit()

    response = client.get(f"/catasto/particelle/{parcel.id}/visura-sister", headers=_headers(1))

    assert response.status_code == 200
    assert response.json() == {"id": str(latest.id), "created_at": latest.created_at.isoformat()}
    download_path = f"/catasto/documents/{latest.id}/download"
    assert client.get(download_path, headers=_headers(1)).content == pdf.read_bytes()
    assert client.get(download_path, headers=_headers(2)).status_code == 404


def test_visura_matches_sister_code_and_exact_normalized_section_and_subalterno(archive, tmp_path):
    db, client = archive
    parcel = CatParticella(
        cod_comune_capacitas=1,
        codice_catastale=" E972 ",
        sezione_catastale=" A ",
        foglio="12",
        particella="494",
        subalterno="03",
    )
    pdf = tmp_path / "visura.pdf"
    pdf.write_bytes(b"%PDF-1.4 fixture")
    db.add(parcel)
    matched = _archive_document(db, pdf, age=1, section=" a ", subalterno="003")
    _archive_document(db, pdf, section="B", subalterno="3")
    _archive_document(db, pdf, section="A", subalterno="4")
    db.commit()

    lookup_path = f"/catasto/particelle/{parcel.id}/visura-sister"
    response = client.get(lookup_path, headers=_headers(1))
    assert response.status_code == 200
    assert response.json()["id"] == str(matched.id)

    viewer_metadata = client.get(f"/catasto/documents/{matched.id}", headers=_headers(1))
    assert viewer_metadata.status_code == 200
    assert viewer_metadata.json()["filename"] == pdf.name

    other_user_lookup = client.get(lookup_path, headers=_headers(2))
    assert other_user_lookup.status_code == 200
    assert other_user_lookup.json() is None


def test_particella_returns_no_document_without_matching_file_or_code(archive, tmp_path):
    db, client = archive
    parcel = CatParticella(
        cod_comune_capacitas=1, codice_catastale="E972", foglio="12", particella="494"
    )
    without_code = CatParticella(cod_comune_capacitas=1, foglio="12", particella="494")
    db.add_all([parcel, without_code])
    _archive_document(db, tmp_path / "absent.pdf")
    db.commit()

    for parcel_id in (parcel.id, without_code.id):
        response = client.get(f"/catasto/particelle/{parcel_id}/visura-sister", headers=_headers(1))
        assert response.status_code == 200
        assert response.json() is None

    assert client.get(f"/catasto/particelle/{parcel.id}/visura-sister").status_code == 401
    assert (
        client.get(f"/catasto/particelle/{uuid4()}/visura-sister", headers=_headers(1)).status_code
        == 404
    )


@pytest.mark.parametrize("module", ["catasto", "ruolo"])
def test_shared_visura_uses_current_module_grants(archive, tmp_path, module):
    db, client = archive
    reader = db.get(ApplicationUser, 2)
    setattr(reader, f"module_{module}", True)
    parcel = CatParticella(
        cod_comune_capacitas=1, codice_catastale="E972", foglio="12", particella="494"
    )
    pdf = tmp_path / "archiviata.pdf"
    pdf.write_bytes(b"%PDF-1.4 shared")
    db.add(parcel)
    doc = _archive_document(db, pdf)
    db.commit()

    headers = _headers(reader.id)
    detail = f"/catasto/documents/{doc.id}"
    lookup = f"/catasto/particelle/{parcel.id}/visura-sister"
    assert client.get(lookup, headers=headers).json()["id"] == str(doc.id)
    assert client.get(detail, headers=headers).json()["id"] == str(doc.id)
    assert client.get(f"{detail}/download", headers=headers).content == pdf.read_bytes()
    assert client.get("/catasto/documents", headers=headers).json() == []
    assert (
        client.post(
            "/catasto/documents/download", headers=headers, json={"document_ids": [str(doc.id)]}
        ).status_code
        == 404
    )

    pdf.unlink()
    assert (
        client.get(f"{detail}/download", headers=headers).json()["detail"]
        == "Stored PDF document is missing"
    )
    setattr(reader, f"module_{module}", False)
    db.commit()
    assert client.get(detail, headers=headers).status_code == 404
    assert client.get(f"{detail}/download", headers=headers).status_code == 404
    assert client.get(detail).status_code == 401


def test_personal_archive_date_filters_and_empty_selection(archive, tmp_path):
    from app.services.catasto_documents import list_documents_by_ids_for_user

    db, client = archive
    doc = _archive_document(db, tmp_path / "archiviata.pdf")
    _archive_document(db, tmp_path / "precedente.pdf", age=10)
    db.commit()
    assert list_documents_by_ids_for_user(db, 1, []) == []
    params = {
        "created_from": (doc.created_at - timedelta(days=1)).isoformat(),
        "created_to": (doc.created_at + timedelta(days=1)).isoformat(),
    }
    result = client.get("/catasto/documents/search", params=params, headers=_headers(1))
    assert [item["id"] for item in result.json()] == [str(doc.id)]


def test_comuni_remain_administered_independently_of_shared_visure(archive):
    db, client = archive
    headers = _headers(1)
    first = {"nome": "Primo", "codice_sister": "A001"}
    second = {"nome": "Secondo", "codice_sister": "A002"}
    url = "/catasto/comuni"
    user = db.get(ApplicationUser, 1)
    user.module_catasto = True
    db.commit()
    assert client.post(url, json=first, headers=headers).status_code == 403
    user.role = "admin"
    db.commit()
    created = client.post(url, json=first, headers=headers)
    assert created.status_code == 201
    detail = f"{url}/{created.json()['id']}"
    assert client.put(detail, json=second, headers=headers).json()["nome"] == "Secondo"
    assert client.post(url, json=second, headers=headers).status_code == 409
    assert client.post(url, json=first, headers=headers).status_code == 201
    assert client.put(detail, json=first, headers=headers).status_code == 409
    assert client.put(f"{url}/99999", json=first, headers=headers).status_code == 404
