from types import SimpleNamespace

import pytest

from app.modules.presenze.services.dashboard_projection import _review_case_reason


def _record(stato=None):
    return SimpleNamespace(stato=stato)


@pytest.mark.parametrize(
    ("anomaly", "expected"),
    [
        (
            {"anomaliagiornata": "A1", "Anomalia giornata": "A2", "col_1": "A3"},
            "A1",
        ),
        ({"anomaliagiornata": "", "Anomalia giornata": "A2", "col_1": "A3"}, "A2"),
        ({"Anomalia giornata": None, "col_1": "A3"}, "A3"),
        ({"col_1": 0}, "Anomalia da verificare"),
        ({}, "Anomalia da verificare"),
        ({"anomaliagiornata": 42}, "42"),
    ],
)
def test_dict_anomaly_wins_with_key_priority(anomaly, expected) -> None:
    reason = _review_case_reason(
        _record("stato"),
        ("Nota",),
        [anomaly, {"anomaliagiornata": "seconda"}],
        {"error": "errore", "status": "status"},
    )

    assert reason == expected
    assert type(reason) is str


@pytest.mark.parametrize("anomaly", ["testo", None, ["anomaliagiornata"]])
def test_non_dict_first_anomaly_falls_through(anomaly) -> None:
    reason = _review_case_reason(
        _record(), (), [anomaly, {"anomaliagiornata": "ignorata"}], {"status": "S"}
    )

    assert reason == "S"


@pytest.mark.parametrize(
    ("notes", "detail", "stato", "expected"),
    [
        (("  ", "Prima nota", "Seconda"), {"error": "E"}, "X", "Prima nota"),
        ((" \t",), {"error": "E", "status": "S"}, "X", "E"),
        ((), {"error": "", "status": "S"}, "X", "S"),
        ((), {"error": None, "status": ""}, "X", "X"),
        ((), {}, "", "Caso da verificare"),
        ((), {}, None, "Caso da verificare"),
        ((), {"error": 500}, None, "500"),
        ((), {}, 7, "7"),
    ],
)
def test_note_then_detail_then_record_priority(notes, detail, stato, expected) -> None:
    reason = _review_case_reason(_record(stato), notes, [], detail)

    assert reason == expected
    assert type(reason) is str


def test_note_is_returned_verbatim_without_stripping() -> None:
    assert _review_case_reason(_record(), ("", "  Nota  "), [], {}) == "  Nota  "


def test_record_stato_is_not_read_when_detail_wins() -> None:
    class _Record:
        @property
        def stato(self):
            raise AssertionError("stato must not be evaluated")

    assert _review_case_reason(_Record(), (), [], {"status": "S"}) == "S"
    assert _review_case_reason(_Record(), ("N",), [], {}) == "N"
