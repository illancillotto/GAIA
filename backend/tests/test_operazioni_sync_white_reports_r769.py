"""Characterization of sync_white_reports report/case/event import (slice R769).

Uses only an in-memory SQLite database and synthetic rows: no network, no credentials.
"""

from __future__ import annotations

from collections.abc import Generator
from datetime import datetime
from decimal import Decimal

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.models.application_user import ApplicationUser, ApplicationUserRole
from app.modules.elaborazioni.bonifica_oristanese.apps.reports.client import BonificaReportRow
from app.modules.operazioni.models.reports import (
    FieldReport,
    FieldReportCategory,
    FieldReportSeverity,
    InternalCase,
    InternalCaseEvent,
)
from app.modules.operazioni.services.sync_white import WhiteReportsSyncResult, sync_white_reports

NOTE = "Sync automatico White Company da provider Bonifica Oristanese"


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
        engine.dispose()


@pytest.fixture
def user(db: Session) -> ApplicationUser:
    current_user = ApplicationUser(
        username="sync-r769",
        email="sync-r769@example.local",
        password_hash="synthetic",
        role=ApplicationUserRole.SUPER_ADMIN.value,
        is_active=True,
    )
    db.add(current_user)
    db.commit()
    return current_user


def _row(
    code: str,
    *,
    type_name: str = "Perdita canale",
    created: str | None = "05/03/2026 08:30",
    status: str | None = "In lavorazione",
    archived: bool = False,
    lat: str | None = "39,9",
    lon: str | None = "8.6",
) -> BonificaReportRow:
    return BonificaReportRow(
        external_code=code,
        report_type_name=type_name,
        urgent=False,
        description=f"Descrizione {code}",
        reporter_name="Rossi Mario",
        area_code="A1",
        created_at_text=created,
        latitude_text=lat,
        longitude_text=lon,
        archived=archived,
        status_text=status,
        assigned_responsibles="Bianchi",
    )


def _report(db: Session, code: str) -> FieldReport:
    return db.scalars(select(FieldReport).where(FieldReport.external_code == code)).one()


def test_full_import_with_timestamp_maps_report_case_and_event(
    db: Session, user: ApplicationUser
) -> None:
    result = sync_white_reports(db=db, current_user=user, rows=[_row("W1")])

    assert result == WhiteReportsSyncResult(synced=1, skipped=0, errors=[], total_events_created=1)
    stamp = datetime(2026, 3, 5, 8, 30)
    report = _report(db, "W1")
    severity = db.scalars(select(FieldReportSeverity)).one()
    category = db.scalars(select(FieldReportCategory)).one()
    assert (severity.code, severity.name, severity.rank_order, severity.color_hex) == (
        "normal",
        "Normale",
        20,
        "#64748b",
    )
    assert (category.code, category.name, category.sort_order) == (
        "categoria_white",
        "Perdita canale",
        0,
    )
    assert report.report_number == "REP-WHITE-W1"
    assert report.reporter_user_id == user.id
    assert report.created_by_user_id == user.id
    assert report.updated_by_user_id == user.id
    assert report.title == "Perdita canale"
    assert report.description == "Descrizione W1"
    assert report.reporter_name == "Rossi Mario"
    assert report.area_code == "A1"
    assert report.latitude == Decimal("39.9")
    assert report.longitude == Decimal("8.6")
    assert report.assigned_responsibles == "Bianchi"
    assert report.completion_time_text is None
    assert report.completion_time_minutes is None
    assert report.source_system == "white"
    assert report.status == "in_progress"
    assert report.category_id == category.id
    assert report.severity_id == severity.id
    assert report.created_at.replace(tzinfo=None) == stamp
    assert report.server_received_at.replace(tzinfo=None) == stamp

    case = db.scalars(select(InternalCase)).one()
    assert report.internal_case_id == case.id
    assert case.case_number == "CAS-WHITE-W1"
    assert case.source_report_id == report.id
    assert case.title == "Perdita canale"
    assert case.description == "Descrizione W1"
    assert case.category_id == category.id
    assert case.severity_id == severity.id
    assert case.status == "in_progress"
    assert case.created_by_user_id == user.id
    assert case.updated_by_user_id == user.id
    assert case.created_at.replace(tzinfo=None) == stamp

    event = db.scalars(select(InternalCaseEvent)).one()
    assert event.internal_case_id == case.id
    assert event.event_type == "imported"
    assert event.event_at.replace(tzinfo=None) == stamp
    assert event.actor_user_id == user.id
    assert event.note == NOTE


def test_import_without_timestamp_uses_defaults(db: Session, user: ApplicationUser) -> None:
    result = sync_white_reports(
        db=db, current_user=user, rows=[_row("W2", created=None, lat=None, lon="x")]
    )

    assert result.synced == 1
    report = _report(db, "W2")
    case = db.scalars(select(InternalCase)).one()
    event = db.scalars(select(InternalCaseEvent)).one()
    assert report.latitude is None
    assert report.longitude is None
    assert report.server_received_at is None
    assert report.created_at is not None
    assert case.created_at is not None
    assert event.event_at == report.created_at


@pytest.mark.parametrize(
    ("status", "archived", "report_status", "case_status"),
    [
        ("  Completato ", False, "resolved", "resolved"),
        ("NON PRESA IN CARICO", False, "open", "open"),
        ("sconosciuto", False, "open", "open"),
        (None, False, "open", "open"),
        ("completato", True, "resolved", "archived"),
    ],
)
def test_status_mapping_and_archived_case(
    db: Session,
    user: ApplicationUser,
    status: str | None,
    archived: bool,
    report_status: str,
    case_status: str,
) -> None:
    sync_white_reports(
        db=db, current_user=user, rows=[_row("W3", status=status, archived=archived)]
    )

    assert _report(db, "W3").status == report_status
    assert db.scalars(select(InternalCase)).one().status == case_status


def test_skips_existing_and_reuses_severity_and_categories(
    db: Session, user: ApplicationUser
) -> None:
    first = sync_white_reports(db=db, current_user=user, rows=[_row("W4", type_name="Tipo A")])
    named = FieldReportCategory(code="named", name="Tipo B", is_active=True, sort_order=1)
    db.add(named)
    db.commit()

    second = sync_white_reports(
        db=db,
        current_user=user,
        rows=[
            _row("W4"),
            _row("W5", type_name="Tipo B"),
            _row("W6", type_name="Tipo C"),
        ],
    )

    assert first == WhiteReportsSyncResult(synced=1, skipped=0, errors=[], total_events_created=1)
    assert second == WhiteReportsSyncResult(synced=2, skipped=1, errors=[], total_events_created=2)
    fallback = db.scalars(
        select(FieldReportCategory).where(FieldReportCategory.code == "categoria_white")
    ).one()
    assert fallback.name == "Tipo A"
    assert _report(db, "W5").category_id == named.id
    assert _report(db, "W6").category_id == fallback.id
    assert len(db.scalars(select(FieldReportSeverity)).all()) == 1
    assert len(db.scalars(select(FieldReport)).all()) == 3
    assert len(db.scalars(select(InternalCaseEvent)).all()) == 3


def test_empty_rows_commits_default_severity(db: Session, user: ApplicationUser) -> None:
    result = sync_white_reports(db=db, current_user=user, rows=[])

    assert result == WhiteReportsSyncResult(synced=0, skipped=0, errors=[], total_events_created=0)
    db.rollback()
    assert db.scalars(select(FieldReportSeverity.code)).all() == ["normal"]
