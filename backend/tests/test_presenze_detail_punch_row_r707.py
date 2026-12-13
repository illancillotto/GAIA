from __future__ import annotations

import pytest

from app.modules.presenze.services import parser


@pytest.mark.parametrize(
    ("item", "expected"),
    [
        (
            {"Ora": " 07:40 ", "EU": "E", "Term": "Ingresso  1"},
            [("Ora", "07:40"), ("EU", "E"), ("Term", "Ingresso 1")],
        ),
        (
            {"ora": "07:41", "eu": "U", "term": "Porta B"},
            [
                ("ora", "07:41"),
                ("eu", "U"),
                ("term", "Porta B"),
                ("Ora", "07:41"),
                ("EU", "U"),
                ("Term", "Porta B"),
            ],
        ),
        (
            {"col_4": "T3", "col_2": "E", "col_1": "07:44"},
            [
                ("col_4", "T3"),
                ("col_2", "E"),
                ("col_1", "07:44"),
                ("Ora", "07:44"),
                ("EU", "E"),
                ("Term", "T3"),
            ],
        ),
        (
            {"col_1": "07:45", "orario": "07:46", "Orario": "07:47", "ora": "07:48"},
            [
                ("col_1", "07:45"),
                ("orario", "07:46"),
                ("Orario", "07:47"),
                ("ora", "07:48"),
                ("Ora", "07:48"),
            ],
        ),
        (
            {"col_2": "U", "verso": "E", "Verso": "U"},
            [("col_2", "U"), ("verso", "E"), ("Verso", "U"), ("EU", "U")],
        ),
        (
            {"col_4": "T4", "Kterminali": "T5", "kterminali": "T6", "term": " "},
            [("col_4", "T4"), ("Kterminali", "T5"), ("kterminali", "T6"), ("Term", "T6")],
        ),
        (
            {"col_1": "07:49", "Ora": "07:50", "orario": "07:51"},
            [("col_1", "07:49"), ("Ora", "07:50"), ("orario", "07:51")],
        ),
        (
            {"Ora": "", "ora": "  ", "Orario": None, "orario": "07:52", "EU": "\t", "col_2": "-"},
            [("orario", "07:52"), ("col_2", "-"), ("Ora", "07:52"), ("EU", "-")],
        ),
        (
            {"Term": "  Varco   Nord ", 7: 0, "col_3": "x"},
            [("Term", "Varco Nord"), ("7", "0"), ("col_3", "x")],
        ),
        ({"col_1": None, "eu": "", "term": "   "}, []),
        ({}, []),
    ],
)
def test_normalize_detail_punch_row_aliases_order_and_blanks(
    item: dict[object, object], expected: list[tuple[str, str]]
) -> None:
    assert list(parser._normalize_detail_punch_row(item).items()) == expected  # type: ignore[arg-type]


def test_extract_detail_payload_normalizes_each_punch_row() -> None:
    payload = parser.extract_detail_payload(
        {"detail_punch_rows": [{"orario": "08:00", "verso": "U"}, "skip", {"col_4": "Porta"}]}
    )
    assert payload["punch_rows"] == [
        {"orario": "08:00", "verso": "U", "Ora": "08:00", "EU": "U"},
        {"col_4": "Porta", "Term": "Porta"},
    ]
