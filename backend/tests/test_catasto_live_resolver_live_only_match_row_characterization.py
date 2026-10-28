"""Characterization of ``_CapacitasLiveResolver._build_live_only_match_from_row``.

The only caller is ``find_live_only_matches``, which passes ``hit.row`` from
``_collect_live_search_hits``: a ``CapacitasTerrenoRow`` parsed from the live
Capacitas search. That schema has no ``unit_id`` field and ignores unknown
keys, so the builder never resolves a consorzio unit or a local particella.
Every collaborator is a synthetic fake: no login, no credential, no network.
The tests pin every field of the built match (``None`` versus empty string,
the explicitly set fields), the uuid4 draw order, the cert-context arguments
and the comune lookup queries in order.
"""

from __future__ import annotations

from types import SimpleNamespace
from uuid import UUID

import pytest
from sqlalchemy.dialects import sqlite

from app.modules.catasto.routes.anagrafica import normalization, resolvers
from app.modules.elaborazioni.capacitas.models import CapacitasTerrenoRow

UUIDS = [UUID(int=1), UUID(int=2), UUID(int=3)]
COMUNE_ID = UUID(int=99)
URAS = SimpleNamespace(id=COMUNE_ID, nome_comune="Uras", codice_catastale="L496")
COD_QUERY = (
    "SELECT cat_comuni.id, cat_comuni.nome_comune, cat_comuni.codice_catastale, "
    "cat_comuni.cod_comune_capacitas, cat_comuni.codice_comune_formato_numerico, "
    "cat_comuni.codice_comune_numerico_2017_2025, cat_comuni.nome_comune_legacy, "
    "cat_comuni.cod_provincia, cat_comuni.sigla_provincia, cat_comuni.regione \n"
    "FROM cat_comuni \nWHERE cat_comuni.cod_comune_capacitas = {}\n LIMIT 1 OFFSET 0"
)
BELFIORE_QUERY = COD_QUERY.replace("cod_comune_capacitas = {}", "codice_catastale = '{}'")
EXPLICIT_FIELDS = {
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
}
NOT_RESOLVED = "Dati recuperati da Capacitas live: particella non risolta nel catasto locale"
FULL_ROW = {
    "COM": "165",
    "PVC": "80",
    "FRA": "38",
    "CCS": "0",
    "CCO": "0A1234",
    "Foglio": "1",
    "Partic": "2",
    "Sub": " 3 ",
    "Anno": "2025",
    "Superficie": "1500",
    "Belfiore": "B354",
}


class _FakeDb:
    def __init__(self, scalars: list[object]) -> None:
        self._scalars = list(scalars)
        self.calls: list[tuple[str, str]] = []

    def get(self, model: object, key: object) -> object:
        self.calls.append(("get", f"{model}:{key}"))
        return None

    def scalar(self, statement: object) -> object:
        compiled = statement.compile(
            dialect=sqlite.dialect(), compile_kwargs={"literal_binds": True}
        )
        self.calls.append(("scalar", str(compiled)))
        return self._scalars.pop(0)


def _expected(**overrides: object) -> dict[str, object]:
    base: dict[str, object] = {
        "particella_id": UUIDS[0],
        "unit_id": None,
        "comune_id": COMUNE_ID,
        "comune": "Uras",
        "cod_comune_capacitas": 165,
        "codice_catastale": "L496",
        "foglio": "1",
        "particella": "2",
        "subalterno": "3",
        "num_distretto": None,
        "nome_distretto": None,
        "riordino_code": None,
        "riordino_maglia": None,
        "riordino_lotto": None,
        "superficie_mq": 1500,
        "superficie_grafica_mq": None,
        "presente_in_catasto_consorzio": False,
        "utenza_id": UUIDS[1],
        "utenza_cco": "0A1234",
        "utenza_anno": 2025,
        "cert_com": "165",
        "cert_pvc": "080",
        "cert_fra": "38",
        "cert_ccs": "00000",
        "stato_ruolo": "RUOLO",
        "stato_cnc": "CNC",
        "intestatari": "loaded",
        "note": NOT_RESOLVED,
    }
    base.update(overrides)
    return base


CASES = [
    pytest.param(
        dict(FULL_ROW),
        ("Uras", "Uras"),
        [URAS],
        [("scalar", COD_QUERY.format(165))],
        _expected(),
        id="numeric-com-comune-found",
    ),
    pytest.param(
        dict(FULL_ROW),
        (" uras ", "Uras"),
        [None],
        [("scalar", COD_QUERY.format(165))],
        _expected(comune_id=None, codice_catastale="B354"),
        id="numeric-com-comune-missing-belfiore-not-queried",
    ),
    pytest.param(
        {**FULL_ROW, "COM": None, "CCO": ""},
        ("Arborea", "Terralba"),
        [URAS],
        [("scalar", BELFIORE_QUERY.format("B354"))],
        _expected(
            cod_comune_capacitas=None,
            cert_com=None,
            utenza_cco="",
            intestatari="empty",
            note="Dati recuperati da Capacitas cercando il comune alternativo 'Terralba'",
        ),
        id="belfiore-lookup-alternate-note-empty-cco",
    ),
    pytest.param(
        {"COM": "abc", "Superficie": "bad", "Sub": "", "Anno": None},
        ("Uras", "Terralba"),
        [],
        [],
        _expected(
            comune_id=None,
            comune="Terralba",
            cod_comune_capacitas=None,
            codice_catastale=None,
            foglio="",
            particella="",
            subalterno=None,
            superficie_mq=None,
            utenza_cco=None,
            utenza_anno=None,
            cert_com="abc",
            cert_pvc=None,
            cert_fra=None,
            cert_ccs="00000",
            intestatari="empty",
            note="Dati recuperati da Capacitas cercando il comune alternativo 'Terralba'",
        ),
        id="non-digit-com-no-belfiore-no-query",
    ),
    pytest.param(
        {"COM": "", "Superficie": None, "Foglio": "", "Partic": "", "Belfiore": "B354"},
        ("Uras", "Uras"),
        [None],
        [("scalar", BELFIORE_QUERY.format("B354"))],
        _expected(
            comune_id=None,
            cod_comune_capacitas=None,
            codice_catastale="B354",
            foglio="",
            particella="",
            subalterno=None,
            superficie_mq=None,
            utenza_cco=None,
            utenza_anno=None,
            cert_com=None,
            cert_pvc=None,
            cert_fra=None,
            cert_ccs="00000",
            intestatari="empty",
        ),
        id="empty-com-belfiore-missing",
    ),
    pytest.param(
        {"COM": " 7 ", "CCO": "55", "Superficie": "12.5"},
        ("Uras", "Uras"),
        [],
        [],
        _expected(
            comune_id=None,
            cod_comune_capacitas=7,
            codice_catastale=None,
            foglio="",
            particella="",
            subalterno=None,
            superficie_mq=12.5,
            utenza_cco="55",
            utenza_anno=None,
            cert_com="007",
            cert_pvc=None,
            cert_fra=None,
            cert_ccs="00000",
        ),
        id="padded-com-parsed-but-not-queried",
    ),
]


@pytest.mark.parametrize(("raw", "comuni", "scalars", "expected_calls", "expected"), CASES)
def test_build_live_only_match_from_capacitas_row(
    monkeypatch: pytest.MonkeyPatch,
    raw: dict[str, object],
    comuni: tuple[str, str],
    scalars: list[object],
    expected_calls: list[tuple[str, str]],
    expected: dict[str, object],
) -> None:
    db = _FakeDb(scalars)
    uuids = iter(UUIDS)
    context_calls: list[tuple[str, dict[str, object]]] = []
    loaded = [SimpleNamespace(marker="intestatario")]

    def load_intestatari(session: object, **kwargs: object) -> list[object]:
        assert session is db
        context_calls.append(("intestatari", kwargs))
        return loaded

    def load_status(session: object, **kwargs: object) -> tuple[str, str]:
        assert session is db
        context_calls.append(("status", kwargs))
        return "RUOLO", "CNC"

    monkeypatch.setattr(resolvers, "uuid4", lambda: next(uuids))
    monkeypatch.setattr(resolvers, "_load_intestatari_from_cert_context", load_intestatari)
    monkeypatch.setattr(resolvers, "_load_cert_status_from_context", load_status)
    monkeypatch.setattr(resolvers, "CatAnagraficaMatch", SimpleNamespace)
    monkeypatch.setattr(resolvers, "CatAnagraficaUtenzaSummary", SimpleNamespace)
    row = CapacitasTerrenoRow.model_validate(raw)

    match = resolvers._CapacitasLiveResolver(db)._build_live_only_match_from_row(
        row, input_comune=comuni[0], lookup_comune=comuni[1]
    )

    assert db.calls == expected_calls
    assert set(vars(match)) == EXPLICIT_FIELDS
    cert = {
        "com": expected["cert_com"],
        "pvc": expected["cert_pvc"],
        "fra": expected["cert_fra"],
        "ccs": expected["cert_ccs"],
    }
    expected_context = [("status", {"cco": row.cco, **cert})]
    if expected["intestatari"] == "loaded":
        expected_context.insert(0, ("intestatari", {"cco": row.cco, **cert}))
    assert context_calls == expected_context
    assert match.intestatari == (loaded if expected["intestatari"] == "loaded" else [])
    assert vars(match.utenza_latest) == {
        "id": expected["utenza_id"],
        "cco": expected["utenza_cco"],
        "anno_campagna": expected["utenza_anno"],
        "stato": "capacitas_live",
        "num_distretto": None,
        "nome_distretto": None,
        "sup_irrigabile_mq": expected["superficie_mq"],
        "denominazione": None,
        "codice_fiscale": None,
        "ha_anomalie": None,
    }
    scalar_fields = EXPLICIT_FIELDS - {"utenza_latest", "intestatari"}
    assert {name: getattr(match, name) for name in scalar_fields} == {
        **{name: expected[name] for name in scalar_fields - {"anomalie_count", "anomalie_top"}},
        "anomalie_count": 0,
        "anomalie_top": [],
    }


def test_built_match_validates_and_keeps_explicit_fields(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(resolvers, "_load_intestatari_from_cert_context", lambda *a, **k: [])
    monkeypatch.setattr(resolvers, "_load_cert_status_from_context", lambda *a, **k: (None, None))
    row = CapacitasTerrenoRow.model_validate(dict(FULL_ROW))

    match = resolvers._CapacitasLiveResolver(_FakeDb([None]))._build_live_only_match_from_row(
        row, input_comune="Uras", lookup_comune="Uras"
    )

    assert match.model_fields_set == EXPLICIT_FIELDS
    assert match.particella_id != match.utenza_latest.id
    assert (match.num_distretto, match.unit_id, match.presente_in_catasto_consorzio) == (
        None,
        None,
        False,
    )
    assert str(match.superficie_mq) == "1500.0"


def test_live_rows_carry_no_unit_identity() -> None:
    row = CapacitasTerrenoRow.model_validate({"unit_id": "x", "Foglio": "1"})

    assert "unit_id" not in CapacitasTerrenoRow.model_fields
    assert not hasattr(row, "unit_id")
    with pytest.raises(ValueError):
        row.unit_id = "x"
    hit = normalization._LiveSearchHit("1", "A", row)
    assert hit.row is row
