"""Characterization of the WhiteCompany report-type sync (slice R395).

Uses only an in-memory SQLite database and synthetic rows: no network, no credentials.
"""

from __future__ import annotations

from collections.abc import Generator

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.modules.elaborazioni.bonifica_oristanese.apps.report_types.client import (
    BonificaReportTypeRow,
)
from app.modules.operazioni.models.reports import FieldReportCategory
from app.modules.operazioni.services.sync_report_types import (
    WhiteReportTypesSyncResult,
    slugify_white_report_type,
    sync_white_report_types,
)

LONG_NAME = "Segnalazione " + "x" * 200
LONG_NEW = "Altra " + "y" * 200


@pytest.fixture
def db() -> Generator[Session, None, None]:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(bind=engine)
    session = sessionmaker(bind=engine)()
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


def _row(wc_id: int, name: str) -> BonificaReportTypeRow:
    return BonificaReportTypeRow(wc_id=wc_id, name=name, areas_csv=None)


def _category(code: str, name: str, wc_id: int | None) -> FieldReportCategory:
    return FieldReportCategory(
        code=code, name=name, wc_id=wc_id, description="seed", is_active=False, sort_order=7
    )


def _record_session_calls(
    db: Session, monkeypatch: pytest.MonkeyPatch, failing_values: set[object]
) -> list[str]:
    calls: list[str] = []
    original_add, original_flush = db.add, db.flush
    original_commit, original_scalar = db.commit, db.scalar

    def add(instance: object, *args: object, **kwargs: object) -> None:
        calls.append(f"add:{type(instance).__name__}")
        original_add(instance, *args, **kwargs)

    def flush(*args: object, **kwargs: object) -> None:
        calls.append("flush")
        original_flush(*args, **kwargs)

    def commit() -> None:
        calls.append("commit")
        original_commit()

    def scalar(statement, *args: object, **kwargs: object) -> object:
        clause = statement.whereclause
        value = clause.right.value
        calls.append(f"scalar:{clause.left.name}={value}")
        if value in failing_values:
            raise RuntimeError(f"boom {value}")
        return original_scalar(statement, *args, **kwargs)

    monkeypatch.setattr(db, "add", add)
    monkeypatch.setattr(db, "flush", flush)
    monkeypatch.setattr(db, "commit", commit)
    monkeypatch.setattr(db, "scalar", scalar)
    return calls


def test_slugify_white_report_type_normalizes_and_falls_back() -> None:
    assert slugify_white_report_type("Frana & Smottamento!!") == "frana_smottamento"
    assert slugify_white_report_type("  ??  ") == "categoria_white"
    assert slugify_white_report_type("a" * 80) == "a" * 50


def test_sync_white_report_types_characterizes_matching_upsert_counters_and_call_order(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    db.add_all(
        [
            _category("guasto_canale", "Guasto canale", 1),
            _category("vecchio_codice", "Vecchio nome", 2),
            _category("perdita_acqua", "Perdita acqua", None),
            _category("frana_smottamento", "frana smottamento", None),
            _category("taglio_erba", "Taglio erba", 99),
            _category(slugify_white_report_type(LONG_NAME), LONG_NAME[:150], 6),
        ]
    )
    db.commit()
    calls = _record_session_calls(db, monkeypatch, failing_values={8})

    rows = [
        _row(1, "Guasto canale"),
        _row(2, "Rottura paratoia"),
        _row(3, "Perdita acqua"),
        _row(4, "Frana & Smottamento"),
        _row(5, "Taglio erba"),
        _row(6, LONG_NAME),
        _row(7, LONG_NEW),
        _row(8, "Errore"),
        _row(9, "Nuova categoria"),
    ]
    result = sync_white_report_types(db=db, rows=rows)

    assert result == WhiteReportTypesSyncResult(synced=5, skipped=3, errors=["8: boom 8"])
    # Autoflush runs inside every successful lookup; the failing lookup raises before it.
    assert calls == [
        "scalar:wc_id=1",
        "flush",
        "scalar:wc_id=2",
        "flush",
        "scalar:wc_id=3",
        "flush",
        "scalar:code=perdita_acqua",
        "flush",
        "scalar:wc_id=4",
        "flush",
        "scalar:code=frana_smottamento",
        "flush",
        "scalar:wc_id=5",
        "flush",
        "scalar:code=taglio_erba",
        "flush",
        "scalar:wc_id=6",
        "flush",
        "scalar:wc_id=7",
        "flush",
        "scalar:code=" + slugify_white_report_type(LONG_NEW),
        "flush",
        "add:FieldReportCategory",
        "scalar:wc_id=8",
        "scalar:wc_id=9",
        "flush",
        "scalar:code=nuova_categoria",
        "flush",
        "add:FieldReportCategory",
        "commit",
        "flush",
    ]

    stored = {
        category.code: (
            category.wc_id,
            category.name,
            category.description,
            category.is_active,
            category.sort_order,
        )
        for category in db.scalars(select(FieldReportCategory))
    }
    long_code = slugify_white_report_type(LONG_NEW)
    assert stored == {
        "guasto_canale": (1, "Guasto canale", "seed", False, 7),
        "rottura_paratoia": (2, "Rottura paratoia", "seed", False, 7),
        "perdita_acqua": (3, "Perdita acqua", "seed", False, 7),
        "frana_smottamento": (4, "Frana & Smottamento", "seed", False, 7),
        "taglio_erba": (5, "Taglio erba", "seed", False, 7),
        slugify_white_report_type(LONG_NAME): (6, LONG_NAME[:150], "seed", False, 7),
        long_code: (
            7,
            (LONG_NEW)[:150],
            f"Categoria sincronizzata da White Company: {LONG_NEW[:120]}",
            True,
            0,
        ),
        "nuova_categoria": (
            9,
            "Nuova categoria",
            "Categoria sincronizzata da White Company: Nuova categoria",
            True,
            0,
        ),
    }


def test_sync_white_report_types_commits_once_with_no_rows(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls = _record_session_calls(db, monkeypatch, failing_values=set())

    result = sync_white_report_types(db=db, rows=[])

    assert result == WhiteReportTypesSyncResult(synced=0, skipped=0, errors=[])
    assert calls == ["commit"]
