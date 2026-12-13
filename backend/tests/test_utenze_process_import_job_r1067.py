"""Characterization of ``process_import_job`` counters, item states and result (R1067).

Pins the behaviour that keeps the remaining decisions of the job loop alive:
the audit action and the subject counters both follow ``was_created`` but the
counters are only updated after the nested transaction is released, an item
that fails inside the savepoint is marked failed without touching the counters,
and the result falls back to "now" while a stale processing item keeps the job
running. Synthetic in-memory SQLite and a fake NAS connector only.
"""

from collections.abc import Iterator

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.security import hash_password
from app.db.base import Base
from app.models.application_user import ApplicationUser, ApplicationUserRole
from app.modules.utenze.models import (
    AnagraficaAuditLog,
    AnagraficaImportJob,
    AnagraficaImportJobItem,
    AnagraficaSubject,
)
from app.modules.utenze.services import import_service
from app.modules.utenze.services.import_service import (
    AnagraficaImportPreviewService,
    process_import_job,
)

FOLDER = "/archive/T/TELERILEVAMENTO"


class FakeNasConnector:
    def __init__(self) -> None:
        self.closed = 0

    def run_command(self, command: str) -> str:
        return ""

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
        username="r1067_admin",
        email="r1067_admin@example.local",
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


def _create_job(
    db: Session, user: ApplicationUser, item_statuses: list[str]
) -> AnagraficaImportJob:
    job = AnagraficaImportJob(requested_by_user_id=user.id, letter="T", status="pending")
    db.add(job)
    db.commit()
    for index, status in enumerate(item_statuses):
        db.add(
            AnagraficaImportJobItem(
                job_id=job.id,
                letter="T",
                folder_name="TELERILEVAMENTO" if index == 0 else f"STALE_{index}",
                nas_folder_path=FOLDER if index == 0 else f"/archive/T/STALE_{index}",
                status=status,
            )
        )
    db.commit()
    return job


def _run(db: Session, user: ApplicationUser, job: AnagraficaImportJob, connector: FakeNasConnector):
    return process_import_job(
        db,
        user,
        job.id,
        "t",
        service=AnagraficaImportPreviewService(connector, archive_root="/archive"),
    )


@pytest.mark.parametrize(
    ("existing_subject", "fail_audit", "expected"),
    [
        (False, False, ("completed", (1, 0), ["import_created"], "completed", None, 1, (1, 0))),
        (True, False, ("completed", (0, 1), ["import_updated"], "completed", None, 1, (1, 0))),
        (False, True, ("failed", (0, 0), [], "failed", "audit boom", 0, (0, 1))),
        (True, True, ("failed", (0, 0), [], "failed", "audit boom", 1, (0, 1))),
    ],
)
def test_process_import_job_counts_subjects_only_after_the_savepoint(
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
    existing_subject: bool,
    fail_audit: bool,
    expected: tuple[object, ...],
) -> None:
    status, counters, actions, item_status, last_error, subjects, ok_errors = expected
    user = _create_user(db_session)
    if existing_subject:
        db_session.add(AnagraficaSubject(source_name_raw="Old", nas_folder_path=FOLDER))
        db_session.commit()
    job = _create_job(db_session, user, ["pending"])
    if fail_audit:

        def boom(**_: object) -> None:
            raise RuntimeError("audit boom")

        monkeypatch.setattr(import_service, "_create_audit_log", boom)
    connector = FakeNasConnector()

    result = _run(db_session, user, job, connector)

    assert result.status == status
    assert result.letter == "T"
    assert (result.created_subjects, result.updated_subjects) == counters
    assert (result.created_documents, result.updated_documents) == (0, 0)
    assert (result.imported_ok, result.imported_errors) == ok_errors
    assert result.completed_at is not None
    logs = db_session.scalars(select(AnagraficaAuditLog)).all()
    assert [log.action for log in logs] == actions
    assert [log.diff_json["letter"] for log in logs] == ["T"] * len(actions)
    assert len(db_session.scalars(select(AnagraficaSubject)).all()) == subjects
    item = db_session.scalars(select(AnagraficaImportJobItem)).one()
    assert (item.status, item.last_error, item.attempt_count) == (item_status, last_error, 1)
    assert item.completed_at is not None
    assert (item.subject_id is not None) is (not fail_audit)
    assert result.log_json["errors"] == (
        [{"folder_name": "TELERILEVAMENTO", "path": FOLDER, "message": "audit boom"}]
        if fail_audit
        else []
    )
    assert connector.closed == 1


def test_process_import_job_skips_stale_processing_items_and_reports_now(
    db_session: Session,
) -> None:
    user = _create_user(db_session)
    job = _create_job(db_session, user, ["pending", "processing"])
    connector = FakeNasConnector()

    result = _run(db_session, user, job, connector)

    db_session.refresh(job)
    assert (job.status, job.completed_at) == ("running", None)
    assert result.status == "running"
    assert result.completed_at is not None
    assert result.completed_at >= result.generated_at
    assert (result.created_subjects, result.updated_subjects) == (1, 0)
    items = db_session.scalars(
        select(AnagraficaImportJobItem).order_by(AnagraficaImportJobItem.folder_name)
    ).all()
    assert [(item.folder_name, item.status, item.attempt_count) for item in items] == [
        ("STALE_1", "processing", 0),
        ("TELERILEVAMENTO", "completed", 1),
    ]
    assert connector.closed == 1
