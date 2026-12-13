"""Characterization of GET /elaborazioni/capacitas/involture/link/rpt-certificato.

Synthetic SQLite only: the route never contacts Capacitas, and these tests call it
directly with a local session.
"""

from __future__ import annotations

import asyncio
import logging
import re
import uuid
from collections.abc import Generator
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.deps import require_active_user
from app.core.database import get_db
from app.db.base import Base
from app.models.catasto_phase1 import (
    CatCapacitasCertificato,
    CatCapacitasTerrenoRow,
    CatConsorzioOccupancy,
)
from app.modules.elaborazioni.capacitas_routes import get_rpt_certificato_link, router

BASE_URL = "https://involture1.servizicapacitas.com/pages/rptCertificato.aspx"
NOW = datetime(2026, 10, 1, tzinfo=UTC)
CERT = "cat_capacitas_certificati"
OCC = "cat_consorzio_occupancies"
ROW = "cat_capacitas_terreni_rows"


@pytest.fixture
def db() -> Generator[tuple[Session, list[tuple[str, Any]]], None, None]:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(bind=engine)
    statements: list[tuple[str, Any]] = []
    session = sessionmaker(bind=engine, autocommit=False, autoflush=False)()
    event.listen(
        engine, "before_cursor_execute", lambda *args: statements.append((args[2], args[3]))
    )
    try:
        yield session, statements
    finally:
        session.close()
        engine.dispose()


def _context(**overrides: Any) -> dict[str, Any]:
    values = {"com": "289", "pvc": "097", "fra": "38", "ccs": "00000"}
    values.update(overrides)
    return values


def _add(session: Session, table: str, cco: str, *, age_days: int = 0, **overrides: Any) -> None:
    values = _context(**overrides)
    when = NOW - timedelta(days=age_days)
    if table == CERT:
        session.add(CatCapacitasCertificato(cco=cco, collected_at=when, **values))
    elif table == OCC:
        session.add(CatConsorzioOccupancy(unit_id=uuid.uuid4(), cco=cco, updated_at=when, **values))
    else:
        session.add(CatCapacitasTerrenoRow(cco=cco, collected_at=when, **values))


@dataclass(frozen=True)
class Case:
    name: str
    records: list[tuple[str, dict[str, Any]]]
    params: dict[str, Any] = field(default_factory=dict)
    url: str | None = None
    detail: str | None = None
    queried: tuple[str, ...] = (CERT, OCC, ROW)


def _url(
    com: str = "289", pvc: str = "097", fra: str = "38", ccs: str = "00000", cco: str = "0A1"
) -> str:
    return f"{BASE_URL}?CCO={cco}&COM={com}&PVC={pvc}&FRA={fra}&CCS={ccs}"


BLANK = {"com": "  ", "pvc": "097", "fra": "38", "ccs": "00000"}
MISSING_COM = {"com": ""}

CASES = [
    Case(
        "certificato_complete",
        [(CERT, {}), (OCC, {"com": "1"}), (ROW, {})],
        url=_url(),
        queried=(CERT,),
    ),
    Case(
        "occupancy_fallback",
        [(OCC, {"ccs": "00007"})],
        {"ccs": "00007"},
        url=_url(ccs="00007"),
        queried=(CERT, OCC),
    ),
    Case("terreno_fallback", [(ROW, {})], url=_url()),
    Case(
        "latest_certificato_wins_after_filters",
        [(CERT, {"age_days": 2}), (CERT, {"com": "165", "fra": "31"}), (CERT, {"ccs": "00009"})],
        url=_url(),
        queried=(CERT,),
    ),
    Case(
        "ccs_absent_matches_null",
        [(CERT, {"ccs": None})],
        {"ccs": None},
        url=_url(),
        queried=(CERT,),
    ),
    Case(
        "ccs_absent_skips_other_ccs",
        [(ROW, {"ccs": "00009"})],
        {"ccs": None},
        detail="CCO 0A1 non presente nelle fonti locali Capacitas (certificati, occupancies, terreni).",
    ),
    Case("ccs_blank_defaults", [(OCC, {})], {"ccs": "   "}, url=_url(), queried=(CERT, OCC)),
    Case(
        "params_are_stripped",
        [(ROW, {"ccs": "00009"})],
        {"cco": " 0A1 ", "com": " 289 ", "pvc": "097 ", "fra": " 38", "ccs": " 00009 "},
        url=_url(ccs="00009"),
    ),
    Case(
        "cco_mismatch",
        [(CERT, {})],
        {"cco": "0A2"},
        detail="CCO 0A2 non presente nelle fonti locali Capacitas (certificati, occupancies, terreni).",
    ),
    Case(
        "certificato_incomplete",
        [(CERT, MISSING_COM)],
        BLANK,
        detail=f"CCO 0A1 presente in {CERT} ma incompleto: mancano COM.",
    ),
    Case(
        "occupancy_incomplete_first",
        [(OCC, MISSING_COM), (ROW, MISSING_COM)],
        BLANK,
        detail=f"CCO 0A1 presente in {OCC} ma incompleto: mancano COM.",
    ),
    Case(
        "terreno_incomplete",
        [(ROW, {"com": "", "pvc": "", "fra": ""})],
        {"com": " ", "pvc": " ", "fra": " "},
        detail=f"CCO 0A1 presente in {ROW} ma incompleto: mancano COM, PVC, FRA.",
    ),
    Case(
        "first_incomplete_source_reported",
        [(CERT, {"pvc": ""}), (ROW, {"pvc": ""})],
        {"pvc": "\t"},
        detail=f"CCO 0A1 presente in {CERT} ma incompleto: mancano PVC.",
    ),
]


@pytest.mark.parametrize("case", CASES, ids=[case.name for case in CASES])
def test_rpt_certificato_link_resolution(
    case: Case, db: tuple[Session, list[tuple[str, Any]]], caplog: pytest.LogCaptureFixture
) -> None:
    session, statements = db
    for table, overrides in case.records:
        _add(session, table, "0A1", **overrides)
    session.commit()
    statements.clear()
    params = {"cco": "0A1", **_context(), **case.params}

    caplog.set_level(logging.INFO, logger="app.modules.elaborazioni.capacitas_routes")
    if case.url is not None:
        result = asyncio.run(get_rpt_certificato_link(None, session, credential_id=7, **params))
        assert result == {"url": case.url}
    else:
        with pytest.raises(HTTPException) as exc_info:
            asyncio.run(get_rpt_certificato_link(None, session, **params))
        assert exc_info.value.status_code == 404
        assert exc_info.value.detail == case.detail

    assert [re.search(r"\bFROM (\w+)", stmt).group(1) for stmt, _ in statements] == list(
        case.queried
    )
    not_found_logged = "fonte_locale_assente" in caplog.text
    assert not_found_logged == (case.detail is not None and "non presente" in case.detail)


def test_rpt_certificato_link_query_shape(db: tuple[Session, list[tuple[str, Any]]]) -> None:
    session, statements = db
    with pytest.raises(HTTPException):
        asyncio.run(
            get_rpt_certificato_link(
                None, session, cco=" 0A1", com="289 ", pvc="097", fra="38", ccs=None
            )
        )

    assert len(statements) == 3
    for (stmt, bound), table, order_column in zip(
        statements, (CERT, OCC, ROW), ("collected_at", "updated_at", "collected_at"), strict=True
    ):
        where = stmt.split("\nWHERE ")[1]
        assert where == (
            f"{table}.cco = ? AND {table}.com = ? AND {table}.pvc = ? AND {table}.fra = ? "
            f"AND coalesce({table}.ccs, ?) = ? ORDER BY {table}.{order_column} DESC\n LIMIT ? OFFSET ?"
        )
        assert tuple(bound) == ("0A1", "289", "097", "38", "00000", "00000", 1, 0)


def test_rpt_certificato_link_route_contract() -> None:
    route = next(
        r
        for r in router.routes
        if r.path == "/elaborazioni/capacitas/involture/link/rpt-certificato"
    )
    assert route.methods == {"GET"}
    assert [dep.call for dep in route.dependant.dependencies] == [require_active_user, get_db]
    query = {param.name: param for param in route.dependant.query_params}
    assert list(query) == ["cco", "com", "pvc", "fra", "ccs", "credential_id"]
    assert all(query[name].required for name in ("cco", "com", "pvc", "fra"))
    assert not query["ccs"].required and not query["credential_id"].required
