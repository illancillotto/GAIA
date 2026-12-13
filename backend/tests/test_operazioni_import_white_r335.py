"""Characterization tests for the White Company reports import service (R335).

All data below is synthetic: codes, titles, people and areas are invented.
"""

from __future__ import annotations

from collections.abc import Generator
from datetime import datetime
from decimal import Decimal
from io import BytesIO
from typing import Any

import pytest
from openpyxl import Workbook
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

import app.db.base  # noqa: F401  (registers every model on Base.metadata for create_all)
from app.core.database import Base
from app.models.application_user import ApplicationUser, ApplicationUserRole
from app.modules.operazioni.models.reports import (
    FieldReport,
    FieldReportCategory,
    FieldReportSeverity,
    InternalCase,
    InternalCaseEvent,
)
from app.modules.operazioni.services import import_white as svc

HEADERS = [
    "Codice",
    "Titolo",
    "Note",
    "Segnalatore",
    "Area",
    "Data",
    "Pos. sel. lat",
    "Pos. sel. lng",
    "Archiviata",
    "Data di archiv.",
    "Stato",
    "Responsabili",
    "Data di complet.",
    "Tempo di complet.",
]


@pytest.fixture
def db() -> Generator[Session, None, None]:
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    session = sessionmaker(bind=engine, autocommit=False, autoflush=False)()
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


def _user(db: Session) -> ApplicationUser:
    user = ApplicationUser(
        username="white-synthetic",
        email="white-synthetic@example.local",
        password_hash="synthetic",
        role=ApplicationUserRole.ADMIN.value,
        is_active=True,
        module_operazioni=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def _row(**values: Any) -> list[Any]:
    return [values.get(header) for header in HEADERS]


def _workbook(rows: list[list[Any]]) -> bytes:
    workbook = Workbook()
    worksheet = workbook.active
    worksheet.append(HEADERS)
    for row in rows:
        worksheet.append(row)
    buffer = BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()


def _record_calls(db: Session, monkeypatch: pytest.MonkeyPatch) -> list[tuple[Any, ...]]:
    calls: list[tuple[Any, ...]] = []
    original_add = db.add
    original_flush = db.flush
    original_commit = db.commit
    original_scalar = db.scalar

    def add(instance: Any, *args: Any, **kwargs: Any) -> None:
        label = (
            getattr(instance, "event_type", None)
            or getattr(instance, "case_number", None)
            or getattr(instance, "report_number", None)
            or getattr(instance, "code", None)
        )
        calls.append(("add", type(instance).__name__, label))
        original_add(instance, *args, **kwargs)

    def flush(*args: Any, **kwargs: Any) -> None:
        calls.append(("flush",))
        original_flush(*args, **kwargs)

    def commit() -> None:
        calls.append(("commit",))
        original_commit()

    def scalar(statement: Any, *args: Any, **kwargs: Any) -> Any:
        params = tuple(sorted(statement.compile().params.values()))
        calls.append(("scalar", params))
        return original_scalar(statement, *args, **kwargs)

    monkeypatch.setattr(db, "add", add)
    monkeypatch.setattr(db, "flush", flush)
    monkeypatch.setattr(db, "commit", commit)
    monkeypatch.setattr(db, "scalar", scalar)
    return calls


def _mixed_rows() -> list[list[Any]]:
    return [
        _row(Codice="A100", Titolo="Guasto paratoia"),
        [None] * len(HEADERS),
        _row(Codice=None, Titolo="Riga senza codice"),
        _row(Codice="  ", Titolo="Codice vuoto"),
        _row(Codice="B200", Titolo="Guasto paratoia - Sopralluogo"),
        _row(Codice="B201", Titolo="   "),
        _row(Codice="B201", Titolo="Perdita canale - Sopralluogo"),
        _row(
            Codice="C300",
            Titolo="Perdita canale & Co - Richiesta di intervento",
            Data="02/05/2026 08:10",
            Note="Primo evento",
        ),
        _row(Codice="C300", Titolo=None, Note="Riga senza titolo"),
        _row(
            Codice="C300",
            Titolo="  Perdita canale & Co  ",
            Note="  Descrizione padre ",
            Segnalatore="Utente Sintetico",
            Area="Distr_99_Area Sintetica",
            Data="01/05/2026 07:30",
            **{
                "Pos. sel. lat": "39,123456",
                "Pos. sel. lng": "non-numero",
                "Archiviata": "SI",
                "Data di archiv.": "05/05/2026 12:00",
                "Stato": "In lavorazione",
                "Responsabili": "Operatore Uno",
                "Data di complet.": "04/05/2026 18:45",
                "Tempo di complet.": "2 ore 15 minuti",
            },
        ),
        _row(Codice="C300", Titolo="Perdita canale & Co", Note="Secondo padre ignorato"),
        _row(Codice="C300", Titolo="Perdita canale & Co - Eseguita riparazione"),
        _row(
            Codice="C300",
            Titolo="Perdita canale & Co - Contestazione all'utente",
            Data="data-non-valida",
            Note="  Nota figlio ",
        ),
        _row(
            Codice=4004,
            Titolo="Guasto paratoia",
            Data="03/05/2026 09:00",
            **{"Pos. sel. lat": 39.5, "Pos. sel. lng": 8.25, "Stato": "Sconosciuto"},
        ),
        _row(Codice=4004, Titolo="Guasto paratoia - Assegnazione/Riassegnazione incaricato"),
        _row(Codice="E500", Titolo="A B Lavori C D", Stato="Completato", Archiviata="No"),
    ]


def test_import_white_reports_mixed_file_characterization(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    user = _user(db)
    severity = FieldReportSeverity(code="normal", name="Normale", rank_order=20)
    existing_category = FieldReportCategory(code="guasto_paratoia", name="Guasto paratoia")
    db.add_all([severity, existing_category])
    db.flush()
    db.add(
        FieldReport(
            report_number="REP-WHITE-A100",
            external_code="A100",
            reporter_user_id=user.id,
            category_id=existing_category.id,
            severity_id=severity.id,
            title="Guasto paratoia",
        )
    )
    db.commit()
    severity_id = severity.id
    existing_category_id = existing_category.id

    calls = _record_calls(db, monkeypatch)
    result = svc.import_white_reports(db=db, current_user=user, file_bytes=_workbook(_mixed_rows()))

    assert result == svc.WhiteImportResult(
        imported=3,
        skipped=1,
        errors=["B200: riga padre non trovata", "B201: riga padre non trovata"],
        categories_created=["perdita_canale_co", "ab_lavori_cd"],
        total_events_created=7,
    )
    assert calls == [
        ("scalar", ("normal",)),
        ("scalar", ("A100",)),
        ("scalar", ("B200",)),
        ("scalar", ("B201",)),
        ("scalar", ("C300",)),
        ("scalar", ("perdita_canale_co",)),
        ("add", "FieldReportCategory", "perdita_canale_co"),
        ("flush",),
        ("add", "FieldReport", "REP-WHITE-C300"),
        ("flush",),
        ("add", "InternalCase", "CAS-WHITE-C300"),
        ("flush",),
        ("add", "InternalCaseEvent", "imported"),
        ("add", "InternalCaseEvent", "richiesta_intervento"),
        ("add", "InternalCaseEvent", "riparazione_eseguita"),
        ("add", "InternalCaseEvent", "contestazione_utente"),
        ("scalar", ("4004",)),
        ("scalar", ("guasto_paratoia",)),
        ("add", "FieldReport", "REP-WHITE-4004"),
        ("flush",),
        ("add", "InternalCase", "CAS-WHITE-4004"),
        ("flush",),
        ("add", "InternalCaseEvent", "imported"),
        ("add", "InternalCaseEvent", "assegnazione_incaricato"),
        ("scalar", ("E500",)),
        ("scalar", ("ab_lavori_cd",)),
        ("add", "FieldReportCategory", "ab_lavori_cd"),
        ("flush",),
        ("add", "FieldReport", "REP-WHITE-E500"),
        ("flush",),
        ("add", "InternalCase", "CAS-WHITE-E500"),
        ("flush",),
        ("add", "InternalCaseEvent", "imported"),
        ("commit",),
        ("flush",),
    ]
    monkeypatch.undo()

    reports = {
        report.external_code: report
        for report in db.scalars(select(FieldReport).where(FieldReport.source_system == "white"))
    }
    assert sorted(reports) == ["4004", "C300", "E500"]
    assert db.scalar(select(FieldReport).where(FieldReport.external_code == "B200")) is None

    c300 = reports["C300"]
    created = datetime(2026, 5, 1, 7, 30)
    assert c300.title == "Perdita canale & Co"
    assert c300.description == "Descrizione padre"
    assert c300.reporter_name == "Utente Sintetico"
    assert c300.area_code == "Distr_99_Area Sintetica"
    assert c300.latitude == Decimal("39.123456")
    assert c300.longitude is None
    assert c300.assigned_responsibles == "Operatore Uno"
    assert c300.completion_time_text == "2 ore 15 minuti"
    assert c300.completion_time_minutes == 135
    assert c300.status == "in_progress"
    assert c300.reporter_user_id == user.id
    assert c300.created_by_user_id == user.id
    assert c300.updated_by_user_id == user.id
    assert c300.severity_id == severity_id
    assert c300.created_at.replace(tzinfo=None) == created
    assert c300.server_received_at.replace(tzinfo=None) == created

    new_category = db.scalar(
        select(FieldReportCategory).where(FieldReportCategory.code == "perdita_canale_co")
    )
    assert new_category is not None
    assert c300.category_id == new_category.id
    assert new_category.name == "Perdita canale & Co"
    assert new_category.description == "Categoria importata da White Company: Perdita canale & Co"

    case = db.scalar(select(InternalCase).where(InternalCase.id == c300.internal_case_id))
    assert case is not None
    assert case.case_number == "CAS-WHITE-C300"
    assert case.source_report_id == c300.id
    assert case.status == "archived"
    assert case.description == "Descrizione padre"
    assert case.resolved_at.replace(tzinfo=None) == datetime(2026, 5, 4, 18, 45)
    assert case.closed_at.replace(tzinfo=None) == datetime(2026, 5, 5, 12, 0)
    assert case.created_at.replace(tzinfo=None) == created

    events = db.scalars(
        select(InternalCaseEvent).where(InternalCaseEvent.internal_case_id == case.id)
    ).all()
    by_type = {event.event_type: event for event in events}
    assert sorted(by_type) == [
        "contestazione_utente",
        "imported",
        "richiesta_intervento",
        "riparazione_eseguita",
    ]
    assert by_type["imported"].actor_user_id == user.id
    assert by_type["imported"].note == "Import automatico White Company"
    assert by_type["imported"].event_at.replace(tzinfo=None) == created
    assert by_type["richiesta_intervento"].event_at.replace(tzinfo=None) == datetime(
        2026, 5, 2, 8, 10
    )
    assert by_type["richiesta_intervento"].note == "Primo evento"
    assert by_type["richiesta_intervento"].actor_user_id is None
    assert by_type["riparazione_eseguita"].event_at.replace(tzinfo=None) == created
    assert by_type["riparazione_eseguita"].note is None
    assert by_type["contestazione_utente"].event_at.replace(tzinfo=None) == created
    assert by_type["contestazione_utente"].note == "Nota figlio"

    r4004 = reports["4004"]
    assert r4004.category_id == existing_category_id
    assert r4004.status == "open"
    assert r4004.latitude == Decimal("39.5")
    assert r4004.longitude == Decimal("8.25")
    case4004 = db.scalar(select(InternalCase).where(InternalCase.id == r4004.internal_case_id))
    assert case4004 is not None
    assert case4004.status == "open"
    assert case4004.resolved_at is None
    assert case4004.closed_at is None

    e500 = reports["E500"]
    assert e500.status == "resolved"
    assert e500.server_received_at is None
    assert e500.completion_time_minutes is None
    case_e500 = db.scalar(select(InternalCase).where(InternalCase.id == e500.internal_case_id))
    assert case_e500 is not None
    assert case_e500.status == "resolved"
    e500_events = db.scalars(
        select(InternalCaseEvent).where(InternalCaseEvent.internal_case_id == case_e500.id)
    ).all()
    assert [event.event_type for event in e500_events] == ["imported"]
    assert e500_events[0].event_at == e500.created_at


def test_import_white_reports_creates_default_severity_and_handles_empty_file(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    user = _user(db)
    calls = _record_calls(db, monkeypatch)

    result = svc.import_white_reports(db=db, current_user=user, file_bytes=_workbook([]))

    assert result == svc.WhiteImportResult(
        imported=0, skipped=0, errors=[], categories_created=[], total_events_created=0
    )
    assert calls == [
        ("scalar", ("normal",)),
        ("add", "FieldReportSeverity", "normal"),
        ("flush",),
        ("commit",),
    ]
    monkeypatch.undo()
    severity = db.scalar(select(FieldReportSeverity))
    assert severity is not None
    assert (severity.code, severity.name, severity.rank_order, severity.color_hex) == (
        "normal",
        "Normale",
        20,
        "#64748b",
    )


def test_import_white_reports_with_sheet_without_rows(db: Session) -> None:
    user = _user(db)
    workbook = Workbook()
    buffer = BytesIO()
    workbook.save(buffer)

    result = svc.import_white_reports(db=db, current_user=user, file_bytes=buffer.getvalue())

    assert result.imported == 0
    assert result.errors == []
