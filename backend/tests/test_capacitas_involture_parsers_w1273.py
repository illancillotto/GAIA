"""Characterization tests for Capacitas involture parsers (W1273).

All HTML and text is synthetic: no real Capacitas page or data is used.
"""

from __future__ import annotations

from datetime import date

import pytest

from app.modules.elaborazioni.capacitas.apps.involture.parsers import (
    _parse_birth_line,
    _parse_residenza_line,
    parse_certificato_html,
)

_CONTAINER_ID = "Capacitas_ContentMain_ContentCertificatoPre"


@pytest.mark.parametrize(
    ("lines", "expected"),
    [
        ([], (None, None)),
        (["RES: 09070 URAS (OR) - VIA ROMA 1"], (None, None)),
        # The greedy optional "<...>" prefix of the regex keeps only the tail of a plain name.
        (["nato il 01/02/1950 in URAS"], (date(1950, 2, 1), "S")),
        (["nato il 01/02/1950 in <URAS> URAS"], (date(1950, 2, 1), "URAS")),
        (["NATA IL 29/02/2000 IN <b>ORISTANO</b>"], (date(2000, 2, 29), "ORISTANO")),
        (["nato il 31/02/1950 in TERRALBA (OR)"], (None, ")")),
        (["nato il 99/99/2020 in ROMA", "nato il 01/01/2001 in URAS"], (None, "A")),
        (["altro", "nata il 05/06/1977 in   CABRAS  "], (date(1977, 6, 5), "")),
    ],
)
def test_parse_birth_line(lines: list[str], expected: tuple[date | None, str | None]) -> None:
    assert _parse_birth_line(lines) == expected


@pytest.mark.parametrize(
    ("lines", "expected"),
    [
        ([], (None, None, None)),
        (["TITOLI: proprieta"], (None, None, None)),
        (
            ["RES: 09070 URAS (OR) - VIA ROMA 1"],
            ("09070 URAS (OR) - VIA ROMA 1", "URAS", "09070"),
        ),
        (
            ["RES:   ORISTANO   (OR)  -  VIA  MARCONI 5 "],
            ("ORISTANO (OR) - VIA MARCONI 5", "ORISTANO", None),
        ),
        (["RES: 09070 VIA SENZA COMUNE"], ("09070 VIA SENZA COMUNE", None, "09070")),
        (["RES: VIA SOLO INDIRIZZO"], ("VIA SOLO INDIRIZZO", None, None)),
        (["RES:   "], (None, None, None)),
        (["RES: 0907 URAS (OR) - VIA X"], ("0907 URAS (OR) - VIA X", "0907 URAS", None)),
        (
            ["RES: 09070 uras (or) - via y", "RES: 09170 ORISTANO (OR) - VIA Z"],
            ("09070 uras (or) - via y", None, "09070"),
        ),
    ],
)
def test_parse_residenza_line(
    lines: list[str], expected: tuple[str | None, str | None, str | None]
) -> None:
    assert _parse_residenza_line(lines) == expected


_PARTITA = "<div>PARTITA: <b>0A1/1/00000</b> - <i>URAS</i> - STATO: Iscrivibile a ruolo</div>"
_UTENZA = "<div>UTENZA: D0001 - STATO CNC: non iscritta a ruolo</div>"


@pytest.mark.parametrize(
    ("body", "expected"),
    [
        (
            _PARTITA + _UTENZA,
            ("0A1/1/00000", "URAS", "Iscrivibile a ruolo", "D0001", "non iscritta a ruolo"),
        ),
        (_PARTITA, ("0A1/1/00000", "URAS", "Iscrivibile a ruolo", None, None)),
        (_UTENZA, (None, None, None, "D0001", "non iscritta a ruolo")),
        ("<div>nessuna intestazione</div>", (None, None, None, None, None)),
        (
            "PARTITA: P9 - - STATO: UTENZA: U7 - STATO CNC: TERRENI",
            ("P9", "", "", "U7", ""),
        ),
    ],
)
def test_parse_certificato_partita_and_utenza_headers(
    body: str, expected: tuple[str | None, ...]
) -> None:
    for html in (f'<pre id="{_CONTAINER_ID}">{body}</pre>', body):
        result = parse_certificato_html(html)
        assert (
            result.partita_code,
            result.comune_label,
            result.partita_status,
            result.utenza_code,
            result.utenza_status,
        ) == expected
        assert result.ruolo_status == expected[2]


@pytest.mark.parametrize(
    "html",
    [
        "PARTITA: P1 - AB&#xd800; - STATO: &#xd800;",
        f'<pre id="{_CONTAINER_ID}">PARTITA: P1 - AB&#xd800; - STATO: &#xd800;</pre>',
    ],
)
def test_parse_certificato_surrogate_fails_first_on_partita_status(html: str) -> None:
    # bs4 encodes surrogate-only text to utf-8: the stato (group 3) is cleaned before the comune.
    with pytest.raises(UnicodeEncodeError) as exc_info:
        parse_certificato_html(html)
    assert (exc_info.value.object, exc_info.value.start, exc_info.value.end) == ("\ud800", 0, 1)
