"""Pins the current end-to-end outcome of the riordino demo seed (R1039).

Pre-existing bug, deliberately not fixed (R393, R1039): right after
``create_practice`` the ``practice.phases`` relationship is still empty, so
``_apply_demo_state`` finds no phase and every demo practice stays in draft.
Fixing it is a functional change that needs a user decision.
"""

from __future__ import annotations

from collections.abc import Generator

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.models.application_user import ApplicationUser
from app.modules.riordino.models import RiordinoPractice, RiordinoStepTemplate
from app.modules.riordino.services.demo_seed_service import DEMO_PRACTICES, ensure_demo_practices

TEMPLATES = [
    ("phase_1", "F1_A", 1, True),
    ("phase_1", "F1_B", 2, False),
    ("phase_2", "F2_A", 1, True),
]


@pytest.fixture
def db() -> Generator[Session, None, None]:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(bind=engine)
    session = sessionmaker(bind=engine, autocommit=False, autoflush=False)()
    session.add(
        ApplicationUser(
            username="demo",
            email="demo@example.local",
            password_hash="synthetic",
            role="admin",
            is_active=True,
        )
    )
    session.add_all(
        RiordinoStepTemplate(
            phase_code=phase, code=code, title=code, sequence_no=seq, is_required=required
        )
        for phase, code, seq, required in TEMPLATES
    )
    session.commit()
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


def test_demo_seed_leaves_every_demo_practice_in_draft(db: Session) -> None:
    assert ensure_demo_practices(db) == {"created": 5, "skipped": 0, "total": 5}
    db.expire_all()

    practices = {practice.title: practice for practice in db.scalars(select(RiordinoPractice))}
    assert sorted(practices) == sorted(payload["title"] for payload in DEMO_PRACTICES)
    for payload in DEMO_PRACTICES:
        practice = practices[payload["title"]]
        assert (
            practice.status,
            practice.current_phase,
            practice.opened_at,
            practice.completed_at,
            practice.archived_at,
        ) == ("draft", "phase_1", None, None, None)
        assert sorted((phase.phase_code, phase.status) for phase in practice.phases) == [
            ("phase_1", "not_started"),
            ("phase_2", "not_started"),
        ]
        steps = [step for phase in practice.phases for step in phase.steps]
        assert sorted((step.code, step.status) for step in steps) == [
            ("F1_A", "todo"),
            ("F1_B", "todo"),
            ("F2_A", "todo"),
        ]
