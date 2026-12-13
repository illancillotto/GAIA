"""Characterization of the snapshot item payload written by ``create_import_snapshot`` (R785).

Every preview subject becomes one ``AnagraficaImportJobItem`` whose ``payload_json``
mirrors the preview subject field by field (key order included), with nested
documents serialized the same way. Synthetic folder names only.
"""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.utenze.models import AnagraficaImportJobItem
from app.modules.utenze.services.import_service import (
    AnagraficaImportPreviewService,
    create_import_snapshot,
)
from tests.test_utenze_import_service_coverage_r148 import (
    ROOT,
    FakeNasConnector,
    create_user,
    db_session,  # noqa: F401 - pytest fixture reused from the R148 module
    dirs_cmd,
    files_cmd,
    session_factory,  # noqa: F401 - pytest fixture reused from the R148 module
)

PERSON = "/archive/O/Orru_Anna_RRONNA80A41H501X"
COMPANY = "/archive/O/Olati_Srl_14542661005"

PDF_DOCUMENT = {
    "filename": "a.pdf",
    "relative_path": "a.pdf",
    "nas_path": f"{PERSON}/a.pdf",
    "extension": ".pdf",
    "is_pdf": True,
    "doc_type": "altro",
    "classification_source": "auto",
    "warnings": [],
}
PNG_DOCUMENT = {
    "filename": "b.png",
    "relative_path": "sub/b.png",
    "nas_path": f"{PERSON}/sub/b.png",
    "extension": ".png",
    "is_pdf": False,
    "doc_type": "altro",
    "classification_source": "auto",
    "warnings": ["unsupported_preview_extension"],
}
PERSON_PAYLOAD = {
    "folder_name": "Orru_Anna_RRONNA80A41H501X",
    "letter": "O",
    "nas_folder_path": PERSON,
    "source_name_raw": "Orru_Anna_RRONNA80A41H501X",
    "subject_type": "person",
    "requires_review": True,
    "confidence": 0.98,
    "cognome": "Orru",
    "nome": "Anna",
    "codice_fiscale": "RRONNA80A41H501X",
    "ragione_sociale": None,
    "partita_iva": None,
    "warnings": ["nested_directories_detected", "non_pdf_files_present"],
    "documents": [PDF_DOCUMENT, PNG_DOCUMENT],
}
COMPANY_PAYLOAD = {
    "folder_name": "Olati_Srl_14542661005",
    "letter": "O",
    "nas_folder_path": COMPANY,
    "source_name_raw": "Olati_Srl_14542661005",
    "subject_type": "company",
    "requires_review": False,
    "confidence": 0.95,
    "cognome": None,
    "nome": None,
    "codice_fiscale": None,
    "ragione_sociale": "Olati Srl",
    "partita_iva": "14542661005",
    "warnings": [],
    "documents": [],
}


def _snapshot_payloads(db: Session) -> list[dict]:
    items = db.scalars(
        select(AnagraficaImportJobItem).order_by(AnagraficaImportJobItem.folder_name)
    ).all()
    return [item.payload_json for item in items]


def test_snapshot_item_payload_mirrors_preview_subject(db_session: Session) -> None:  # noqa: F811
    connector = FakeNasConnector(
        {
            dirs_cmd("/archive/O"): f"{COMPANY}\n{PERSON}",
            files_cmd(PERSON): f"{PERSON}/a.pdf\n{PERSON}/sub/b.png",
            files_cmd(COMPANY): "",
        }
    )
    user = create_user(db_session)

    create_import_snapshot(
        db_session, user, "O", service=AnagraficaImportPreviewService(connector, archive_root=ROOT)
    )

    company, person = _snapshot_payloads(db_session)
    assert person == PERSON_PAYLOAD
    assert list(person) == list(PERSON_PAYLOAD)
    assert [list(document) for document in person["documents"]] == [
        list(PDF_DOCUMENT),
        list(PNG_DOCUMENT),
    ]
    assert company == COMPANY_PAYLOAD
    assert list(company) == list(COMPANY_PAYLOAD)
    assert connector.closed == 1
