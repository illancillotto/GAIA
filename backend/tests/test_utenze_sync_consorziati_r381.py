"""Characterization of the White consorziati staging sync (R381)."""

from __future__ import annotations

from collections.abc import Generator
from datetime import UTC, datetime

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.modules.elaborazioni.bonifica_oristanese.apps.users.client import BonificaUserRow
from app.modules.utenze.models import (
    AnagraficaCompany,
    AnagraficaPerson,
    AnagraficaSubject,
    BonificaUserStaging,
)
from app.modules.utenze.services import sync_consorziati
from app.modules.utenze.services.sync_consorziati import sync_white_consorziati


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


def _person(
    db: Session, *, cf: str, subject_type: str = "person", **fields: object
) -> AnagraficaSubject:
    subject = AnagraficaSubject(subject_type=subject_type, source_name_raw=cf)
    db.add(subject)
    db.flush()
    db.add(
        AnagraficaPerson(
            subject_id=subject.id,
            codice_fiscale=cf,
            **{"nome": "Mario", "cognome": "Rossi", **fields},
        )
    )
    db.flush()
    return subject


def _company(
    db: Session,
    *,
    piva: str,
    cf: str | None = None,
    subject_type: str = "company",
    **fields: object,
) -> AnagraficaSubject:
    subject = AnagraficaSubject(subject_type=subject_type, source_name_raw=piva)
    db.add(subject)
    db.flush()
    db.add(
        AnagraficaCompany(
            subject_id=subject.id,
            partita_iva=piva,
            codice_fiscale=cf,
            **{"ragione_sociale": "Acme Srl", **fields},
        )
    )
    db.flush()
    return subject


def _staging(db: Session, wc_id: int) -> BonificaUserStaging:
    staging = db.scalar(select(BonificaUserStaging).where(BonificaUserStaging.wc_id == wc_id))
    assert staging is not None
    return staging


def _existing(db: Session, wc_id: int, *, review_status: str) -> BonificaUserStaging:
    staging = BonificaUserStaging(
        wc_id=wc_id,
        username="old",
        review_status=review_status,
        matched_subject_id=None,
        mismatch_fields={"old": {"wc": "x", "gaia": "y"}},
        reviewed_at=datetime(2026, 1, 1, tzinfo=UTC),
    )
    db.add(staging)
    db.commit()
    return staging


def test_new_row_without_tax_is_staged_as_new_and_counted_synced(db: Session) -> None:
    row = _row(1, email="a@b.it", contact_phone="070", contact_mobile="333", enabled=False)

    result = sync_white_consorziati(db=db, rows=[row])

    assert result == sync_consorziati.WhiteConsorziatiSyncResult(synced=1, skipped=0, errors=[])
    staging = _staging(db, 1)
    assert (
        staging.username,
        staging.email,
        staging.phone,
        staging.mobile,
        staging.enabled,
        staging.role,
    ) == (
        "user1",
        "a@b.it",
        "070",
        "333",
        False,
        "consorziato",
    )
    assert staging.wc_synced_at is not None
    assert (staging.review_status, staging.matched_subject_id, staging.mismatch_fields) == (
        "new",
        None,
        None,
    )
    assert (staging.reviewed_by, staging.reviewed_at) == (None, None)


def test_tax_without_match_and_blank_tax_stay_new(db: Session) -> None:
    result = sync_white_consorziati(
        db=db,
        rows=[_row(2, tax="ZZZ999"), _row(3, tax="   "), _row(4, tax="QQQ1", user_type="company")],
    )

    assert (result.synced, result.skipped, result.errors) == (3, 0, [])
    assert _staging(db, 4).review_status == "new"
    assert _staging(db, 2).review_status == "new"
    assert _staging(db, 3).matched_subject_id is None


def test_rejected_existing_row_refreshes_wc_fields_only_and_is_skipped(db: Session) -> None:
    _person(db, cf="RSSMRA80A01H501U")
    _existing(db, 10, review_status="rejected")

    result = sync_white_consorziati(
        db=db, rows=[_row(10, tax="RSSMRA80A01H501U", email="new@x.it")]
    )

    assert (result.synced, result.skipped, result.errors) == (0, 1, [])
    staging = _staging(db, 10)
    assert (staging.username, staging.email) == ("user10", "new@x.it")
    assert staging.review_status == "rejected"
    assert staging.matched_subject_id is None
    assert staging.mismatch_fields == {"old": {"wc": "x", "gaia": "y"}}
    assert staging.reviewed_at is not None


def test_existing_row_matching_person_resets_review_and_is_skipped(db: Session) -> None:
    subject = _person(db, cf="RSSMRA80A01H501U", email="m@r.it", telefono="333")
    _existing(db, 11, review_status="mismatch")
    row = _row(
        11,
        tax=" rss mra80a01h501u ",
        first_name=" Mario ",
        last_name="Rossi",
        email="m@r.it",
        contact_phone="070",
        contact_mobile="333",
    )

    result = sync_white_consorziati(db=db, rows=[row])

    assert (result.synced, result.skipped) == (0, 1)
    staging = _staging(db, 11)
    assert (staging.review_status, staging.matched_subject_id, staging.mismatch_fields) == (
        "matched",
        subject.id,
        None,
    )
    assert (staging.reviewed_by, staging.reviewed_at) == (None, None)


def test_person_mismatch_records_normalized_differences(db: Session) -> None:
    subject = _person(db, cf="RSSMRA80A01H501U", subject_type="unknown", email="  ", telefono="333")
    row = _row(
        12, tax="RSSMRA80A01H501U", first_name="Maria", last_name="Rossi", contact_phone="070"
    )

    sync_white_consorziati(db=db, rows=[row])

    staging = _staging(db, 12)
    assert staging.review_status == "mismatch"
    assert staging.matched_subject_id == subject.id
    assert staging.mismatch_fields == {
        "subject_type": {"wc": "person", "gaia": "unknown"},
        "first_name": {"wc": "Maria", "gaia": "Mario"},
        "phone": {"wc": "070", "gaia": "333"},
    }


def test_company_preference_uses_partita_iva_and_compares_company_fields(db: Session) -> None:
    subject = _company(db, piva="01234567890", subject_type="person", email_pec="pec@acme.it")
    _person(db, cf="01234567890")
    row = _row(
        13,
        tax="01234567890",
        user_type=" Company ",
        business_name="Acme  S.r.l.",
        email="pec@acme.it",
    )

    sync_white_consorziati(db=db, rows=[row])

    staging = _staging(db, 13)
    assert staging.matched_subject_id == subject.id
    assert staging.mismatch_fields == {
        "subject_type": {"wc": "company", "gaia": "person"},
        "business_name": {"wc": "Acme S.r.l.", "gaia": "Acme Srl"},
    }


def test_company_preference_falls_back_to_codice_fiscale_then_person(db: Session) -> None:
    by_cf = _company(db, piva="11111111111", cf="99999999999", telefono="0783")
    person_subject = _person(db, cf="RSSMRA80A01H501U")
    rows = [
        _row(
            14,
            tax="99999999999",
            user_type="company",
            business_name="Acme Srl",
            contact_mobile="0783",
        ),
        _row(15, tax="RSSMRA80A01H501U", user_type="company"),
    ]

    result = sync_white_consorziati(db=db, rows=rows)

    assert (result.synced, result.skipped) == (2, 0)
    assert (_staging(db, 14).review_status, _staging(db, 14).matched_subject_id) == (
        "matched",
        by_cf.id,
    )
    fallback = _staging(db, 15)
    assert fallback.matched_subject_id == person_subject.id
    assert fallback.mismatch_fields == {"subject_type": {"wc": "company", "gaia": "person"}}


def test_person_preference_falls_back_to_company(db: Session) -> None:
    subject = _company(db, piva="22222222222")

    sync_white_consorziati(db=db, rows=[_row(16, tax="22222222222", user_type="person")])

    staging = _staging(db, 16)
    assert staging.matched_subject_id == subject.id
    assert staging.mismatch_fields == {"subject_type": {"wc": "person", "gaia": "company"}}


def test_row_error_is_collected_and_other_rows_continue(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    original = sync_consorziati._match_subject

    def flaky(session: Session, row: BonificaUserRow):
        if row.wc_id == 20:
            raise RuntimeError("boom")
        return original(session, row)

    monkeypatch.setattr(sync_consorziati, "_match_subject", flaky)

    result = sync_white_consorziati(db=db, rows=[_row(20), _row(21)])

    assert result == sync_consorziati.WhiteConsorziatiSyncResult(
        synced=1, skipped=0, errors=["consorziato:20: boom"]
    )
    assert db.scalar(select(BonificaUserStaging).where(BonificaUserStaging.wc_id == 20)) is None
    assert _staging(db, 21).review_status == "new"


def test_flush_per_row_and_single_final_commit(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    _existing(db, 31, review_status="rejected")
    _existing(db, 32, review_status="new")
    calls: list[str] = []
    real_flush, real_commit = db.flush, db.commit
    monkeypatch.setattr(
        db, "flush", lambda *a, **k: (calls.append("flush"), real_flush(*a, **k))[1]
    )
    monkeypatch.setattr(db, "commit", lambda: (calls.append("commit"), real_commit())[1])

    result = sync_white_consorziati(db=db, rows=[_row(30), _row(31), _row(32)])

    assert (result.synced, result.skipped) == (1, 2)
    assert calls == ["flush", "flush", "flush", "commit"]


def test_empty_rows_still_commit(db: Session, monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[str] = []
    monkeypatch.setattr(db, "commit", lambda: calls.append("commit"))

    assert sync_white_consorziati(db=db, rows=[]) == sync_consorziati.WhiteConsorziatiSyncResult(
        0, 0, []
    )
    assert calls == ["commit"]
