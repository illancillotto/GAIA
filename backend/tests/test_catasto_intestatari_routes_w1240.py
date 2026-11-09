"""Characterization of the catasto intestatari helpers (behaviour and query order)."""

from __future__ import annotations

from datetime import UTC, date, datetime
from types import SimpleNamespace
from typing import Any
from uuid import UUID

import pytest
from sqlalchemy.dialects import postgresql

from app.modules.catasto.routes.anagrafica import intestatari

ROW_ID = UUID("00000000-0000-0000-0000-000000000011")
SUBJECT_ID = UUID("00000000-0000-0000-0000-000000000012")
UTENZA_ID = UUID("00000000-0000-0000-0000-000000000013")
DATA_AGG = datetime(2026, 1, 2, tzinfo=UTC)
COLLECTED_AT = datetime(2026, 3, 4, tzinfo=UTC)
CF_16 = "RSSMRA80A01H501U"
UNIT_ID = UUID("00000000-0000-0000-0000-000000000014")


class _Result:
    def __init__(self, rows: list[Any]) -> None:
        self.rows = rows

    def scalars(self) -> _Result:
        return self

    def all(self) -> list[Any]:
        return self.rows

    def first(self) -> Any:
        return self.rows[0] if self.rows else None


class _DB:
    """Returns one queued result per execute() and records every statement."""

    def __init__(self, *results: list[Any]) -> None:
        self.results = list(results)
        self.statements: list[Any] = []

    def execute(self, statement: Any) -> _Result:
        self.statements.append(statement)
        return _Result(self.results.pop(0))

    def get(self, _model: Any, _key: Any) -> None:
        return None

    @property
    def tables(self) -> list[str]:
        return [statement.column_descriptions[0]["name"] for statement in self.statements]


def _params(statement: Any) -> dict[str, Any]:
    return statement.compile(dialect=postgresql.dialect()).params


def _capacitas_row(**updates: Any) -> SimpleNamespace:
    values: dict[str, Any] = {
        "id": ROW_ID,
        "subject_id": None,
        "idxana": None,
        "codice_fiscale": None,
        "denominazione": None,
        "data_nascita": date(1980, 1, 1),
        "luogo_nascita": "Oristano",
        "residenza": "Via Roma 1",
        "comune_residenza": "Arborea",
        "cap": "09092",
        "collected_at": COLLECTED_AT,
        "deceduto": False,
    }
    values.update(updates)
    return SimpleNamespace(**values)


def _cert(**updates: Any) -> SimpleNamespace:
    values: dict[str, Any] = {
        "id": ROW_ID,
        "parsed_json": {"terreni": [1]},
        "collected_at": COLLECTED_AT,
        "com": "165",
        "pvc": "095",
        "fra": "01",
        "ccs": "00000",
        "ruolo_status": "R",
        "utenza_status": "U",
    }
    values.update(updates)
    return SimpleNamespace(**values)


def _occupancy(**updates: Any) -> SimpleNamespace:
    values: dict[str, Any] = {
        "id": ROW_ID,
        "utenza_id": None,
        "cco": "014000001",
        "valid_from": None,
        "com": 165,
        "pvc": "95",
        "fra": 1,
        "ccs": None,
    }
    values.update(updates)
    return SimpleNamespace(**values)


def _utenza(**updates: Any) -> SimpleNamespace:
    values: dict[str, Any] = {
        "id": UTENZA_ID,
        "cco": "014000001",
        "anno_campagna": 2026,
        "num_distretto": "08",
        "nome_distretto_loc": "",
        "sup_irrigabile_mq": None,
        "denominazione": "ROSSI MARIO",
        "codice_fiscale": CF_16,
        "ha_anomalie": False,
        "cod_comune_capacitas": 165,
        "cod_frazione": 1,
        "created_at": COLLECTED_AT,
    }
    values.update(updates)
    return SimpleNamespace(**values)


PARTICELLA = SimpleNamespace(id=ROW_ID, foglio="1", particella="2", cod_comune_capacitas=165)


# --- Capacitas-derived responses -----------------------------------------------------------


@pytest.mark.parametrize(
    ("cf", "denominazione", "expected"),
    [
        (None, "Senza Codice", ("", None, None, None, None)),
        ("   ", "Senza Codice", ("", None, None, None, None)),
        (CF_16.lower(), "ROSSI MARIO LUIGI", (CF_16, "PF", "ROSSI", "MARIO LUIGI", None)),
        (CF_16, None, (CF_16, "PF", "N/D", "N/D", None)),
        (
            "01234567890",
            "Societa Agricola",
            ("01234567890", "PG", "Societa", "Agricola", "Societa Agricola"),
        ),
        ("A" * 15, "Unica", ("A" * 15, "PG", "Unica", "N/D", "Unica")),
    ],
)
def test_capacitas_and_utenza_rows_share_the_same_mapping(
    cf: str | None,
    denominazione: str | None,
    expected: tuple[str, str | None, str | None, str | None, str | None],
) -> None:
    fields = {"codice_fiscale": cf, "denominazione": denominazione, "deceduto": True}
    capacitas = intestatari._intestatario_response_from_capacitas_row(_capacitas_row(**fields))
    utenza = intestatari._intestatario_response_from_utenza_row(
        _DB(), _capacitas_row(data_agg=DATA_AGG, **fields)
    )

    for response in (capacitas, utenza):
        assert (
            response.codice_fiscale,
            response.tipo,
            response.cognome,
            response.nome,
            response.ragione_sociale,
        ) == expected
        assert response.id == ROW_ID
        assert response.denominazione == denominazione
        assert response.data_nascita == date(1980, 1, 1)
        assert response.luogo_nascita == "Oristano"
        assert response.indirizzo == "Via Roma 1"
        assert response.comune_residenza == "Arborea"
        assert response.cap == "09092"
        assert response.email is None
        assert response.telefono is None
        assert response.source == "capacitas"
        assert response.deceduto is True
    assert capacitas.last_verified_at == COLLECTED_AT
    assert utenza.last_verified_at == DATA_AGG


def test_capacitas_row_prefers_subject_id_and_utenza_row_falls_back_to_collected_at() -> None:
    capacitas = intestatari._intestatario_response_from_capacitas_row(
        _capacitas_row(subject_id=SUBJECT_ID)
    )
    utenza = intestatari._intestatario_response_from_utenza_row(
        _DB(), _capacitas_row(subject_id=SUBJECT_ID, data_agg=None)
    )

    assert capacitas.id == SUBJECT_ID
    assert utenza.id == SUBJECT_ID
    assert utenza.last_verified_at == COLLECTED_AT


# --- Local anagrafica loaders --------------------------------------------------------------


def test_load_intestatari_by_cf_skips_people_without_cf_and_short_circuits_empty_input() -> None:
    empty_db = _DB()
    assert intestatari._load_intestatari_by_cf(empty_db, set()) == {}
    assert empty_db.statements == []

    person = SimpleNamespace(
        subject_id=SUBJECT_ID,
        codice_fiscale=CF_16,
        cognome="Rossi",
        nome="Mario",
        data_nascita=date(1980, 1, 1),
        comune_nascita="Oristano",
        indirizzo="Via Roma 1",
        comune_residenza="Arborea",
        cap="09092",
        email="a@example.invalid",
        telefono="0783",
        updated_at=DATA_AGG,
    )
    missing_cf = SimpleNamespace(codice_fiscale=None)
    db = _DB([(missing_cf, SimpleNamespace()), (person, SimpleNamespace(source_system="gaia"))])

    items = intestatari._load_intestatari_by_cf(db, {CF_16})

    assert list(items) == [CF_16]
    response = items[CF_16]
    assert (response.id, response.denominazione, response.tipo) == (SUBJECT_ID, "Rossi Mario", "PF")
    assert (response.source, response.last_verified_at) == ("gaia", DATA_AGG)
    assert (response.ragione_sociale, response.deceduto) == (None, None)


@pytest.mark.parametrize(
    ("cf", "denominazione", "expected"),
    [
        (None, None, None),
        ("  ", "  ", None),
        (None, "Solo Nome", ("", None, None, None, None)),
        (CF_16, "ROSSI MARIO", (CF_16, "PF", "ROSSI", "MARIO", None)),
        ("01234567890", "Societa", ("01234567890", "PG", None, None, "Societa")),
    ],
)
def test_response_from_utenza_record(
    cf: str | None, denominazione: str | None, expected: tuple[Any, ...] | None
) -> None:
    response = intestatari._intestatario_response_from_utenza_record(
        _utenza(codice_fiscale=cf, denominazione=denominazione)
    )

    if expected is None:
        assert response is None
        return
    assert (
        response.codice_fiscale,
        response.tipo,
        response.cognome,
        response.nome,
        response.ragione_sociale,
    ) == expected
    assert (response.id, response.source) == (UTENZA_ID, "capacitas_import")
    assert (response.last_verified_at, response.deceduto) == (COLLECTED_AT, None)


def test_load_intestatari_by_utenza_ids_deduplicates_on_the_identity_cascade() -> None:
    empty_db = _DB()
    assert intestatari._load_intestatari_by_utenza_ids(empty_db, []) == []
    assert empty_db.statements == []

    first = UUID("00000000-0000-0000-0000-000000000021")
    second = UUID("00000000-0000-0000-0000-000000000022")
    rows = [
        _capacitas_row(id=first, subject_id=SUBJECT_ID, data_agg=None),
        _capacitas_row(id=second, subject_id=SUBJECT_ID, data_agg=None),
        _capacitas_row(id=first, codice_fiscale=CF_16.lower(), data_agg=None),
        _capacitas_row(id=second, codice_fiscale=CF_16, data_agg=None),
        _capacitas_row(id=first, idxana="IDX", data_agg=None),
        _capacitas_row(id=second, idxana="IDX", data_agg=None),
        _capacitas_row(id=first, data_agg=None),
        _capacitas_row(id=first, data_agg=None),
        _capacitas_row(id=second, data_agg=None),
    ]
    db = _DB(rows)

    items = intestatari._load_intestatari_by_utenza_ids(db, [UTENZA_ID])

    assert [item.id for item in items] == [SUBJECT_ID, first, first, first, second]
    assert len(db.statements) == 1


@pytest.mark.parametrize("num_distretto", ["8", "08"])
def test_utenza_summary_from_record(num_distretto: str) -> None:
    assert intestatari._utenza_summary_from_record(None) is None

    summary = intestatari._utenza_summary_from_record(_utenza(num_distretto=num_distretto))

    assert summary.num_distretto == 8
    assert (summary.id, summary.stato, summary.nome_distretto) == (UTENZA_ID, "importata", None)
    assert (summary.anno_campagna, summary.ha_anomalie) == (2026, False)


def test_utenza_summary_from_occupancy() -> None:
    assert intestatari._utenza_summary_from_occupancy(None) is None
    assert intestatari._utenza_summary_from_occupancy(_occupancy(cco=None)) is None
    assert intestatari._utenza_summary_from_occupancy(_occupancy(cco="")) is None

    without_links = intestatari._utenza_summary_from_occupancy(_occupancy())
    assert (without_links.id, without_links.anno_campagna) == (ROW_ID, None)
    assert without_links.stato == "capacitas_terreni"

    linked = intestatari._utenza_summary_from_occupancy(
        _occupancy(utenza_id=UTENZA_ID, valid_from=date(2025, 5, 1))
    )
    assert (linked.id, linked.anno_campagna) == (UTENZA_ID, 2025)


# --- Certificato snapshots -----------------------------------------------------------------


def test_find_certificato_snapshot_requires_a_context_value() -> None:
    db = _DB()

    assert intestatari._find_certificato_snapshot(db, cco="1") is None
    assert db.statements == []


@pytest.mark.parametrize(
    ("context", "expected_params"),
    [
        ({"ccs": "4"}, {"coalesce_2": "00004"}),
        ({"pvc": 95}, {"pvc_1": "095", "coalesce_2": "00000"}),
        ({"com": 165, "fra": 1}, {"com_1": "165", "fra_1": "01", "coalesce_2": "00000"}),
        (
            {"com": "165", "pvc": "95", "fra": "1", "ccs": "7"},
            {"com_1": "165", "pvc_1": "095", "fra_1": "01", "coalesce_2": "00007"},
        ),
    ],
)
def test_find_certificato_snapshot_builds_the_context_filters(
    context: dict[str, Any], expected_params: dict[str, str]
) -> None:
    unusable = _cert(parsed_json={})
    usable = _cert(parsed_json={"utenza_code": "X"})
    db = _DB([unusable, usable])

    assert intestatari._find_certificato_snapshot(db, cco="CCO", **context) is usable

    params = _params(db.statements[0])
    assert {key: params[key] for key in expected_params} == expected_params
    assert params["cco_1"] == "CCO"
    assert params["coalesce_1"] == "00000"
    assert not {"com_1", "pvc_1", "fra_1"} & (set(params) - set(expected_params))


def test_find_certificato_snapshot_falls_back_to_latest_or_none() -> None:
    latest = _cert(parsed_json=None)
    older = _cert(parsed_json={"raw_text": "Deadlock"})

    assert intestatari._find_certificato_snapshot(_DB([latest, older]), cco="1", com="1") is latest
    assert intestatari._find_certificato_snapshot(_DB([]), cco="1", com="1") is None


@pytest.mark.parametrize(
    ("payload", "expected"),
    [
        (None, False),
        ({}, False),
        ([1], False),
        ({"partita_code": ""}, False),
        ({"partita_code": "X", "raw_text": "DEADLOCK victim"}, False),
        ({"terreni": [1], "raw_text": "Ripetere la transazione"}, False),
        ({"partita_code": "X", "raw_text": None}, True),
        ({"utenza_code": "X"}, True),
        ({"intestatari": [1], "raw_text": "ok"}, True),
        ({"terreni": [1]}, True),
    ],
)
def test_is_usable_certificato_snapshot(payload: Any, expected: bool) -> None:
    assert intestatari._is_usable_certificato_snapshot(_cert(parsed_json=payload)) is expected


def test_load_certified_rows_keep_first_row_per_identity() -> None:
    other = UUID("00000000-0000-0000-0000-000000000031")
    rows = [
        _capacitas_row(codice_fiscale=CF_16.lower(), denominazione="PRIMO A"),
        _capacitas_row(codice_fiscale=CF_16, denominazione="SECONDO B"),
        _capacitas_row(idxana="IDX", denominazione="TERZO C"),
        _capacitas_row(id=other, denominazione="QUARTO D"),
    ]

    items, seen = intestatari._load_certified_intestatari_rows(_DB(rows), _cert())

    assert [item.denominazione for item in items] == ["PRIMO A", "TERZO C", "QUARTO D"]
    assert seen == {CF_16, "IDX", str(other)}


def test_cert_context_skips_sentinel_and_missing_certificate() -> None:
    sentinel_db = _DB()
    assert intestatari._load_intestatari_from_cert_context(sentinel_db, cco="014099999") == []
    assert sentinel_db.statements == []

    assert intestatari._load_intestatari_from_cert_context(_DB(), cco="1") == []


def test_cert_context_prefers_certified_rows_over_snapshot() -> None:
    cert = _cert(parsed_json={"intestatari": [{"codice_fiscale": "IGNORED"}]})
    db = _DB([cert], [_capacitas_row(codice_fiscale=CF_16, denominazione="ROSSI MARIO")])

    items = intestatari._load_intestatari_from_cert_context(db, cco="1", com="165")

    assert [item.codice_fiscale for item in items] == [CF_16]
    assert items[0].source == "capacitas"
    assert len(db.statements) == 2


@pytest.mark.parametrize("payload", [None, [], {"intestatari": "x"}, {"intestatari": None}])
def test_cert_context_snapshot_without_owner_list_is_empty(payload: Any) -> None:
    db = _DB([_cert(parsed_json=payload)], [])

    assert intestatari._load_intestatari_from_cert_context(db, cco="1", com="165") == []


def test_cert_context_snapshot_collapses_entries_without_cf_on_unknown() -> None:
    # Difetto noto preesistente, non un requisito: gli intestatari senza CF collassano su
    # "UNKNOWN" e resta solo il primo. Il test ne caratterizza il comportamento attuale.
    raw_owners = [
        "not-a-dict",
        {"codice_fiscale": CF_16.lower(), "denominazione": " ROSSI ", "cap": " 09092 "},
        {"codice_fiscale": CF_16, "denominazione": "DUPLICATO"},
        {"idxana": "IDX-1", "denominazione": "SENZA CF UNO", "tipo": "PF", "email": "a@b.invalid"},
        {"idxana": "IDX-2", "denominazione": "SENZA CF DUE"},
        {"codice_fiscale": "", "denominazione": "SENZA CF TRE"},
    ]
    db = _DB([_cert(parsed_json={"intestatari": raw_owners})], [])

    items = intestatari._load_intestatari_from_cert_context(db, cco="1", com="165")

    assert [(item.codice_fiscale, item.denominazione) for item in items] == [
        (CF_16, "ROSSI"),
        ("UNKNOWN", "SENZA CF UNO"),
    ]
    assert items[0].cap == "09092"
    assert (items[1].tipo, items[1].email) == ("PF", "a@b.invalid")
    assert (items[1].source, items[1].last_verified_at) == (
        "capacitas_certificato_snapshot",
        COLLECTED_AT,
    )
    assert items[1].data_nascita is None


def test_snapshot_intestatario_uses_uuid_only_for_the_response_id(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls: list[int] = []

    def _uuid4() -> UUID:
        calls.append(1)
        return ROW_ID

    monkeypatch.setattr(intestatari, "uuid4", _uuid4)
    seen: set[str] = {"UNKNOWN"}

    assert intestatari._snapshot_intestatario_or_none({}, _cert(), seen) is None
    assert calls == []
    created = intestatari._snapshot_intestatario_or_none({"codice_fiscale": "x"}, _cert(), seen)
    assert (created.id, created.codice_fiscale) == (ROW_ID, "X")
    assert calls == [1]
    assert seen == {"UNKNOWN", "X"}


# --- Context resolution --------------------------------------------------------------------


def test_context_normalizers() -> None:
    assert intestatari._context_from_occupancy(None) == (None, None, None, None)
    assert intestatari._context_from_occupancy(_occupancy()) == ("165", "095", "01", "00000")
    assert intestatari._context_from_values("165", 95, 1, "4") == ("165", "095", "01", "00004")


@pytest.mark.parametrize(
    ("cco", "results", "expected"),
    [
        (None, [], (None, None)),
        ("  ", [], (None, None)),
        ("CCO", [[]], (None, None)),
        ("CCO", [[_cert()]], ("R", "U")),
    ],
)
def test_load_cert_status_from_context(
    cco: str | None, results: list[list[Any]], expected: tuple[str | None, str | None]
) -> None:
    db = _DB(*results)

    assert intestatari._load_cert_status_from_context(db, cco=cco, com="165") == expected
    assert len(db.statements) == len(results)


def test_best_occupancy_for_unit_orders_current_then_most_recent() -> None:
    occupancy = _occupancy()
    db = _DB([occupancy])

    assert intestatari._best_occupancy_for_unit(db, UNIT_ID) is occupancy
    assert str(db.statements[0]).split("ORDER BY")[1].split() == [
        "cat_consorzio_occupancies.is_current",
        "DESC,",
        "cat_consorzio_occupancies.valid_from",
        "DESC,",
        "cat_consorzio_occupancies.updated_at",
        "DESC",
        "LIMIT",
        ":param_1",
    ]


def test_resolve_context_without_cco_runs_no_query() -> None:
    db = _DB()

    result = intestatari._resolve_particella_cert_context(db, PARTICELLA, " ", _utenza(), None)

    assert result == (None, None, None, None)
    assert db.statements == []


def test_resolve_context_uses_matching_occupancy_without_queries() -> None:
    db = _DB()

    result = intestatari._resolve_particella_cert_context(
        db, PARTICELLA, " 014000001 ", _utenza(), _occupancy()
    )

    assert result == ("165", "095", "01", "00000")
    assert db.statements == []


def test_resolve_context_queries_occupancy_when_latest_has_another_cco() -> None:
    found = _occupancy(com="280", fra="02", pvc=None, ccs="9")
    db = _DB([found])

    result = intestatari._resolve_particella_cert_context(
        db, PARTICELLA, "CCO", _utenza(), _occupancy(cco="ALTRO")
    )

    assert result == ("280", None, "02", "00009")
    assert db.tables == ["CatConsorzioOccupancy"]
    assert _params(db.statements[0])["cco_1"] == "CCO"


def test_resolve_context_without_latest_utenza_stops_after_occupancy_query() -> None:
    db = _DB([])

    result = intestatari._resolve_particella_cert_context(db, PARTICELLA, "CCO", None, None)

    assert result == (None, None, None, None)
    assert db.tables == ["CatConsorzioOccupancy"]


def test_resolve_context_uses_certificate_built_from_latest_utenza() -> None:
    cert = _cert(com=165, pvc=95, fra=1, ccs=None)
    db = _DB([], [cert])

    result = intestatari._resolve_particella_cert_context(db, PARTICELLA, "CCO", _utenza(), None)

    assert result == ("165", "095", "01", "00000")
    assert db.tables == ["CatConsorzioOccupancy", "CatCapacitasCertificato"]
    params = _params(db.statements[1])
    assert (params["cco_1"], params["com_1"], params["fra_1"]) == ("CCO", "165", "01")
    assert "pvc_1" not in params


def test_resolve_context_falls_back_to_terreno_row_after_certificate() -> None:
    row = SimpleNamespace(com="165", pvc="95", fra="1", ccs="2")
    db = _DB([], [], [row])

    result = intestatari._resolve_particella_cert_context(db, PARTICELLA, "CCO", _utenza(), None)

    assert result == ("165", "095", "01", "00002")
    assert db.tables == [
        "CatConsorzioOccupancy",
        "CatCapacitasCertificato",
        "CatCapacitasTerrenoRow",
    ]
    assert _params(db.statements[2])["cco_1"] == "CCO"


def test_resolve_context_never_trusts_cco_only_certificate() -> None:
    db = _DB([], [])
    utenza = _utenza(cod_comune_capacitas=None, cod_frazione=None)

    result = intestatari._resolve_particella_cert_context(db, PARTICELLA, "CCO", utenza, None)

    assert result == (None, None, None, None)
    assert db.tables == ["CatConsorzioOccupancy", "CatCapacitasTerrenoRow"]
