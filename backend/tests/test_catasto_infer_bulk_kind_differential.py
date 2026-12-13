from __future__ import annotations

import itertools
from typing import Literal

import pytest

from app.modules.catasto.routes.anagrafica import normalization
from app.schemas.catasto_phase1 import CatAnagraficaBulkSearchRequest, CatAnagraficaBulkSearchRow

BulkKind = Literal["CF_PIVA_PARTICELLE", "COMUNE_FOGLIO_PARTICELLA_INTESTATARI"]
TAX: BulkKind = "CF_PIVA_PARTICELLE"
PARTICELLA: BulkKind = "COMUNE_FOGLIO_PARTICELLA_INTESTATARI"
FIELDS = ("comune", "sezione", "foglio", "particella", "sub", "codice_fiscale", "partita_iva")
VALUES = (None, "", " ", "X")


def _reference_infer_bulk_kind(payload: CatAnagraficaBulkSearchRequest) -> BulkKind:
    """Verbatim copy of the pre-R536 implementation, used as the differential oracle."""
    if payload.kind in ("CF_PIVA_PARTICELLE", "COMUNE_FOGLIO_PARTICELLA_INTESTATARI"):
        return payload.kind
    has_particella_keys = any(
        (r.comune or r.foglio or r.particella or r.sub or r.sezione) for r in payload.rows
    )
    has_tax_keys = any((r.codice_fiscale or r.partita_iva) for r in payload.rows)
    if has_tax_keys and not has_particella_keys:
        return "CF_PIVA_PARTICELLE"
    return "COMUNE_FOGLIO_PARTICELLA_INTESTATARI"


def _row(index: int, values: tuple[str | None, ...]) -> CatAnagraficaBulkSearchRow:
    return CatAnagraficaBulkSearchRow(row_index=index, **dict(zip(FIELDS, values, strict=True)))


def _single_row_payloads() -> list[CatAnagraficaBulkSearchRequest]:
    return [
        CatAnagraficaBulkSearchRequest(rows=[_row(1, values)])
        for values in itertools.product(VALUES, repeat=len(FIELDS))
    ]


@pytest.mark.parametrize(
    ("updates", "expected"),
    [
        ({}, PARTICELLA),
        ({"codice_fiscale": "CF"}, TAX),
        ({"partita_iva": "01234567890"}, TAX),
        ({"codice_fiscale": ""}, PARTICELLA),
        ({"codice_fiscale": " "}, TAX),
        ({"codice_fiscale": "CF", "comune": "Uras"}, PARTICELLA),
        ({"codice_fiscale": "CF", "sezione": "A"}, PARTICELLA),
        ({"codice_fiscale": "CF", "foglio": "1"}, PARTICELLA),
        ({"codice_fiscale": "CF", "particella": "2"}, PARTICELLA),
        ({"codice_fiscale": "CF", "sub": "3"}, PARTICELLA),
        ({"codice_fiscale": "CF", "comune": ""}, TAX),
        ({"sub": "3"}, PARTICELLA),
    ],
)
def test_infer_bulk_kind_single_row_characterization(
    updates: dict[str, str], expected: BulkKind
) -> None:
    payload = CatAnagraficaBulkSearchRequest(rows=[_row(1, (None,) * len(FIELDS))])
    payload.rows[0] = payload.rows[0].model_copy(update=updates)
    assert normalization._infer_bulk_kind(payload) == expected


@pytest.mark.parametrize("explicit", [TAX, PARTICELLA])
@pytest.mark.parametrize(
    "updates",
    [{}, {"codice_fiscale": "CF"}, {"comune": "Uras"}, {"codice_fiscale": "CF", "comune": "Uras"}],
)
def test_infer_bulk_kind_explicit_kind_has_priority(
    explicit: BulkKind, updates: dict[str, str]
) -> None:
    row = _row(1, (None,) * len(FIELDS)).model_copy(update=updates)
    assert (
        normalization._infer_bulk_kind(CatAnagraficaBulkSearchRequest(kind=explicit, rows=[row]))
        == explicit
    )


def test_infer_bulk_kind_mixed_rows_any_particella_key_wins() -> None:
    tax_row = _row(1, (None,) * 5 + ("CF", None))
    particella_row = _row(2, ("Uras",) + (None,) * 6)
    empty_row = _row(3, (None,) * len(FIELDS))
    rows_to_kind = [
        ([], PARTICELLA),
        ([empty_row], PARTICELLA),
        ([tax_row], TAX),
        ([tax_row, empty_row], TAX),
        ([empty_row, tax_row], TAX),
        ([tax_row, particella_row], PARTICELLA),
        ([particella_row, tax_row], PARTICELLA),
        ([particella_row], PARTICELLA),
    ]
    for rows, expected in rows_to_kind:
        assert normalization._infer_bulk_kind(CatAnagraficaBulkSearchRequest(rows=rows)) == expected


def test_infer_bulk_kind_matches_reference_on_every_single_row_combination() -> None:
    payloads = _single_row_payloads()
    assert len(payloads) == len(VALUES) ** len(FIELDS)
    for payload in payloads:
        for kind in (None, TAX, PARTICELLA):
            candidate = payload.model_copy(update={"kind": kind})
            assert normalization._infer_bulk_kind(candidate) == _reference_infer_bulk_kind(
                candidate
            ), candidate


def test_infer_bulk_kind_matches_reference_on_two_row_combinations() -> None:
    samples = [
        (None,) * len(FIELDS),
        ("",) * len(FIELDS),
        (None,) * 5 + ("CF", None),
        (None,) * 6 + ("PIVA",),
        ("Uras",) + (None,) * 6,
        (None, None, None, None, "1", None, None),
        ("Uras", None, "1", "2", None, "CF", None),
    ]
    for first, second in itertools.product(samples, repeat=2):
        payload = CatAnagraficaBulkSearchRequest(rows=[_row(1, first), _row(2, second)])
        assert normalization._infer_bulk_kind(payload) == _reference_infer_bulk_kind(payload)


def test_infer_bulk_kind_unvalidated_kind_falls_back_like_reference() -> None:
    row = _row(1, (None,) * 5 + ("CF", None))
    for raw_kind in ("", "OTHER"):
        payload = CatAnagraficaBulkSearchRequest.model_construct(kind=raw_kind, rows=[row])
        assert normalization._infer_bulk_kind(payload) == _reference_infer_bulk_kind(payload) == TAX
