from __future__ import annotations

from types import SimpleNamespace
from uuid import UUID

import pytest

from app.modules.catasto.services.meter_reading_linker import (
    MeterReadingLinkResult,
    MeterReadingSubjectCandidate,
    extract_tax_code_candidates,
    link_subject_by_tax_code,
    link_subjects_by_tax_codes,
    normalize_tax_code,
)

CF_A = "RSSMRA80A01H501U"
CF_B = "VRDLGU75B12F205X"
PIVA = "01234567897"


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        (None, []),
        ("", []),
        ("   ", []),
        ("-/;", []),
        (CF_A, [CF_A]),
        (CF_A.lower(), [CF_A]),
        (PIVA, [PIVA]),
        (f"  {CF_A.lower()} / {PIVA} ", [CF_A, PIVA]),
        (f"{PIVA};{CF_A}", [PIVA, CF_A]),
        # token di 11..16 caratteri: anche lunghezze intermedie restano candidati
        ("ABCDEFGHIJ", []),
        ("ABCDEFGHIJK", ["ABCDEFGHIJK"]),
        ("ABCDEFGHIJKLMNOP", ["ABCDEFGHIJKLMNOP"]),
        ("ABCDEFGHIJKLMNOPQ", []),
        # token incollati multipli di 16: spezzati a blocchi di 16 nell'ordine
        (CF_A + CF_B, [CF_A, CF_B]),
        (CF_B + CF_A + CF_B, [CF_B, CF_A]),
        (CF_A + CF_B + "X", []),
        # deduplica preservando la prima occorrenza
        (f"{CF_A} {CF_B} {CF_A.lower()} {CF_B}", [CF_A, CF_B]),
        (f"{CF_A}{CF_A} {CF_A}", [CF_A]),
        # separatori unicode e caratteri non ASCII spezzano i token
        (f"{CF_A}\u00a0{PIVA}", [CF_A, PIVA]),
        (f"{CF_A}\u00e8{PIVA}", [CF_A, PIVA]),
        ("\u0663" * 11, []),
        # upper() unicode che produce ASCII (es. sharp s -> SS) partecipa al token
        ("strasse\u00dfabcd", ["STRASSESSABCD"]),
    ],
)
def test_extract_tax_code_candidates(value: str | None, expected: list[str]) -> None:
    assert extract_tax_code_candidates(value) == expected


@pytest.mark.parametrize(
    ("value", "expected"), [(None, None), ("", None), (" - ", None), (" ab-1 ", "AB1")]
)
def test_normalize_tax_code(value: str | None, expected: str | None) -> None:
    assert normalize_tax_code(value) == expected


class _Rows:
    def __init__(self, rows: list[object]) -> None:
        self._rows = rows

    def scalars(self) -> _Rows:
        return self

    def all(self) -> list[object]:
        return self._rows


class _QueueDb:
    """Restituisce in ordine le righe delle query persona/azienda."""

    def __init__(self, *batches: list[object]) -> None:
        self._batches = list(batches)

    def execute(self, _statement: object) -> _Rows:
        return _Rows(self._batches.pop(0))


SUBJECT_P = UUID("00000000-0000-0000-0000-0000000000a1")
SUBJECT_C = UUID("00000000-0000-0000-0000-0000000000c1")


def _person(subject_id: UUID = SUBJECT_P) -> SimpleNamespace:
    return SimpleNamespace(
        subject_id=subject_id, cognome="Rossi", nome="Mario", codice_fiscale=CF_A
    )


def _company(subject_id: UUID = SUBJECT_C) -> SimpleNamespace:
    return SimpleNamespace(subject_id=subject_id, ragione_sociale="Acme Srl", partita_iva=PIVA)


def test_link_subject_by_tax_code_without_code_skips_queries() -> None:
    result = link_subject_by_tax_code(_QueueDb(), " - ")  # type: ignore[arg-type]

    assert result == MeterReadingLinkResult(
        subject_id=None, subject_display_name=None, match_count=0
    )


def test_link_subject_by_tax_code_single_match() -> None:
    db = _QueueDb([_person()], [])

    result = link_subject_by_tax_code(db, CF_A.lower())  # type: ignore[arg-type]

    assert result == MeterReadingLinkResult(
        subject_id=SUBJECT_P, subject_display_name="Rossi Mario", match_count=1
    )


def test_link_subject_by_tax_code_ambiguous_returns_match_count() -> None:
    db = _QueueDb([_person()], [_company()])

    result = link_subject_by_tax_code(db, CF_A)  # type: ignore[arg-type]

    assert result == MeterReadingLinkResult(
        subject_id=None, subject_display_name=None, match_count=2
    )


def test_link_subjects_by_tax_codes_skips_empty_and_seen_subjects() -> None:
    db = _QueueDb([_person()], [_company()], [_person()], [_company(), _company(SUBJECT_P)])

    result = link_subjects_by_tax_codes(db, ["--", CF_A, PIVA])  # type: ignore[arg-type]

    assert result == [
        MeterReadingSubjectCandidate(
            subject_id=SUBJECT_P, subject_display_name="Rossi Mario", matched_tax_code=CF_A
        ),
        MeterReadingSubjectCandidate(
            subject_id=SUBJECT_C, subject_display_name="Acme Srl", matched_tax_code=CF_A
        ),
    ]
