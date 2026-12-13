"""Characterization of validate_visure_records with synthetic data only."""

from __future__ import annotations

from dataclasses import asdict
from types import SimpleNamespace

import pytest

import app.services.elaborazioni_batches as batches

TIPO_ERROR = "Tipo visura deve essere 'Sintetica', 'Analitica' o 'Completa'."
ORISTANO = SimpleNamespace(nome="Oristano", codice_sister="G113#ORISTANO")


@pytest.fixture(autouse=True)
def _synthetic_lookups(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(batches, "get_catasto_comuni_lookup", lambda _db: {"oristano": ORISTANO})
    monkeypatch.setattr(batches, "_build_comune_code_lookup", lambda _db: {"G113": ORISTANO})


def _errors(records: list[dict[str, str]]) -> list[dict[str, object]]:
    with pytest.raises(batches.BatchValidationError) as exc_info:
        batches.validate_visure_records(None, records)
    assert exc_info.value.message == "File validation failed"
    assert str(exc_info.value) == "File validation failed"
    return exc_info.value.errors


def test_immobile_errors_keep_text_and_order() -> None:
    record = {
        "comune": "Nowhere",
        "catasto": "bad",
        "foglio": "1a",
        "particella": "x",
        "subalterno": "s",
        "tipo_visura": "bad",
    }
    errors = _errors([record])
    assert errors == [
        {
            "row_index": 1,
            "errors": [
                TIPO_ERROR,
                "Comune non valido o non censito in catasto_comuni.",
                "Catasto deve essere 'Terreni' o 'Terreni e Fabbricati'.",
                "Foglio obbligatorio e numerico.",
                "Particella obbligatoria e numerica.",
                "Subalterno deve essere numerico se valorizzato.",
                TIPO_ERROR,
            ],
            "values": record,
        }
    ]
    assert errors[0]["values"] is record


def test_immobile_empty_foglio_and_particella_errors() -> None:
    record = {
        "comune": "Oristano",
        "catasto": "Terreni",
        "foglio": " ",
        "particella": None,
        "subalterno": "",
    }
    assert _errors([record])[0]["errors"] == [
        "Campi obbligatori mancanti per ricerca immobile: foglio, particella.",
        "Foglio obbligatorio e numerico.",
        "Particella obbligatoria e numerica.",
    ]


def test_immobile_all_missing_columns() -> None:
    assert _errors([{"search_mode": "immobile"}])[0]["errors"] == [
        "Campi obbligatori mancanti per ricerca immobile: catasto, comune, foglio, particella.",
        "Comune non valido o non censito in catasto_comuni.",
        "Catasto deve essere 'Terreni' o 'Terreni e Fabbricati'.",
        "Foglio obbligatorio e numerico.",
        "Particella obbligatoria e numerica.",
    ]


def test_immobile_valid_row_is_normalized() -> None:
    rows = batches.validate_visure_records(
        None,
        [
            {
                "comune": " oristano ",
                "catasto": "terreni e fabbricati",
                "sezione": " A ",
                "foglio": " 12 ",
                "particella": "034",
                "subalterno": " 5 ",
                "tipo_visura": "completa",
            },
            {
                "comune": "g113",
                "catasto": "Terreni",
                "foglio": "\uff11",
                "particella": "2",
                "sezione": "",
            },
        ],
    )
    assert [asdict(row) for row in rows] == [
        asdict(
            batches.ValidatedVisuraRow(
                row_index=1,
                search_mode="immobile",
                comune="Oristano",
                comune_codice="G113#ORISTANO",
                catasto="Terreni e Fabbricati",
                sezione="A",
                foglio="12",
                particella="034",
                subalterno="5",
                tipo_visura="Completa",
                request_type="ATTUALITA",
            )
        ),
        asdict(
            batches.ValidatedVisuraRow(
                row_index=2,
                search_mode="immobile",
                comune="Oristano",
                comune_codice="G113#ORISTANO",
                catasto="Terreni",
                sezione=None,
                foglio="\uff11",
                particella="2",
                subalterno=None,
                tipo_visura="Sintetica",
                request_type="STORICA",
            )
        ),
    ]


@pytest.mark.parametrize("comune", ["UE", " eu "])
def test_immobile_ue_rows_are_skipped(comune: str) -> None:
    [row] = batches.validate_visure_records(
        None, [{"comune": comune, "tipo_visura": "bad", "subalterno": "x"}]
    )
    code = comune.strip().upper()
    assert asdict(row) == asdict(
        batches.ValidatedVisuraRow(
            row_index=1,
            search_mode="immobile",
            comune=code,
            comune_codice=code,
            catasto="Terreni",
            sezione=None,
            foglio="-",
            particella="-",
            subalterno="x",
            tipo_visura="Sintetica",
            status=batches.ElaborazioneRichiestaStatus.SKIPPED.value,
            current_operation=f"Record {code} saltato in import",
            error_message=f"Record saltato: il valore Comune e' {code}.",
        )
    )


def test_subject_rows_are_normalized() -> None:
    rows = batches.validate_visure_records(
        None,
        [
            {"subject_id": " rssmra80a01h501u ", "request_type": "s", "intestazione": " Mario "},
            {
                "search_mode": "soggetto",
                "subject_id": "01234567890",
                "subject_kind": "pf",
                "tipo_visura": "analitica",
            },
            {
                "search_mode": "Soggetto",
                "subject_id": "ABC",
                "subject_kind": "giuridica",
                "intestazione": "",
            },
        ],
    )
    assert [
        (r.search_mode, r.subject_id, r.subject_kind, r.request_type, r.tipo_visura, r.intestazione)
        for r in rows
    ] == [
        ("soggetto", "RSSMRA80A01H501U", "PF", "STORICA", "Sintetica", "Mario"),
        ("soggetto", "01234567890", "PF", "ATTUALITA", "Analitica", None),
        ("soggetto", "ABC", "PNF", "ATTUALITA", "Sintetica", None),
    ]
    assert all(r.comune is None and r.foglio is None and r.catasto is None for r in rows)


def test_subject_errors_keep_text_order_and_row_indexes() -> None:
    records = [
        {"search_mode": "soggetto", "subject_id": "", "tipo_visura": "bad"},
        {"subject_id": "ABC"},
        {"search_mode": "soggetto", "subject_id": " "},
        {"comune": "Oristano", "catasto": "Terreni", "foglio": "1", "particella": "p"},
    ]
    assert _errors(records) == [
        {
            "row_index": 1,
            "errors": [TIPO_ERROR, "subject_id obbligatorio per la ricerca soggetto."],
            "values": records[0],
        },
        {
            "row_index": 3,
            "errors": ["subject_id obbligatorio per la ricerca soggetto."],
            "values": records[2],
        },
        {"row_index": 4, "errors": ["Particella obbligatoria e numerica."], "values": records[3]},
    ]


@pytest.mark.parametrize(
    ("kind", "subject_id"),
    [
        ("", ""),
        ("", "RSSMRA80A01H501U"),
        ("", "01234567890"),
        ("", "123"),
        ("", "A1"),
        ("altro", "!!!"),
        ("pnf", ""),
        ("PG", "x"),
        ("Persona Fisica", "1"),
        (None, "ÀÈ"),
    ],
)
def test_subject_kind_normalization_is_always_pf_or_pnf(kind: str | None, subject_id: str) -> None:
    assert batches._normalize_subject_kind(kind, subject_id) in {"PF", "PNF"}
