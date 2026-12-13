"""Characterization tests for the Capacitas certificato parser (R481).

All HTML is synthetic: no real Capacitas page or data is used.
"""

from __future__ import annotations

from bs4 import BeautifulSoup

from app.modules.elaborazioni.capacitas.apps.involture.parsers import (
    _candidate_field_ids,
    _collect_intestatario_detail_lines,
    _extract_selected_text,
    parse_certificato_html,
)

_CONTAINER_ID = "Capacitas_ContentMain_ContentCertificatoPre"


def _certificato(body: str, prefix: str = "") -> str:
    return f'{prefix}<pre id="{_CONTAINER_ID}">{body}</pre>'


def _terreno(data_id: str, text: str) -> str:
    return f"<div class='rpt-riga rpt-riga-terreno' data-id='{data_id}'>{text}</div>"


def _riordino(data_id: str, code: str, maglia: str, lotto: str) -> str:
    return _terreno(
        data_id,
        f"<strong>Riordino: </strong>{code} <strong> Maglia: </strong>{maglia}"
        f" <strong> Lotto: </strong>{lotto}",
    )


def test_certificato_pairs_each_terreno_only_with_the_immediately_following_riordino() -> None:
    html = _certificato(
        "<div>PARTITA: <span>0A1/1/00000</span> - URAS - STATO: Iscrivibile a ruolo</div>"
        "<div> UTENZA: D0001 - STATO CNC: non iscritta a ruolo</div><div>TERRENI</div>"
        + _terreno("t1", "34 1 680 A 5.500 0 Z")
        + _terreno("t2", "   34    2   681   7      1.200 0 ")
        + _riordino("r2", "R.F. 23/8099", "178", "1")
        + _riordino("r2b", "R.F. 24/1", "9", "2")
        + _terreno("t3", "34 3 682 B 900 0 Z"),
        prefix="<a href='x?CCO=0A1&amp;FRA=1&CCS=00000&PVC=097&COM=289'>x</a>",
    )

    result = parse_certificato_html(html)

    assert result.partita_code == "0A1/1/00000"
    assert result.comune_label == "URAS"
    assert result.partita_status == "Iscrivibile a ruolo"
    assert result.ruolo_status == "Iscrivibile a ruolo"
    assert result.utenza_code == "D0001"
    assert result.utenza_status == "non iscritta a ruolo"
    assert (result.cco, result.fra, result.ccs, result.pvc, result.com) == (
        "0A1",
        None,
        "00000",
        "097",
        "289",
    )
    assert [t.model_dump() for t in result.terreni] == [
        {
            "external_row_id": "t1",
            "foglio": "1",
            "particella": "680",
            "sub": "A",
            "superficie_text": "5.500",
            "riordino_code": None,
            "riordino_maglia": None,
            "riordino_lotto": None,
        },
        {
            "external_row_id": "t2",
            "foglio": "2",
            "particella": "681",
            "sub": "7",
            "superficie_text": "1.200",
            "riordino_code": "R.F. 23/8099",
            "riordino_maglia": "178",
            "riordino_lotto": "1",
        },
        {
            "external_row_id": "t3",
            "foglio": "3",
            "particella": "682",
            "sub": "B",
            "superficie_text": "900",
            "riordino_code": None,
            "riordino_maglia": None,
            "riordino_lotto": None,
        },
    ]


def test_certificato_last_terreno_without_follower_and_unparseable_row() -> None:
    html = _certificato(_terreno("only", "garbage"))

    result = parse_certificato_html(html)

    assert result.partita_code is None
    assert result.comune_label is None
    assert result.partita_status is None
    assert result.ruolo_status is None
    assert result.utenza_code is None
    assert result.utenza_status is None
    assert [t.model_dump() for t in result.terreni] == [
        {
            "external_row_id": "only",
            "foglio": None,
            "particella": None,
            "sub": None,
            "superficie_text": None,
            "riordino_code": None,
            "riordino_maglia": None,
            "riordino_lotto": None,
        }
    ]


def test_certificato_without_container_parses_whole_html_text() -> None:
    html = "<div class='rpt-riga-terreno'>x</div><div>PARTITA: P9 - ARBOREA - STATO: Sospesa</div>"

    result = parse_certificato_html(html)

    assert result.partita_code == "P9"
    assert result.comune_label == "ARBOREA"
    assert result.partita_status == "Sospesa"
    assert result.ruolo_status == "Sospesa"
    assert result.intestatari == []
    assert result.terreni == []
    assert result.raw_text == "x PARTITA: P9 - ARBOREA - STATO: Sospesa"
    assert result.raw_html == html


def test_certificato_container_without_terreno_rows_and_empty_container() -> None:
    with_header = parse_certificato_html(_certificato("<div>UTENZA: D7 - STATO CNC: attiva</div>"))
    empty = parse_certificato_html(_certificato(""))

    assert with_header.utenza_code == "D7"
    assert with_header.utenza_status == "attiva"
    assert with_header.terreni == []
    assert with_header.intestatari == []
    assert empty.terreni == []
    assert empty.raw_text == ""


def test_collect_detail_lines_skips_non_riga_siblings_and_stops_at_end() -> None:
    soup = BeautifulSoup(
        "<div><div class='rpt-riga-ana'>DI: X</div><div class='other'>skip</div>"
        "<div class='rpt-riga'>nata il 01/01/1970 in &lt;A000&gt; URAS</div></div>",
        "html.parser",
    )

    lines = _collect_intestatario_detail_lines(soup.select_one(".rpt-riga-ana"))

    assert lines == ["nata il 01/01/1970 in <A000> URAS"]


def test_candidate_field_ids_returns_four_distinct_candidates() -> None:
    assert _candidate_field_ids("Capacitas_ContentMain_Dlg") == [
        "Capacitas_ContentMain_Dlg",
        "Capacitas_ContentMain_Capacitas_ContentMain_Dlg",
        "Capacitas_ContentMain_",
        "Capacitas_ContentMain_Capacitas_ContentMain_",
    ]
    assert _candidate_field_ids("Capacitas_ContentMain_x") == [
        "Capacitas_ContentMain_x",
        "Capacitas_ContentMain_Capacitas_ContentMain_x",
        "Capacitas_ContentMain_xDlg",
        "Capacitas_ContentMain_Capacitas_ContentMain_xDlg",
    ]


def test_extract_selected_text_skips_select_without_selected_option() -> None:
    soup = BeautifulSoup(
        "<select id='cbo'><option>A</option></select>"
        "<select id='Capacitas_ContentMain_cbo'><option selected>B</option></select>",
        "html.parser",
    )

    assert _extract_selected_text(soup, "cbo") == "B"
