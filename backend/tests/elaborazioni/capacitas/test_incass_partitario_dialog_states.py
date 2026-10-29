"""Caratterizzazione della macchina a stati di parse_incass_partitario_dialog.

Fixture HTML sintetiche (nessun dato reale): righe a token singolo-spazio,
quindi senza header posizionale, salvo dove indicato.
"""

from __future__ import annotations

from decimal import Decimal

import pytest

from app.modules.elaborazioni.capacitas.apps.incass.parsers import (
    _IncassRow,
    _parse_combined_row_tokens,
    parse_incass_partitario_dialog,
)

AVVISO = "020217801062586"
PARTITA_A = "Partita P1 in comune di ARBOREA"
PARTITA_B = "Partita P2 beni in comune di TERRALBA"
HEADER = "Dom. Dis. Fog. Part. Sub Sup.Cata. Sup.Irr. Colt. Manut. Irrig. Ist."
SUMMARY = "26 2 19 838.570 3061,00 2186,06"
DETAIL_SAME = "1234 26 2 19 838.570 10.000 MAIS 1 I 150,00"
DETAIL_OTHER = "77 26 7 4 100 ERBA 2,30"
DOM_ZERO = "0 8 13 acque 1.000 15,50"
TRIBUTO_0648 = "2025 0648 Beni in ARBOREA - Contributo Opere Irrigue 30,00 euro"
TRIBUTO_0668 = "2025 0668 Beni in ARBOREA - Contributo Irriguo 1.727,51 euro"
RATEIZZ = "Importo totale dell'avviso con rateizzazione: 120,00 euro"
CONSUMI = "Consumi da contatore: 30.416,000 mc Imposta: 364,99 euro (Tributo 0668)"

# (domanda, distretto, foglio, particella, sub, sup_are, sup_irr_ha, coltura, manut, irrig, ist)
MERGED = ("1234", "26", "2", "19", None, "838570", "1", "MAIS", "3061.00", "150.00", "2186.06")
SUMMARY_ONLY = (None, "26", "2", "19", None, "838570", None, None, "3061.00", None, "2186.06")
OTHER_ONLY = ("77", "26", "7", "4", None, "100", None, "ERBA", None, "2.30", None)
DETAIL_SAME_ONLY = ("1234", "26", "2", "19", None, "838570", "1", "MAIS", None, "150.00", None)
DOM_ZERO_ONLY = (None, "8", "13", "acque", None, "1000", None, None, "15.50", None, None)


def _html(*lines: str) -> str:
    return "<br />".join(lines)


def _parcels(partita: object) -> list[tuple[str | None, ...]]:
    return [
        (
            p.domanda_irrigua,
            p.distretto,
            p.foglio,
            p.particella,
            p.subalterno,
            p.sup_catastale_are,
            p.sup_irrigata_ha,
            p.coltura,
            p.importo_manut_euro,
            p.importo_irrig_euro,
            p.importo_ist_euro,
        )
        for p in partita.particelle
    ]


@pytest.mark.parametrize(
    "html_content",
    ["", "   ", "<br /><br>", "&nbsp;<br />\n<b> </b>"],
)
def test_dialog_without_text_lines_returns_none(html_content: str) -> None:
    assert parse_incass_partitario_dialog(html_content, avviso=AVVISO) is None


def test_dialog_without_partita_keeps_text_and_no_partite() -> None:
    detail = parse_incass_partitario_dialog(
        _html("Contribuente: Rossi Mario", HEADER, SUMMARY), avviso=AVVISO
    )

    assert detail is not None
    assert detail.avviso == AVVISO
    assert detail.partite == []
    assert detail.info_text == "\n".join(["Contribuente: Rossi Mario", HEADER, SUMMARY])
    assert (
        detail.info_html == detail.raw_html == _html("Contribuente: Rossi Mario", HEADER, SUMMARY)
    )


@pytest.mark.parametrize(
    ("lines", "expected_a", "expected_b"),
    [
        # Riepilogo seguito dalla domanda della stessa particella: unica riga fusa.
        ([PARTITA_A, HEADER, SUMMARY, DETAIL_SAME], [MERGED], None),
        # Riepilogo seguito da domanda di altra particella: riepilogo emesso prima.
        ([PARTITA_A, HEADER, SUMMARY, DETAIL_OTHER], [SUMMARY_ONLY, OTHER_ONLY], None),
        # Riepilogo pendente a fine partita resta nella partita di origine.
        (
            [PARTITA_A, HEADER, SUMMARY, PARTITA_B, HEADER, DETAIL_SAME],
            [SUMMARY_ONLY],
            [DETAIL_SAME_ONLY],
        ),
        # Due riepiloghi consecutivi: il primo viene emesso da solo.
        (
            [PARTITA_A, HEADER, SUMMARY, DOM_ZERO, DETAIL_OTHER],
            [SUMMARY_ONLY, DOM_ZERO_ONLY, OTHER_ONLY],
            None,
        ),
        # Riepilogo pendente a fine documento viene emesso.
        ([PARTITA_A, HEADER, DETAIL_OTHER, SUMMARY], [OTHER_ONLY, SUMMARY_ONLY], None),
        # Righe prima dell'header ignorate.
        ([PARTITA_A, SUMMARY, DETAIL_OTHER, HEADER, DETAIL_OTHER], [OTHER_ONLY], None),
        # L'header non sopravvive al cambio partita: righe senza nuovo header ignorate.
        ([PARTITA_A, HEADER, DETAIL_OTHER, PARTITA_B, DETAIL_OTHER], [OTHER_ONLY], []),
        # Blocco consumi: righe ignorate e riepilogo pendente emesso; un nuovo header riapre la tabella.
        (
            [PARTITA_A, HEADER, SUMMARY, CONSUMI, DETAIL_OTHER, HEADER, DETAIL_OTHER],
            [SUMMARY_ONLY, OTHER_ONLY],
            None,
        ),
        # L'intestazione consumi e "Anno Trib." non sono particelle anche a tabella aperta.
        (
            [
                PARTITA_A,
                HEADER,
                "Anno Domanda Distretto Sup.Domanda 26 2 19",
                "Anno Trib. 26 2 19",
                DETAIL_OTHER,
            ],
            [OTHER_ONLY],
            None,
        ),
        # Separatori, Elenco e Legenda chiudono la tabella ed emettono il pendente.
        ([PARTITA_A, HEADER, SUMMARY, "=====", DETAIL_OTHER], [SUMMARY_ONLY], None),
        ([PARTITA_A, HEADER, SUMMARY, "Elenco delle partite", DETAIL_OTHER], [SUMMARY_ONLY], None),
        (
            [PARTITA_A, HEADER, SUMMARY, "Legenda: M=manutenzione", DETAIL_OTHER],
            [SUMMARY_ONLY],
            None,
        ),
        # Riepilogo rateizzazione chiude la tabella ed emette il pendente.
        ([PARTITA_A, HEADER, SUMMARY, RATEIZZ, DETAIL_OTHER], [SUMMARY_ONLY], None),
        # Righe non riconosciute in tabella sono saltate senza emettere il pendente.
        ([PARTITA_A, HEADER, SUMMARY, "testo libero", DETAIL_SAME], [MERGED], None),
    ],
)
def test_dialog_particelle_state_machine(
    lines: list[str],
    expected_a: list[tuple[str | None, ...]],
    expected_b: list[tuple[str | None, ...]] | None,
) -> None:
    detail = parse_incass_partitario_dialog(_html(*lines), avviso=AVVISO)

    assert detail is not None
    assert [p.codice_partita for p in detail.partite] == (
        ["P1"] if expected_b is None else ["P1", "P2"]
    )
    assert _parcels(detail.partite[0]) == expected_a
    if expected_b is not None:
        assert _parcels(detail.partite[1]) == expected_b


def test_dialog_partita_metadata_and_tributi() -> None:
    lines = [
        "Contribuente: Fuori Partita",
        "Partita P1 in comune di ARBOREA",
        "Contribuente: Rossi Mario   C.F. RSSMRA80A01H501U",
        "Co-intestato con: Verdi Anna",
        TRIBUTO_0648,
        TRIBUTO_0648,
        TRIBUTO_0668,
        RATEIZZ,
        # Dopo il riepilogo rateizzazione i tributi non si sommano piu.
        TRIBUTO_0648,
        PARTITA_B,
        "Contribuente: Bianchi",
        "Cointestato con:",
        TRIBUTO_0668,
    ]
    detail = parse_incass_partitario_dialog(_html(*lines), avviso=AVVISO)

    assert detail is not None
    first, second = detail.partite
    assert (first.codice_partita, first.comune_nome) == ("P1", "ARBOREA")
    assert (first.contribuente, first.contribuente_cf, first.co_intestati_raw) == (
        "Rossi Mario",
        "RSSMRA80A01H501U",
        "Verdi Anna",
    )
    assert (first.importo_0648_euro, first.importo_0985_euro, first.importo_0668_euro) == (
        "60,00",
        None,
        "1.727,51",
    )
    assert first.particelle == []
    assert (second.codice_partita, second.comune_nome) == ("P2", "TERRALBA")
    assert (second.contribuente, second.contribuente_cf, second.co_intestati_raw) == (
        "Bianchi",
        None,
        None,
    )
    # Lo stato rateizzazione si azzera con la nuova partita.
    assert (second.importo_0648_euro, second.importo_0668_euro) == (None, "1.727,51")


def test_dialog_repeated_partita_code_keeps_separate_blocks_in_order() -> None:
    detail = parse_incass_partitario_dialog(
        _html(PARTITA_A, HEADER, DETAIL_OTHER, PARTITA_B, PARTITA_A, HEADER, DOM_ZERO),
        avviso=AVVISO,
    )

    assert detail is not None
    assert [(p.codice_partita, _parcels(p)) for p in detail.partite] == [
        ("P1", [OTHER_ONLY]),
        ("P2", []),
        ("P1", [DOM_ZERO_ONLY]),
    ]


@pytest.mark.parametrize(
    ("tokens", "expected"),
    [
        # Riepilogo (6 token) + domanda della stessa particella: importi del riepilogo sulla domanda.
        (
            SUMMARY.split() + DETAIL_SAME.split(),
            ("1234", None, "3061.00", "150.00", "2186.06"),
        ),
        # Riepilogo con subalterno (7 token): il sub del riepilogo completa la domanda senza sub.
        (
            "26 2 19 A 838.570 3061,00 2186,06".split() + DETAIL_SAME.split(),
            ("1234", "A", "3061.00", "150.00", "2186.06"),
        ),
        # Senza sub nel riepilogo resta il sub della domanda.
        (
            SUMMARY.split() + "1234 26 2 19 B 838.570 MAIS 150,00".split(),
            ("1234", "B", "3061.00", "150.00", "2186.06"),
        ),
        # Particelle diverse: nessuna fusione.
        (SUMMARY.split() + DETAIL_OTHER.split() + ["X"], None),
    ],
)
def test_combined_row_tokens_merge_summary_into_detail(
    tokens: list[str],
    expected: tuple[str | None, ...] | None,
) -> None:
    row = _parse_combined_row_tokens(tokens)

    if expected is None:
        assert row is None
        return
    assert isinstance(row, _IncassRow)
    dom, sub, manut, irrig, ist = expected
    assert (row.kind, row.domanda_irrigua, row.subalterno) == ("detail", dom, sub)
    assert (row.importo_manut, row.importo_irrig, row.importo_ist) == (
        Decimal(manut),
        Decimal(irrig),
        Decimal(ist),
    )
