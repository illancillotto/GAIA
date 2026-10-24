"""Characterization of preview warning counts across the utenze import paths (R637).

A folder with a nested non-PDF file yields two subject warnings
(``nested_directories_detected``, ``non_pdf_files_present``) and one document
warning (``unsupported_preview_extension``): every import path must persist 3.
"""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.utenze.models import (
    AnagraficaAuditLog,
    AnagraficaImportJob,
    AnagraficaImportJobItem,
)
from app.modules.utenze.services.import_service import (
    AnagraficaImportPreviewService,
    create_import_snapshot,
    import_existing_registry_subjects,
    import_subject_from_existing_registry,
    run_import,
)
from tests.test_utenze_import_service_coverage_r148 import (
    ROOT,
    FakeNasConnector,
    add_company,
    create_user,
    db_session,  # noqa: F401 - pytest fixture reused from the R148 module
    dirs_cmd,
    files_cmd,
    session_factory,  # noqa: F401 - pytest fixture reused from the R148 module
)

FOLDER = "/archive/O/Olati_Srl_14542661005"
SUBJECT_WARNINGS = 3


def _service() -> AnagraficaImportPreviewService:
    connector = FakeNasConnector(
        {dirs_cmd("/archive/O"): FOLDER, files_cmd(FOLDER): f"{FOLDER}/a.pdf\n{FOLDER}/sub/b.png"}
    )
    return AnagraficaImportPreviewService(connector, archive_root=ROOT)


def _item_warning_counts(db: Session) -> list[int]:
    return list(db.scalars(select(AnagraficaImportJobItem.warning_count)).all())


def test_snapshot_counts_preview_and_subject_warnings(db_session: Session) -> None:  # noqa: F811
    user = create_user(db_session)

    result = create_import_snapshot(db_session, user, "O", service=_service())

    assert result.warning_count == 1 + SUBJECT_WARNINGS
    assert db_session.scalars(select(AnagraficaImportJob.warning_count)).all() == [4]
    assert _item_warning_counts(db_session) == [SUBJECT_WARNINGS]


def test_letter_import_persists_subject_warning_count(db_session: Session) -> None:  # noqa: F811
    user = create_user(db_session)

    run_import(db_session, user, "O", service=_service())

    assert _item_warning_counts(db_session) == [SUBJECT_WARNINGS]


def test_single_subject_registry_import_reports_warning_count(db_session: Session) -> None:  # noqa: F811
    user = create_user(db_session)
    subject = add_company(db_session, "Olati Srl", "Olati Srl", "14542661005", None)
    subject.nas_folder_path = FOLDER
    db_session.commit()

    result = import_subject_from_existing_registry(db_session, user, subject.id, service=_service())

    assert result.warning_count == SUBJECT_WARNINGS
    audit = db_session.scalars(select(AnagraficaAuditLog)).one()
    assert audit.diff_json["warning_count"] == SUBJECT_WARNINGS


def test_bulk_registry_import_persists_subject_warning_count(db_session: Session) -> None:  # noqa: F811
    user = create_user(db_session)
    subject = add_company(db_session, "Olati Srl", "Olati Srl", "14542661005", None)
    subject.nas_folder_path = FOLDER
    db_session.commit()

    result = import_existing_registry_subjects(db_session, user, service=_service())

    assert (result.status, result.imported_ok, result.warning_count) == (
        "completed",
        1,
        SUBJECT_WARNINGS,
    )
    assert _item_warning_counts(db_session) == [SUBJECT_WARNINGS]
