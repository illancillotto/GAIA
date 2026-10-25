from __future__ import annotations

from decimal import Decimal

import pytest

from app.modules.elaborazioni.capacitas.apps.incass.parsers import (
    _IncassRow,
    _parse_detail_row_tokens,
)


def _detail(**fields: object) -> _IncassRow:
    base: dict[str, object] = {
        "kind": "detail",
        "foglio": "3",
        "particella": "4",
        "domanda_irrigua": "1",
        "distretto": "2",
    }
    base.update(fields)
    return _IncassRow(**base)


@pytest.mark.parametrize(
    ("tokens", "expected"),
    [
        # Meno di sei token: mai una riga domanda.
        ([], None),
        (["1", "2", "3", "4", "100"], None),
        # Dom., Dis., Fog., Part. devono essere tutti numerici.
        (["1", "2", "x", "4", "100", "MAIS"], None),
        (["1", "2", "3", "acque", "100", "MAIS"], None),
        # Sei token senza subalterno: catastale e irrigata consumano la riga, manca la coltura.
        (["1", "2", "3", "4", "100", "200"], None),
        # Sei token con subalterno: dopo la catastale manca la coltura.
        (["1", "2", "3", "4", "A", "100"], None),
        # Catastale non intera dopo subalterno o al posto del subalterno.
        (["1", "2", "3", "4", "AB", "x,1"], None),
        (["1", "2", "3", "4", "abcd", "MAIS"], None),
        (["1", "2", "3", "4", "2,30", "MAIS"], None),
        # Coltura senza lettere.
        (["1", "2", "3", "4", "100", "12,5"], None),
        (["1", "2", "3", "4", "100", "200", "12,5"], None),
        # Token dopo la coltura che non e importo ne classe/flag corta.
        (["1", "2", "3", "4", "100", "MAIS", "ABC"], None),
        (["1", "2", "3", "4", "100", "MAIS", "2.30"], None),
        (["1", "2", "3", "4", "100", "MAIS", "2,30", "XYZ"], None),
        # Piu di tre importi.
        (["1", "2", "3", "4", "100", "MAIS", "1,00", "2,00", "3,00", "4,00"], None),
        # Coltura senza importi.
        (
            ["1", "2", "3", "4", "100", "MAIS"],
            _detail(sup_catastale_are=Decimal("100"), coltura="MAIS"),
        ),
        # Subalterno alfanumerico e catastale con punto delle migliaia.
        (
            ["12", "3", "45", "678", "A", "1.234", "MAIS"],
            _detail(
                foglio="45",
                particella="678",
                domanda_irrigua="12",
                distretto="3",
                subalterno="A",
                sup_catastale_are=Decimal("1234"),
                coltura="MAIS",
            ),
        ),
        # Subalterno numerico: non e subalterno, diventa catastale.
        (
            ["1", "2", "3", "4", "1", "200", "M1"],
            _detail(
                sup_catastale_are=Decimal("1"),
                sup_irrigata_ha=Decimal("0.02"),
                coltura="M1",
            ),
        ),
        # Irrigata in mq convertita in ettari, classe/flag ignorati, un solo importo in Irrig.
        (
            ["1", "2", "3", "4", "1.000", "12.345", "MAIS", "1", "I", "1.727,51"],
            _detail(
                sup_catastale_are=Decimal("1000"),
                sup_irrigata_ha=Decimal("1.2345"),
                coltura="MAIS",
                importo_irrig=Decimal("1727.51"),
            ),
        ),
        # Due importi: Manut. e Ist.
        (
            ["1", "2", "3", "4", "B1", "100", "200", "MAIS", "2,30", "26981,28"],
            _detail(
                subalterno="B1",
                sup_catastale_are=Decimal("100"),
                sup_irrigata_ha=Decimal("0.02"),
                coltura="MAIS",
                importo_manut=Decimal("2.30"),
                importo_ist=Decimal("26981.28"),
            ),
        ),
        # Tre importi: righe fuse del vecchio parser, ordine Manut./Irrig./Ist.
        (
            ["1", "2", "3", "4", "100", "ORTO", "1,00", "I", "2,50", "1.000,75"],
            _detail(
                sup_catastale_are=Decimal("100"),
                coltura="ORTO",
                importo_manut=Decimal("1.00"),
                importo_irrig=Decimal("2.50"),
                importo_ist=Decimal("1000.75"),
            ),
        ),
        # Irrigata zero: valorizzata (Decimal 0), non assente.
        (
            ["1", "2", "3", "4", "100", "0", "MAIS", "0,00"],
            _detail(
                sup_catastale_are=Decimal("100"),
                sup_irrigata_ha=Decimal("0"),
                coltura="MAIS",
                importo_irrig=Decimal("0.00"),
            ),
        ),
    ],
)
def test_parse_detail_row_tokens_current_behavior(
    tokens: list[str], expected: _IncassRow | None
) -> None:
    assert _parse_detail_row_tokens(tokens) == expected
