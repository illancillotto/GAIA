from __future__ import annotations

from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy import select
from step_fixtures import login, scheda, summary

from app.modules.elaborazioni.step import history
from app.modules.elaborazioni.step.models import StepContribuente, StepObservation, StepSyncJob
from app.modules.elaborazioni.step.persistence import StoredPdf, persist_scheda, upsert_summary

FIRST = datetime(2026, 12, 7, 1, 0, tzinfo=UTC)
SECOND = datetime(2026, 12, 8, 1, 0, tzinfo=UTC)
THIRD = datetime(2026, 12, 9, 1, 0, tzinfo=UTC)


def _scan(db, codes: list[str], now: datetime) -> dict[str, int]:
    job = StepSyncJob(status="processing", mode="sync")
    db.add(job)
    db.flush()
    for code in codes:
        upsert_summary(db, summary(code), job_id=job.id, now=now)
    result = history.record_presence(db, job_id=job.id, now=now)
    db.commit()
    return result


def _missing(db) -> list[str]:
    query = select(StepContribuente.codice_fiscale).where(
        StepContribuente.missing_since.is_not(None)
    )
    return list(db.scalars(query))


def test_exit_and_return_are_recorded_once(db) -> None:
    upsert_summary(db, summary("ALTRO", COD_ENT="99999"), job_id=None, now=FIRST)
    assert _scan(db, ["A", "B"], FIRST) == {"missing_new": 0, "returned": 0, "missing_skipped": 0}
    assert _scan(db, ["A"], SECOND)["missing_new"] == 1
    assert _missing(db) == ["B"]
    assert _scan(db, ["A"], THIRD)["missing_new"] == 0
    assert _scan(db, ["A", "B"], THIRD)["returned"] == 1
    assert _missing(db) == []
    kinds = db.scalars(select(StepObservation.kind)).all()
    assert sorted(kinds) == ["assente", "riapparso"]


def test_mass_disappearance_is_not_recorded(db) -> None:
    codes = [f"C{index:02d}" for index in range(30)]
    _scan(db, codes, FIRST)
    assert _scan(db, codes[:9], SECOND) == {
        "missing_new": 0,
        "returned": 0,
        "missing_skipped": 21,
    }
    assert _missing(db) == []


def test_api_shows_absence_and_timeline(client, session_factory, storage_dirs) -> None:
    with session_factory() as db:
        result = persist_scheda(
            db, scheda("B"), job_id=None, now=FIRST, pdf_store=lambda *_: StoredPdf("unavailable")
        )
        contribuente_id = result.contribuente.id
        _scan(db, ["A"], SECOND)
    headers = login(client)
    base = "/elaborazioni/step"
    overview = client.get(f"{base}/overview", headers=headers).json()
    assert Decimal(overview["residuo_totale"]) == Decimal("1405.12")
    listed = client.get(f"{base}/assenti", headers=headers).json()
    assert [row["codice_fiscale"] for row in listed] == ["B"]
    detail = client.get(f"{base}/contribuenti/{contribuente_id}", headers=headers).json()
    assert detail["missing_since"]
    assert [event["kind"] for event in detail["storico"]] == ["assente", "scheda"]
    assert detail["storico"][0]["discaricato"] is None
    assert Decimal(detail["storico"][1]["discaricato"]) == 0
    assert Decimal(detail["storico"][0]["residuo"]) == Decimal("1405.12")
