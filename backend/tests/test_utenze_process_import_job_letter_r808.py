"""Characterization of the letter reported by ``process_import_job`` (R808).

The run result reports the job letter when it is stored, otherwise the scope
derived from the ``letter`` argument (normalized, or ``ALL`` when absent).
Synthetic in-memory SQLite and a fake NAS connector only.
"""

import uuid
from collections.abc import Iterator

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.security import hash_password
from app.db.base import Base
from app.models.application_user import ApplicationUser, ApplicationUserRole
from app.modules.utenze.models import AnagraficaImportJob
from app.modules.utenze.services.import_service import (
    AnagraficaImportPreviewService,
    process_import_job,
)


class FakeNasConnector:
    def __init__(self) -> None:
        self.closed = 0

    def run_command(self, command: str) -> str:
        raise AssertionError(f"unexpected NAS command: {command}")

    def close(self) -> None:
        self.closed += 1


@pytest.fixture
def db_session() -> Iterator[Session]:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(bind=engine)
    session = sessionmaker(bind=engine, autocommit=False, autoflush=False)()
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


def _create_user(db: Session) -> ApplicationUser:
    user = ApplicationUser(
        username="r808_admin",
        email="r808_admin@example.local",
        password_hash=hash_password("secret123"),
        role=ApplicationUserRole.ADMIN.value,
        is_active=True,
        module_accessi=True,
        module_utenze=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


@pytest.mark.parametrize(
    ("job_letter", "letter_argument", "expected_letter"),
    [
        ("B", "o", "B"),
        ("B", None, "B"),
        (None, " o ", "O"),
        (None, None, "ALL"),
        (None, "", "ALL"),
    ],
)
def test_process_import_job_reports_job_letter_or_argument_scope(
    db_session: Session,
    job_letter: str | None,
    letter_argument: str | None,
    expected_letter: str,
) -> None:
    user = _create_user(db_session)
    job = AnagraficaImportJob(
        requested_by_user_id=user.id,
        letter=job_letter,
        status="pending",
        total_folders=0,
        log_json={"warnings": [], "errors": [], "items": []},
    )
    db_session.add(job)
    db_session.commit()
    connector = FakeNasConnector()

    result = process_import_job(
        db_session,
        user,
        job.id,
        letter_argument,
        service=AnagraficaImportPreviewService(connector, archive_root="/archive"),
    )

    assert result.job_id == job.id
    assert result.letter == expected_letter
    assert result.status == "completed"
    assert (result.imported_ok, result.imported_errors, result.warning_count) == (0, 0, 0)
    assert (result.created_subjects, result.updated_subjects) == (0, 0)
    assert (result.created_documents, result.updated_documents) == (0, 0)
    assert connector.closed == 1


def test_process_import_job_rejects_invalid_letter_before_touching_the_job(
    db_session: Session,
) -> None:
    user = _create_user(db_session)

    with pytest.raises(ValueError, match="letter must be a single alphabetical character"):
        process_import_job(
            db_session,
            user,
            uuid.uuid4(),
            "ab",
            service=AnagraficaImportPreviewService(FakeNasConnector(), archive_root="/archive"),
        )
