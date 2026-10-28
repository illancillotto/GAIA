"""Characterization of the Capacitas live owner -> popup titolare mapping (R884).

The only production caller iterates ``CatAnagraficaMatch.intestatari``, typed as
``list[CatIntestatarioResponse]``, so every case here uses that real schema.
"""

from __future__ import annotations

import uuid
from typing import Any

import pytest

from app.modules.catasto.services import gis_service
from app.schemas.catasto_phase1 import CatIntestatarioResponse

POPUP_KEYS = [
    "subject_id",
    "subject_display_name",
    "cco",
    "codice_fiscale",
    "partita_iva",
    "denominazione",
    "titoli",
    "source",
]


def _owner(**overrides: Any) -> CatIntestatarioResponse:
    fields: dict[str, Any] = {
        "id": uuid.uuid4(),
        "codice_fiscale": "",
        "denominazione": None,
        "tipo": None,
        "cognome": None,
        "nome": None,
        "data_nascita": None,
        "luogo_nascita": None,
        "ragione_sociale": None,
        "source": None,
        "last_verified_at": None,
        "deceduto": None,
    }
    fields.update(overrides)
    return CatIntestatarioResponse(**fields)


def _popup(name: str, cf: str | None, piva: str | None, source: str) -> dict[str, Any]:
    return {
        "subject_id": None,
        "subject_display_name": name,
        "cco": None,
        "codice_fiscale": cf,
        "partita_iva": piva,
        "denominazione": name,
        "titoli": None,
        "source": source,
    }


CASES = [
    (
        "company_vat_defaults_source",
        {"codice_fiscale": " 01234567890 ", "ragione_sociale": "Laore Sardegna"},
        _popup("Laore Sardegna", "01234567890", "01234567890", "capacitas"),
    ),
    (
        "person_name_and_trimmed_source",
        {
            "codice_fiscale": "RSSMRA80A01H501U",
            "cognome": " Rossi",
            "nome": " Mario ",
            "source": " anagrafica ",
        },
        _popup("Rossi Mario", "RSSMRA80A01H501U", None, "anagrafica"),
    ),
    (
        "denominazione_wins_over_ragione_sociale_and_names",
        {"denominazione": " Ditta ", "ragione_sociale": "X", "cognome": "Y", "source": "live"},
        _popup("Ditta", None, None, "live"),
    ),
    (
        "ragione_sociale_wins_over_names",
        {"denominazione": "  ", "ragione_sociale": "Coop", "nome": "Z"},
        _popup("Coop", None, None, "capacitas"),
    ),
    (
        "surname_only_without_cf",
        {"cognome": "Verdi", "nome": "   "},
        _popup("Verdi", None, None, "capacitas"),
    ),
    (
        "name_only_without_cf",
        {"nome": "Anna"},
        _popup("Anna", None, None, "capacitas"),
    ),
    (
        "cf_without_any_name_keeps_none_not_empty",
        {"codice_fiscale": "VRDLGU70B02F205X", "source": "  "},
        _popup(None, "VRDLGU70B02F205X", None, "capacitas"),
    ),
    (
        "eleven_chars_not_all_digits_is_not_vat",
        {"codice_fiscale": "0123456789A"},
        _popup(None, "0123456789A", None, "capacitas"),
    ),
    (
        "ten_digits_is_not_vat",
        {"codice_fiscale": "0123456789"},
        _popup(None, "0123456789", None, "capacitas"),
    ),
]


@pytest.mark.parametrize(
    ("overrides", "expected"), [c[1:] for c in CASES], ids=[c[0] for c in CASES]
)
def test_popup_titolare_from_cat_intestatario_response(
    overrides: dict[str, Any], expected: dict[str, Any]
) -> None:
    result = gis_service._popup_titolare_from_anagrafica_owner(_owner(**overrides))

    assert result is not None
    dumped = result.model_dump()
    assert list(dumped) == POPUP_KEYS
    assert dumped == expected


@pytest.mark.parametrize(
    "overrides",
    [
        {},
        {
            "codice_fiscale": "   ",
            "denominazione": " ",
            "ragione_sociale": "",
            "cognome": " ",
            "nome": None,
        },
        {"source": "capacitas", "tipo": "PF"},
    ],
    ids=["all_empty", "all_blank", "only_non_identity_fields"],
)
def test_popup_titolare_without_identity_is_none(overrides: dict[str, Any]) -> None:
    assert gis_service._popup_titolare_from_anagrafica_owner(_owner(**overrides)) is None


def test_cat_intestatario_response_cannot_carry_subject_id() -> None:
    owner = _owner(codice_fiscale="RSSMRA80A01H501U", subject_id=uuid.uuid4())

    assert "subject_id" not in CatIntestatarioResponse.model_fields
    assert not hasattr(owner, "subject_id")
    with pytest.raises(ValueError, match="subject_id"):
        owner.subject_id = uuid.uuid4()  # type: ignore[attr-defined]
    result = gis_service._popup_titolare_from_anagrafica_owner(owner)
    assert result is not None and result.subject_id is None
