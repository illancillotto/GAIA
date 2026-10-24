from __future__ import annotations

import uuid
from datetime import date, time
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.modules.presenze.models import (
    PresenzeCollaborator,
    PresenzeCollaboratorScheduleAssignment,
    PresenzeDailyPunch,
    PresenzeDailyRecord,
    PresenzeScheduleTemplate,
)
from app.modules.presenze.router.helpers import schedules as schedule_helpers
from app.modules.presenze.services import xlsm_export_job as job

_TABLES = [
    PresenzeCollaborator.__table__,
    PresenzeScheduleTemplate.__table__,
    PresenzeCollaboratorScheduleAssignment.__table__,
    PresenzeDailyRecord.__table__,
    PresenzeDailyPunch.__table__,
]


@pytest.fixture()
def db() -> Session:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(bind=engine, tables=_TABLES)
    session = sessionmaker(bind=engine, autocommit=False, autoflush=False)()
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


def _collaborator(db: Session, code: str, **values: Any) -> PresenzeCollaborator:
    collaborator = PresenzeCollaborator(employee_code=code, name=f"Synthetic {code}", **values)
    db.add(collaborator)
    db.flush()
    return collaborator


def _template(db: Session, code: str) -> PresenzeScheduleTemplate:
    template = PresenzeScheduleTemplate(code=code, label=code)
    db.add(template)
    db.flush()
    return template


def _assign(
    db: Session,
    collaborator: PresenzeCollaborator,
    template_id: int,
    valid_from: date | None,
    valid_to: date | None,
) -> PresenzeCollaboratorScheduleAssignment:
    assignment = PresenzeCollaboratorScheduleAssignment(
        collaborator_id=collaborator.id,
        template_id=template_id,
        valid_from=valid_from,
        valid_to=valid_to,
    )
    db.add(assignment)
    db.flush()
    return assignment


def test_resolve_export_template_path_variants(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    existing = tmp_path / "Giornaliere" / "Giornaliere_2026.xlsm"
    existing.parent.mkdir()
    existing.write_bytes(b"x")
    assert job.resolve_export_template_path(str(existing)) == existing
    misspelled = tmp_path / "Giornalere" / "Giornalere_2026.xlsm"
    assert job.resolve_export_template_path(str(misspelled)) == existing
    with pytest.raises(FileNotFoundError, match=r"Template XLSM not found: .*missing\.xlsm"):
        job.resolve_export_template_path(str(tmp_path / "missing.xlsm"))

    monkeypatch.setattr(job, "DEFAULT_TEMPLATE_PATH", existing)
    assert job.resolve_export_template_path(None) == existing
    monkeypatch.setattr(job, "DEFAULT_TEMPLATE_PATH", tmp_path / "default.xlsm")
    with pytest.raises(FileNotFoundError, match=r"Template XLSM not found: .*default\.xlsm"):
        job.resolve_export_template_path("")


@pytest.mark.parametrize(
    ("employee_kind", "kinds", "expected"),
    [
        (" operai ", set(), "OPERAI"),
        ("   ", {"operaio"}, "OPERAI"),
        (None, set(), "PERSONALE"),
        (None, {"operaio", "impiegato"}, "PERSONALE"),
        (None, {"impiegato"}, "IMPIEGATI"),
        (None, {"quadro"}, "QUADRI"),
        (None, {"altro"}, "ALTRO"),
        (None, {"dirigente"}, "PERSONALE"),
    ],
)
def test_resolve_export_employee_kind(
    employee_kind: str | None, kinds: set[str], expected: str
) -> None:
    assert job.resolve_export_employee_kind(employee_kind, kinds) == expected


def test_build_period_end() -> None:
    assert job.build_period_end(date(2026, 12, 1)) == date(2027, 1, 1)
    assert job.build_period_end(date(2026, 5, 1)) == date(2026, 6, 1)


def test_load_latest_template_codes_is_shared_with_schedule_helpers() -> None:
    assert (
        schedule_helpers._load_latest_template_codes_by_collaborator
        is job._load_latest_template_codes_by_collaborator
    )


def test_load_latest_template_codes_skips_queries_without_collaborators() -> None:
    assert job._load_latest_template_codes_by_collaborator(None, []) == {}


def test_load_latest_template_codes_selects_current_then_latest_assignment(db: Session) -> None:
    current = _collaborator(db, "001")
    fallback = _collaborator(db, "002")
    open_ended = _collaborator(db, "003")
    orphan = _collaborator(db, "004")
    unassigned = _collaborator(db, "005")
    old, new, live, future = (_template(db, code) for code in ("OLD", "NEW", "LIVE", "FUTURE"))
    _assign(db, current, old.id, date(2025, 1, 1), date(2025, 12, 31))
    _assign(db, current, live.id, date(2026, 1, 1), None)
    _assign(db, current, future.id, date(2026, 9, 1), None)
    _assign(db, fallback, old.id, date(2024, 1, 1), date(2024, 12, 31))
    _assign(db, fallback, new.id, date(2025, 1, 1), date(2025, 12, 31))
    _assign(db, open_ended, old.id, None, None)
    _assign(db, open_ended, new.id, None, None)
    _assign(db, orphan, 999, None, None)
    statements: list[str] = []
    event.listen(db.get_bind(), "before_cursor_execute", lambda *args: statements.append(args[2]))

    selected = job._load_latest_template_codes_by_collaborator(
        db,
        [unassigned.id, orphan.id, open_ended.id, fallback.id, current.id],
        reference_date=date(2026, 5, 1),
    )

    assert list(selected.items()) == [
        (unassigned.id, None),
        (orphan.id, None),
        (open_ended.id, "NEW"),
        (fallback.id, "NEW"),
        (current.id, "LIVE"),
    ]
    assert len(statements) == 2
    assert (
        "ORDER BY presenze_collaborator_schedule_assignments.collaborator_id ASC, " in statements[0]
    )
    assert "valid_from DESC, presenze_collaborator_schedule_assignments.id DESC" in statements[0]
    assert "FROM presenze_schedule_templates" in statements[1]


def test_load_latest_template_codes_defaults_to_today(db: Session) -> None:
    collaborator = _collaborator(db, "001")
    _assign(db, collaborator, _template(db, "PAST").id, date(2000, 1, 1), date(2000, 12, 31))
    _assign(db, collaborator, _template(db, "TODAY").id, date(2000, 1, 2), date(9999, 12, 31))
    _assign(db, collaborator, _template(db, "LATER").id, date(9999, 1, 1), None)

    assert job._load_latest_template_codes_by_collaborator(db, [collaborator.id]) == {
        collaborator.id: "TODAY"
    }


def _install_export_fakes(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, contract_kind: str | None
) -> dict:
    template_path = tmp_path / "template.xlsm"
    template_path.write_bytes(b"x")
    calls: dict[str, Any] = {"profiles": []}

    def _profile(
        kind: str | None, minutes: int | None, *, template_code: str | None, schedule_codes: list
    ) -> Any:
        calls["profiles"].append((kind, minutes, template_code, schedule_codes))
        return SimpleNamespace(contract_kind=contract_kind, standard_daily_minutes=420)

    monkeypatch.setattr(job, "DEFAULT_TEMPLATE_PATH", template_path)
    monkeypatch.setattr(job, "resolve_contract_profile", _profile)
    monkeypatch.setattr(
        job, "build_schedule_context", lambda _db, **kwargs: calls.setdefault("context", kwargs)
    )
    monkeypatch.setattr(
        job, "compile_workbook", lambda **kwargs: calls.setdefault("workbook", kwargs)
    )
    return calls


def _export(
    db: Any, tmp_path: Path, collaborator_ids: list[uuid.UUID] | None, kind: str | None = None
) -> str:
    return job.generate_xlsm_export(
        db,
        period_start=date(2026, 5, 1),
        collaborator_ids=collaborator_ids,
        employee_kind=kind,
        template_path=None,
        output_path=tmp_path / "out.xlsm",
    )


def test_generate_xlsm_export_builds_rows_for_collaborators_with_days(
    db: Session, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls = _install_export_fakes(monkeypatch, tmp_path, "operaio")
    first = _collaborator(db, "001", contract_kind="impiegato", standard_daily_minutes=360)
    idle = _collaborator(db, "002")
    _assign(db, first, _template(db, "OPERAI").id, date(2026, 1, 1), None)
    record = PresenzeDailyRecord(
        collaborator_id=first.id, work_date=date(2026, 5, 4), schedule_code="T1"
    )
    outside = PresenzeDailyRecord(
        collaborator_id=first.id, work_date=date(2026, 6, 1), schedule_code="T2"
    )
    db.add_all([record, outside])
    db.flush()
    db.add_all(
        [
            PresenzeDailyPunch(daily_record_id=record.id, sequence=2, entry_time=time(13, 0)),
            PresenzeDailyPunch(daily_record_id=record.id, sequence=1, entry_time=time(8, 0)),
        ]
    )
    db.flush()

    assert _export(db, tmp_path, None) == "OPERAI"

    assert calls["profiles"] == [("impiegato", 360, "OPERAI", ["T1"])]
    assert (first.contract_kind, first.standard_daily_minutes) == ("operaio", 420)
    assert calls["context"] == {
        "collaborator_ids": [first.id],
        "date_from": date(2026, 5, 1),
        "date_to": date(2026, 6, 1),
    }
    workbook = calls["workbook"]
    assert workbook["template"] == tmp_path / "template.xlsm"
    assert workbook["output"] == tmp_path / "out.xlsm"
    assert workbook["employee_kind"] == "OPERAI"
    assert workbook["schedule_context"] is calls["context"]
    [row] = workbook["rows"]
    assert row.collaborator is first and row.daily_rows == [record]
    assert [punch.sequence for punch in row.punches_by_record_id[str(record.id)]] == [1, 2]
    assert idle.id not in {item.collaborator.id for item in workbook["rows"]}


def test_generate_xlsm_export_keeps_explicit_kind_when_profile_has_no_kind(
    db: Session, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls = _install_export_fakes(monkeypatch, tmp_path, None)
    collaborator = _collaborator(db, "001")
    _collaborator(db, "002")
    db.add(PresenzeDailyRecord(collaborator_id=collaborator.id, work_date=date(2026, 5, 31)))
    db.flush()

    assert _export(db, tmp_path, [collaborator.id], kind="speciali") == "SPECIALI"
    assert calls["profiles"] == [(None, None, None, [None])]
    assert collaborator.contract_kind is None


def test_generate_xlsm_export_rejects_empty_scopes(
    db: Session, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _install_export_fakes(monkeypatch, tmp_path, None)
    with pytest.raises(ValueError, match="No collaborators found for the selected export scope"):
        _export(db, tmp_path, [uuid.uuid4()])
    _collaborator(db, "001")
    with pytest.raises(ValueError, match="No daily rows found for the selected period"):
        _export(db, tmp_path, None)


class _ScriptedDb:
    """Session stub returning daily rows that belong to no selected collaborator.

    The real queries cannot produce this shape (daily rows are filtered by the selected
    collaborator ids); the stub pins the defensive ``not export_rows`` guard.
    """

    def __init__(self, *row_sets: list) -> None:
        self.row_sets = list(row_sets)

    def execute(self, _statement: Any) -> Any:
        rows = self.row_sets.pop(0)
        return SimpleNamespace(scalars=lambda: SimpleNamespace(all=lambda: rows))


def test_generate_xlsm_export_guards_rows_without_matching_collaborator(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _install_export_fakes(monkeypatch, tmp_path, None)
    collaborator = SimpleNamespace(id=uuid.uuid4())
    stray_row = SimpleNamespace(id=uuid.uuid4(), collaborator_id=uuid.uuid4())
    db = _ScriptedDb([collaborator], [stray_row], [], [], [])
    with pytest.raises(ValueError, match="No daily rows found for the selected period"):
        _export(db, tmp_path, None)
