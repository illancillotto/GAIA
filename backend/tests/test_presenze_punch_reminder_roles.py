from __future__ import annotations

from collections.abc import Generator
from datetime import UTC, date, datetime, time, timedelta
from uuid import uuid4

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.db.base import Base
from app.models.application_user import ApplicationUser, ApplicationUserRole
from app.modules.operazioni.models.organizational import OperatorProfile
from app.modules.organigramma.models.org_assignment import OrgAssignment
from app.modules.organigramma.models.org_unit import OrgUnit
from app.modules.presenze.models import (
    PresenzeCollaborator,
    PresenzeDailyPunch,
    PresenzeDailyRecord,
)
from app.modules.presenze.services.punch_reminder_job import (
    load_reminder_contacts,
    load_reminder_inputs,
)
from app.modules.presenze.services.punch_reminder_roles import (
    load_position_codes,
    recipient_role,
    reminder_instruction,
)
from app.modules.presenze.services.punch_reminders import (
    ReminderPolicy,
    build_punch_reminder_text,
    select_punch_reminders,
)
from app.modules.presenze.services.whatsapp_manual_preview import manual_candidate, manual_text

INAZ = "Inserisci la richiesta di correzione su INAZ. Se non riesci, "


@pytest.fixture()
def db() -> Generator[Session, None, None]:
    engine = create_engine("sqlite://")
    Base.metadata.create_all(bind=engine)
    with Session(engine) as session:
        yield session
    engine.dispose()


def _user(db: Session, username: str) -> ApplicationUser:
    user = ApplicationUser(
        username=username,
        email=f"{username}@example.local",
        password_hash="x",
        role=ApplicationUserRole.OPERATOR.value,
        is_active=True,
    )
    db.add(user)
    db.flush()
    return user


def _assign(db: Session, user: ApplicationUser, position_code: str | None, **fields) -> None:
    unit = OrgUnit(nome="Reparto", tipo="squadra")
    db.add(unit)
    db.flush()
    db.add(
        OrgAssignment(user_id=user.id, org_unit_id=unit.id, position_code=position_code, **fields)
    )
    db.flush()


@pytest.mark.parametrize(
    ("position", "contract", "role", "instruction"),
    [
        (None, "operaio", "operaio", "Rivolgiti al tuo capo operaio per regolarizzarla."),
        (None, None, "operaio", "Rivolgiti al tuo capo operaio per regolarizzarla."),
        ("collaboratore", "impiegato", "impiegato", f"{INAZ}rivolgiti al tuo caposettore."),
        ("capo_reparto", "operaio", "capo_operai", f"{INAZ}rivolgiti al tuo caposettore."),
        ("capo_operai", "operaio", "capo_operai", f"{INAZ}rivolgiti al tuo caposettore."),
        (
            "capo_settore",
            "impiegato",
            "capo_settore",
            f"{INAZ}contatta l'ufficio del personale.",
        ),
        ("dirigente", "impiegato", "dirigente", f"{INAZ}contatta l'ufficio del personale."),
    ],
)
def test_role_and_instruction(position, contract, role, instruction) -> None:
    assert recipient_role(position, contract) == role
    assert reminder_instruction(role) == instruction


def test_position_codes_use_current_highest_assignment(db: Session) -> None:
    now = datetime.now(UTC)
    promoted, expired, future, inactive, plain, other = (
        _user(db, name)
        for name in ("promoted", "expired", "future", "inactive", "plain", "other_structure")
    )
    _assign(db, promoted, "capo_settore")
    _assign(db, promoted, "capo_reparto", valid_from=now - timedelta(days=1))
    _assign(db, expired, "capo_reparto", valid_to=now - timedelta(days=1))
    _assign(db, future, "capo_reparto", valid_from=now + timedelta(days=1))
    _assign(db, inactive, "capo_reparto", active=False)
    _assign(db, plain, None)
    _assign(db, other, "dirigente", structure_kind="altro")
    ids = [user.id for user in (promoted, expired, future, inactive, plain, other)]
    assert load_position_codes(db, ids) == {promoted.id: "capo_settore"}


@pytest.mark.parametrize(
    ("position", "contract", "automatic", "manual"),
    [
        (None, "operaio", "Rivolgiti al tuo capo operaio", "rivolgiti al tuo capo operaio."),
        ("capo_reparto", "operaio", INAZ, "rivolgiti al tuo caposettore."),
        ("capo_settore", "impiegato", INAZ, "contatta l'ufficio del personale."),
    ],
)
def test_automatic_and_manual_text_follow_the_organigramma(
    db: Session, position, contract, automatic, manual
) -> None:
    user = _user(db, f"user_{uuid4().hex[:6]}")
    db.add(OperatorProfile(user_id=user.id, phone="3331234567", is_active=True))
    _assign(db, user, position)
    collaborator = PresenzeCollaborator(
        employee_code="1",
        name="ROSSI MARIO",
        application_user_id=user.id,
        is_active=True,
        contract_kind=contract,
    )
    db.add(collaborator)
    db.flush()
    work_date = date.today() - timedelta(days=1)
    record = PresenzeDailyRecord(collaborator_id=collaborator.id, work_date=work_date)
    db.add(record)
    db.flush()
    db.add(PresenzeDailyPunch(daily_record_id=record.id, sequence=1, entry_time=time(7, 0)))
    db.commit()

    items = load_reminder_inputs(db, work_date, work_date + timedelta(days=1))
    [reminder] = select_punch_reminders(
        items,
        load_reminder_contacts(db, {user.id}),
        ReminderPolicy(today=work_date + timedelta(days=1), include_missing_punches=False),
    ).reminders
    assert automatic in build_punch_reminder_text(reminder)
    assert f"Se non riesci, {manual}\n" in manual_text(
        manual_candidate(db, record.id), "uscita mancante"
    )
