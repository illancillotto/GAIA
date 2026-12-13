from __future__ import annotations

from typing import Any

import pytest

from app.modules.presenze.services import parser

_EMPTY_PAYLOAD: dict[str, Any] = {
    "title": None,
    "status": None,
    "programmed_schedule": None,
    "effective_schedule": None,
    "time_slots": None,
    "schedule_type": None,
    "theoretical_hours": None,
    "absence_hours": None,
    "day_summary": {},
    "day_totals": {},
    "requests": [],
    "anomalies": [],
    "punch_rows": [],
    "text": None,
    "error": None,
}


def test_extract_detail_payload_empty_row_keeps_key_order() -> None:
    payload = parser.extract_detail_payload({})
    assert payload == _EMPTY_PAYLOAD
    assert list(payload) == list(_EMPTY_PAYLOAD)


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        (None, None),
        ("", None),
        ("   ", None),
        (0, "0"),
        (False, "False"),
        (0.0, "0.0"),
        ([], "[]"),
        ({}, "{}"),
        ("  Turno   A ", "Turno A"),
    ],
)
def test_extract_detail_payload_scalar_fields_with_falsy_values(
    raw: object, expected: str | None
) -> None:
    fields = {
        "title": "detail_title",
        "status": "detail_status",
        "programmed_schedule": "detail_programmed_schedule",
        "effective_schedule": "detail_effective_schedule",
        "time_slots": "detail_time_slots",
        "schedule_type": "detail_schedule_type",
        "theoretical_hours": "detail_theoretical_hours",
        "absence_hours": "detail_absence_hours",
        "text": "detail_text",
        "error": "detail_error",
    }
    payload = parser.extract_detail_payload({source: raw for source in fields.values()})
    assert {field: payload[field] for field in fields} == dict.fromkeys(fields, expected)


@pytest.mark.parametrize("source", ["detail_day_summary", "detail_day_totals"])
@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        (None, {}),
        ({}, {}),
        ([], {}),
        ("", {}),
        (0, {}),
        (False, {}),
        ([("Teo", "08:00")], {}),
        ("Teo=08:00", {}),
        (
            {
                " Ore   teo ": " 07:12 ",
                "vuoto": "",
                "spazi": "   ",
                "nullo": None,
                "": "orfano",
                "  ": "orfano",
                None: "chiave nulla",
                0: False,
                "zero_float": 0.0,
                "lista": [],
                "dict": {},
                "Dup": "primo",
                " Dup ": "secondo",
            },
            {
                "Ore teo": "07:12",
                "0": "False",
                "zero_float": "0.0",
                "lista": "[]",
                "dict": "{}",
                "Dup": "secondo",
            },
        ),
    ],
)
def test_extract_detail_payload_maps_skip_blank_keys_and_values(
    source: str, raw: object, expected: dict[str, str]
) -> None:
    target = "day_summary" if source == "detail_day_summary" else "day_totals"
    other = "day_totals" if target == "day_summary" else "day_summary"
    payload = parser.extract_detail_payload({source: raw})
    assert payload[target] == expected
    assert list(payload[target].items()) == list(expected.items())
    assert payload[other] == {}


@pytest.mark.parametrize(
    ("source", "target"), [("detail_requests", "requests"), ("detail_anomalies", "anomalies")]
)
@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        (None, []),
        ([], []),
        ((), []),
        ("", []),
        (0, []),
        (False, []),
        ({}, []),
        ("abc", []),
        ({"Tipo": "Ferie"}, []),
        (
            [
                {
                    " Tipo ": "  Ferie  giornata ",
                    7: 0,
                    None: False,
                    "vuoto": "",
                    "spazi": " ",
                    "nullo": None,
                },
                "skip",
                None,
                0,
                [],
                {},
                {"Stato": [], "Codice": {}, "Num": 0.0},
                {"vuoto": ""},
            ],
            [
                {" Tipo ": "Ferie giornata", "7": "0", "None": "False"},
                {},
                {"Stato": "[]", "Codice": "{}", "Num": "0.0"},
                {},
            ],
        ),
        (
            ({"A": "1"}, {"A": "2"}),
            [{"A": "1"}, {"A": "2"}],
        ),
    ],
)
def test_extract_detail_payload_lists_keep_dict_items_only(
    source: str, target: str, raw: object, expected: list[dict[str, str]]
) -> None:
    payload = parser.extract_detail_payload({source: raw})
    assert payload[target] == expected
    assert [list(item.items()) for item in payload[target]] == [
        list(item.items()) for item in expected
    ]
    other = "anomalies" if target == "requests" else "requests"
    assert payload[other] == []


@pytest.mark.parametrize("source", ["detail_requests", "detail_anomalies", "detail_punch_rows"])
def test_extract_detail_payload_rejects_non_iterable_truthy_lists(source: str) -> None:
    with pytest.raises(TypeError):
        parser.extract_detail_payload({source: 5})


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        (None, []),
        (0, []),
        ("", []),
        (False, []),
        ({}, []),
        (
            [{"ora": " 08:00 ", "EU": 0, 3: False}, "skip", {}, {"Ora": "", "col_1": None}],
            [{"ora": "08:00", "EU": "0", "3": "False", "Ora": "08:00"}, {}, {}],
        ),
    ],
)
def test_extract_detail_payload_punch_rows_with_falsy_values(
    raw: object, expected: list[dict[str, str]]
) -> None:
    payload = parser.extract_detail_payload({"detail_punch_rows": raw})
    assert payload["punch_rows"] == expected
    assert [list(item.items()) for item in payload["punch_rows"]] == [
        list(item.items()) for item in expected
    ]


def test_extract_detail_payload_full_row_is_identical_to_contract() -> None:
    payload = parser.extract_detail_payload(
        {
            "detail_title": " Lunedi ",
            "detail_status": "OK",
            "detail_programmed_schedule": "T1",
            "detail_effective_schedule": "T2",
            "detail_time_slots": "07:00-13:00",
            "detail_schedule_type": "Fisso",
            "detail_theoretical_hours": "06:00",
            "detail_absence_hours": "00:00",
            "detail_day_summary": {"Teo": "06:00"},
            "detail_day_totals": {"Ord": "06:00"},
            "detail_requests": [{"Tipo": "Ferie"}],
            "detail_anomalies": [{"Anomalia": "Timbratura mancante"}],
            "detail_punch_rows": [{"col_1": "07:00", "col_2": "E", "col_4": "Porta"}],
            "detail_text": "testo",
            "detail_error": "errore",
            "unrelated": "ignored",
        }
    )
    assert payload == {
        "title": "Lunedi",
        "status": "OK",
        "programmed_schedule": "T1",
        "effective_schedule": "T2",
        "time_slots": "07:00-13:00",
        "schedule_type": "Fisso",
        "theoretical_hours": "06:00",
        "absence_hours": "00:00",
        "day_summary": {"Teo": "06:00"},
        "day_totals": {"Ord": "06:00"},
        "requests": [{"Tipo": "Ferie"}],
        "anomalies": [{"Anomalia": "Timbratura mancante"}],
        "punch_rows": [
            {
                "col_1": "07:00",
                "col_2": "E",
                "col_4": "Porta",
                "Ora": "07:00",
                "EU": "E",
                "Term": "Porta",
            }
        ],
        "text": "testo",
        "error": "errore",
    }
    assert list(payload) == list(_EMPTY_PAYLOAD)
