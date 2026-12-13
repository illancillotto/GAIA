"""Characterization of ``_process_chunk`` with synthetic rows only (R409)."""

from collections.abc import Generator
from io import BytesIO
from typing import Any
from uuid import uuid4

import pytest
from openpyxl import Workbook
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.models.application_user import ApplicationUser, ApplicationUserRole
from app.modules.utenze.models import (
    AnagraficaAuditLog,
    AnagraficaCompany,
    AnagraficaPerson,
    AnagraficaSubject,
    AnagraficaXlsxImportBatch,
    AnagraficaXlsxImportBatchStatus,
)
from app.modules.utenze.services import xlsx_import_service as service


@pytest.fixture
def db() -> Generator[Session, None, None]:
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


@pytest.fixture
def user(db: Session) -> ApplicationUser:
    item = ApplicationUser(
        username="xlsx_r409",
        email="xlsx_r409@example.local",
        password_hash="x",
        role=ApplicationUserRole.ADMIN.value,
        is_active=True,
    )
    db.add(item)
    db.commit()
    return item


def test_outcomes_counters_row_numbers_and_error_log(
    db: Session, user: ApplicationUser, monkeypatch: pytest.MonkeyPatch
) -> None:
    script: list[Any] = [
        "anomaly",
        "unexpected",
        ValueError("boom uno"),
        "inserted",
        RuntimeError("boom due"),
        "updated",
        KeyError("k"),
        "unchanged",
        "inserted",
    ]
    calls: list[tuple[Any, ...]] = []

    def fake_upsert_row(current_db, row, row_number, current_user):
        calls.append((current_db, row, row_number, current_user))
        value = script.pop(0)
        if isinstance(value, Exception):
            raise value
        return value

    monkeypatch.setattr(service, "_upsert_row", fake_upsert_row)
    rows: list[dict[str, Any]] = [
        {"denominazione": "Alfa"},
        {"denominazione": None, "codice_fiscale": None},
        {"denominazione": "Beta Srl", "codice_fiscale": "XX"},
        {},
        {"denominazione": None, "codice_fiscale": "RSSMRA80A01H501Z"},
        {"denominazione": "Gamma"},
        {},
        {"denominazione": "Delta"},
        {"denominazione": "Epsilon"},
    ]
    result = service.XlsxImportResult(batch_id=uuid4(), errors=1, inserted=4)

    service._process_chunk(db, rows, 500, user, result)

    assert [call[2] for call in calls] == list(range(502, 511))
    assert all(call[0] is db and call[3] is user for call in calls)
    assert [call[1] for call in calls] == rows
    assert (
        result.inserted,
        result.updated,
        result.unchanged,
        result.anomalies,
        result.errors,
        result.total_rows,
    ) == (6, 1, 1, 1, 4, 0)
    assert result.error_log == [
        {"row": 504, "message": "boom uno", "denominazione": "Beta Srl"},
        {"row": 506, "message": "boom due", "denominazione": "RSSMRA80A01H501Z"},
        {"row": 508, "message": "'k'", "denominazione": "riga 508"},
    ]


def test_empty_chunk_is_a_no_op(db: Session, user: ApplicationUser) -> None:
    result = service.XlsxImportResult(batch_id=uuid4())
    service._process_chunk(db, [], 0, user, result)
    assert (result.inserted, result.errors, result.error_log) == (0, 0, [])


def test_real_upserts_flush_without_commit(db: Session, user: ApplicationUser) -> None:
    commits: list[int] = []
    rows: list[dict[str, Any]] = [
        {"tipo": "F", "cognome": "Rossi", "nome": "Mario", "codice_fiscale": "rssmra80a01h501z"},
        {"tipo": "G", "denominazione": "Acme Srl", "partita_iva": "01234567890"},
        {"denominazione": "Senza identificativi"},
        {"tipo": "F", "cognome": "Rossi", "nome": "Mario", "codice_fiscale": "RSSMRA80A01H501Z"},
        {"tipo": "F", "cognome": "Rossi", "nome": "Maria", "codice_fiscale": "RSSMRA80A01H501Z"},
    ]
    result = service.XlsxImportResult(batch_id=uuid4())
    original_commit = db.commit
    db.commit = lambda: commits.append(1)  # type: ignore[method-assign]
    try:
        service._process_chunk(db, rows, 0, user, result)
    finally:
        db.commit = original_commit  # type: ignore[method-assign]

    assert commits == []
    assert (result.inserted, result.updated, result.unchanged, result.anomalies) == (2, 1, 1, 1)
    assert (result.errors, result.error_log) == (0, [])
    person = db.scalar(select(AnagraficaPerson))
    assert (person.codice_fiscale, person.nome) == ("RSSMRA80A01H501Z", "Maria")
    company = db.scalar(select(AnagraficaCompany))
    assert (company.ragione_sociale, company.partita_iva) == ("Acme Srl", "01234567890")
    anomaly = db.scalar(
        select(AnagraficaSubject).where(
            AnagraficaSubject.source_external_id == service.ANOMALIA_EXTERNAL_ID
        )
    )
    assert anomaly.source_name_raw == "Senza identificativi"
    actions = db.scalars(select(AnagraficaAuditLog.action)).all()
    assert sorted(actions) == [
        "xlsx_import_anomaly",
        "xlsx_import_created",
        "xlsx_import_created",
        "xlsx_import_updated",
    ]


def test_run_import_over_two_chunks_numbers_rows_globally(
    db: Session, user: ApplicationUser, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(service, "CHUNK_SIZE", 2)
    batch = AnagraficaXlsxImportBatch(
        requested_by_user_id=user.id,
        filename="sintetico.xlsx",
        status=AnagraficaXlsxImportBatchStatus.PENDING.value,
    )
    db.add(batch)
    db.commit()
    workbook = Workbook()
    sheet = workbook.active
    sheet.append(["Tipo", "Cognome", "Nome", "Cod.Fisc.", "Denominazione"])
    sheet.append(["F", "Bianchi", "Anna", "BNCNNA90A41H501X", None])
    sheet.append(["F", None, None, None, None])
    sheet.append(["F", "Neri", "Ugo", "NREUGO70A01H501Y", None])
    buffer = BytesIO()
    workbook.save(buffer)

    def fail_on_neri(current_db, row, row_number, current_user):
        if row.get("cognome") == "Neri":
            raise RuntimeError("riga rifiutata")
        return original(current_db, row, row_number, current_user)

    original = service._upsert_row
    monkeypatch.setattr(service, "_upsert_row", fail_on_neri)

    service.run_xlsx_import(db, batch.id, buffer.getvalue(), user)

    db.refresh(batch)
    assert batch.status == AnagraficaXlsxImportBatchStatus.COMPLETED.value
    assert (batch.total_rows, batch.processed_rows) == (3, 3)
    assert (batch.inserted, batch.anomalies, batch.errors) == (1, 1, 1)
    assert batch.error_log == [
        {"row": 4, "message": "riga rifiutata", "denominazione": "NREUGO70A01H501Y"}
    ]
    anomaly_log = db.scalar(
        select(AnagraficaAuditLog).where(AnagraficaAuditLog.action == "xlsx_import_anomaly")
    )
    assert anomaly_log.diff_json["row_number"] == 3


def test_run_import_with_unknown_batch_returns_without_writes(
    db: Session, user: ApplicationUser
) -> None:
    assert service.run_xlsx_import(db, uuid4(), b"not-an-xlsx", user) is None
    assert db.scalars(select(AnagraficaXlsxImportBatch)).all() == []


def test_parse_pads_short_rows_with_none(monkeypatch: pytest.MonkeyPatch) -> None:
    closed: list[bool] = []

    class FakeSheet:
        def iter_rows(self, values_only: bool):
            assert values_only is True
            return iter([(" Cognome ", None, "Nome"), (" Rossi ",)])

    class FakeWorkbook:
        active = FakeSheet()

        def close(self) -> None:
            closed.append(True)

    monkeypatch.setattr(service.openpyxl, "load_workbook", lambda *args, **kwargs: FakeWorkbook())

    assert service._parse_xlsx(b"synthetic") == [{"cognome": "Rossi", "nome": None}]
    assert closed == [True]


def test_integrity_error_without_existing_record_is_reraised(
    db: Session, user: ApplicationUser, monkeypatch: pytest.MonkeyPatch
) -> None:
    def integrity(*args: Any) -> str:
        raise service.IntegrityError("stmt", "params", Exception("orig"))

    monkeypatch.setattr(service, "_upsert_person", integrity)
    monkeypatch.setattr(service, "_upsert_company", integrity)
    monkeypatch.setattr(service, "_find_person_by_cf", lambda current_db, cf: None)
    monkeypatch.setattr(service, "_find_company", lambda current_db, cf, piva: None)

    with pytest.raises(service.IntegrityError):
        service._upsert_row(db, {"tipo": "F", "codice_fiscale": "ABCD1234"}, 2, user)
    with pytest.raises(service.IntegrityError):
        service._upsert_row(db, {"tipo": "G", "partita_iva": "01234567890"}, 3, user)


def test_find_company_matches_codice_fiscale_column(db: Session) -> None:
    subject = AnagraficaSubject(subject_type="company", status="active", source_name_raw="Beta")
    db.add(subject)
    db.flush()
    company = AnagraficaCompany(
        subject_id=subject.id,
        ragione_sociale="Beta",
        partita_iva="99999999999",
        codice_fiscale="bcd 12345",
    )
    db.add(company)
    db.flush()

    assert service._find_company(db, "BCD12345", None) is company
