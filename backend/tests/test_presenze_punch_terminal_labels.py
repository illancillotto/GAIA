from __future__ import annotations

import pytest

from app.modules.presenze.services import parser


def _labels(time_value: str, direction: str, terminal: str) -> dict[str, str]:
    return {"time": time_value, "direction": direction, "terminal_label": terminal}


@pytest.mark.parametrize(
    ("punch_row", "expected"),
    [
        ({"Ora": "07:40", "EU": "E", "Term": "Ingresso 1"}, [_labels("07:40", "E", "Ingresso 1")]),
        ({"ora": "07:41", "eu": "U", "term": "Porta B"}, [_labels("07:41", "U", "Porta B")]),
        ({"Orario": "07:42", "Verso": "E", "kterminali": "T1"}, [_labels("07:42", "E", "T1")]),
        ({"orario": "07:43", "verso": "U", "Kterminali": "T2"}, [_labels("07:43", "U", "T2")]),
        ({"col_1": "07:44", "col_2": "E", "col_4": "T3"}, [_labels("07:44", "E", "T3")]),
        (
            {"Ora": "  07:45 ", "EU": " e ", "Term": "  Ingresso   lato\tnord "},
            [_labels("07:45", "e", "Ingresso lato nord")],
        ),
        (
            {"Ora": " ", "ora": "07:46", "EU": "E", "col_2": "U", "Term": "", "col_4": "T4"},
            [_labels("07:46", "E", "T4")],
        ),
        (
            {
                "ora": "07:47",
                "Orario": "08:00",
                "eu": "U",
                "Verso": "E",
                "term": "A",
                "kterminali": "B",
            },
            [_labels("07:47", "U", "A")],
        ),
        ({"Ora": 7, "EU": 0, "Term": 0.5}, [_labels("7", "0", "0.5")]),
    ],
)
def test_structured_row_aliases_and_normalization(
    punch_row: dict[str, object], expected: list[dict[str, str]]
) -> None:
    assert parser.extract_punch_terminal_labels({"detail_punch_rows": [punch_row]}) == expected


def test_structured_rows_skip_incomplete_and_non_dict_items_preserving_order() -> None:
    daily_row = {
        "detail_punch_rows": [
            {"Ora": "06:00", "EU": "E"},
            "not-a-row",
            {"Ora": "07:00", "EU": "E", "Term": "T1"},
            {"EU": "U", "Term": "T1"},
            {"Ora": "08:00", "Term": "T1"},
            None,
            {"Ora": "09:00", "EU": "U", "Term": "T2"},
        ],
        "detail_text": "Timbrature 10:00 E BADGE Ignored 10:00 Anomalie",
    }
    assert parser.extract_punch_terminal_labels(daily_row) == [
        _labels("07:00", "E", "T1"),
        _labels("09:00", "U", "T2"),
    ]


def test_incomplete_structured_rows_fall_back_to_text() -> None:
    daily_row = {
        "detail_punch_rows": [{"Ora": "06:00", "EU": "E"}],
        "detail_text": "  Timbrature   07:40 e  BADGE   Lato  nord 07:40   Totali Giornata ",
    }
    assert parser.extract_punch_terminal_labels(daily_row) == [_labels("07:40", "E", "Lato nord")]


@pytest.mark.parametrize(
    ("detail_text", "expected"),
    [
        (None, []),
        ("", []),
        ("   ", []),
        ("Timbrature 07:40 E BADGE T1 07:40", []),
        ("Nessuna timbratura Anomalie", []),
        ("timbrature 07:40 u X Porta 07:40 richieste", [_labels("07:40", "U", "Porta")]),
        ("Timbrature Anomalie", []),
        ("Timbrature 07:40 E BADGE T1 07:40 Anomalie", [_labels("07:40", "E", "T1")]),
        (
            "Timbrature 07:40 E BADGE T1 07:40 12:00 U BADGE T 2 12:00 Riepilogo Giornata",
            [_labels("07:40", "E", "T1"), _labels("12:00", "U", "T 2")],
        ),
        ("Timbrature 07:40 X BADGE T1 07:40 Richieste", []),
        (
            "Timbrature 07:40 E BADGE T1 07:40 Anomalie 08:00 U BADGE T2 08:00 Richieste",
            [_labels("07:40", "E", "T1")],
        ),
        ("Timbrature 07:40 E B T1 07:40 Richiesteabc Totali Giornata", []),
    ],
)
def test_text_fallback_shapes(detail_text: str | None, expected: list[dict[str, str]]) -> None:
    assert (
        parser.extract_punch_terminal_labels({"detail_punch_rows": [], "detail_text": detail_text})
        == expected
    )


def test_missing_detail_keys_return_empty() -> None:
    assert parser.extract_punch_terminal_labels({}) == []
    assert (
        parser.extract_punch_terminal_labels({"detail_punch_rows": None, "detail_text": None}) == []
    )
