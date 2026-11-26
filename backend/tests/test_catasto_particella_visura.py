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
