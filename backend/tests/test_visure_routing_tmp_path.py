"""Characterization of route_public_visure_files on a NAS emulated under tmp_path."""

from __future__ import annotations

import re
import uuid
from collections.abc import Iterator
from pathlib import Path

import pytest
from sqlalchemy import create_engine, event, select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base
from app.models.application_user import ApplicationUser
from app.models.catasto import CatastoDocument
from app.modules.ruolo import models as ruolo_models
from app.modules.utenze.models import (
    AnagraficaAuditLog,
    AnagraficaCompany,
    AnagraficaDocument,
    AnagraficaPerson,
    AnagraficaSubject,
    AnagraficaVisuraRoutingAnomaly,
)
from app.modules.utenze.services.visure_routing_service import route_public_visure_files

# Registers the ruolo tables referenced by foreign keys of other models in Base.metadata.
assert ruolo_models.RuoloParticella.__tablename__ == "ruolo_particelle"

INBOX = "/pubblica/Visure"
ARCHIVE = "/archivio"
_SQL_TABLE_RE = re.compile(r"^(SELECT\b.*?\bFROM|INSERT INTO|UPDATE)\s+(\w+)", re.DOTALL)


class TmpPathNasConnector:
    """NAS connector backed by real files under tmp_path, recording every operation."""

    def __init__(self, root: Path, trace: list[str]) -> None:
        self.root = root
        self.trace = trace

    def local(self, path: str) -> Path:
        return self.root / path.lstrip("/")

    def list_files(self, path: str) -> list[str]:
        self.trace.append(f"fs list_files {path}")
        return [
            f"{path}/{entry.name}"
            for entry in sorted(self.local(path).iterdir())
            if entry.is_file()
        ]

    def path_exists(self, path: str) -> bool:
        self.trace.append(f"fs path_exists {path}")
        return self.local(path).exists()

    def ensure_directory(self, path: str) -> None:
        self.trace.append(f"fs ensure_directory {path}")
        self.local(path).mkdir(parents=True, exist_ok=True)

    def move_file(self, source_path: str, destination_path: str) -> None:
        self.trace.append(f"fs move_file {source_path} -> {destination_path}")
        self.local(source_path).rename(self.local(destination_path))


@pytest.fixture
def db_engine() -> Iterator[Engine]:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(bind=engine)
    yield engine
    Base.metadata.drop_all(bind=engine)
    engine.dispose()


@pytest.fixture
def db(db_engine: Engine) -> Iterator[Session]:
    session = sessionmaker(bind=db_engine, autoflush=False, autocommit=False)()
    yield session
    session.close()


@pytest.fixture
def sql_trace(db_engine: Engine) -> Iterator[list[str]]:
    trace: list[str] = []

    def before_cursor_execute(conn, cursor, statement, parameters, context, executemany) -> None:
        match = _SQL_TABLE_RE.match(statement.strip())
        assert match is not None, statement
        trace.append(f"sql {match.group(1).split()[0]} {match.group(2)}")

    def commit(conn) -> None:
        trace.append("db COMMIT")

    event.listen(db_engine, "before_cursor_execute", before_cursor_execute)
    event.listen(db_engine, "commit", commit)
    yield trace
    event.remove(db_engine, "before_cursor_execute", before_cursor_execute)
    event.remove(db_engine, "commit", commit)


def _write(root: Path, path: str, content: bytes = b"%PDF") -> None:
    target = root / path.lstrip("/")
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(content)


def _subject(
    db: Session, name: str, *, folder_path: str | None = None, letter: str | None = None
) -> AnagraficaSubject:
    subject = AnagraficaSubject(
        subject_type="person",
        source_system="gaia",
        source_name_raw=name,
        nas_folder_path=folder_path,
        nas_folder_letter=letter,
    )
    db.add(subject)
    db.flush()
    return subject


def _seed(db: Session, root: Path) -> dict[str, AnagraficaSubject]:
    user = ApplicationUser(
        username="admin",
        email="admin@example.local",
        password_hash="hash",
        role="admin",
        is_active=True,
    )
    db.add(user)
    db.flush()

    company_subject = _subject(db, "Bianchi", letter="b")
    db.add(
        AnagraficaCompany(
            subject_id=company_subject.id,
            ragione_sociale="Bianchi S.r.l.",
            partita_iva="01234567890",
        )
    )
    person_subject = _subject(db, "Rossi Mario")
    db.add(
        AnagraficaPerson(
            subject_id=person_subject.id,
            cognome="Rossi",
            nome="Mario",
            codice_fiscale="RSSMRA80A01H501U",
        )
    )
    nameless_subject = _subject(db, "456")
    db.add(
        AnagraficaPerson(
            subject_id=nameless_subject.id,
            cognome="123",
            nome="",
            codice_fiscale="VRDLGU70A01H501Z",
        )
    )
    client_subject = _subject(db, "Cliente", folder_path=f"{ARCHIVE}/C/CLIENTE")
    db.add(
        AnagraficaCompany(
            subject_id=client_subject.id,
            ragione_sociale="Cliente",
            partita_iva="22222222222",
            codice_fiscale="11111111111",
        )
    )

    def catasto(filename: str, subject_id: str, size: int) -> None:
        db.add(
            CatastoDocument(
                user_id=user.id,
                request_id=uuid.uuid4(),
                search_mode="soggetto",
                tipo_visura="Sintetica",
                subject_kind="PF",
                subject_id=subject_id,
                filename=filename,
                filepath=f"/data/catasto/{filename}",
                file_size=size,
                codice_fiscale=subject_id,
            )
        )

    catasto("RSSMRA80A01H501U_2026-06-08_09-03-35.pdf", "RSSMRA80A01H501U", 1234)
    catasto("visure-immobili-99999999999-2026-06-06.pdf", "ALTRO", 99)

    company_target = f"{ARCHIVE}/B/BIANCHI_S_R_L_01234567890/visure/01234567890_2026-06-01_10-00-00"
    db.add(
        AnagraficaDocument(
            subject_id=company_subject.id, filename="old.xls", nas_path=f"{company_target} (2).xls"
        )
    )
    db.add(
        AnagraficaDocument(
            subject_id=person_subject.id,
            filename="old.pdf",
            local_path="/data/catasto/RSSMRA80A01H501U_2026-06-08_09-03-35.pdf",
            mime_type="application/x-old",
        )
    )
    for source_name, reason, details in (
        ("01234567890_2026-06-01_10-00-00.xls", "subject_not_found", ["legacy"]),
        ("BAD_NAME.pdf", "invalid_filename", {"message": "old"}),
        ("RSSMRA80A01H501U_2026-06-08_09-03-35.pdf", "subject_not_found", {"previous": "kept"}),
    ):
        db.add(
            AnagraficaVisuraRoutingAnomaly(
                source_path=f"{INBOX}/{source_name}",
                filename=source_name,
                reason=reason,
                details_json=details,
                occurrences=1,
            )
        )
    db.commit()

    for name in (
        "01234567890_2026-06-01_10-00-00.xls",
        "BAD_NAME.pdf",
        "README.txt",
        "RSSMRA80A01H501U_2026-06-08_09-03-35.pdf",
        "VRDLGU70A01H501Z_2026-06-08_09-03-35.pdf",
        "visure-immobili-11111111111-2026-06-06.pdf",
        "visure-immobili-99999999999-2026-06-06.pdf",
    ):
        _write(root, f"{INBOX}/{name}", name.encode())
    _write(root, f"{company_target}.xls", b"existing")
    _write(root, f"{company_target} (1).xls", b"existing-1")
    return {
        "company": company_subject,
        "person": person_subject,
        "nameless": nameless_subject,
        "client": client_subject,
    }


EXPECTED_TRACE = [
    "fs list_files /pubblica/Visure",
    # 01234567890_2026-06-01_10-00-00.xls: company subject, conflict resolution, existing document by nas_path
    "sql SELECT catasto_documents",
    "sql SELECT catasto_documents",
    "sql SELECT ana_persons",
    "sql SELECT ana_companies",
    "sql SELECT ana_subjects",
    "fs ensure_directory /archivio/B/BIANCHI_S_R_L_01234567890/visure",
    "fs path_exists /archivio/B/BIANCHI_S_R_L_01234567890/visure/01234567890_2026-06-01_10-00-00.xls",
    "fs path_exists /archivio/B/BIANCHI_S_R_L_01234567890/visure/01234567890_2026-06-01_10-00-00 (1).xls",
    "fs path_exists /archivio/B/BIANCHI_S_R_L_01234567890/visure/01234567890_2026-06-01_10-00-00 (2).xls",
    "fs move_file /pubblica/Visure/01234567890_2026-06-01_10-00-00.xls -> "
    "/archivio/B/BIANCHI_S_R_L_01234567890/visure/01234567890_2026-06-01_10-00-00 (2).xls",
    "sql SELECT ana_documents",
    "sql UPDATE ana_documents",
    "sql UPDATE ana_subjects",
    "sql SELECT ana_visure_routing_anomalies",
    "sql INSERT ana_audit_log",
    "sql UPDATE ana_visure_routing_anomalies",
    "db COMMIT",
    # BAD_NAME.pdf: invalid filename, existing anomaly updated
    "sql SELECT ana_visure_routing_anomalies",
    "sql UPDATE ana_visure_routing_anomalies",
    "db COMMIT",
    # README.txt: ignored, no I/O
    # RSSMRA80A01H501U_2026-06-08_09-03-35.pdf: person subject, catasto match, existing document by local_path
    "sql SELECT catasto_documents",
    "sql SELECT ana_persons",
    "sql SELECT ana_subjects",
    "fs ensure_directory /archivio/R/ROSSI_MARIO_RSSMRA80A01H501U/visure",
    "fs path_exists /archivio/R/ROSSI_MARIO_RSSMRA80A01H501U/visure/RSSMRA80A01H501U_2026-06-08_09-03-35.pdf",
    "fs move_file /pubblica/Visure/RSSMRA80A01H501U_2026-06-08_09-03-35.pdf -> "
    "/archivio/R/ROSSI_MARIO_RSSMRA80A01H501U/visure/RSSMRA80A01H501U_2026-06-08_09-03-35.pdf",
    "sql SELECT ana_documents",
    "sql UPDATE ana_documents",
    "sql UPDATE ana_subjects",
    "sql SELECT ana_visure_routing_anomalies",
    "sql INSERT ana_audit_log",
    "sql UPDATE ana_visure_routing_anomalies",
    "db COMMIT",
    # VRDLGU70A01H501Z_2026-06-08_09-03-35.pdf: no folder letter derivable, path unresolved
    "sql SELECT catasto_documents",
    "sql SELECT catasto_documents",
    "sql SELECT ana_persons",
    "sql SELECT ana_subjects",
    "sql SELECT ana_visure_routing_anomalies",
    "sql INSERT ana_visure_routing_anomalies",
    "db COMMIT",
    # visure-immobili-11111111111: company by codice_fiscale, existing folder, new document
    "sql SELECT catasto_documents",
    "sql SELECT catasto_documents",
    "sql SELECT ana_persons",
    "sql SELECT ana_companies",
    "sql SELECT ana_subjects",
    "fs ensure_directory /archivio/C/CLIENTE/visure",
    "fs path_exists /archivio/C/CLIENTE/visure/visure-immobili-11111111111-2026-06-06.pdf",
    "fs move_file /pubblica/Visure/visure-immobili-11111111111-2026-06-06.pdf -> "
    "/archivio/C/CLIENTE/visure/visure-immobili-11111111111-2026-06-06.pdf",
    "sql SELECT ana_documents",
    "sql INSERT ana_documents",
    "sql SELECT ana_visure_routing_anomalies",
    "sql INSERT ana_audit_log",
    "db COMMIT",
    # visure-immobili-99999999999: subject not found, catasto document found by filename only
    "sql SELECT catasto_documents",
    "sql SELECT catasto_documents",
    "sql SELECT ana_persons",
    "sql SELECT ana_companies",
    "sql SELECT ana_visure_routing_anomalies",
    "sql INSERT ana_visure_routing_anomalies",
    "db COMMIT",
]


def test_route_public_visure_files_characterizes_every_outcome_on_tmp_path(
    monkeypatch, tmp_path: Path, db: Session, sql_trace: list[str]
) -> None:
    monkeypatch.setattr("app.core.config.settings.visure_nas_inbox_path", f"  {INBOX}  ")
    monkeypatch.setattr("app.core.config.settings.utenze_nas_archive_root", ARCHIVE)
    subjects = _seed(db, tmp_path)
    catasto_by_name = {doc.filename: doc for doc in db.scalars(select(CatastoDocument))}
    sql_trace.clear()

    result = route_public_visure_files(db, TmpPathNasConnector(tmp_path, sql_trace))

    assert sql_trace == EXPECTED_TRACE
    assert (
        result.scanned_files,
        result.ignored_files,
        result.moved_files,
        result.created_documents,
        result.updated_documents,
        result.created_anomalies,
        result.updated_anomalies,
    ) == (7, 1, 3, 1, 2, 2, 1)

    files = sorted(
        path.relative_to(tmp_path).as_posix() for path in tmp_path.rglob("*") if path.is_file()
    )
    assert files == [
        "archivio/B/BIANCHI_S_R_L_01234567890/visure/01234567890_2026-06-01_10-00-00 (1).xls",
        "archivio/B/BIANCHI_S_R_L_01234567890/visure/01234567890_2026-06-01_10-00-00 (2).xls",
        "archivio/B/BIANCHI_S_R_L_01234567890/visure/01234567890_2026-06-01_10-00-00.xls",
        "archivio/C/CLIENTE/visure/visure-immobili-11111111111-2026-06-06.pdf",
        "archivio/R/ROSSI_MARIO_RSSMRA80A01H501U/visure/RSSMRA80A01H501U_2026-06-08_09-03-35.pdf",
        "pubblica/Visure/BAD_NAME.pdf",
        "pubblica/Visure/README.txt",
        "pubblica/Visure/VRDLGU70A01H501Z_2026-06-08_09-03-35.pdf",
        "pubblica/Visure/visure-immobili-99999999999-2026-06-06.pdf",
    ]
    company_target = (
        tmp_path / "archivio/B/BIANCHI_S_R_L_01234567890/visure/01234567890_2026-06-01_10-00-00"
    )
    assert (tmp_path / f"{company_target}.xls").read_bytes() == b"existing"
    assert (
        tmp_path / f"{company_target} (2).xls"
    ).read_bytes() == b"01234567890_2026-06-01_10-00-00.xls"

    db.expire_all()
    company, person, nameless, client = (db.get(AnagraficaSubject, s.id) for s in subjects.values())
    assert (company.nas_folder_letter, company.nas_folder_path) == (
        "B",
        f"{ARCHIVE}/B/BIANCHI_S_R_L_01234567890",
    )
    assert (person.nas_folder_letter, person.nas_folder_path) == (
        "R",
        f"{ARCHIVE}/R/ROSSI_MARIO_RSSMRA80A01H501U",
    )
    assert (nameless.nas_folder_letter, nameless.nas_folder_path) == (None, None)
    assert (client.nas_folder_letter, client.nas_folder_path) == (None, f"{ARCHIVE}/C/CLIENTE")

    rossi_catasto = catasto_by_name["RSSMRA80A01H501U_2026-06-08_09-03-35.pdf"]
    other_catasto = catasto_by_name["visure-immobili-99999999999-2026-06-06.pdf"]
    documents = {
        doc.nas_path: (
            doc.subject_id,
            doc.filename,
            doc.doc_type,
            doc.local_path,
            doc.mime_type,
            doc.notes,
        )
        for doc in db.scalars(select(AnagraficaDocument))
    }
    assert documents == {
        f"{ARCHIVE}/B/BIANCHI_S_R_L_01234567890/visure/01234567890_2026-06-01_10-00-00 (2).xls": (
            company.id,
            "01234567890_2026-06-01_10-00-00.xls",
            "visura",
            None,
            "application/vnd.ms-excel",
            f"Routed from {INBOX}/01234567890_2026-06-01_10-00-00.xls",
        ),
        f"{ARCHIVE}/R/ROSSI_MARIO_RSSMRA80A01H501U/visure/RSSMRA80A01H501U_2026-06-08_09-03-35.pdf": (
            person.id,
            "RSSMRA80A01H501U_2026-06-08_09-03-35.pdf",
            "visura",
            "/data/catasto/RSSMRA80A01H501U_2026-06-08_09-03-35.pdf",
            "application/pdf",
            f"Routed from {INBOX}/RSSMRA80A01H501U_2026-06-08_09-03-35.pdf; catasto_document_id={rossi_catasto.id}",
        ),
        f"{ARCHIVE}/C/CLIENTE/visure/visure-immobili-11111111111-2026-06-06.pdf": (
            client.id,
            "visure-immobili-11111111111-2026-06-06.pdf",
            "visura",
            None,
            "application/pdf",
            f"Routed from {INBOX}/visure-immobili-11111111111-2026-06-06.pdf",
        ),
    }

    anomalies = {
        anomaly.filename: (
            anomaly.identifier,
            anomaly.identifier_kind,
            anomaly.reason,
            anomaly.details_json,
            anomaly.occurrences,
            anomaly.resolved_at is not None,
        )
        for anomaly in db.scalars(select(AnagraficaVisuraRoutingAnomaly))
    }
    company_path = (
        f"{ARCHIVE}/B/BIANCHI_S_R_L_01234567890/visure/01234567890_2026-06-01_10-00-00 (2).xls"
    )
    person_path = (
        f"{ARCHIVE}/R/ROSSI_MARIO_RSSMRA80A01H501U/visure/RSSMRA80A01H501U_2026-06-08_09-03-35.pdf"
    )
    assert anomalies == {
        "01234567890_2026-06-01_10-00-00.xls": (
            None,
            None,
            "subject_not_found",
            {"resolved_target_path": company_path, "subject_id": str(company.id)},
            1,
            True,
        ),
        "BAD_NAME.pdf": (
            None,
            None,
            "invalid_filename",
            {"message": "Nome file non compatibile con i pattern visure attesi."},
            2,
            False,
        ),
        "RSSMRA80A01H501U_2026-06-08_09-03-35.pdf": (
            None,
            None,
            "subject_not_found",
            {"previous": "kept", "resolved_target_path": person_path, "subject_id": str(person.id)},
            1,
            True,
        ),
        "VRDLGU70A01H501Z_2026-06-08_09-03-35.pdf": (
            "VRDLGU70A01H501Z",
            "person",
            "subject_path_unresolved",
            {"subject_id": str(nameless.id)},
            1,
            False,
        ),
        "visure-immobili-99999999999-2026-06-06.pdf": (
            "99999999999",
            "company",
            "subject_not_found",
            {"visura_kind": "immobile", "catasto_document_id": str(other_catasto.id)},
            1,
            False,
        ),
    }

    audit = [
        (log.subject_id, log.action, log.diff_json)
        for log in db.scalars(select(AnagraficaAuditLog))
    ]
    assert audit == [
        (
            company.id,
            "visura_routed_from_public_share",
            {
                "filename": "01234567890_2026-06-01_10-00-00.xls",
                "source_path": f"{INBOX}/01234567890_2026-06-01_10-00-00.xls",
                "target_path": company_path,
                "catasto_document_id": None,
            },
        ),
        (
            person.id,
            "visura_routed_from_public_share",
            {
                "filename": "RSSMRA80A01H501U_2026-06-08_09-03-35.pdf",
                "source_path": f"{INBOX}/RSSMRA80A01H501U_2026-06-08_09-03-35.pdf",
                "target_path": person_path,
                "catasto_document_id": str(rossi_catasto.id),
            },
        ),
        (
            client.id,
            "visura_routed_from_public_share",
            {
                "filename": "visure-immobili-11111111111-2026-06-06.pdf",
                "source_path": f"{INBOX}/visure-immobili-11111111111-2026-06-06.pdf",
                "target_path": f"{ARCHIVE}/C/CLIENTE/visure/visure-immobili-11111111111-2026-06-06.pdf",
                "catasto_document_id": None,
            },
        ),
    ]


def test_route_public_visure_files_prefers_explicit_source_path(
    monkeypatch, tmp_path: Path, db: Session
) -> None:
    monkeypatch.setattr("app.core.config.settings.visure_nas_inbox_path", "/non-usata")
    _write(tmp_path, "/altra/inbox/note.doc")
    trace: list[str] = []

    result = route_public_visure_files(
        db, TmpPathNasConnector(tmp_path, trace), source_path=" /altra/inbox "
    )

    assert trace == ["fs list_files /altra/inbox"]
    assert (result.scanned_files, result.ignored_files) == (1, 1)


@pytest.mark.parametrize("configured", [None, "", "   "])
def test_route_public_visure_files_requires_inbox_path(
    monkeypatch, tmp_path: Path, db: Session, configured
) -> None:
    monkeypatch.setattr("app.core.config.settings.visure_nas_inbox_path", configured)
    trace: list[str] = []

    with pytest.raises(ValueError, match=r"^VISURE_NAS_INBOX_PATH is not configured$"):
        route_public_visure_files(db, TmpPathNasConnector(tmp_path, trace))

    assert trace == []


def test_route_public_visure_files_reports_orphan_profile_as_subject_not_found(
    monkeypatch, tmp_path: Path, db: Session
) -> None:
    # A profile always comes with its subject: a profile whose subject row is missing is "subject_not_found".
    monkeypatch.setattr("app.core.config.settings.visure_nas_inbox_path", INBOX)
    monkeypatch.setattr("app.core.config.settings.utenze_nas_archive_root", ARCHIVE)
    db.add(
        AnagraficaPerson(
            subject_id=uuid.uuid4(), cognome="Neri", nome="Ugo", codice_fiscale="NRIGUO70A01H501K"
        )
    )
    db.commit()
    filename = "NRIGUO70A01H501K_2026-06-08_09-03-35.pdf"
    _write(tmp_path, f"{INBOX}/{filename}")
    trace: list[str] = []

    result = route_public_visure_files(db, TmpPathNasConnector(tmp_path, trace))

    anomaly = db.scalar(select(AnagraficaVisuraRoutingAnomaly))
    assert trace == [f"fs list_files {INBOX}"]
    assert (result.scanned_files, result.moved_files, result.created_anomalies) == (1, 0, 1)
    assert (anomaly.identifier, anomaly.identifier_kind, anomaly.reason, anomaly.details_json) == (
        "NRIGUO70A01H501K",
        "person",
        "subject_not_found",
        {"visura_kind": "soggetto", "catasto_document_id": None},
    )
    assert (tmp_path / INBOX.lstrip("/") / filename).is_file()
