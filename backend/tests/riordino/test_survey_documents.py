"""Indagine documents: letters, declarations and signed scans. All data are invented."""

from __future__ import annotations

import base64
import subprocess
import uuid
from collections.abc import Generator
from datetime import date
from io import BytesIO
from types import SimpleNamespace

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from pypdf import PdfReader, PdfWriter
from pypdf.generic import DictionaryObject, NameObject
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.deps import require_active_user
from app.core.database import get_db
from app.core.security import hash_password
from app.db.base import Base
from app.models.application_user import ApplicationUser
from app.models.section_permission import Section
from app.modules.riordino.models import (
    RiordinoSurvey,
    RiordinoSurveyContact,
    RiordinoSurveyContactParcel,
    RiordinoSurveyDeclaration,
    RiordinoSurveyParcel,
)
from app.modules.riordino.routes.survey_documents import router
from app.modules.riordino.services import (
    survey_declaration,
    survey_documents,
    survey_letter,
    survey_pdf,
    survey_signed_scan,
)

PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
)
needs_chromium = pytest.mark.skipif(
    not survey_pdf._find_chromium_binary(), reason="Chromium not installed"
)
XSS = "<script>alert(1)</script>"

engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
TestingSession = sessionmaker(bind=engine, autoflush=False)
api = FastAPI()
api.include_router(router, prefix="/surveys")
client = TestClient(api)


def _pdf(pages: int = 1) -> bytes:
    writer = PdfWriter()
    for _ in range(pages):
        writer.add_blank_page(595, 842)
    output = BytesIO()
    writer.write(output)
    return output.getvalue()


def _contact(**values) -> RiordinoSurveyContact:
    data = {
        "tax_code": "RSSMRA60A01L122X",
        "kind": "PF",
        "display_name": "ROSSI MARIO",
        "birth_date": date(1960, 1, 1),
        "birth_place": "Terralba",
        "address": "VIA DELLE PROVE 11",
        "city": "Terralba",
        "cap": "09098",
        "province": "OR",
        "deceased": False,
        "selected_for_letter": True,
    }
    return RiordinoSurveyContact(**(data | values))


def _text(pdf: bytes) -> str:
    content = "".join(page.extract_text() for page in PdfReader(BytesIO(pdf)).pages)
    return " ".join(content.split())


@pytest.fixture
def db() -> Generator[Session, None, None]:
    Base.metadata.create_all(bind=engine)
    with TestingSession() as session:
        session.add(
            ApplicationUser(
                id=1,
                username="admin",
                email="admin@example.local",
                password_hash=hash_password("secret123"),
                role="super_admin",
                is_active=True,
                module_riordino=True,
            )
        )
        for key in ("riordino.indagini", "riordino.indagini.manage"):
            session.add(Section(module="riordino", key=key, label=key, min_role="viewer"))
        session.commit()
        api.dependency_overrides[get_db] = lambda: session
        api.dependency_overrides[require_active_user] = lambda: session.get(ApplicationUser, 1)
        yield session
    api.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)


@pytest.fixture
def survey(db: Session) -> RiordinoSurvey:
    row = RiordinoSurvey(title="Prova", district_code="28", created_by=1)
    db.add(row)
    db.commit()
    return row


@pytest.fixture
def contact(db: Session, survey: RiordinoSurvey) -> RiordinoSurveyContact:
    row = _contact(survey_id=survey.id)
    parcel = RiordinoSurveyParcel(survey_id=survey.id, comune="Uras", foglio="8", particella="12")
    db.add_all((row, parcel))
    db.flush()
    db.add(RiordinoSurveyContactParcel(contact_id=row.id, parcel_id=parcel.id))
    db.commit()
    return row


@pytest.fixture
def printed(monkeypatch) -> list[str]:
    """Replace Chromium: keep the HTML and answer one page per letter."""
    documents: list[str] = []

    def fake(document: str) -> bytes:
        documents.append(document)
        return _pdf(max(1, document.count('<section class="letter">')))

    for module in (survey_letter, survey_declaration):
        monkeypatch.setattr(module, "html_to_pdf", fake)
    return documents


def _url(contact: RiordinoSurveyContact, tail: str) -> str:
    return f"/surveys/{contact.survey_id}/contacts/{contact.id}/{tail}"


# Real Chromium run: layout and number of pages.


@needs_chromium
def test_documents_printed_by_chromium() -> None:
    survey = SimpleNamespace(letter_config={"protocol_number": "123"}, declaration_config={})
    long_name = "SOCIETA AGRICOLA DI PROVA CON UNA DENOMINAZIONE LUNGA " * 5
    letters = survey_documents.render_letters(
        survey, [_contact(), _contact(display_name=long_name)]
    )
    assert len(PdfReader(BytesIO(letters)).pages) == 2
    assert "Gentile Utente" in _text(letters)

    parcels = [
        RiordinoSurveyParcel(comune="Uras", foglio="8", particella=str(number))
        for number in range(120)
    ]
    short = survey_documents.render_declaration(survey, _contact(), parcels[:2], None)
    assert len(PdfReader(BytesIO(short)).pages) == 2
    long = survey_documents.render_declaration(survey, _contact(), parcels, None)
    assert len(PdfReader(BytesIO(long)).pages) == 3
    assert "part. 119" in _text(long)

    scan = survey_signed_scan.signed_scan_to_pdf(PNG)
    assert scan.startswith(b"%PDF-")
    with pytest.raises(HTTPException, match="danneggiato"):
        survey_signed_scan.signed_scan_to_pdf(PNG[:20] + b"broken IEND")


@needs_chromium
def test_long_texts_do_not_fit_one_page() -> None:
    survey = SimpleNamespace(letter_config={"intro": "parola " * 3000})
    with pytest.raises(HTTPException, match="non entra in una pagina"):
        survey_documents.render_letter(survey, _contact())


def test_letters_on_more_pages_than_people_are_refused(monkeypatch) -> None:
    monkeypatch.setattr(survey_letter, "html_to_pdf", lambda _document: _pdf(2))
    survey = SimpleNamespace(letter_config={})
    with pytest.raises(HTTPException) as error:
        survey_documents.render_letter(survey, _contact())
    assert error.value.status_code == 422


# Letters.


def test_letter_shows_protocol_recipient_and_escapes(db, survey, contact, printed) -> None:
    contact.display_name = XSS
    survey.letter_config = {
        "protocol_number": "123",
        "protocol_date": "2026-12-21",
        "subject": XSS,
        "table": {"headers": [], "rows": []},
        "contacts": "",
    }
    db.commit()
    response = client.get(
        f"/surveys/{survey.id}/letter.pdf", params={"contact_id": str(contact.id)}
    )
    assert response.status_code == 200
    assert response.headers["content-type"] == "application/pdf"
    assert response.headers["x-content-type-options"] == "nosniff"
    assert "N° Prot. 123 del 21/12/2026" in printed[0]
    assert "VIA DELLE PROVE 11" in printed[0]
    assert "09098 Terralba (OR)" in printed[0]
    assert XSS not in printed[0]
    assert "<table>" not in printed[0]


def test_letter_preview_without_contact_and_protocol(survey, printed, db) -> None:
    assert client.get(f"/surveys/{survey.id}/letter.pdf").status_code == 200
    assert "N° Prot. </div>" in printed[0]
    assert '<div class="name">' not in printed[0]
    assert "8, 9, 10, 11, 13, 14, 15, 20, 21" in printed[0]


def test_default_letter_names_nobody() -> None:
    config = survey_documents.default_letter_config()
    assert config["signatory"] == config["internal_note"] == config["protocol_number"] == ""


def test_letters_only_for_people_who_can_receive_them(db, survey, contact, printed) -> None:
    contact.province = None
    db.add_all(
        (
            _contact(survey_id=survey.id, tax_code="A", display_name="DECEDUTO", deceased=True),
            _contact(survey_id=survey.id, tax_code="B", display_name="SENZA VIA", address=" "),
            _contact(
                survey_id=survey.id, tax_code="C", display_name="ESCLUSO", selected_for_letter=False
            ),
        )
    )
    db.commit()
    assert client.get(f"/surveys/{survey.id}/letters.pdf").status_code == 200
    assert printed[0].count('<section class="letter">') == 1
    assert "ROSSI MARIO" in printed[0]

    contact.selected_for_letter = False
    db.commit()
    assert client.get(f"/surveys/{survey.id}/letters.pdf").status_code == 409


def test_many_letters_are_printed_in_few_runs(printed) -> None:
    survey = SimpleNamespace(letter_config=None)
    pdf = survey_documents.render_letters(survey, [_contact()] * 205)
    assert len(PdfReader(BytesIO(pdf)).pages) == 205
    assert len(printed) == 3


# Declarations.


def test_declaration_is_prefilled_and_boxes_follow_the_record(db, survey, contact, printed) -> None:
    assert client.get(_url(contact, "declaration.pdf")).status_code == 200
    assert "Uras foglio 8 part. 12" in printed[0]
    assert "01/01/1960" in printed[0]
    assert '<span class="box">X</span>' not in printed[0]

    body = {
        "parcels_text": f"Maglia 1\n\n{XSS}",
        "provenance": "Donazione",
        "possession_over_20_years": True,
        "place": "Uras",
        "signed_on": "2027-01-12",
        "official_name": "Nome Prova",
    }
    saved = client.put(_url(contact, "declaration"), json=body)
    assert saved.status_code == 200
    assert saved.json()["has_signed_pdf"] is False
    assert db.query(RiordinoSurveyDeclaration).one().updated_by == 1

    client.get(_url(contact, "declaration.pdf"))
    assert printed[1].count('<span class="box">X</span>') == 1
    assert "Maglia 1" in printed[1]
    assert "Uras foglio 8" not in printed[1]
    assert "12/01/2027" in printed[1]
    assert XSS not in printed[1]

    again = client.put(_url(contact, "declaration"), json={"authorizes_merge": True})
    assert again.json()["id"] == saved.json()["id"]
    assert again.json()["possession_over_20_years"] is False


def test_declaration_leaves_lines_for_missing_data(printed) -> None:
    survey = SimpleNamespace(declaration_config=None)
    empty = _contact(birth_date=None, birth_place=None, address=None, city=None, province=None)
    survey_documents.render_declaration(survey, empty, [], None)
    assert 'in via <span class="blank"' in printed[0]

    survey_documents.render_declaration(survey, _contact(address="VIA PROVA"), [], None)
    assert 'VIA PROVA</span> n. <span class="blank"' in printed[1]


def test_company_declaration_asks_for_the_representative(printed) -> None:
    survey = SimpleNamespace(declaration_config={})
    company = _contact(kind="PG", display_name="AGRICOLA PROVA SRL", tax_code="00000000000")
    survey_documents.render_declaration(survey, company, [], None)
    assert 'legale rappresentante di <span class="value">AGRICOLA PROVA SRL' in printed[0]
    assert printed[0].count("AGRICOLA PROVA SRL") == 1


# Signed scans.


def test_signed_scan_is_stored_and_served(db, contact) -> None:
    assert client.get(_url(contact, "declaration/signed")).status_code == 404
    content = _pdf()
    response = client.post(
        _url(contact, "declaration/signed"), files={"file": ("..\\firma.PDF", content)}
    )
    assert response.status_code == 200
    assert response.json()["has_signed_pdf"] is True
    assert response.json()["signed_filename"] == "firma.pdf"
    served = client.get(_url(contact, "declaration/signed"))
    assert served.content == content
    assert served.headers["content-type"] == "application/pdf"


def test_scan_of_another_survey_is_not_served(db, contact) -> None:
    url = f"/surveys/{uuid.uuid4()}/contacts/{contact.id}/declaration/signed"
    assert client.get(url).status_code == 404


@pytest.mark.parametrize(
    ("content", "code"),
    [
        (b"<html><script>1</script></html>", 422),
        (b"%PDF-1.7 broken", 422),
        (PNG[:30], 422),
        (b"%PDF-" + b"0" * survey_signed_scan.MAX_BYTES, 413),
    ],
)
def test_bad_scans_are_refused(db, contact, content, code) -> None:
    files = {"file": ("firma.pdf", content, "application/pdf")}
    assert client.post(_url(contact, "declaration/signed"), files=files).status_code == code
    assert db.query(RiordinoSurveyDeclaration).count() == 0


def test_image_scan_becomes_a_pdf_page(monkeypatch) -> None:
    writer = PdfWriter()
    page = writer.add_blank_page(595, 842)
    image = DictionaryObject({NameObject("/Subtype"): NameObject("/Image")})
    page[NameObject("/Resources")] = DictionaryObject(
        {NameObject("/XObject"): DictionaryObject({NameObject("/I0"): image})}
    )
    output = BytesIO()
    writer.write(output)
    printed: list[str] = []

    def fake(document: str) -> bytes:
        printed.append(document)
        return output.getvalue()

    monkeypatch.setattr(survey_signed_scan, "html_to_pdf", fake)
    jpeg = b"\xff\xd8\xff" + b"0" + b"\xff\xd9"
    assert survey_signed_scan.signed_scan_to_pdf(jpeg) == output.getvalue()
    assert "data:image/jpeg;base64," in printed[0]

    monkeypatch.setattr(survey_signed_scan, "html_to_pdf", lambda _document: _pdf())
    with pytest.raises(HTTPException, match="danneggiato"):
        survey_signed_scan.signed_scan_to_pdf(PNG)


def test_print_returns_the_file(monkeypatch, tmp_path) -> None:
    result = tmp_path / "documento.pdf"
    result.write_bytes(_pdf())
    monkeypatch.setattr(survey_pdf, "_find_chromium_binary", lambda: "/usr/bin/chromium")
    monkeypatch.setattr(survey_pdf, "_render_gaia_html_to_pdf", lambda *_a, **_k: result)
    assert survey_pdf.html_to_pdf("<p>") == result.read_bytes()


def test_scan_without_a_name_gets_one() -> None:
    assert survey_signed_scan.signed_filename(None) == "dichiarazione-firmata.pdf"


# Chromium failures.


def test_missing_chromium_answers_503(monkeypatch) -> None:
    monkeypatch.setattr(survey_pdf, "_find_chromium_binary", lambda: None)
    with pytest.raises(HTTPException) as error:
        survey_pdf.html_to_pdf("<p>")
    assert error.value.status_code == 503


def test_failed_print_answers_503(monkeypatch) -> None:
    def fail(*_args, **_kwargs):
        raise subprocess.TimeoutExpired("chromium", 90)

    monkeypatch.setattr(survey_pdf, "_find_chromium_binary", lambda: "/usr/bin/chromium")
    monkeypatch.setattr(survey_pdf, "_render_gaia_html_to_pdf", fail)
    with pytest.raises(HTTPException) as error:
        survey_pdf.html_to_pdf("<p>")
    assert error.value.status_code == 503
