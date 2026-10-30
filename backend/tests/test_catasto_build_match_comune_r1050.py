"""Characterization of the comune fallback in matching._build_match (R1050).

Synthetic in-memory SQLite only. The comune label and the codice catastale come
from the particella and, when those are empty, from the CatComune row pointed
to by ``comune_id``. The same fallback feeds every sub-level match built by
``_build_consorzio_sub_matches``, so both builders are pinned on the same table.
"""

from __future__ import annotations

from collections.abc import Generator
from decimal import Decimal
from uuid import uuid4

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.models.catasto_phase1 import CatComune, CatConsorzioUnit, CatParticella
from app.modules.catasto.routes.anagrafica import matching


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
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


def _comune_id(db: Session, kind: str):
    if kind == "none":
        return None
    if kind == "missing":
        return uuid4()
    comune = CatComune(nome_comune="Terralba", codice_catastale="L122", cod_comune_capacitas=280)
    db.add(comune)
    db.flush()
    return comune.id


def _particella(db: Session, comune: str, nome: str | None, codice: str | None) -> CatParticella:
    particella = CatParticella(
        comune_id=_comune_id(db, comune),
        cod_comune_capacitas=165,
        nome_comune=nome,
        codice_catastale=codice,
        foglio="5",
        particella="10",
        num_distretto="8",
        nome_distretto="Distretto 8",
        superficie_mq=Decimal("1200.50"),
    )
    db.add(particella)
    db.flush()
    return particella


CASES = [
    # (id, comune row, particella nome_comune, particella codice_catastale, comune, codice)
    ("no_comune_id_values_missing", "none", None, None, None, None),
    ("no_comune_id_values_empty", "none", "", "", None, None),
    ("no_comune_id_values_present", "none", "Arborea", "A357", "Arborea", "A357"),
    ("record_values_missing", "record", None, None, "Terralba", "L122"),
    ("record_values_empty", "record", "", "", "Terralba", "L122"),
    ("record_values_present", "record", "Arborea", "A357", "Arborea", "A357"),
    ("record_only_nome_present", "record", "Arborea", None, "Arborea", "L122"),
    ("record_only_codice_present", "record", None, "A357", "Terralba", "A357"),
    ("dangling_comune_id_values_missing", "missing", None, None, None, None),
    ("dangling_comune_id_values_empty", "missing", "", "", None, None),
    ("dangling_comune_id_values_present", "missing", "Arborea", "A357", "Arborea", "A357"),
]
PARAMS = pytest.mark.parametrize(
    ("comune", "nome", "codice", "expected_comune", "expected_codice"),
    [case[1:] for case in CASES],
    ids=[case[0] for case in CASES],
)


@PARAMS
@pytest.mark.parametrize("live_authoritative", [False, True])
def test_build_match_comune_fallback(
    db: Session,
    comune: str,
    nome: str | None,
    codice: str | None,
    expected_comune: str | None,
    expected_codice: str | None,
    live_authoritative: bool,
) -> None:
    particella = _particella(db, comune, nome, codice)

    match = matching._build_match(
        db,
        particella,
        presente_in_catasto_consorzio=False,
        live_authoritative=live_authoritative,
    )

    assert match.comune == expected_comune
    assert match.codice_catastale == expected_codice
    assert match.comune_id == particella.comune_id
    assert match.num_distretto == "8"


@PARAMS
def test_consorzio_sub_matches_comune_fallback(
    db: Session,
    comune: str,
    nome: str | None,
    codice: str | None,
    expected_comune: str | None,
    expected_codice: str | None,
) -> None:
    particella = _particella(db, comune, nome, codice)
    for subalterno in ("B", "A"):
        db.add(
            CatConsorzioUnit(
                cod_comune_capacitas=165, foglio="5", particella="10", subalterno=subalterno
            )
        )
    db.flush()

    matches = matching._build_consorzio_sub_matches(db, particella)

    assert [m.subalterno for m in matches] == ["A", "B"]
    assert [m.comune for m in matches] == [expected_comune, expected_comune]
    assert [m.codice_catastale for m in matches] == [expected_codice, expected_codice]
    assert [m.comune_id for m in matches] == [particella.comune_id, particella.comune_id]
    assert [m.num_distretto for m in matches] == ["8", "8"]


def test_build_match_full_payload_without_related_rows(db: Session) -> None:
    particella = _particella(db, "record", None, "A357")

    match = matching._build_match(db, particella, presente_in_catasto_consorzio=True)

    assert match.model_dump() == {
        "particella_id": particella.id,
        "unit_id": None,
        "comune_id": particella.comune_id,
        "comune": "Terralba",
        "cod_comune_capacitas": 165,
        "codice_catastale": "A357",
        "foglio": "5",
        "particella": "10",
        "subalterno": None,
        "num_distretto": "8",
        "nome_distretto": "Distretto 8",
        "riordino_code": None,
        "riordino_maglia": None,
        "riordino_lotto": None,
        "superficie_mq": Decimal("1200.50"),
        "superficie_grafica_mq": None,
        "presente_in_catasto_consorzio": True,
        "utenza_latest": None,
        "cert_com": None,
        "cert_pvc": None,
        "cert_fra": None,
        "cert_ccs": None,
        "stato_ruolo": None,
        "stato_cnc": None,
        "intestatari": [],
        "anomalie_count": 0,
        "anomalie_top": [],
        "note": None,
    }
    assert list(match.model_dump()) == [
        "particella_id",
        "unit_id",
        "comune_id",
        "comune",
        "cod_comune_capacitas",
        "codice_catastale",
        "foglio",
        "particella",
        "subalterno",
        "num_distretto",
        "nome_distretto",
        "riordino_code",
        "riordino_maglia",
        "riordino_lotto",
        "superficie_mq",
        "superficie_grafica_mq",
        "presente_in_catasto_consorzio",
        "utenza_latest",
        "cert_com",
        "cert_pvc",
        "cert_fra",
        "cert_ccs",
        "stato_ruolo",
        "stato_cnc",
        "intestatari",
        "anomalie_count",
        "anomalie_top",
        "note",
    ]


def test_consorzio_sub_matches_skip_comune_lookup_without_units(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    particella = _particella(db, "record", None, None)
    gets: list[object] = []
    original_get = db.get

    def recording_get(model: object, ident: object) -> object:
        gets.append(model)
        return original_get(model, ident)

    monkeypatch.setattr(db, "get", recording_get)

    assert matching._build_consorzio_sub_matches(db, particella) == []
    assert gets == []
