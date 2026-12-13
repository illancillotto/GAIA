"""Characterization of ``_upsert_utenza_intestatario_link`` (R932): synthetic SQLite only.

No network and no Capacitas credential is used: the function under test only
reads and writes the in-memory database built by these fixtures. Every case
fixes the stored link (or its absence) and the SQL statements emitted, in order.
"""

from __future__ import annotations

import uuid
from collections.abc import Generator
from dataclasses import dataclass, field
from datetime import UTC, date, datetime
from typing import Any

import pytest
from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.models.catasto_phase1 import CatUtenzaIntestatario, CatUtenzaIrrigua
from app.modules.elaborazioni.capacitas.models import (
    CapacitasIntestatario,
    CapacitasStoricoAnagraficaRow,
)
from app.modules.utenze.models import AnagraficaPerson, AnagraficaSubject
from app.services import elaborazioni_capacitas_terreni as terreni

COLLECTED_AT = datetime(2026, 5, 4, 8, 30, tzinfo=UTC)
# SQLite drops the offset: the stored link reads back naive datetimes.
STORED_COLLECTED_AT = datetime(2026, 5, 4, 8, 30)
FULL_INTESTATARIO: dict[str, Any] = {
    "idxana": "IDXI",
    "idxesa": "ESA1",
    "codice_fiscale": "CFINTEST",
    "denominazione": "Intestatario Den",
    "data_nascita": date(1970, 1, 2),
    "luogo_nascita": "Oristano",
    "residenza": "Via Intestatario 1",
    "comune_residenza": "Uras",
    "cap": "09099",
    "titoli": "Proprieta",
    "deceduto": True,
}
FULL_HISTORY: dict[str, str | None] = {
    "history_id": "H7",
    "idxana": "IDXH",
    "at": "A",
    "data_agg": "03/02/2024 10:11:12",
    "denominazione": "Storico Den",
    "codice_fiscale": "CFSTORICO",
    "partita_iva": "01234567890",
    "data_nascita": "05/06/1960",
    "luogo_nascita": "Cagliari",
    "sesso": "M",
    "anno": "2024",
    "site": "S1",
    "voltura": "V1",
    "op": "OP",
    "sn": "SN",
}
INTESTATARIO_PAYLOAD = {
    "idxana": "IDXI",
    "idxesa": "ESA1",
    "codice_fiscale": "CFINTEST",
    "denominazione": "Intestatario Den",
    "data_nascita": "1970-01-02",
    "luogo_nascita": "Oristano",
    "residenza": "Via Intestatario 1",
    "comune_residenza": "Uras",
    "cap": "09099",
    "titoli": "Proprieta",
    "deceduto": True,
}
HISTORY_PAYLOAD = {
    "ID": "H7",
    "IDXANA": "IDXH",
    "At": "A",
    "DataAgg": "03/02/2024 10:11:12",
    "Denominazione": "Storico Den",
    "CodFisc": "CFSTORICO",
    "PIva": "01234567890",
    "DataNascita": "05/06/1960",
    "LuogoNascita": "Cagliari",
    "Sesso": "M",
    "Anno": "2024",
    "Site": "S1",
    "Voltura": "V1",
    "Op": "OP",
    "SN": "SN",
}
NO_HISTORY_FIELDS: dict[str, Any] = {
    "idxana": "IDXI",
    "idxesa": "ESA1",
    "history_id": None,
    "anno_riferimento": 2025,
    "data_agg": STORED_COLLECTED_AT,
    "at": None,
    "site": None,
    "voltura": None,
    "op": None,
    "sn": None,
    "codice_fiscale": "CFINTEST",
    "partita_iva": None,
    "denominazione": "Intestatario Den",
    "data_nascita": date(1970, 1, 2),
    "luogo_nascita": "Oristano",
    "sesso": None,
    "residenza": "Via Intestatario 1",
    "comune_residenza": "Uras",
    "cap": "09099",
    "titoli": "Proprieta",
    "deceduto": True,
    "collected_at": STORED_COLLECTED_AT,
    "raw_payload_json": INTESTATARIO_PAYLOAD,
}
HISTORY_FIELDS: dict[str, Any] = {
    **NO_HISTORY_FIELDS,
    "idxana": "IDXH",
    "history_id": "H7",
    "anno_riferimento": 2024,
    "data_agg": datetime(2024, 2, 3, 10, 11, 12),
    "at": "A",
    "site": "S1",
    "voltura": "V1",
    "op": "OP",
    "sn": "SN",
    "codice_fiscale": "CFSTORICO",
    "partita_iva": "01234567890",
    "denominazione": "Storico Den",
    "data_nascita": date(1960, 6, 5),
    "luogo_nascita": "Cagliari",
    "sesso": "M",
    "raw_payload_json": HISTORY_PAYLOAD,
}
LINK_FIELDS = tuple(NO_HISTORY_FIELDS)
LOOKUP = "select_link"
PERSON = "select_person"
INSERT = "insert_link"


@dataclass
class World:
    db: Session
    statements: list[str]
    utenza: CatUtenzaIrrigua = field(init=False)


@pytest.fixture()
def world() -> Generator[World, None, None]:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(bind=engine)
    statements: list[str] = []

    @event.listens_for(engine, "before_cursor_execute")
    def _capture(
        conn: Any, cursor: Any, statement: str, parameters: Any, context: Any, executemany: bool
    ) -> None:
        statements.append(statement)

    session = sessionmaker(bind=engine, autocommit=False, autoflush=False)()
    try:
        state = World(db=session, statements=statements)
        state.utenza = CatUtenzaIrrigua(
            import_batch_id=uuid.uuid4(), anno_campagna=2025, cco="0A1", cod_comune_capacitas=289
        )
        session.add(state.utenza)
        session.flush()
        yield state
    finally:
        session.close()
        engine.dispose()


def _statement_kind(statement: str) -> str:
    if statement.startswith("INSERT INTO cat_utenza_intestatari "):
        return INSERT
    if "FROM cat_utenza_intestatari" in statement:
        return LOOKUP
    if "FROM ana_persons" in statement:
        return PERSON
    return statement


def _subject(world: World, person: dict[str, str | None] | None) -> AnagraficaSubject:
    subject = AnagraficaSubject(
        subject_type="person", source_system="capacitas", source_name_raw="Sintetico"
    )
    world.db.add(subject)
    world.db.flush()
    if person is not None:
        world.db.add(
            AnagraficaPerson(
                subject_id=subject.id,
                cognome="Bianchi",
                nome="Luca",
                codice_fiscale="CFP",
                **person,
            )
        )
        world.db.flush()
    return subject


def _existing_link(world: World, *, history_id: str | None, idxana: str | None) -> None:
    world.db.add(
        CatUtenzaIntestatario(
            utenza_id=world.utenza.id,
            history_id=history_id,
            idxana=idxana,
            denominazione="Preesistente",
            collected_at=COLLECTED_AT,
        )
    )
    world.db.flush()


@dataclass(frozen=True)
class Case:
    history: dict[str, str | None] | None
    expected: dict[str, Any] | None
    statements: tuple[str, ...]
    intestatario: dict[str, Any] = field(default_factory=lambda: dict(FULL_INTESTATARIO))
    subject: str = "none"
    person: dict[str, str | None] | None = None
    existing: tuple[str | None, str | None] | None = None


CASES: dict[str, Case] = {
    "no_history_without_subject": Case(None, NO_HISTORY_FIELDS, (LOOKUP, INSERT)),
    "no_history_never_reads_person": Case(
        None,
        NO_HISTORY_FIELDS,
        (LOOKUP, INSERT),
        subject="person",
        person={"indirizzo": "Via Persona", "comune_residenza": "Arborea", "cap": "09092"},
    ),
    "no_history_empty_intestatario": Case(
        None,
        {
            **{name: None for name in LINK_FIELDS},
            "anno_riferimento": 2025,
            "data_agg": STORED_COLLECTED_AT,
            "deceduto": False,
            "collected_at": STORED_COLLECTED_AT,
            "raw_payload_json": {"deceduto": False},
        },
        (LOOKUP, INSERT),
        intestatario={},
    ),
    "history_without_subject": Case(FULL_HISTORY, HISTORY_FIELDS, (LOOKUP, INSERT)),
    "history_blank_values_fall_back": Case(
        {
            "history_id": "H8",
            "idxana": "",
            "codice_fiscale": "",
            "denominazione": "",
            "data_agg": "non-una-data",
            "data_nascita": "",
            "anno": " ",
        },
        {
            **{name: None for name in LINK_FIELDS},
            **{key: FULL_INTESTATARIO[key] for key in ("idxana", "idxesa", "codice_fiscale")},
            **{key: FULL_INTESTATARIO[key] for key in ("denominazione", "residenza", "cap")},
            **{key: FULL_INTESTATARIO[key] for key in ("comune_residenza", "titoli", "deceduto")},
            "history_id": "H8",
            "collected_at": STORED_COLLECTED_AT,
            "raw_payload_json": {
                "ID": "H8",
                "IDXANA": "",
                "CodFisc": "",
                "Denominazione": "",
                "DataAgg": "non-una-data",
                "DataNascita": "",
                "Anno": " ",
            },
        },
        (LOOKUP, INSERT),
    ),
    "history_none_values_fall_back": Case(
        {"history_id": "H9"},
        {
            **{name: None for name in LINK_FIELDS},
            **{key: FULL_INTESTATARIO[key] for key in ("idxana", "idxesa", "codice_fiscale")},
            **{key: FULL_INTESTATARIO[key] for key in ("denominazione", "residenza", "cap")},
            **{key: FULL_INTESTATARIO[key] for key in ("comune_residenza", "titoli", "deceduto")},
            "history_id": "H9",
            "collected_at": STORED_COLLECTED_AT,
            "raw_payload_json": {"ID": "H9"},
        },
        (LOOKUP, INSERT),
    ),
    "history_subject_without_person": Case(
        FULL_HISTORY, HISTORY_FIELDS, (LOOKUP, PERSON, INSERT), subject="person"
    ),
    "history_person_overrides_residence": Case(
        FULL_HISTORY,
        {
            **HISTORY_FIELDS,
            "residenza": "Via Persona",
            "comune_residenza": "Arborea",
            "cap": "09092",
        },
        (LOOKUP, PERSON, INSERT),
        subject="person",
        person={"indirizzo": "Via Persona", "comune_residenza": "Arborea", "cap": "09092"},
    ),
    "history_person_blank_keeps_intestatario": Case(
        FULL_HISTORY,
        HISTORY_FIELDS,
        (LOOKUP, PERSON, INSERT),
        subject="person",
        person={"indirizzo": "", "comune_residenza": "", "cap": None},
    ),
    "history_person_without_indirizzo": Case(
        FULL_HISTORY,
        {**HISTORY_FIELDS, "comune_residenza": "Arborea", "cap": "09092"},
        (LOOKUP, PERSON, INSERT),
        subject="person",
        person={"indirizzo": None, "comune_residenza": "Arborea", "cap": "09092"},
    ),
    "history_link_already_present": Case(
        FULL_HISTORY,
        None,
        (LOOKUP,),
        subject="person",
        person={"indirizzo": "Via Persona", "comune_residenza": "Arborea", "cap": "09092"},
        existing=("H7", "IDXH"),
    ),
    "history_link_present_with_fallback_idxana": Case(
        {"history_id": "H8", "idxana": ""}, None, (LOOKUP,), existing=("H8", "IDXI")
    ),
    "history_link_other_idxana_is_not_a_match": Case(
        FULL_HISTORY, HISTORY_FIELDS, (LOOKUP, INSERT), existing=("H7", "IDXI")
    ),
    "history_link_other_history_is_not_a_match": Case(
        FULL_HISTORY, HISTORY_FIELDS, (LOOKUP, INSERT), existing=("H6", "IDXH")
    ),
    "no_history_link_already_present": Case(None, None, (LOOKUP,), existing=(None, "IDXI")),
    "no_history_link_null_idxana_present": Case(
        None, None, (LOOKUP,), intestatario={}, existing=(None, None)
    ),
    "no_history_does_not_match_history_link": Case(
        None, NO_HISTORY_FIELDS, (LOOKUP, INSERT), existing=("H7", "IDXI")
    ),
}


@pytest.mark.parametrize("name", list(CASES))
def test_upsert_link_characterization(world: World, name: str) -> None:
    case = CASES[name]
    if case.existing is not None:
        _existing_link(world, history_id=case.existing[0], idxana=case.existing[1])
    subject = None if case.subject == "none" else _subject(world, case.person)
    before = {link.id for link in world.db.scalars(select(CatUtenzaIntestatario))}
    world.statements.clear()

    terreni._upsert_utenza_intestatario_link(
        world.db,
        world.utenza,
        history_row=None if case.history is None else CapacitasStoricoAnagraficaRow(**case.history),
        intestatario=CapacitasIntestatario(**case.intestatario),
        subject=subject,
        collected_at=COLLECTED_AT,
    )
    world.db.flush()

    assert tuple(_statement_kind(statement) for statement in world.statements) == case.statements
    created = [
        link for link in world.db.scalars(select(CatUtenzaIntestatario)) if link.id not in before
    ]
    if case.expected is None:
        assert created == []
        return
    assert len(created) == 1
    link = created[0]
    assert link.utenza_id == world.utenza.id
    assert link.subject_id == (None if subject is None else subject.id)
    assert {name: getattr(link, name) for name in LINK_FIELDS} == case.expected
