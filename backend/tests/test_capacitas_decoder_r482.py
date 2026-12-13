from __future__ import annotations

import base64
import binascii
import logging
import zlib

import pytest

from app.modules.elaborazioni.capacitas.decoder import decode_response, is_sz_response


def _deflate_b64(raw: bytes, *, strip_padding: bool = False) -> str:
    compressor = zlib.compressobj(wbits=-15)
    encoded = base64.b64encode(compressor.compress(raw) + compressor.flush()).decode("ascii")
    return encoded.rstrip("=") if strip_padding else encoded


def test_no_prefix_raises_application_error_with_unquoted_message() -> None:
    with pytest.raises(ValueError) as exc_info:
        decode_response("NOSessione+scaduta%3A+riprova")

    assert str(exc_info.value) == "Errore applicativo Capacitas: Sessione scaduta: riprova"
    assert exc_info.value.__cause__ is None


def test_no_prefix_wins_over_other_markers() -> None:
    with pytest.raises(ValueError, match=r"^Errore applicativo Capacitas: SIOK$"):
        decode_response("NOSIOK")


@pytest.mark.parametrize(
    ("payload", "expected"),
    [
        ("SIdato+grezzo", "dato+grezzo"),
        ("OK", ""),
        ("OKSZqualcosa", "SZqualcosa"),
        ("SI", ""),
    ],
)
def test_si_and_ok_prefixes_return_raw_tail(payload: str, expected: str) -> None:
    assert decode_response(payload) == expected


@pytest.mark.parametrize("prefix", ["SZ", ""])
def test_compressed_json5_payload_with_and_without_sz_prefix(prefix: str) -> None:
    body = _deflate_b64(b"{a: 1, b: [1, 2,], c: 'x'}", strip_padding=True)

    assert decode_response(prefix + body) == {"a": 1, "b": [1, 2], "c": "x"}


def test_sz_prefix_is_stripped_only_once() -> None:
    body = _deflate_b64(b"[12]")

    assert decode_response("SZ" + body) == [12]
    with pytest.raises(
        ValueError, match=r"^Raw deflate inflate fallito: .*Primi 20 bytes hex: 4998b36348a050$"
    ):
        decode_response("SZSZ" + body)


def test_utf8_bom_is_removed_before_json5_parse() -> None:
    assert decode_response(_deflate_b64('﻿"città"'.encode())) == "città"


def test_non_utf8_text_falls_back_to_latin1() -> None:
    assert decode_response(_deflate_b64('"caf\xe9"'.encode("latin-1"))) == "café"


def test_debug_log_reports_sizes_and_preview(caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.DEBUG, logger="app.modules.elaborazioni.capacitas.decoder")

    decode_response(_deflate_b64("[1,\n'è']".encode()))

    assert caplog.messages == ["Capacitas decoder: 9 bytes -> 8 chars | preview: [1, 'è']..."]


def test_non_ascii_payload_raises_base64_error() -> None:
    with pytest.raises(ValueError) as exc_info:
        decode_response("SZà")

    assert str(exc_info.value).startswith("Base64 decode fallito: ")
    assert isinstance(exc_info.value.__cause__, ValueError)


def test_invalid_base64_length_raises_base64_error() -> None:
    with pytest.raises(ValueError, match=r"^Base64 decode fallito: ") as exc_info:
        decode_response("A")

    assert isinstance(exc_info.value.__cause__, binascii.Error)


def test_empty_payload_raises_inflate_error() -> None:
    with pytest.raises(ValueError) as exc_info:
        decode_response("")

    assert str(exc_info.value).startswith("Raw deflate inflate fallito: ")
    assert str(exc_info.value).endswith(". Primi 20 bytes hex: ")
    assert isinstance(exc_info.value.__cause__, zlib.error)


def test_invalid_deflate_reports_first_bytes_hex() -> None:
    payload = base64.b64encode(bytes(range(255, 230, -1))).decode("ascii")

    with pytest.raises(ValueError) as exc_info:
        decode_response(payload)

    assert str(exc_info.value).endswith(f". Primi 20 bytes hex: {bytes(range(255, 235, -1)).hex()}")


def test_invalid_json5_reports_text_preview() -> None:
    with pytest.raises(ValueError) as exc_info:
        decode_response(_deflate_b64(("{" + "x" * 250).encode()))

    message = str(exc_info.value)
    assert message.startswith("json5 parse fallito: ")
    assert message.endswith(". Testo (primi 200 chars): {" + "x" * 199)
    assert exc_info.value.__cause__ is not None


@pytest.mark.parametrize(("payload", "expected"), [("SZabc", True), ("SIabc", False), ("", False)])
def test_is_sz_response(payload: str, expected: bool) -> None:
    assert is_sz_response(payload) is expected
