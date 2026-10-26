"""Characterization of the catasto operational search (R871)."""

from __future__ import annotations

from collections.abc import Generator
from datetime import UTC, datetime
from uuid import UUID, uuid4

import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.security import hash_password
from app.db.base import Base
from app.models.application_user import ApplicationUser, ApplicationUserRole
from app.models.catasto import CatastoDocument
from app.models.catasto_phase1 import (
    CatImportBatch,
    CatParticella,
    CatUtenzaIntestatario,
    CatUtenzaIrrigua,
)
from app.modules.search.service import _search_catasto

DIRECT_ID = UUID("00000000-0000-0000-0000-00000000000a")
UTENZA_ID = UUID("00000000-0000-0000-0000-00000000000b")
INTESTATARIO_ID = UUID("00000000-0000-0000-0000-00000000000c")
OTHER_ID = UUID("00000000-0000-0000-0000-00000000000d")
DOCUMENT_ID = UUID("00000000-0000-0000-0000-0000000000d0")
REQUEST_ID = UUID("00000000-0000-0000-0000-0000000000e0")


@pytest.fixture
def db() -> Generator[Session, None, None]:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(bind=engine)
    session = sessionmaker(bind=engine, autocommit=False, autoflush=False)()
    _seed(session)
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


def _particella(
    particella_id: UUID, comune: str, foglio: str, numero: str, **extra: str | None
) -> CatParticella:
    return CatParticella(
        id=particella_id,
        cod_comune_capacitas=95,
        nome_comune=comune,
        foglio=foglio,
        particella=numero,
        **extra,
    )


def _utenza(
    batch: CatImportBatch, particella: CatParticella, anno: int, denominazione: str
) -> CatUtenzaIrrigua:
    return CatUtenzaIrrigua(
        import_batch_id=batch.id,
        anno_campagna=anno,
        cod_comune_capacitas=95,
        nome_comune=particella.nome_comune,
        foglio=particella.foglio,
        particella=particella.particella,
        particella_id=particella.id,
        denominazione=denominazione,
        codice_fiscale="GENERIC000000000",
    )


def _intestatario(utenza: CatUtenzaIrrigua, anno: int, denominazione: str) -> CatUtenzaIntestatario:
    return CatUtenzaIntestatario(
        utenza_id=utenza.id,
        anno_riferimento=anno,
        codice_fiscale="VRDLGU59L01F272U",
        denominazione=denominazione,
        comune_residenza="Oristano",
        collected_at=datetime.now(UTC),
    )


def _seed(session: Session) -> None:
    user = ApplicationUser(
        username="r871",
        email="r871@example.local",
        password_hash=hash_password("secret123"),
        role=ApplicationUserRole.ADMIN.value,
        is_active=True,
    )
    batch = CatImportBatch(
        filename="capacitas.xlsx", tipo="capacitas", anno_campagna=2026, status="completed"
    )
    direct = _particella(DIRECT_ID, "Arborea", "1", "10", cfm="TOK-1", nome_distretto="08")
    via_utenza = _particella(UTENZA_ID, "Bosa", "2", "20", subalterno="3", nome_distretto="8")
    via_intestatario = _particella(INTESTATARIO_ID, "Cabras", "3", "30")
    other = _particella(OTHER_ID, "Zeddiani", "9", "90")
    session.add_all([user, batch, direct, via_utenza, via_intestatario, other])
    session.flush()
    direct_utenza = _utenza(batch, direct, 2024, "Tok diretto")
    utenza_2026 = _utenza(batch, via_utenza, 2026, "Tokens srl")
    utenza_2025 = _utenza(batch, via_utenza, 2025, "Tokens srl")
    intestatario_utenza = _utenza(batch, via_intestatario, 2023, "Occupante generico")
    other_utenza = _utenza(batch, other, 2026, "Nessuno")
    session.add_all([direct_utenza, utenza_2026, utenza_2025, intestatario_utenza, other_utenza])
    session.flush()
    session.add_all(
        [
            _intestatario(utenza_2026, 2026, "Tok Mario"),
            _intestatario(intestatario_utenza, 2025, "Tok Luigi"),
            _intestatario(other_utenza, 2026, "Verdi Anna"),
            CatastoDocument(
                id=DOCUMENT_ID,
                user_id=user.id,
                request_id=REQUEST_ID,
                tipo_visura="storica",
                filename="tok.pdf",
                filepath="/tmp/tok.pdf",
                intestazione="Tok Mario",
                codice_fiscale="TKOMRA80A01H501U",
                comune="Bosa",
                foglio="2",
                particella="20",
            ),
            CatastoDocument(
                id=uuid4(),
                user_id=user.id,
                tipo_visura="attuale",
                filename="altro.pdf",
                filepath="/tmp/altro.pdf",
            ),
        ]
    )
    session.commit()


def _particella_hit(
    particella_id: UUID,
    title: str,
    description: str,
    score: int,
    foglio: str,
    numero: str,
    comune: str,
) -> dict:
    return {
        "id": str(particella_id),
        "module": "catasto",
        "type": "particella",
        "title": title,
        "subtitle": "Catasto · Particella",
        "description": description,
        "href": f"/catasto/particelle/{particella_id}",
        "score": score,
        "metadata": {"foglio": foglio, "particella": numero, "comune": comune},
    }


DIRECT_HIT = _particella_hit(
    DIRECT_ID, "Arborea · F. 1 · P. 10", "TOK-1 · 08", 86, "1", "10", "Arborea"
)
UTENZA_HIT = _particella_hit(UTENZA_ID, "Bosa · F. 2 · P. 20 · 3", "8", 40, "2", "20", "Bosa")
INTESTATARIO_HIT = _particella_hit(
    INTESTATARIO_ID, "Cabras · F. 3 · P. 30", "", 40, "3", "30", "Cabras"
)
DOCUMENT_HIT = {
    "id": str(DOCUMENT_ID),
    "module": "catasto",
    "type": "document",
    "title": "tok.pdf",
    "subtitle": "Catasto · Documento",
    "description": "Tok Mario · TKOMRA80A01H501U · Bosa · 2 · 20",
    "href": f"/catasto/documents/{DOCUMENT_ID}",
    "score": 86,
    "metadata": {"request_id": str(REQUEST_ID), "tipo_visura": "storica"},
}


def _capture_statements(session: Session) -> list[str]:
    statements: list[str] = []
    bind = session.get_bind()
    assert isinstance(bind, Engine)

    def _record(conn, cursor, statement, parameters, context, executemany) -> None:
        statements.append(statement)

    event.listen(bind, "before_cursor_execute", _record)
    return statements


@pytest.mark.parametrize(
    ("query", "limit", "expected"),
    [
        ("tok", 12, [DIRECT_HIT, UTENZA_HIT, INTESTATARIO_HIT, DOCUMENT_HIT]),
        ("TOK", 12, [DIRECT_HIT, UTENZA_HIT, INTESTATARIO_HIT, DOCUMENT_HIT]),
        ("tok", 1, [DIRECT_HIT, UTENZA_HIT, DOCUMENT_HIT]),
        ("bosa 20", 12, [UTENZA_HIT, {**DOCUMENT_HIT, "score": 40}]),
        ("introvabile", 12, []),
    ],
)
def test_search_catasto_orders_deduplicates_and_limits_per_source(
    db: Session, query: str, limit: int, expected: list[dict]
) -> None:
    statements = _capture_statements(db)

    hits = _search_catasto(db, query, limit)

    assert [hit.model_dump() for hit in hits] == expected
    assert len(statements) == 4
    assert [statement.count("JOIN") for statement in statements] == [0, 1, 2, 0]
    assert ["cat_utenza_intestatari" in statement for statement in statements] == [
        False,
        False,
        True,
        False,
    ]
    assert ["catasto_documents" in statement for statement in statements] == [
        False,
        False,
        False,
        True,
    ]
