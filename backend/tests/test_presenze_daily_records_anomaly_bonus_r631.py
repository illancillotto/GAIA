"""Characterization of anomaly list items and monthly night bonus (R631)."""

from __future__ import annotations

import uuid
from datetime import date, time, timedelta
from types import SimpleNamespace

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base
from app.models.application_user import ApplicationUser
from app.modules.presenze.models import (
    PresenzeCollaborator,
    PresenzeDailyPunch,
    PresenzeDailyRecord,
    PresenzeImportJob,
)
from app.modules.presenze.router.helpers import daily_records as dr
from app.modules.presenze.services import operai_daily_policy
from app.modules.presenze.services.gate_mobile_payloads import presenze_extra_minutes

RECORD_ID = uuid.UUID("00000000-0000-0000-0000-000000000001")
COLLABORATOR_ID = uuid.UUID("00000000-0000-0000-0000-0000000000c1")


def _anomaly_record(**overrides):
    values = {
        "id": RECORD_ID,
        "collaborator_id": COLLABORATOR_ID,
        "work_date": date(2026, 5, 4),
        "schedule_code": "OPE",
        "stato": "Presente",
        "ordinary_minutes": 420,
        "absence_minutes": 0,
        "km_value": 12,
        "evidenze": "Ritardo",
        "straordinario_minutes": None,
        "override_straordinario_minutes": None,
        "mpe_minutes": None,
        "override_mpe_minutes": None,
        "raw_payload_json": None,
        "request_type": None,
        "request_description": None,
        "request_status": None,
        "request_authorized_by": None,
        "detail": {},
    }
    values.update(overrides)
    return SimpleNamespace(**values)


def _collaborator(*, company_label, company_code):
    return SimpleNamespace(
        name="ROSSI MARIO",
        employee_code="117",
        company_label=company_label,
        company_code=company_code,
    )


@pytest.mark.parametrize(
    ("collaborator", "expected"),
    [
        (None, (str(COLLABORATOR_ID), "—", "—")),
        (
            _collaborator(company_label="Consorzio", company_code="53"),
            ("ROSSI MARIO", "117", "Consorzio"),
        ),
        (_collaborator(company_label="", company_code="53"), ("ROSSI MARIO", "117", "53")),
        (_collaborator(company_label=None, company_code=None), ("ROSSI MARIO", "117", "—")),
    ],
)
def test_anomaly_item_collaborator_fields(
    monkeypatch: pytest.MonkeyPatch, collaborator, expected
) -> None:
    monkeypatch.setattr(dr, "_daily_record_detail", lambda record: record.detail)
    collaborator_map = {} if collaborator is None else {COLLABORATOR_ID: collaborator}
    item = dr._serialize_anomaly_list_item(_anomaly_record(), collaborator_map=collaborator_map)
    assert (item.collaborator_name, item.collaborator_code, item.company) == expected


@pytest.mark.parametrize(
    ("straordinario", "override_straordinario", "mpe", "override_mpe", "expected"),
    [
        (None, None, None, None, 0),
        (30, None, 15, None, 45),
        (30, 0, 15, None, 15),
        (30, None, 15, 0, 30),
        (30, 60, 15, 5, 65),
        (None, 0, None, 0, 0),
        (0, None, 0, None, 0),
    ],
)
def test_anomaly_item_effective_extra_minutes(
    monkeypatch: pytest.MonkeyPatch,
    straordinario,
    override_straordinario,
    mpe,
    override_mpe,
    expected,
) -> None:
    monkeypatch.setattr(dr, "_daily_record_detail", lambda record: record.detail)
    record = _anomaly_record(
        straordinario_minutes=straordinario,
        override_straordinario_minutes=override_straordinario,
        mpe_minutes=mpe,
        override_mpe_minutes=override_mpe,
    )
    item = dr._serialize_anomaly_list_item(record, collaborator_map={})
    assert item.effective_extra_minutes == expected


def test_anomaly_item_detail_fields(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(dr, "_daily_record_detail", lambda record: record.detail)
    detail = {
        "programmed_schedule": "07:00-14:00",
        "status": "Anomalia",
        "time_slots": "07:00 14:00",
        "day_summary": {"A": "1", "B": "2", "C": "3", "D": "4"},
        "anomalies": ["timbratura mancante"],
        "requests": ["ferie"],
    }
    record = _anomaly_record(work_date=date(2026, 5, 9), detail=detail)
    item = dr._serialize_anomaly_list_item(record, collaborator_map={})
    assert item.model_dump() == {
        "id": RECORD_ID,
        "collaborator_id": COLLABORATOR_ID,
        "work_date": date(2026, 5, 9),
        "collaborator_name": str(COLLABORATOR_ID),
        "collaborator_code": "—",
        "company": "—",
        "schedule_code": "OPE",
        "programmed_schedule": "07:00-14:00",
        "status": "Anomalia",
        "time_slots": "07:00 14:00",
        "ordinary_minutes": 420,
        "absence_minutes": 0,
        "effective_extra_minutes": 0,
        "km_value": 12,
        "special_day": True,
        "has_anomalies": True,
        "has_requests": True,
        "evidenze": "Ritardo",
        "summary": "A: 1 · B: 2 · C: 3",
    }

    plain = dr._serialize_anomaly_list_item(_anomaly_record(), collaborator_map={})
    assert (
        plain.status,
        plain.summary,
        plain.special_day,
        plain.has_anomalies,
        plain.has_requests,
    ) == (
        "Presente",
        "—",
        False,
        False,
        False,
    )


def test_accounted_anomaly_items_apply_effective_extra_values(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(dr, "_daily_record_detail", lambda record: record.detail)
    first = _anomaly_record()
    second = _anomaly_record(
        id=uuid.UUID("00000000-0000-0000-0000-000000000002"), ordinary_minutes=100
    )
    collaborator = _collaborator(company_label="Consorzio", company_code="53")
    snapshot_calls = []

    def fake_snapshot_map(_db, ids):
        snapshot_calls.append(ids)
        return {COLLABORATOR_ID: collaborator}

    monkeypatch.setattr(dr, "_build_collaborator_snapshot_map", fake_snapshot_map)
    classifications = {
        first.id: SimpleNamespace(key=first.id, extra_minutes=None, recognized_minutes=None),
        second.id: SimpleNamespace(key=second.id, extra_minutes=None, recognized_minutes=None),
    }
    monkeypatch.setattr(
        dr,
        "_build_classification_map",
        lambda _db, records: {record.id: classifications[record.id] for record in records},
    )
    extra_values = {
        first.id: {"ordinary_minutes": 360, "effective_extra_minutes": 75},
        second.id: {"effective_extra_minutes": None},
    }
    monkeypatch.setattr(
        dr, "gate_values", lambda record, classification: extra_values[classification.key]
    )

    items = dr._serialize_accounted_anomaly_items(None, [first, second])

    assert snapshot_calls == [[COLLABORATOR_ID]]
    assert [
        (item.id, item.ordinary_minutes, item.effective_extra_minutes, item.company)
        for item in items
    ] == [
        (first.id, 360, 75, "Consorzio"),
        (second.id, 100, 0, "Consorzio"),
    ]


@pytest.mark.parametrize(
    ("classification", "imported_extra", "expected"),
    [
        # Reconstructed extra minutes larger than the imported value win, as on GaTe.
        (SimpleNamespace(extra_minutes=90, recognized_minutes=None), 30, 90),
        (SimpleNamespace(extra_minutes=10, recognized_minutes=None), 30, 30),
        # Recognized minutes: the classification decides, even when lower.
        (SimpleNamespace(extra_minutes=15, recognized_minutes=480), 30, 15),
        # Attested shift overtime keeps the imported value.
        (SimpleNamespace(extra_minutes=90, recognized_minutes=None, shift_overtime_attested=True), 30, 30),
    ],
)
def test_accounted_anomaly_items_match_gate_extra_minutes(
    monkeypatch: pytest.MonkeyPatch, classification, imported_extra: int, expected: int
) -> None:
    monkeypatch.setattr(dr, "_daily_record_detail", lambda record: record.detail)
    record = _anomaly_record()
    monkeypatch.setattr(dr, "_build_collaborator_snapshot_map", lambda _db, ids: {})
    monkeypatch.setattr(dr, "_build_classification_map", lambda _db, records: {record.id: classification})
    monkeypatch.setattr(
        operai_daily_policy,
        "effective_extra_values",
        lambda _record, _classification: {"effective_extra_minutes": imported_extra},
    )

    [item] = dr._serialize_accounted_anomaly_items(None, [record])

    assert item.effective_extra_minutes == expected
    assert item.effective_extra_minutes == presenze_extra_minutes(
        SimpleNamespace(effective_extra_minutes=imported_extra), classification
    )


@pytest.fixture
def night_db():
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    session_factory = sessionmaker(bind=engine, autocommit=False, autoflush=False)
    Base.metadata.create_all(
        bind=engine,
        tables=[
            ApplicationUser.__table__,
            PresenzeCollaborator.__table__,
            PresenzeImportJob.__table__,
            PresenzeDailyRecord.__table__,
            PresenzeDailyPunch.__table__,
        ],
    )
    with session_factory() as db:
        yield db
    engine.dispose()


def _night_classification(minutes: int):
    return SimpleNamespace(
        ordinary_night_minutes=minutes, shift_night_minutes=0, shift_festive_night_minutes=0
    )


def test_monthly_night_bonus_map_counts_months_across_year_boundary(
    night_db, monkeypatch: pytest.MonkeyPatch
) -> None:
    db = night_db
    first = PresenzeCollaborator(employee_code="1", company_code="53", name="PRIMO")
    second = PresenzeCollaborator(employee_code="2", company_code="53", name="SECONDO")
    db.add_all([first, second])
    db.flush()

    def add_record(collaborator, work_date):
        record = PresenzeDailyRecord(collaborator_id=collaborator.id, work_date=work_date)
        db.add(record)
        db.flush()
        return record

    december = add_record(first, date(2025, 12, 1))
    january = [add_record(first, date(2026, 1, 1) + timedelta(days=offset)) for offset in range(20)]
    february_second = add_record(second, date(2026, 2, 28))
    second_december = add_record(second, date(2025, 12, 31))
    november = add_record(first, date(2025, 11, 30))
    march = add_record(second, date(2026, 3, 1))
    db.add(PresenzeDailyPunch(daily_record_id=january[1].id, sequence=2, entry_time=time(20, 0)))
    db.add(PresenzeDailyPunch(daily_record_id=january[1].id, sequence=1, entry_time=time(8, 0)))
    db.add(PresenzeDailyPunch(daily_record_id=december.id, sequence=1, entry_time=time(9, 0)))
    db.commit()

    night_minutes = {record.id: 60 for record in january}
    night_minutes[february_second.id] = 0
    night_minutes[second_december.id] = 30
    night_minutes[november.id] = 999
    night_minutes[march.id] = 999
    night_minutes[december.id] = 0
    captured = {}

    def fake_classification_map(_db, records, *, punches_by_record_id):
        captured["records"] = [record.id for record in records]
        captured["punches"] = {
            record_id: [(punch.sequence, punch.entry_time) for punch in punches]
            for record_id, punches in punches_by_record_id.items()
        }
        return {record.id: _night_classification(night_minutes[record.id]) for record in records}

    monkeypatch.setattr(dr, "_build_classification_map", fake_classification_map)
    caller_classifications = {february_second.id: _night_classification(15)}

    inputs = [january[5], december, february_second, second_december]
    result = dr._build_monthly_night_bonus_map(db, inputs, classifications=caller_classifications)

    assert set(captured["records"]) == {
        december.id,
        *[record.id for record in january],
        february_second.id,
        second_december.id,
    }
    first_ids = [record.id for record in [december, *january]]
    second_ids = [second_december.id, february_second.id]
    expected_order = first_ids + second_ids if first.id < second.id else second_ids + first_ids
    assert captured["records"] == expected_order
    assert captured["punches"] == {
        december.id: [(1, time(9, 0))],
        january[1].id: [(1, time(8, 0)), (2, time(20, 0))],
    }
    assert result == {
        january[5].id: {
            "monthly_night_shift_count": 20,
            "ordinary_night_bonus_threshold_met": True,
            "ordinary_night_bonus_rate": 15,
        },
        december.id: {
            "monthly_night_shift_count": 0,
            "ordinary_night_bonus_threshold_met": False,
            "ordinary_night_bonus_rate": None,
        },
        february_second.id: {
            "monthly_night_shift_count": 1,
            "ordinary_night_bonus_threshold_met": False,
            "ordinary_night_bonus_rate": 10,
        },
        second_december.id: {
            "monthly_night_shift_count": 1,
            "ordinary_night_bonus_threshold_met": False,
            "ordinary_night_bonus_rate": 10,
        },
    }


def test_monthly_night_bonus_map_handles_missing_rows_and_no_records(
    night_db, monkeypatch: pytest.MonkeyPatch
) -> None:
    assert dr._build_monthly_night_bonus_map(night_db, []) == {}

    calls = []

    def fake_classification_map(_db, records, *, punches_by_record_id):
        calls.append((list(records), punches_by_record_id))
        return {}

    monkeypatch.setattr(dr, "_build_classification_map", fake_classification_map)
    transient = SimpleNamespace(
        id=RECORD_ID, collaborator_id=COLLABORATOR_ID, work_date=date(2026, 12, 15)
    )
    result = dr._build_monthly_night_bonus_map(night_db, [transient])
    assert calls == [([], {})]
    assert result == {
        RECORD_ID: {
            "monthly_night_shift_count": 0,
            "ordinary_night_bonus_threshold_met": False,
            "ordinary_night_bonus_rate": None,
        }
    }


def test_monthly_night_bonus_map_skips_stored_rows_without_classification(
    night_db, monkeypatch: pytest.MonkeyPatch
) -> None:
    collaborator = PresenzeCollaborator(employee_code="3", company_code="53", name="TERZO")
    night_db.add(collaborator)
    night_db.flush()
    record = PresenzeDailyRecord(collaborator_id=collaborator.id, work_date=date(2026, 12, 15))
    night_db.add(record)
    night_db.commit()
    monkeypatch.setattr(dr, "_build_classification_map", lambda *_args, **_kwargs: {})
    result = dr._build_monthly_night_bonus_map(night_db, [record])
    assert result[record.id]["monthly_night_shift_count"] == 0
