from types import SimpleNamespace
from uuid import uuid4

import pytest

from app.models.catasto_phase1 import CatDistretto
from app.modules.catasto.services import meter_reading_import_service as service
from app.modules.catasto.services.meter_reading_import_service import resolve_distretto


class _Result:
    def __init__(self, items: list[SimpleNamespace]) -> None:
        self._items = items

    def scalars(self) -> "_Result":
        return self

    def all(self) -> list[SimpleNamespace]:
        return self._items


class _RecordingSession:
    def __init__(self, items: list[SimpleNamespace]) -> None:
        self.items = items
        self.calls: list[tuple[str, object]] = []

    def get(self, model: type, ident: object) -> SimpleNamespace:
        self.calls.append(("get", (model, ident)))
        return SimpleNamespace(id=ident)

    def execute(self, statement: object) -> _Result:
        self.calls.append(("execute", str(statement)))
        return _Result(self.items)


def _district(num: str | None, name: str | None) -> SimpleNamespace:
    return SimpleNamespace(num_distretto=num, nome_distretto=name)


def _assert_single_catalog_query(db: _RecordingSession) -> None:
    assert len(db.calls) == 1
    kind, statement = db.calls[0]
    assert kind == "execute"
    assert isinstance(statement, str)
    assert statement.startswith("SELECT cat_distretti.id")
    assert statement.endswith("ORDER BY cat_distretti.num_distretto")


def test_resolve_distretto_by_id_uses_primary_key_lookup_only() -> None:
    db = _RecordingSession([_district("1", "Sinis")])
    wanted = uuid4()

    result = resolve_distretto(db, distretto_id=wanted, distretto_code="1", filename="Sinis.xlsx")

    assert result.id == wanted
    assert db.calls == [("get", (CatDistretto, wanted))]


def test_resolve_distretto_code_ignores_zero_padding_and_prefix() -> None:
    eight = _district("8", "Pauli Bingias")
    padded = _district("08", "Pauli Bingias bis")
    db = _RecordingSession([padded, eight])

    assert resolve_distretto(db, distretto_code=" d08 ", filename="D29-1 Sinis.xlsx") is padded
    _assert_single_catalog_query(db)


def test_resolve_distretto_code_wins_over_filename_candidates() -> None:
    terralba = _district("291", "Uras")
    sinis = _district("1", "Sinis")
    db = _RecordingSession([sinis, terralba])

    assert resolve_distretto(db, distretto_code="291", filename="D1-1 Sinis.xlsx") is terralba


def test_resolve_distretto_unmatched_code_falls_back_to_composite_filename() -> None:
    zone_a = _district("29a", "Terralba A")
    zone_1 = _district("291", "Terralba 1")
    db = _RecordingSession([zone_a, zone_1])

    assert resolve_distretto(db, distretto_code="99", filename="D29-1 Uras.xlsx") is zone_1
    _assert_single_catalog_query(db)


def test_resolve_distretto_composite_tries_letter_variant_after_digits() -> None:
    zone_a = _district("29a", "Terralba A")
    db = _RecordingSession([zone_a])

    assert resolve_distretto(db, filename="D29-1 Uras.xlsx") is zone_a


def test_resolve_distretto_composite_with_letter_suffix_and_blank_code() -> None:
    zone_b = _district("29B", "Terralba B")
    db = _RecordingSession([zone_b])

    assert resolve_distretto(db, distretto_code=" D ", filename="29_b.xlsx") is zone_b


def test_resolve_distretto_composite_without_match_uses_name_substring() -> None:
    sinis = _district("1", "Sinis")
    db = _RecordingSession([_district("2", None), sinis])

    assert resolve_distretto(db, filename="Letture 29-27 Sinis.xlsx") is sinis
    _assert_single_catalog_query(db)


def test_resolve_distretto_name_tokens_skip_generic_words() -> None:
    generic = _district("40", "Distretto Irriguo")
    blank = _district("41", "")
    pauli = _district("8", "Distretto Irriguo Pauli Bingias")
    db = _RecordingSession([generic, blank, pauli])

    assert resolve_distretto(db, filename="Bingias e Pauli 2025.xlsx") is pauli


def test_resolve_distretto_returns_none_without_any_match() -> None:
    db = _RecordingSession([_district("1", "Sinis"), _district("3", None)])

    assert resolve_distretto(db, distretto_code="7", filename="Arborea 2025.xlsx") is None
    _assert_single_catalog_query(db)


def test_resolve_distretto_returns_none_without_code_or_filename() -> None:
    db = _RecordingSession([_district("1", "Sinis")])

    assert resolve_distretto(db) is None
    _assert_single_catalog_query(db)


class _QueuedResult:
    def __init__(self, value: object) -> None:
        self._value = value

    def scalar_one_or_none(self) -> object:
        return self._value

    def scalar_one(self) -> object:
        return self._value

    def scalars(self) -> "_QueuedResult":
        return self

    def all(self) -> object:
        return self._value


class _QueuedSession:
    def __init__(self, *results: object) -> None:
        self.results = list(results)
        self.executed = 0
        self.added: list[object] = []

    def execute(self, statement: object) -> _QueuedResult:
        self.executed += 1
        return _QueuedResult(self.results.pop(0))

    def add(self, value: object) -> None:
        self.added.append(value)

    def flush(self) -> None:
        return None

    def commit(self) -> None:
        return None

    def refresh(self, value: object) -> None:
        return None


def _item(
    row_number: int, status: str = "ok", **payload: object
) -> service.PreparedMeterReadingItem:
    return service.PreparedMeterReadingItem(
        row_number=row_number,
        payload={"punto_consegna": "PC1", **payload},
        validation_status=status,
        validation_messages=[],
        subject_display_name=None,
    )


def _prepared(
    anno: int | None, distretto: object, items: list, *, generic: bool = False
) -> service.PreparedMeterReadingsImport:
    return service.PreparedMeterReadingsImport(
        filename="letture.xlsx",
        anno=anno,
        distretto=distretto,
        is_generic_project=generic,
        items=items,
    )


def test_normalize_meter_serial_drops_integral_float_decimals() -> None:
    assert service._normalize_meter_serial(12345.0) == "12345"


def test_find_existing_meter_reading_backfills_single_legacy_row_without_serial() -> None:
    legacy = SimpleNamespace(matricola=None)
    db = _QueuedSession(None, [legacy])

    found = service._find_existing_meter_reading(
        db, anno=2025, distretto_id=None, punto_consegna="PC1", matricola="ab1"
    )

    assert found is legacy
    assert db.executed == 2


def test_desired_anomaly_type_maps_tessera_and_ignores_other_types() -> None:
    base = {"record_kind": "meter_reading", "operational_state": "active"}
    tessera = _item(1, normalized_record_type="CONT_TESSER", **base)
    assert service._desired_anomaly_type(tessera) == "MR-01-cont_tesser_cf_mancante"
    assert service._desired_anomaly_type(_item(2, normalized_record_type="ALTRO", **base)) is None


def test_sync_meter_reading_anomalies_skips_without_year() -> None:
    db = _QueuedSession()

    service._sync_meter_reading_anomalies(
        db, prepared=_prepared(None, None, []), import_record=SimpleNamespace(id=1)
    )

    assert db.executed == 0


def test_sync_meter_reading_anomalies_closes_stale_open_anomalies() -> None:
    stale = SimpleNamespace(
        tipo="MR-01-cont_tesser_cf_mancante",
        dati_json={"distretto_id": None, "punto_consegna": "pc1", "row_number": 3},
        status="aperta",
        note_operatore=None,
    )
    db = _QueuedSession([stale])

    service._sync_meter_reading_anomalies(
        db, prepared=_prepared(2025, None, []), import_record=SimpleNamespace(id=1)
    )

    assert stale.status == "chiusa"
    assert stale.note_operatore == "Chiusura automatica dopo reimport letture contatori."
    assert db.added == [stale]


def test_import_meter_readings_rejects_missing_year(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        service, "prepare_meter_readings_import", lambda db, **kwargs: _prepared(None, None, [])
    )

    with pytest.raises(ValueError, match=r"Anno non risolto\."):
        service.import_meter_readings(
            _QueuedSession(), file_bytes=b"x", filename="f.xlsx", uploaded_by=None
        )


def test_import_meter_readings_rejects_unresolved_distretto(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(
        service, "prepare_meter_readings_import", lambda db, **kwargs: _prepared(2025, None, [])
    )

    with pytest.raises(ValueError, match=r"Distretto non risolto\."):
        service.import_meter_readings(
            _QueuedSession(), file_bytes=b"x", filename="f.xlsx", uploaded_by=None
        )


def test_import_meter_readings_import_mode_skips_errors_and_reapplies_manual_corrections(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    distretto = SimpleNamespace(id=uuid4(), num_distretto="8", nome_distretto="Pauli Bingias")
    prepared = _prepared(2025, distretto, [_item(1, "error"), _item(2, matricola="M1")])
    existing = SimpleNamespace(manual_corrections={"lettura_finale": 10})
    calls: list[str] = []
    monkeypatch.setattr(service, "prepare_meter_readings_import", lambda db, **kwargs: prepared)
    monkeypatch.setattr(service, "_find_existing_meter_reading", lambda db, **kwargs: existing)
    monkeypatch.setattr(service, "resolve_delivery_point_id", lambda db, **kwargs: None)
    monkeypatch.setattr(service, "build_import_payload_snapshot", lambda payload: {})
    monkeypatch.setattr(
        service, "apply_manual_corrections", lambda target, corrections: calls.append("apply")
    )
    monkeypatch.setattr(
        service, "revalidate_meter_reading", lambda db, target: calls.append("revalidate")
    )
    monkeypatch.setattr(
        service, "_sync_meter_reading_anomalies", lambda db, **kwargs: calls.append("sync")
    )
    db = _QueuedSession(0)

    record, result = service.import_meter_readings(
        db, file_bytes=b"x", filename="f.xlsx", uploaded_by=None, mode="import"
    )

    assert result is prepared
    assert record.righe_scartate == 1
    assert existing.row_number == 2
    assert calls == ["apply", "revalidate", "sync"]
    assert db.added == [record]
