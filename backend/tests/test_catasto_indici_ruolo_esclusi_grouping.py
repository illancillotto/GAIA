from decimal import Decimal
from types import SimpleNamespace
from uuid import UUID

import pytest
from sqlalchemy.dialects import postgresql, sqlite

from app.modules.catasto.services.indici_overview import build_ruolo_excluded_particelle

ANNO = 2042
CAT_A = UUID("00000000-0000-0000-0000-00000000000a")
CAT_B = UUID("00000000-0000-0000-0000-00000000000b")
SELECTED_LABELS = [
    "cat_particella_id",
    "foglio",
    "particella",
    "subalterno",
    "sup_irrigata_ha",
    "importo_manut",
    "importo_irrig",
    "importo_ist",
    "comune_nome",
    "codice_partita",
    "codice_cnc",
    "nominativo_raw",
    "linked_particella_id",
    "linked_is_current",
    "linked_num_distretto",
    "cat_particella_match_reason",
]


class _FakeResult:
    def __init__(self, rows: list[SimpleNamespace]) -> None:
        self._rows = rows

    def all(self) -> list[SimpleNamespace]:
        return self._rows


class _FakeSession:
    def __init__(self, rows: list[SimpleNamespace]) -> None:
        self.rows = rows
        self.statements: list[object] = []

    def execute(self, statement: object) -> _FakeResult:
        self.statements.append(statement)
        return _FakeResult(self.rows)


def _row(**overrides: object) -> SimpleNamespace:
    values: dict[str, object] = {
        "cat_particella_id": None,
        "foglio": "5",
        "particella": "10",
        "subalterno": None,
        "sup_irrigata_ha": None,
        "importo_manut": None,
        "importo_irrig": None,
        "importo_ist": None,
        "comune_nome": "Arborea",
        "codice_partita": None,
        "codice_cnc": None,
        "nominativo_raw": None,
        "linked_particella_id": None,
        "linked_is_current": None,
        "linked_num_distretto": None,
        "cat_particella_match_reason": None,
    }
    values.update(overrides)
    return SimpleNamespace(**values)


def _stale(cat_id: UUID, **overrides: object) -> SimpleNamespace:
    return _row(
        cat_particella_id=cat_id, linked_particella_id=cat_id, linked_is_current=False, **overrides
    )


def test_excluded_particelle_query_shape_and_year_parameter() -> None:
    session = _FakeSession([])

    response = build_ruolo_excluded_particelle(session, ANNO)  # type: ignore[arg-type]

    assert (response.anno_riferimento, response.total, response.items) == (ANNO, 0, [])
    assert len(session.statements) == 1
    statement = session.statements[0]
    assert [column.name for column in statement.selected_columns] == SELECTED_LABELS
    for dialect in (postgresql.dialect(), sqlite.dialect()):
        compiled = statement.compile(dialect=dialect)
        sql = str(compiled)
        assert compiled.params == {"anno_tributario_1": ANNO}
        assert "JOIN ruolo_partite ON ruolo_partite.id = ruolo_particelle.partita_id" in sql
        assert "JOIN ruolo_avvisi ON ruolo_avvisi.id = ruolo_partite.avviso_id" in sql
        assert (
            "LEFT OUTER JOIN cat_particelle ON cat_particelle.id = ruolo_particelle.cat_particella_id"
            in sql
        )
        assert "WHERE ruolo_particelle.anno_tributario = " in sql


def test_excluded_particelle_skips_query_without_year() -> None:
    session = _FakeSession([_row()])

    response = build_ruolo_excluded_particelle(session, None)  # type: ignore[arg-type]

    assert (response.anno_riferimento, response.total, response.items) == (None, 0, [])
    assert session.statements == []


GROUPING_CASES = [
    pytest.param(
        [
            _stale(
                CAT_A,
                comune_nome=" arborea ",
                foglio=" 5 ",
                particella="10a",
                sup_irrigata_ha=Decimal("0.5000"),
                importo_manut=Decimal("1.10"),
                codice_cnc=" CNC-2 ",
                nominativo_raw="Rossi",
                codice_partita="P2",
            ),
            _stale(
                CAT_B,
                comune_nome="ARBOREA",
                foglio="5",
                particella="10A",
                subalterno="",
                linked_num_distretto="08",
                sup_irrigata_ha=Decimal("0.25"),
                importo_irrig=Decimal("2.205"),
                importo_ist=Decimal("0.00"),
                codice_cnc="CNC-1",
                nominativo_raw=" Rossi ",
                codice_partita="  ",
            ),
        ],
        [
            {
                "key": "catasto_non_corrente_o_assente|ARBOREA|5|10A|",
                "comune_nome": " arborea ",
                "foglio": " 5 ",
                "particella": "10a",
                "subalterno": None,
                "cat_particella_id": CAT_A,
                "catasto_is_current": False,
                "catasto_num_distretto": None,
                "righe_ruolo_count": 2,
                "superficie_irrigata_ha": Decimal("0.7500"),
                "importo_ruolo": Decimal("3.305"),
                "importi": (Decimal("1.10"), Decimal("2.205"), Decimal("0.00")),
                "avvisi": ["CNC-1", "CNC-2"],
                "nominativi": ["Rossi"],
                "partite": ["P2"],
            }
        ],
        id="first-row-labels-and-summed-amounts",
    ),
    pytest.param(
        [
            _row(
                cat_particella_id=CAT_A,
                linked_particella_id=CAT_A,
                linked_is_current=True,
                linked_num_distretto="8",
                importo_manut=Decimal("9.00"),
            ),
            _row(
                cat_particella_id=CAT_A,
                linked_particella_id=CAT_A,
                linked_is_current=True,
                importo_manut=Decimal("1.00"),
            ),
            _row(
                cat_particella_id=CAT_B,
                linked_particella_id=CAT_B,
                linked_is_current=True,
                cat_particella_match_reason="swapped_arborea_terralba",
                importo_manut=Decimal("1.00"),
            ),
            _row(importo_manut=Decimal("1.00"), comune_nome=None),
        ],
        [
            {
                "key": "swapped_arborea_terralba|ARBOREA|5|10|",
                "comune_nome": "Arborea",
                "foglio": "5",
                "particella": "10",
                "subalterno": None,
                "cat_particella_id": CAT_B,
                "catasto_is_current": True,
                "catasto_num_distretto": None,
                "righe_ruolo_count": 1,
                "superficie_irrigata_ha": Decimal("0"),
                "importo_ruolo": Decimal("1.00"),
                "importi": (Decimal("1.00"), Decimal("0"), Decimal("0")),
                "avvisi": [],
                "nominativi": [],
                "partite": [],
            },
            {
                "key": "senza_distretto|ARBOREA|5|10|",
                "comune_nome": "Arborea",
                "foglio": "5",
                "particella": "10",
                "subalterno": None,
                "cat_particella_id": CAT_A,
                "catasto_is_current": True,
                "catasto_num_distretto": None,
                "righe_ruolo_count": 1,
                "superficie_irrigata_ha": Decimal("0"),
                "importo_ruolo": Decimal("1.00"),
                "importi": (Decimal("1.00"), Decimal("0"), Decimal("0")),
                "avvisi": [],
                "nominativi": [],
                "partite": [],
            },
            {
                "key": "non_collegata||5|10|",
                "comune_nome": None,
                "foglio": "5",
                "particella": "10",
                "subalterno": None,
                "cat_particella_id": None,
                "catasto_is_current": None,
                "catasto_num_distretto": None,
                "righe_ruolo_count": 1,
                "superficie_irrigata_ha": Decimal("0"),
                "importo_ruolo": Decimal("1.00"),
                "importi": (Decimal("1.00"), Decimal("0"), Decimal("0")),
                "avvisi": [],
                "nominativi": [],
                "partite": [],
            },
        ],
        id="included-row-skipped-and-reason-label-tiebreak",
    ),
]


@pytest.mark.parametrize(("rows", "expected"), GROUPING_CASES)
def test_excluded_particelle_grouping_table(
    rows: list[SimpleNamespace], expected: list[dict[str, object]]
) -> None:
    response = build_ruolo_excluded_particelle(_FakeSession(rows), ANNO)  # type: ignore[arg-type]

    assert response.total == len(expected)
    actual = [
        {
            "key": item.key,
            "comune_nome": item.comune_nome,
            "foglio": item.foglio,
            "particella": item.particella,
            "subalterno": item.subalterno,
            "cat_particella_id": item.cat_particella_id,
            "catasto_is_current": item.catasto_is_current,
            "catasto_num_distretto": item.catasto_num_distretto,
            "righe_ruolo_count": item.righe_ruolo_count,
            "superficie_irrigata_ha": item.superficie_irrigata_ha,
            "importo_ruolo": item.importo_ruolo,
            "importi": (
                item.importo_ruolo_manutenzione,
                item.importo_ruolo_irrigazione,
                item.importo_ruolo_istituzionale,
            ),
            "avvisi": item.avvisi,
            "nominativi": item.nominativi,
            "partite": item.partite,
        }
        for item in response.items
    ]
    assert actual == expected
    for item, case in zip(response.items, expected, strict=True):
        assert str(item.superficie_irrigata_ha) == str(case["superficie_irrigata_ha"])
        assert str(item.importo_ruolo) == str(case["importo_ruolo"])
        assert item.reason_key == str(case["key"]).split("|")[0]
