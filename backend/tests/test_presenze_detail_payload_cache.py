from __future__ import annotations

from typing import Any

import pytest

from app.modules.presenze.services import gate_mobile_record_items, parser

_RAW: dict[str, Any] = {
    "detail_title": "  Giornata  ",
    "detail_day_totals": {"Ore Ordinarie": " 07:12 "},
    "detail_anomalies": [{"code": "OREM - Ore mancanti"}],
    "detail_requests": [{"Causale": " FERIE "}],
}


@pytest.fixture
def build_calls(monkeypatch: pytest.MonkeyPatch) -> list[int]:
    calls: list[int] = []
    original = parser._build_detail_payload

    def counting(daily_row: dict[str, Any]) -> dict[str, Any]:
        calls.append(id(daily_row))
        return original(daily_row)

    monkeypatch.setattr(parser, "_build_detail_payload", counting)
    return calls


def test_without_cache_every_call_parses_again(build_calls: list[int]) -> None:
    first = parser.extract_detail_payload(_RAW)
    second = parser.extract_detail_payload(_RAW)

    assert first == second
    assert len(build_calls) == 2


def test_cache_parses_each_payload_once_with_same_result(build_calls: list[int]) -> None:
    other: dict[str, Any] = {"detail_title": "Altro"}

    with parser.detail_payload_cache():
        first = parser.extract_detail_payload(_RAW)
        second = parser.extract_detail_payload(_RAW)
        parser.extract_detail_payload(other)

    assert first == second
    assert first["title"] == "Giornata"
    assert first["day_totals"] == {"Ore Ordinarie": "07:12"}
    assert build_calls == [id(_RAW), id(other)]


def test_cached_results_are_independent_copies(build_calls: list[int]) -> None:
    with parser.detail_payload_cache():
        first = parser.extract_detail_payload(_RAW)
        first["anomalies"] = []
        first["day_totals"]["Ore Ordinarie"] = "00:00"
        first["requests"][0]["Causale"] = "MODIFICATA"
        first["title"] = "Cambiato"
        second = parser.extract_detail_payload(_RAW)

    assert second["anomalies"] == [{"code": "OREM - Ore mancanti"}]
    assert second["day_totals"] == {"Ore Ordinarie": "07:12"}
    assert second["requests"] == [{"Causale": "FERIE"}]
    assert second["title"] == "Giornata"
    assert len(build_calls) == 1


def test_nested_cache_keeps_outer_entries_and_cache_ends_with_block(build_calls: list[int]) -> None:
    with parser.detail_payload_cache():
        parser.extract_detail_payload(_RAW)
        with parser.detail_payload_cache():
            parser.extract_detail_payload(_RAW)
        parser.extract_detail_payload(_RAW)
        assert len(build_calls) == 1

    parser.extract_detail_payload(_RAW)
    assert len(build_calls) == 2
    assert parser._DETAIL_PAYLOAD_CACHE.get() is None


def test_cache_is_reset_when_block_raises() -> None:
    with pytest.raises(RuntimeError), parser.detail_payload_cache():
        raise RuntimeError("boom")

    assert parser._DETAIL_PAYLOAD_CACHE.get() is None


def test_month_record_items_run_inside_cache(monkeypatch: pytest.MonkeyPatch) -> None:
    seen: dict[str, Any] = {}

    def fake_build(
        db: object, *, month: str, records: list[Any]
    ) -> tuple[list[dict[str, Any]], dict[str, Any]]:
        seen["cache_active"] = parser._DETAIL_PAYLOAD_CACHE.get() is not None
        seen["args"] = (db, month, records)
        return [{"record_id": "r1"}], {"r1": "analysis"}

    monkeypatch.setattr(gate_mobile_record_items, "_build_presenze_record_items", fake_build)

    result = gate_mobile_record_items.build_presenze_record_items("db", month="2026-09", records=[])

    assert result == ([{"record_id": "r1"}], {"r1": "analysis"})
    assert seen == {"cache_active": True, "args": ("db", "2026-09", [])}
    assert parser._DETAIL_PAYLOAD_CACHE.get() is None
