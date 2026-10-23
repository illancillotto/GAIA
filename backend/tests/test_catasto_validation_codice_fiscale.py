"""Characterization of the pure validators in catasto/services/validation.py."""

from __future__ import annotations

import pandas as pd
import pytest

from app.modules.catasto.services import validation
from app.modules.catasto.services.validation import validate_codice_fiscale


def _result(
    cf: str | None, is_valid: bool, tipo: str, error_code: str | None
) -> dict[str, object | None]:
    return {"cf_normalizzato": cf, "is_valid": is_valid, "tipo": tipo, "error_code": error_code}


MISSING = _result(None, False, "MANCANTE", "CF_MANCANTE")


@pytest.mark.parametrize(
    "raw", [None, "", "   ", "\t\n", "nan", "NaN", "NAN", float("nan"), 0, False]
)
def test_missing_inputs(raw: object) -> None:
    assert validate_codice_fiscale(raw) == MISSING  # type: ignore[arg-type]


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("RSSMRA80A01H501U", _result("RSSMRA80A01H501U", True, "PF", None)),
        ("  rssmra80a01h501u  ", _result("RSSMRA80A01H501U", True, "PF", None)),
        ("\tRSSMRA80A01H501U\n", _result("RSSMRA80A01H501U", True, "PF", None)),
        # The library only checks the syntax: a wrong check character is still valid.
        ("RSSMRA80A01H501V", _result("RSSMRA80A01H501V", True, "PF", None)),
        # Omocodia on a digit the pattern allows to be a letter.
        ("RSSMRA80A01H5L1U", _result("RSSMRA80A01H5L1U", True, "PF", None)),
        ("rssmra80a01h50mn", _result("RSSMRA80A01H50MN", False, "PF", "CHECKSUM_ERRATO")),
        ("ABCDEFGHIJKLMNOP", _result("ABCDEFGHIJKLMNOP", False, "PF", "CHECKSUM_ERRATO")),
        ("1234567890123456", _result("1234567890123456", False, "PF", "CHECKSUM_ERRATO")),
        ("RSSMRA80A01H50!U", _result("RSSMRA80A01H50!U", False, "PF", "CHECKSUM_ERRATO")),
        ("RSSMRÀ80A01H501U", _result("RSSMRÀ80A01H501U", False, "PF", "CHECKSUM_ERRATO")),
        # Unicode upper-casing changes the length before the length dispatch.
        ("ßSSMRA80A01H501", _result("SSSSMRA80A01H501", False, "PF", "CHECKSUM_ERRATO")),
        ("00588230953", _result("00588230953", True, "PG", None)),
        (" 00588230953 ", _result("00588230953", True, "PG", None)),
        ("00588230954", _result("00588230954", False, "PG", "CHECKSUM_ERRATO")),
        (12345678901, _result("12345678901", False, "PG", "CHECKSUM_ERRATO")),
        ("٠٠٥٨٨٢٣٠٩٥٣", _result("٠٠٥٨٨٢٣٠٩٥٣", True, "PG", None)),
        (
            "0058823095A",
            _result("0058823095A", False, "FORMATO_SCONOSCIUTO", "FORMATO_NON_RICONOSCIUTO"),
        ),
        (
            "0058823095",
            _result("0058823095", False, "FORMATO_SCONOSCIUTO", "FORMATO_NON_RICONOSCIUTO"),
        ),
        (
            "RSSMRA80A01H501",
            _result("RSSMRA80A01H501", False, "FORMATO_SCONOSCIUTO", "FORMATO_NON_RICONOSCIUTO"),
        ),
        (
            "RSSMRA80A01H501UX",
            _result("RSSMRA80A01H501UX", False, "FORMATO_SCONOSCIUTO", "FORMATO_NON_RICONOSCIUTO"),
        ),
        (" nan ", _result("NAN", False, "FORMATO_SCONOSCIUTO", "FORMATO_NON_RICONOSCIUTO")),
    ],
)
def test_classification_with_library(raw: object, expected: dict[str, object | None]) -> None:
    assert validate_codice_fiscale(raw) == expected  # type: ignore[arg-type]


def test_result_types_are_plain() -> None:
    result = validate_codice_fiscale("00588230953")
    assert list(result) == ["cf_normalizzato", "is_valid", "tipo", "error_code"]
    assert type(result["is_valid"]) is bool
    assert type(validate_codice_fiscale("RSSMRA80A01H501U")["is_valid"]) is bool


def test_superscript_digits_raise_in_piva_check() -> None:
    with pytest.raises(ValueError):
        validate_codice_fiscale("¹²³⁴⁵⁶⁷⁸⁹⁰¹")


@pytest.mark.parametrize(
    ("raw", "is_valid"),
    [
        ("RSSMRA80A01H501U", True),
        ("RSSMRA80A01H501V", False),
        ("RSSMRA80A01H50MM", True),
        ("RSSMRALPAMNHRQMD", True),
        ("RSSMRA80A01H50!U", False),
        # Non-ASCII alphanumerics weigh 0, like "A" in an odd position.
        ("RSSMRÀ80A01H501U", True),
    ],
)
def test_checksum_fallback_without_library(
    monkeypatch: pytest.MonkeyPatch, raw: str, is_valid: bool
) -> None:
    monkeypatch.setattr(validation, "_codicefiscale", None)
    result = validate_codice_fiscale(raw)
    assert result == _result(raw, is_valid, "PF", None if is_valid else "CHECKSUM_ERRATO")
    assert type(result["is_valid"]) is bool


class _Truthy:
    def __bool__(self) -> bool:
        return True


class _Exploding:
    def __bool__(self) -> bool:
        raise RuntimeError("boom")


@pytest.mark.parametrize(
    ("isvalid", "is_valid"),
    [(lambda _cf: _Truthy(), True), (lambda _cf: 0, False), (lambda _cf: _Exploding(), False)],
)
def test_library_result_is_coerced_and_errors_mean_invalid(
    monkeypatch: pytest.MonkeyPatch, isvalid: object, is_valid: bool
) -> None:
    monkeypatch.setattr(
        validation, "_codicefiscale", type("Lib", (), {"isvalid": staticmethod(isvalid)})
    )
    result = validate_codice_fiscale("RSSMRA80A01H501U")
    assert result == _result(
        "RSSMRA80A01H501U", is_valid, "PF", None if is_valid else "CHECKSUM_ERRATO"
    )
    assert type(result["is_valid"]) is bool


def test_library_raising_means_invalid(monkeypatch: pytest.MonkeyPatch) -> None:
    def _raise(_cf: str) -> bool:
        raise ValueError("bad")

    monkeypatch.setattr(
        validation, "_codicefiscale", type("Lib", (), {"isvalid": staticmethod(_raise)})
    )
    assert validate_codice_fiscale("RSSMRA80A01H501U") == _result(
        "RSSMRA80A01H501U", False, "PF", "CHECKSUM_ERRATO"
    )


def test_library_base_exceptions_propagate(monkeypatch: pytest.MonkeyPatch) -> None:
    def _interrupt(_cf: str) -> bool:
        raise KeyboardInterrupt

    monkeypatch.setattr(
        validation, "_codicefiscale", type("Lib", (), {"isvalid": staticmethod(_interrupt)})
    )
    with pytest.raises(KeyboardInterrupt):
        validate_codice_fiscale("RSSMRA80A01H501U")


def test_checksum_helper_rejects_wrong_length_and_symbols() -> None:
    assert validation._is_valid_cf_checksum("RSSMRA80A01H501") is False
    assert validation._is_valid_cf_checksum("RSSMRA80A01H50 U") is False
    assert validation._is_valid_cf_checksum("rssmra80a01h501u") is True


def test_get_comuni_caches_reference(monkeypatch: pytest.MonkeyPatch) -> None:
    frame = pd.DataFrame({"a": [1]})
    calls: list[int] = []

    def _load() -> pd.DataFrame:
        calls.append(1)
        return frame

    monkeypatch.setattr(validation, "_comuni_df", None)
    monkeypatch.setattr(validation, "load_comuni_reference", _load)
    assert validation._get_comuni() is frame
    assert validation._get_comuni() is frame
    assert calls == [1]


def test_validate_comune(monkeypatch: pytest.MonkeyPatch) -> None:
    lookup = {101: {"nome_comune": "Oristano"}}
    monkeypatch.setattr(validation, "get_comune_by_capacitas_code", lookup.get)
    assert validation.validate_comune(None) == {"is_valid": False, "nome_ufficiale": None}
    assert validation.validate_comune(999) == {"is_valid": False, "nome_ufficiale": None}
    assert validation.validate_comune(101) == {"is_valid": True, "nome_ufficiale": "Oristano"}


def test_validate_superficie() -> None:
    assert validation.validate_superficie(None, 10) == {
        "ok": True,
        "delta_pct": 0.0,
        "delta_mq": 0.0,
    }
    assert validation.validate_superficie(10, 0) == {"ok": True, "delta_pct": 0.0, "delta_mq": 10.0}
    assert validation.validate_superficie(102, 100) == {
        "ok": False,
        "delta_pct": 0.02,
        "delta_mq": 2.0,
    }


def test_validate_imponibile_and_importi() -> None:
    assert validation.validate_imponibile(None, 1, 1) == {"ok": True, "delta": 0.0, "atteso": None}
    assert validation.validate_imponibile(20, 10, 2) == {"ok": True, "delta": 0.0, "atteso": 20.0}
    assert validation.validate_importo_0648(None, 1, 1) == {
        "ok": True,
        "delta": 0.0,
        "atteso": None,
    }
    assert validation.validate_importo_0648(5, 10, 0.4) == {
        "ok": False,
        "delta": 1.0,
        "atteso": 4.0,
    }
    assert validation.validate_importo_0985(1, None, 1) == {
        "ok": True,
        "delta": 0.0,
        "atteso": None,
    }
    assert validation.validate_importo_0985(4, 10, 0.4) == {"ok": True, "delta": 0.0, "atteso": 4.0}
