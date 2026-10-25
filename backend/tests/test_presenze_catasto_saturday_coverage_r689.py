"""Characterization of the catasto Saturday coverage counts (R689).

``_build_catasto_saturday_coverage_counts`` counts, per catasto/magazzino operaio
and month, the Saturdays covered by complete punches or by a ferie/permesso
absence (case and surrounding whitespace ignored). Synthetic SQLite only.
"""

from __future__ import annotations

import uuid
from datetime import date, time

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base
from app.models.application_user import ApplicationUser
from app.modules.presenze.models import (
    PRESENZE_CONTRACT_KIND_OPERAIO,
    PRESENZE_OPERAI_GROUP_CATASTO_MAGAZZINO,
    PresenzeCollaborator,
    PresenzeDailyPunch,
    PresenzeDailyRecord,
)
from app.modules.presenze.router.helpers import daily_records


@pytest.fixture
def db():
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(
        bind=engine,
        tables=[
            ApplicationUser.__table__,
            *(
                table
                for name, table in Base.metadata.tables.items()
                if name.startswith("presenze_")
            ),
        ],
    )
    session_factory = sessionmaker(bind=engine, autocommit=False, autoflush=False)
    with session_factory() as session:
        yield session
    engine.dispose()


def _collaborator(
    db: Session, code: str, *, contract_kind=PRESENZE_CONTRACT_KIND_OPERAIO, group=None
):
    collaborator = PresenzeCollaborator(
        employee_code=code,
        company_code="53",
        name=f"OPERAIO {code}",
        contract_kind=contract_kind,
        operai_group=group,
    )
    db.add(collaborator)
    db.flush()
    return collaborator


def _record(
    db: Session,
    collaborator,
    work_date: date,
    *,
    cause=None,
    justified=None,
    absence=None,
    punches=(),
):
    record = PresenzeDailyRecord(
        id=uuid.uuid4(),
        collaborator_id=collaborator.id,
        work_date=work_date,
        resolved_absence_cause=cause,
        justified_minutes=justified,
        absence_minutes=absence,
    )
    db.add(record)
    db.flush()
    for sequence, (entry, exit_) in enumerate(punches, start=1):
        db.add(
            PresenzeDailyPunch(
                daily_record_id=record.id, sequence=sequence, entry_time=entry, exit_time=exit_
            )
        )
    db.flush()
    return record


COMPLETE = ((time(7, 0), time(13, 0)),)

# (label, saturday record kwargs, counted)
SATURDAY_CASES = [
    ("complete punches", {"punches": COMPLETE}, 1),
    ("incomplete punch only", {"punches": ((time(7, 0), None),)}, 0),
    ("zero length complete punch", {"punches": ((time(7, 0), time(7, 0)),)}, 0),
    ("no punches no cause", {}, 0),
    ("ferie justified", {"cause": "ferie", "justified": 420}, 1),
    ("permesso absence only", {"cause": "permesso", "absence": 60}, 1),
    ("ferie mixed case and spaces", {"cause": "  FeRie ", "justified": 30}, 1),
    ("ferie zero minutes", {"cause": "ferie", "justified": 0, "absence": 0}, 0),
    ("ferie null minutes", {"cause": "ferie"}, 0),
    ("malattia not a covering cause", {"cause": "malattia", "justified": 420, "absence": 420}, 0),
    (
        "permesso_sindacale not a covering cause",
        {"cause": "permesso_sindacale", "justified": 420},
        0,
    ),
    ("empty cause", {"cause": "", "justified": 420}, 0),
    (
        "incomplete punch plus permesso",
        {"cause": "Permesso", "absence": 30, "punches": ((None, time(9, 0)),)},
        1,
    ),
]


@pytest.mark.parametrize(
    ("label", "kwargs", "expected"), SATURDAY_CASES, ids=[case[0] for case in SATURDAY_CASES]
)
def test_single_saturday_coverage(db, label, kwargs, expected) -> None:
    collaborator = _collaborator(db, "200", group=PRESENZE_OPERAI_GROUP_CATASTO_MAGAZZINO)
    saturday = _record(db, collaborator, date(2026, 6, 6), **kwargs)
    db.commit()

    counts = daily_records._build_catasto_saturday_coverage_counts(
        db, [saturday], {collaborator.id: collaborator}
    )

    assert counts == {(collaborator.id, 2026, 6): expected}, label


def test_counts_only_saturdays_of_requested_months_and_collaborators(db) -> None:
    catasto = _collaborator(db, "300", group=PRESENZE_OPERAI_GROUP_CATASTO_MAGAZZINO)
    other_catasto = _collaborator(db, "301", group=PRESENZE_OPERAI_GROUP_CATASTO_MAGAZZINO)
    # Requested months: November and December 2026 (year rollover for the range end).
    november_anchor = _record(db, catasto, date(2026, 11, 2))
    december_anchor = _record(db, catasto, date(2026, 12, 1))
    _record(db, catasto, date(2026, 11, 7), punches=COMPLETE)
    _record(db, catasto, date(2026, 11, 14), cause="ferie", justified=420)
    _record(db, catasto, date(2026, 11, 9), punches=COMPLETE)  # Monday: ignored
    _record(db, catasto, date(2026, 12, 5), cause="permesso", absence=120)
    _record(db, catasto, date(2026, 12, 12), punches=COMPLETE)
    _record(db, catasto, date(2026, 12, 19), cause="malattia", justified=420)
    _record(db, catasto, date(2027, 1, 2), punches=COMPLETE)  # past range end
    _record(db, catasto, date(2026, 10, 31), punches=COMPLETE)  # before range start
    # Other collaborator: only October requested, so its November Saturday is in range but not counted.
    october_anchor = _record(db, other_catasto, date(2026, 10, 5))
    _record(db, other_catasto, date(2026, 10, 3), punches=COMPLETE)
    _record(db, other_catasto, date(2026, 11, 7), punches=COMPLETE)
    db.commit()

    counts = daily_records._build_catasto_saturday_coverage_counts(
        db,
        [november_anchor, december_anchor, october_anchor],
        {catasto.id: catasto, other_catasto.id: other_catasto},
    )

    assert counts == {
        (catasto.id, 2026, 11): 2,
        (catasto.id, 2026, 12): 2,
        (other_catasto.id, 2026, 10): 1,
    }


def test_non_catasto_operai_and_missing_collaborators_are_excluded(db) -> None:
    impiegato = _collaborator(
        db, "400", contract_kind="impiegato", group=PRESENZE_OPERAI_GROUP_CATASTO_MAGAZZINO
    )
    other_group = _collaborator(db, "401", group="altro_gruppo")
    unknown = _collaborator(db, "402", group=PRESENZE_OPERAI_GROUP_CATASTO_MAGAZZINO)
    records = [
        _record(db, impiegato, date(2026, 6, 6), punches=COMPLETE),
        _record(db, other_group, date(2026, 6, 6), punches=COMPLETE),
        _record(db, unknown, date(2026, 6, 6), punches=COMPLETE),
    ]
    db.commit()

    counts = daily_records._build_catasto_saturday_coverage_counts(
        db, records, {impiegato.id: impiegato, other_group.id: other_group}
    )

    assert counts == {}
