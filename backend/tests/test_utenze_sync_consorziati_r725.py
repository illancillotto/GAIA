"""Characterization of the rejected-row guard in the White consorziati sync (R725)."""

from __future__ import annotations

from collections.abc import Generator

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.modules.elaborazioni.bonifica_oristanese.apps.users.client import BonificaUserRow
from app.modules.utenze.models import AnagraficaPerson, AnagraficaSubject, BonificaUserStaging
from app.modules.utenze.services import sync_consorziati
from app.modules.utenze.services.sync_consorziati import sync_white_consorziati


@pytest.fixture(params=[False, True], ids=["no-autoflush", "autoflush"])
def db(request: pytest.FixtureRequest) -> Generator[Session, None, None]:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(bind=engine)
    session = sessionmaker(bind=engine, autocommit=False, autoflush=request.param)()
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


def _row(wc_id: int, **overrides: object) -> BonificaUserRow:
    values: dict[str, object] = {
        "wc_id": wc_id,
        "username": f"user{wc_id}",
        "email": None,
        "user_type": None,
        "business_name": None,
        "first_name": None,
        "last_name": None,
        "tax": None,
        "contact_phone": None,
        "contact_mobile": None,
        "enabled": True,
        "role": "consorziato",
    }
    values.update(overrides)
    return BonificaUserRow(**values)  # type: ignore[arg-type]


def _statuses(db: Session) -> list[tuple[int, str, str | None]]:
    rows = db.scalars(select(BonificaUserStaging).order_by(BonificaUserStaging.wc_id))
    return [(s.wc_id, s.review_status, s.username) for s in rows]


def test_fresh_staging_with_wc_fields_is_never_rejected_before_flush() -> None:
    staging = BonificaUserStaging(wc_id=1)

    sync_consorziati._apply_wc_fields(staging, _row(1))

    assert staging.review_status is None


def test_new_rows_are_never_treated_as_rejected(db: Session) -> None:
    subject = AnagraficaSubject(subject_type="person", source_name_raw="cf")
    db.add(subject)
    db.flush()
    db.add(
        AnagraficaPerson(
            subject_id=subject.id, codice_fiscale="RSSMRA80A01H501U", nome="Mario", cognome="Rossi"
        )
    )
    db.flush()

    result = sync_white_consorziati(
        db=db,
        rows=[_row(1), _row(2, tax="RSSMRA80A01H501U", first_name="Mario", last_name="Rossi")],
    )

    assert result == sync_consorziati.WhiteConsorziatiSyncResult(synced=2, skipped=0, errors=[])
    assert _statuses(db) == [(1, "new", "user1"), (2, "matched", "user2")]


@pytest.mark.parametrize("status", ["rejected", "new"])
def test_duplicate_wc_id_in_batch_reuses_the_flushed_row(db: Session, status: str) -> None:
    db.add(BonificaUserStaging(wc_id=5, username="old", review_status=status))
    db.commit()

    result = sync_white_consorziati(db=db, rows=[_row(7), _row(5), _row(7, username="again")])

    assert (result.synced, result.skipped, result.errors) == (1, 2, [])
    assert _statuses(db) == [(5, status, "user5"), (7, "new", "again")]
