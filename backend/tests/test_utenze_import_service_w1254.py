"""Characterization of reset and manual-upload paths of the utenze import service (W1254).

Fixes which audit actions ``reset_anagrafica_data`` counts and deletes, and how
``create_manual_document`` releases the NAS connector on success and failure.
"""

import uuid
from collections.abc import Iterator
from pathlib import Path

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import settings
from app.core.security import hash_password
from app.db.base import Base
from app.models.application_user import ApplicationUser, ApplicationUserRole
from app.modules.utenze.models import AnagraficaAuditLog, AnagraficaDocument, AnagraficaSubject
from app.modules.utenze.services import import_service
from app.modules.utenze.services.import_service import (
    create_manual_document,
    reset_anagrafica_data,
)

RESET_ACTIONS = [
    "import_created",
    "import_updated",
    "import_from_registry",
    "bulk_import_from_registry",
    "document_updated",
    "document_deleted",
]
KEPT_ACTIONS = ["document_manual_uploaded", "manual_edit", "import_created_x"]
FOLDER = "/archive/R/Rossi_Mario_RSSMRA80A01H501U"


@pytest.fixture
def db_session() -> Iterator[Session]:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    factory = sessionmaker(bind=engine, autocommit=False, autoflush=False)
    Base.metadata.create_all(bind=engine)
    session = factory()
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


def _user(db: Session) -> ApplicationUser:
    user = ApplicationUser(
        username="w1254_admin",
        email="w1254_admin@example.local",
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


def _subject(db: Session, **fields: object) -> AnagraficaSubject:
    subject = AnagraficaSubject(source_name_raw="Rossi Mario", **fields)
    db.add(subject)
    db.commit()
    db.refresh(subject)
    return subject


@pytest.mark.parametrize(
    ("actions", "expected_deleted", "expected_kept"),
    [
        ([], 0, []),
        (RESET_ACTIONS, 6, []),
        (KEPT_ACTIONS, 0, sorted(KEPT_ACTIONS)),
        (RESET_ACTIONS + KEPT_ACTIONS + ["import_updated"], 7, sorted(KEPT_ACTIONS)),
    ],
)
def test_reset_counts_and_deletes_only_import_audit_actions(
    db_session: Session,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    actions: list[str],
    expected_deleted: int,
    expected_kept: list[str],
) -> None:
    monkeypatch.setattr(settings, "utenze_document_storage_path", str(tmp_path / "storage"))
    subject = _subject(db_session)
    for action in actions:
        db_session.add(AnagraficaAuditLog(subject_id=subject.id, action=action))
    db_session.commit()

    result = reset_anagrafica_data(db_session)

    assert result.deleted_audit_logs == expected_deleted
    remaining = sorted(log.action for log in db_session.scalars(select(AnagraficaAuditLog)))
    assert remaining == expected_kept


class ClosingConnector:
    def __init__(self, fail_upload: bool = False) -> None:
        self.fail_upload = fail_upload
        self.closed = 0
        self.uploads: list[str] = []

    def ensure_directory(self, path: str) -> None:
        return None

    def path_exists(self, path: str) -> bool:
        return False

    def upload_file(self, path: str, content: bytes) -> None:
        if self.fail_upload:
            raise RuntimeError("upload failed")
        self.uploads.append(path)

    def close(self) -> None:
        self.closed += 1


class NonCallableCloseConnector(ClosingConnector):
    close = "not-callable"  # type: ignore[assignment]


@pytest.mark.parametrize("fail_upload", [False, True])
def test_manual_document_closes_nas_connector_on_success_and_failure(
    db_session: Session, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, fail_upload: bool
) -> None:
    connector = ClosingConnector(fail_upload=fail_upload)
    monkeypatch.setattr(settings, "utenze_document_storage_path", str(tmp_path))
    monkeypatch.setattr(import_service, "get_nas_client", lambda: connector)
    user = _user(db_session)
    subject = _subject(db_session, nas_folder_path=FOLDER)

    if fail_upload:
        with pytest.raises(RuntimeError, match="upload failed"):
            create_manual_document(db_session, user, subject.id, "doc.pdf", b"x", "altro")
        assert connector.uploads == []
        assert db_session.scalars(select(AnagraficaDocument)).all() == []
    else:
        document = create_manual_document(db_session, user, subject.id, "doc.pdf", b"x", "altro")
        assert document.nas_path == f"{FOLDER}/doc.pdf"
        assert connector.uploads == [f"{FOLDER}/doc.pdf"]

    assert connector.closed == 1


def test_manual_document_ignores_non_callable_close_attribute(
    db_session: Session, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    connector = NonCallableCloseConnector()
    monkeypatch.setattr(settings, "utenze_document_storage_path", str(tmp_path))
    monkeypatch.setattr(import_service, "get_nas_client", lambda: connector)
    user = _user(db_session)
    subject = _subject(db_session, nas_folder_path=FOLDER)

    document = create_manual_document(db_session, user, subject.id, "doc.pdf", b"x", "altro")

    assert document.nas_path == f"{FOLDER}/doc.pdf"
    assert connector.closed == 0
    assert connector.close == "not-callable"


def test_manual_document_without_nas_folder_never_opens_connector(
    db_session: Session, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    def fail_if_called() -> object:
        raise AssertionError("NAS client must not be created")

    monkeypatch.setattr(settings, "utenze_document_storage_path", str(tmp_path))
    monkeypatch.setattr(import_service, "get_nas_client", fail_if_called)
    user = _user(db_session)
    subject = _subject(db_session)

    document = create_manual_document(db_session, user, subject.id, "doc.pdf", b"x", "altro")

    assert document.nas_path is None
    assert Path(document.local_path).read_bytes() == b"x"
    assert uuid.UUID(str(document.subject_id)) == subject.id
