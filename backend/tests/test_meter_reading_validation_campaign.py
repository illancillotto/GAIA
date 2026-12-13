from __future__ import annotations

from dataclasses import asdict
from decimal import Decimal
from uuid import UUID

import pytest

from app.modules.catasto.services import meter_reading_validation as mrv
from app.modules.catasto.services.meter_reading_linker import (
    MeterReadingLinkResult,
    MeterReadingSubjectCandidate,
)

DB = object()
SUBJECT_A = UUID("00000000-0000-0000-0000-00000000000a")
VALID_PIVA = "01234567897"
INVALID_PIVA = "12345678901"
OTHER_PIVA = "09876543210"


class FakeLinker:
    def __init__(
        self,
        *,
        single: MeterReadingLinkResult | None = None,
        candidates: list[MeterReadingSubjectCandidate] | None = None,
    ) -> None:
        self.single = single or MeterReadingLinkResult(
            subject_id=SUBJECT_A, subject_display_name="Rossi Mario", match_count=1
        )
        self.candidates = candidates or []
        self.calls: list[tuple[str, object]] = []

    def link_one(self, db: object, codice_fiscale: str | None) -> MeterReadingLinkResult:
        assert db is DB
        self.calls.append(("single", codice_fiscale))
        if codice_fiscale is None:
            return MeterReadingLinkResult(subject_id=None, subject_display_name=None, match_count=0)
        return self.single

    def link_many(self, db: object, tax_codes: list[str]) -> list[MeterReadingSubjectCandidate]:
        assert db is DB
        self.calls.append(("many", list(tax_codes)))
        return self.candidates


@pytest.fixture
def install_linker(monkeypatch: pytest.MonkeyPatch):
    def _install(linker: FakeLinker) -> FakeLinker:
        monkeypatch.setattr(mrv, "link_subject_by_tax_code", linker.link_one)
        monkeypatch.setattr(mrv, "link_subjects_by_tax_codes", linker.link_many)
        return linker

    return _install


def _row(**overrides: object) -> dict[str, object]:
    row: dict[str, object] = {
        "record_type": "CONT_TESSER",
        "punto_consegna": "PC-1",
        "codice_fiscale": VALID_PIVA,
    }
    row.update(overrides)
    return row


def _validate(row: dict[str, object], **kwargs: object):
    params: dict[str, object] = {"anno": 2025, "distretto_id": "d1", "duplicate_key_seen": False}
    params.update(kwargs)
    status, messages, resolved = mrv.validate_meter_reading_row(DB, row_data=row, **params)
    return status, [asdict(item) for item in messages], resolved


def _msg(level: str, code: str, message: str, field: str | None) -> dict[str, object]:
    return {"level": level, "code": code, "message": message, "field": field}


SHARED_MSG = _msg(
    "warning",
    "CONTATORE_CONDIVISO",
    "Rilevati più codici fiscali o partite IVA sulla stessa riga; "
    "il contatore viene mantenuto ma la lettura non viene assegnata automaticamente a un singolo soggetto.",
    "codice_fiscale",
)


def test_valid_single_tax_code_links_subject(install_linker) -> None:
    linker = install_linker(FakeLinker())
    status, messages, resolved = _validate(_row(codice_fiscale=f" {VALID_PIVA} "))

    assert status == "valid"
    assert messages == []
    assert linker.calls == [("single", VALID_PIVA)]
    assert resolved == {
        "record_kind": "meter_reading",
        "normalized_record_type": "CONT_TESSER",
        "operational_state": "active",
        "codice_fiscale_normalizzato": VALID_PIVA,
        "subject_id": SUBJECT_A,
        "subject_display_name": "Rossi Mario",
        "tax_code_candidates": [VALID_PIVA],
        "shared_meter_subject_ids": [],
        "shared_meter_subject_labels": [],
    }


def test_missing_header_fields_and_duplicate_are_errors(install_linker) -> None:
    install_linker(FakeLinker())
    status, messages, _ = _validate(
        _row(punto_consegna="   "),
        anno=None,
        distretto_id=None,
        duplicate_key_seen=True,
    )

    assert status == "error"
    assert messages == [
        _msg("error", "PUNTO_CONSEGNA_MANCANTE", "Punto consegna mancante.", "punto_consegna"),
        _msg("error", "ANNO_MANCANTE", "Anno mancante.", "anno"),
        _msg("error", "DISTRETTO_MANCANTE", "Distretto mancante o non deducibile.", "distretto_id"),
        _msg(
            "error", "DUPLICATO_FILE", "Duplicato nel file sulla chiave tecnica.", "punto_consegna"
        ),
    ]


def test_missing_distretto_allowed_is_info_and_none_punto_is_error(install_linker) -> None:
    install_linker(FakeLinker())
    status, messages, _ = _validate(
        _row(punto_consegna=None), distretto_id="", allow_missing_distretto=True
    )

    assert status == "error"
    assert messages == [
        _msg("error", "PUNTO_CONSEGNA_MANCANTE", "Punto consegna mancante.", "punto_consegna"),
        _msg(
            "info",
            "DISTRETTO_GENERICO",
            "File progetto gestito senza assegnazione a un distretto specifico.",
            "distretto_id",
        ),
    ]


def test_allow_missing_distretto_ignored_when_distretto_present(install_linker) -> None:
    install_linker(FakeLinker())
    status, messages, _ = _validate(_row(), allow_missing_distretto=True)
    assert (status, messages) == ("valid", [])


def test_shared_meter_with_many_candidates_truncates_labels(install_linker) -> None:
    candidates = [
        MeterReadingSubjectCandidate(
            subject_id=UUID(int=index + 1),
            subject_display_name=f"Soggetto {index}",
            matched_tax_code=VALID_PIVA,
        )
        for index in range(4)
    ]
    linker = install_linker(FakeLinker(candidates=candidates))
    status, messages, resolved = _validate(
        _row(codice_fiscale=f"{VALID_PIVA} / {OTHER_PIVA}"), duplicate_key_seen=True
    )

    assert status == "error"
    assert messages == [
        _msg(
            "error", "DUPLICATO_FILE", "Duplicato nel file sulla chiave tecnica.", "punto_consegna"
        ),
        SHARED_MSG,
    ]
    assert linker.calls == [("many", [VALID_PIVA, OTHER_PIVA]), ("single", None)]
    assert resolved["codice_fiscale_normalizzato"] is None
    assert resolved["subject_id"] is None
    assert resolved["subject_display_name"] == "Soggetto 0, Soggetto 1, Soggetto 2..."
    assert resolved["tax_code_candidates"] == [VALID_PIVA, OTHER_PIVA]
    assert resolved["shared_meter_subject_ids"] == [str(UUID(int=index + 1)) for index in range(4)]
    assert resolved["shared_meter_subject_labels"] == [f"Soggetto {index}" for index in range(4)]


def test_shared_meter_with_few_candidates_has_no_ellipsis(install_linker) -> None:
    candidates = [
        MeterReadingSubjectCandidate(
            subject_id=SUBJECT_A, subject_display_name="Unico", matched_tax_code=VALID_PIVA
        )
    ]
    install_linker(FakeLinker(candidates=candidates))
    _, _, resolved = _validate(_row(codice_fiscale=f"{VALID_PIVA};{OTHER_PIVA}"))
    assert resolved["subject_display_name"] == "Unico"


def test_shared_meter_without_candidates(install_linker) -> None:
    linker = install_linker(FakeLinker())
    status, messages, resolved = _validate(_row(codice_fiscale=f"{VALID_PIVA} {OTHER_PIVA}"))

    assert status == "warning"
    assert messages == [
        SHARED_MSG,
        _msg(
            "warning",
            "UTENZE_NON_TROVATE",
            "Nessuno dei codici fiscali o partita IVA rilevati risulta associato a un soggetto noto.",
            "codice_fiscale",
        ),
    ]
    assert linker.calls == [("many", [VALID_PIVA, OTHER_PIVA]), ("single", None)]
    assert resolved["subject_display_name"] is None
    assert resolved["shared_meter_subject_ids"] == []
    assert resolved["shared_meter_subject_labels"] == []


def test_missing_tax_code_on_tessera_is_warning(install_linker) -> None:
    linker = install_linker(FakeLinker())
    status, messages, resolved = _validate(_row(record_type="cont tes", codice_fiscale=None))

    assert status == "warning"
    assert messages == [
        _msg(
            "warning",
            "CF_MANCANTE_CONT_TESSER",
            "Contatore tessera senza codice fiscale utenza.",
            "codice_fiscale",
        ),
    ]
    assert linker.calls == [("single", None)]
    assert resolved["normalized_record_type"] == "CONT_TESSER"
    assert resolved["codice_fiscale_normalizzato"] is None
    assert resolved["subject_id"] is None
    assert resolved["subject_display_name"] is None


def test_missing_tax_code_on_inactive_non_tessera_is_info(install_linker) -> None:
    linker = install_linker(FakeLinker())
    status, messages, resolved = _validate(
        _row(record_type="CONT_NO_TES", codice_fiscale="", note="Contatore INUTILIZZATO")
    )

    assert status == "valid"
    assert messages == [
        _msg(
            "info",
            "CF_MANCANTE_CONT_NO_TES",
            "Contatore non tessera senza codice fiscale utenza.",
            "codice_fiscale",
        ),
        _msg(
            "info",
            "CONTATORE_INUTILIZZATO",
            "Contatore marcato come inutilizzato nelle note operative.",
            "note",
        ),
    ]
    assert linker.calls == [("single", None)]
    assert resolved["operational_state"] == "inactive"
    assert resolved["record_kind"] == "meter_reading"


def test_missing_tax_code_on_inactive_tessera_is_info(install_linker) -> None:
    install_linker(FakeLinker())
    _, messages, _ = _validate(_row(codice_fiscale=None, note="inutilizzato"))
    assert messages[0] == _msg(
        "info",
        "CF_MANCANTE_CONT_TESSER",
        "Contatore tessera senza codice fiscale utenza.",
        "codice_fiscale",
    )


def test_missing_tax_code_on_active_non_tessera_is_warning(install_linker) -> None:
    install_linker(FakeLinker())
    status, messages, _ = _validate(_row(record_type="CONT_NO_TES", codice_fiscale="NaN"))
    assert status == "warning"
    assert messages == [
        _msg(
            "warning",
            "CF_MANCANTE_CONT_NO_TES",
            "Contatore non tessera senza codice fiscale utenza.",
            "codice_fiscale",
        ),
    ]


def test_missing_tax_code_without_record_type_uses_non_tessera_code(install_linker) -> None:
    install_linker(FakeLinker())
    _, messages, resolved = _validate(_row(record_type=None, codice_fiscale=None))
    assert resolved["record_kind"] == "meter_reading"
    assert resolved["normalized_record_type"] is None
    assert [item["code"] for item in messages] == ["CF_MANCANTE_CONT_NO_TES"]


def test_anomalous_tax_code_not_found(install_linker) -> None:
    linker = install_linker(
        FakeLinker(
            single=MeterReadingLinkResult(subject_id=None, subject_display_name=None, match_count=0)
        )
    )
    status, messages, resolved = _validate(_row(codice_fiscale=INVALID_PIVA))

    assert status == "warning"
    assert messages == [
        _msg("warning", "CF_ANOMALO", "Codice fiscale anomalo.", "codice_fiscale"),
        _msg(
            "warning",
            "UTENZA_NON_TROVATA",
            "Soggetto non trovato per codice fiscale.",
            "codice_fiscale",
        ),
    ]
    assert linker.calls == [("single", INVALID_PIVA)]
    assert resolved["codice_fiscale_normalizzato"] == INVALID_PIVA


def test_valid_tax_code_with_multiple_subjects_after_inactive_message(install_linker) -> None:
    linker = install_linker(
        FakeLinker(
            single=MeterReadingLinkResult(subject_id=None, subject_display_name=None, match_count=2)
        )
    )
    status, messages, resolved = _validate(_row(note="inutilizzato"))

    assert status == "warning"
    assert messages == [
        _msg(
            "info",
            "CONTATORE_INUTILIZZATO",
            "Contatore marcato come inutilizzato nelle note operative.",
            "note",
        ),
        _msg(
            "warning",
            "UTENZE_MULTIPLE",
            "Più soggetti trovati per lo stesso codice fiscale.",
            "codice_fiscale",
        ),
    ]
    assert linker.calls == [("single", VALID_PIVA)]
    assert resolved["subject_id"] is None


def test_operator_activity_keeps_tax_code_but_does_not_link(install_linker) -> None:
    linker = install_linker(FakeLinker())
    status, messages, resolved = _validate(_row(record_type="SOPRALLUOGO"), duplicate_key_seen=True)

    assert status == "valid"
    assert messages == [
        _msg(
            "info",
            "ATTIVITA_OPERATORE",
            "Riga registrata come attività operatore e non come lettura contatore standard.",
            "record_type",
        ),
    ]
    assert linker.calls == [("single", None)]
    assert resolved["record_kind"] == "operator_activity"
    assert resolved["operational_state"] == "activity"
    assert resolved["codice_fiscale_normalizzato"] == VALID_PIVA
    assert resolved["subject_id"] is None


def test_operator_activity_with_shared_tax_codes_skips_candidate_lookup(install_linker) -> None:
    linker = install_linker(FakeLinker())
    _, messages, resolved = _validate(
        _row(record_type="SOPRALLUOGO", codice_fiscale=f"{VALID_PIVA},{OTHER_PIVA}")
    )
    assert [item["code"] for item in messages] == ["ATTIVITA_OPERATORE"]
    assert linker.calls == [("single", None)]
    assert resolved["codice_fiscale_normalizzato"] is None
    assert resolved["shared_meter_subject_ids"] == []


def test_dismissed_point(install_linker) -> None:
    install_linker(FakeLinker())
    status, messages, resolved = _validate(_row(tipologia_idrante="Idrante DISMESSO"))

    assert status == "valid"
    assert messages == [
        _msg(
            "info",
            "ATTIVITA_OPERATORE",
            "Riga registrata come attività operatore e non come lettura contatore standard.",
            "record_type",
        ),
        _msg(
            "info",
            "PUNTO_DISMESSO",
            "Punto di consegna dismesso o fuori servizio.",
            "tipologia_idrante",
        ),
    ]
    assert resolved["record_kind"] == "dismissed_point"
    assert resolved["operational_state"] == "dismissed_point"


def test_reading_and_field_warnings_in_order(install_linker) -> None:
    install_linker(FakeLinker())
    status, messages, _ = _validate(
        _row(
            telefono="12-34",
            lettura_iniziale=Decimal("100"),
            lettura_finale=Decimal("90"),
            consumo_mc=Decimal("5"),
            intervento_da_eseguire="Sostituire",
            battery_level="Batteria bassa",
        )
    )

    assert status == "warning"
    assert messages == [
        _msg("warning", "TELEFONO_ANOMALO", "Telefono anomalo.", "telefono"),
        _msg(
            "warning",
            "LETTURA_INVERTITA",
            "Lettura finale minore della iniziale.",
            "lettura_finale",
        ),
        _msg("warning", "CONSUMO_INCOERENTE", "Consumo incoerente con le letture.", "consumo_mc"),
        _msg(
            "warning",
            "INTERVENTO_APERTO",
            "Intervento da eseguire valorizzato.",
            "intervento_da_eseguire",
        ),
        _msg("warning", "BATTERIA_BASSA", "Batteria bassa.", "battery_level"),
    ]


@pytest.mark.parametrize(
    ("iniziale", "finale", "consumo", "expected"),
    [
        (Decimal("10"), Decimal("20"), Decimal("10"), []),
        (Decimal("10"), Decimal("20"), Decimal("11"), []),
        (Decimal("10"), Decimal("20"), Decimal("8.5"), ["CONSUMO_INCOERENTE"]),
        (Decimal("10"), Decimal("20"), None, []),
        (None, Decimal("20"), Decimal("1"), []),
        (Decimal("10"), None, Decimal("1"), []),
        (Decimal("10"), Decimal("10"), Decimal("0"), []),
    ],
)
def test_consumption_coherence(install_linker, iniziale, finale, consumo, expected) -> None:
    install_linker(FakeLinker())
    _, messages, _ = _validate(
        _row(lettura_iniziale=iniziale, lettura_finale=finale, consumo_mc=consumo)
    )
    assert [item["code"] for item in messages] == expected


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        (None, False),
        ("", False),
        ("Bassa", True),
        ("LOW", True),
        ("15%", True),
        ("20", True),
        ("21", False),
        ("ok", False),
    ],
)
def test_is_low_battery(value, expected) -> None:
    assert mrv._is_low_battery(value) is expected


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        (None, False),
        ("", False),
        ("n/d", False),
        ("1234567", True),
        ("1234567890123456", True),
        ("070 123456", False),
    ],
)
def test_phone_is_anomalous(value, expected) -> None:
    assert mrv._phone_is_anomalous(value) is expected


def test_decimal_abs() -> None:
    assert mrv._decimal_abs(None) is None
    assert mrv._decimal_abs(Decimal("-2.5")) == Decimal("2.5")


@pytest.mark.parametrize(
    ("value", "normalized", "kind"),
    [
        (None, None, "meter_reading"),
        ("", None, "meter_reading"),
        ("---", None, "meter_reading"),
        ("cont-tes", "CONT_TESSER", "meter_reading"),
        (" cont no tes ", "CONT_NO_TES", "meter_reading"),
        ("Lettura extra", "LETTURA_EXTRA", "operator_activity"),
    ],
)
def test_record_type_normalization_and_classification(value, normalized, kind) -> None:
    assert mrv.normalize_meter_record_type(value) == normalized
    assert mrv.classify_meter_record_type(value) == kind


@pytest.mark.parametrize(
    ("record_type", "asset", "note", "expected"),
    [
        ("dismesso", None, None, "dismissed_point"),
        ("CONT_TESSER", "Idrante dismesso", None, "dismissed_point"),
        ("CONT_TESSER", None, "punto dismesso", "dismissed_point"),
        ("CONT_TESSER", None, "inutilizzato", "inactive"),
        ("CONT_NO_TES", "", "", "active"),
        ("ALTRO", None, None, "activity"),
        (None, None, None, "activity"),
    ],
)
def test_detect_operational_state(record_type, asset, note, expected) -> None:
    assert (
        mrv.detect_operational_state(record_type=record_type, asset_description=asset, note=note)
        == expected
    )
