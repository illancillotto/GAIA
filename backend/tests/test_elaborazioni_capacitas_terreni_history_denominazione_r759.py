"""Characterization of the denominazione precedence in the Capacitas history subject match.

Synthetic SQLite and a fake client only: no Capacitas credential or network is used.
"""

from __future__ import annotations

import asyncio
from collections.abc import Generator
from datetime import UTC, datetime

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.modules.elaborazioni.capacitas.models import (
    CapacitasAnagraficaDetail,
    CapacitasIntestatario,
    CapacitasStoricoAnagraficaRow,
)
from app.modules.utenze.models import AnagraficaCompany, AnagraficaPerson, AnagraficaSubject
from app.services import elaborazioni_capacitas_terreni as terreni

COLLECTED_AT = datetime(2026, 5, 4, 8, 30, tzinfo=UTC)
PERSON_CF = "RSSMRA80A01H501U"
COMPANY_VAT = "00050540384"


@pytest.fixture()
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


class _FakeClient:
    def __init__(self, detail: CapacitasAnagraficaDetail) -> None:
        self._detail = detail

    async def fetch_anagrafica_detail(self, *, history_id: str) -> CapacitasAnagraficaDetail:
        return self._detail


def _match(
    db: Session,
    *,
    detail: dict[str, object],
    history: dict[str, str | None],
    intestatario: dict[str, str | None],
) -> AnagraficaSubject | None:
    detail_model = CapacitasAnagraficaDetail(
        created_at=COLLECTED_AT, updated_at=COLLECTED_AT, **detail
    )
    return asyncio.run(
        terreni._match_or_create_subject_from_history_row(
            db,
            _FakeClient(detail_model),
            CapacitasStoricoAnagraficaRow(history_id="H1", **history),
            CapacitasIntestatario(**intestatario),
            anagrafica_detail_cache={},
        )
    )


def _names(det: str | None, hist: str | None, inte: str | None) -> dict[str, dict]:
    return {
        "detail": {"denominazione": det},
        "history": {"denominazione": hist},
        "intestatario": {"denominazione": inte},
    }


@pytest.mark.parametrize(
    ("names", "identifiers", "expected"),
    [
        (_names("Det Srl", "Hist", "Int"), {"partita_iva": COMPANY_VAT}, "Det Srl"),
        (_names(None, "Hist Srl", "Int"), {"partita_iva": COMPANY_VAT}, "Hist Srl"),
        (_names(None, None, "Int Srl"), {"partita_iva": COMPANY_VAT}, "Int Srl"),
        (_names(None, None, None), {"partita_iva": COMPANY_VAT}, COMPANY_VAT),
        (_names(None, None, None), {"codice_fiscale": COMPANY_VAT}, COMPANY_VAT),
    ],
)
def test_new_company_source_name_precedence(
    db: Session, names: dict[str, dict], identifiers: dict[str, str], expected: str
) -> None:
    names["detail"].update(identifiers, is_persona_fisica=False)
    subject = _match(db, **names)

    assert subject is not None
    assert subject.subject_type == "company"
    assert subject.source_name_raw == expected


@pytest.mark.parametrize(
    ("names", "expected"),
    [
        (_names("Det Uno", "Hist Due", "Int Tre"), "Det Uno"),
        (_names(None, "Hist Due", "Int Tre"), "Hist Due"),
        (_names(None, None, "Int Tre"), "Int Tre"),
        (_names(None, None, None), PERSON_CF),
    ],
)
def test_new_person_source_name_precedence(
    db: Session, names: dict[str, dict], expected: str
) -> None:
    names["detail"]["codice_fiscale"] = PERSON_CF
    subject = _match(db, **names)

    assert subject is not None
    assert subject.subject_type == "person"
    assert subject.source_name_raw == expected


@pytest.mark.parametrize(
    ("names", "expected"),
    [
        (_names("Det Uno", "Hist Due", "Int Tre"), "Det Uno"),
        (_names(None, "Hist Due", "Int Tre"), "Hist Due"),
        (_names(None, None, "Int Tre"), "Int Tre"),
        (_names(None, None, None), None),
    ],
)
def test_existing_person_missing_source_name_is_filled_by_precedence(
    db: Session, names: dict[str, dict], expected: str | None
) -> None:
    existing = AnagraficaSubject(
        subject_type="person", source_system="capacitas", source_name_raw=""
    )
    db.add(existing)
    db.flush()
    db.add(
        AnagraficaPerson(subject_id=existing.id, cognome="X", nome="Y", codice_fiscale=PERSON_CF)
    )
    db.flush()
    names["detail"]["codice_fiscale"] = PERSON_CF

    subject = _match(db, **names)

    assert subject is existing
    assert subject.source_name_raw == expected


@pytest.mark.parametrize(
    ("names", "matched"),
    [
        (_names("Agricola Srl", None, None), True),
        (_names(None, "Agricola Srl", "Rossi Mario"), True),
        (_names(None, None, "Agricola Srl"), True),
        (_names("Rossi Mario", "Agricola Srl", "Agricola Srl"), False),
        (_names(None, None, None), False),
    ],
)
def test_subject_kind_uses_first_available_denominazione(
    db: Session, names: dict[str, dict], matched: bool
) -> None:
    existing = AnagraficaSubject(
        subject_type="company",
        source_system="capacitas",
        source_external_id="IDXK",
        source_name_raw="Esistente",
    )
    db.add(existing)
    db.flush()
    db.add(AnagraficaCompany(subject_id=existing.id, ragione_sociale="Vecchia", partita_iva=""))
    db.flush()
    names["history"]["idxana"] = "IDXK"

    subject = _match(db, **names)

    assert (subject is existing) is matched
    if not matched:
        assert subject is None
