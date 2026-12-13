"""Characterization of the residual matching branches (R1050 full-file coverage).

Synthetic in-memory SQLite and fakes only: sub-unit context fallbacks, the
direct sub-unit lookup with a resolved comune, the utenza presence set and the
live refresh predicate over sub matches.
"""

from __future__ import annotations

from collections.abc import Generator
from types import SimpleNamespace
from uuid import uuid4

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.models.catasto_phase1 import (
    CatComune,
    CatConsorzioUnit,
    CatImportBatch,
    CatParticella,
    CatUtenzaIrrigua,
)
from app.modules.catasto.routes.anagrafica import matching
from app.schemas.catasto_phase1 import CatAnagraficaMatch, CatAnagraficaUtenzaSummary

STALE_NOTE = "Presenti dati non aggiornati/storici del sub: intestatario corrente non disponibile"
SENTINEL_NOTE = "CCO provvisorio Capacitas: dati intestatario non disponibili"
BASE_SUMMARY = CatAnagraficaUtenzaSummary(id=uuid4(), cco="BASE01")
BASE_CONTEXT = ("165", "1", "2", "3")
BASE_STATUS = ("ruolo-base", "cnc-base")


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


def _status(db: object, **kwargs: object) -> tuple[str, str]:
    return ("ruolo-occ", "cnc-occ")


def _owners(db: object, **kwargs: object) -> list[str]:
    return ["owner"]


def _occupancy(cco: str | None, is_current: bool) -> SimpleNamespace:
    return SimpleNamespace(
        cco=cco,
        is_current=is_current,
        com=None,
        pvc=None,
        fra=None,
        ccs=None,
        utenza_id=None,
        id=uuid4(),
        valid_from=None,
    )


SUB_CONTEXT_CASES = [
    # (id, occupancy, base summary present, live, uses base, owners, note)
    ("no_occupancy_with_base", None, True, False, True, [], STALE_NOTE),
    ("no_occupancy_without_base", None, False, False, False, [], STALE_NOTE),
    ("stale_occupancy_with_base", ("SUB01", False), True, False, True, [], STALE_NOTE),
    ("stale_occupancy_without_base", ("SUB01", False), False, False, False, [], STALE_NOTE),
    ("sentinel_occupancy", ("014099999", True), True, False, False, [], SENTINEL_NOTE),
    ("current_occupancy", ("SUB01", True), True, False, False, ["owner"], None),
    ("current_occupancy_live", ("SUB01", True), True, True, False, [], None),
]


@pytest.mark.parametrize(
    ("occupancy", "with_base", "live", "uses_base", "owners", "note"),
    [case[1:] for case in SUB_CONTEXT_CASES],
    ids=[case[0] for case in SUB_CONTEXT_CASES],
)
def test_resolve_sub_unit_context_fallbacks(
    monkeypatch: pytest.MonkeyPatch,
    occupancy: tuple[str, bool] | None,
    with_base: bool,
    live: bool,
    uses_base: bool,
    owners: list[str],
    note: str | None,
) -> None:
    monkeypatch.setattr(matching, "_load_cert_status_from_context", _status)
    monkeypatch.setattr(matching, "_load_intestatari_from_cert_context", _owners)
    occ = _occupancy(*occupancy) if occupancy else None

    summary, context, status, result_owners, result_note = matching._resolve_sub_unit_context(
        SimpleNamespace(),
        occ,
        BASE_SUMMARY if with_base else None,
        BASE_CONTEXT,
        BASE_STATUS,
        live,
    )

    if uses_base:
        assert (summary, context, status) == (BASE_SUMMARY, BASE_CONTEXT, BASE_STATUS)
    else:
        assert context == ((None, None, None, None) if occ is None else (None, None, None, "00000"))
        assert status == ("ruolo-occ", "cnc-occ")
        assert summary == (None if occ is None else matching._utenza_summary_from_occupancy(occ))
    assert result_owners == owners
    assert result_note == note


def _comune(db: Session) -> CatComune:
    comune = CatComune(nome_comune="Terralba", codice_catastale="L122", cod_comune_capacitas=280)
    db.add(comune)
    db.flush()
    return comune


def _base_particella(db: Session, comune_id: object) -> CatParticella:
    particella = CatParticella(
        comune_id=comune_id,
        cod_comune_capacitas=280,
        foglio="5",
        particella="10",
        num_distretto="08",
    )
    db.add(particella)
    db.flush()
    return particella


FIND_CASES = [
    # (id, occupancy, base summary present, uses base, note)
    ("current_occupancy", ("SUB01", True), True, False, None),
    ("stale_occupancy_with_base", ("SUB01", False), True, True, STALE_NOTE),
    ("no_occupancy_with_base", None, True, True, STALE_NOTE),
    ("no_occupancy_without_base", None, False, False, STALE_NOTE),
]


@pytest.mark.parametrize(
    ("occupancy", "with_base", "uses_base", "note"),
    [case[1:] for case in FIND_CASES],
    ids=[case[0] for case in FIND_CASES],
)
def test_find_consorzio_sub_match_with_resolved_comune(
    db: Session,
    monkeypatch: pytest.MonkeyPatch,
    occupancy: tuple[str, bool] | None,
    with_base: bool,
    uses_base: bool,
    note: str | None,
) -> None:
    comune = _comune(db)
    other = CatComune(nome_comune="Arborea", codice_catastale="A357", cod_comune_capacitas=281)
    db.add(other)
    db.flush()
    _base_particella(db, other.id)
    base = _base_particella(db, comune.id)
    unit = CatConsorzioUnit(
        comune_id=comune.id,
        cod_comune_capacitas=280,
        foglio="5",
        particella="10",
        subalterno="A",
    )
    db.add(unit)
    db.flush()
    occ = _occupancy(*occupancy) if occupancy else None
    base_calls: list[object] = []

    def base_data(db: object, p: CatParticella, *, live_authoritative: bool) -> tuple:
        base_calls.append(p)
        return (BASE_SUMMARY if with_base else None, [], BASE_CONTEXT, BASE_STATUS)

    monkeypatch.setattr(matching, "_best_occupancy_for_unit", lambda db, unit_id: occ)
    monkeypatch.setattr(matching, "_load_cert_status_from_context", _status)
    monkeypatch.setattr(matching, "_current_base_match_data", base_data)
    monkeypatch.setattr(matching, "_load_intestatari_from_cert_context", lambda db, **kw: [])

    match = matching._find_consorzio_sub_match(db, "5", "10", " A ", "280")

    assert base_calls == [base]
    assert match.particella_id == base.id
    assert match.unit_id == unit.id
    assert (match.comune, match.codice_catastale, match.comune_id) == (
        "Terralba",
        "L122",
        comune.id,
    )
    assert match.num_distretto == "08"
    assert match.intestatari == []
    assert match.note == note
    if uses_base:
        assert match.utenza_latest == BASE_SUMMARY
        assert (match.cert_com, match.cert_pvc, match.cert_fra, match.cert_ccs) == BASE_CONTEXT
        assert (match.stato_ruolo, match.stato_cnc) == BASE_STATUS
    else:
        assert match.utenza_latest == (
            None if occ is None else matching._utenza_summary_from_occupancy(occ)
        )
        ccs = None if occ is None else "00000"
        assert (match.cert_com, match.cert_pvc, match.cert_fra, match.cert_ccs) == (
            None,
            None,
            None,
            ccs,
        )
        assert (match.stato_ruolo, match.stato_cnc) == ("ruolo-occ", "cnc-occ")


def test_consorzio_presence_by_particella_ids(db: Session) -> None:
    active = _base_particella(db, None)
    inactive = _base_particella(db, None)
    missing = _base_particella(db, None)
    for particella_id, is_active in (
        (active.id, True),
        (active.id, True),
        (inactive.id, False),
        (None, True),
    ):
        db.add(
            CatConsorzioUnit(
                particella_id=particella_id,
                cod_comune_capacitas=280,
                foglio="5",
                particella="10",
                is_active=is_active,
            )
        )
    db.flush()

    assert matching._load_consorzio_presence_by_particella_ids(
        db, {active.id, inactive.id, missing.id}
    ) == {active.id}


def test_particelle_with_utenza_irrigua(db: Session) -> None:
    with_utenza = _base_particella(db, None)
    without_utenza = _base_particella(db, None)
    batch = CatImportBatch(filename="b.xlsx", tipo="capacitas")
    db.add(batch)
    db.flush()
    for anno in (2023, 2024):
        db.add(
            CatUtenzaIrrigua(
                import_batch_id=batch.id, anno_campagna=anno, particella_id=with_utenza.id
            )
        )
    db.add(CatUtenzaIrrigua(import_batch_id=batch.id, anno_campagna=2024, particella_id=None))
    db.flush()

    assert matching._particelle_with_utenza_irrigua(db, set()) == set()
    assert matching._particelle_with_utenza_irrigua(db, {with_utenza.id, without_utenza.id}) == {
        with_utenza.id
    }


def _match(cco: str | None, cert_com: str | None) -> CatAnagraficaMatch:
    return CatAnagraficaMatch(
        particella_id=uuid4(),
        foglio="5",
        particella="10",
        utenza_latest=CatAnagraficaUtenzaSummary(id=uuid4(), cco=cco),
        cert_com=cert_com,
        cert_pvc="1",
        cert_fra="2",
    )


REFRESH_CASES = [
    # (id, row match, row sub matches, expected)
    ("sub_match_needs_refresh", None, [_match("SUB01", "165"), _match("SUB02", None)], True),
    ("sub_matches_complete", None, [_match("SUB01", "165")], False),
    ("row_match_needs_refresh", _match("SUB01", None), None, True),
    ("no_matches", None, None, False),
]


@pytest.mark.parametrize(
    ("match", "matches", "expected"),
    [case[1:] for case in REFRESH_CASES],
    ids=[case[0] for case in REFRESH_CASES],
)
def test_results_need_live_refresh_over_sub_matches(
    match: CatAnagraficaMatch | None,
    matches: list[CatAnagraficaMatch] | None,
    expected: bool,
) -> None:
    rows = [
        SimpleNamespace(match=None, matches=None),
        SimpleNamespace(match=match, matches=matches),
    ]

    assert matching._results_need_live_refresh(rows) is expected
