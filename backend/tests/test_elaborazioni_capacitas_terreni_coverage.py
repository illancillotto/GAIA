"""Characterization of elaborazioni_capacitas_terreni (synthetic SQLite + fake client only).

No network and no Capacitas credential is ever used: every Capacitas call goes
through ``FakeClient``, and every database is an in-memory SQLite instance.
"""

from __future__ import annotations

import asyncio
import uuid
from collections.abc import Callable, Generator
from datetime import UTC, date, datetime, timedelta, timezone
from decimal import Decimal

import pytest
from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.models.capacitas import CapacitasTerreniSyncJob
from app.models.catasto_phase1 import (
    CatCapacitasCertificato,
    CatCapacitasIntestatario,
    CatComune,
    CatConsorzioOccupancy,
    CatConsorzioUnit,
    CatConsorzioUnitSegment,
    CatParticella,
    CatUtenzaIntestatario,
    CatUtenzaIrrigua,
)
from app.modules.elaborazioni.capacitas.apps.involture.client import CapacitasSessionExpiredError
from app.modules.elaborazioni.capacitas.models import (
    CapacitasAnagraficaDetail,
    CapacitasIntestatario,
    CapacitasLookupOption,
    CapacitasStoricoAnagraficaRow,
    CapacitasTerreniBatchItem,
    CapacitasTerreniBatchItemResult,
    CapacitasTerreniBatchRequest,
    CapacitasTerreniSearchRequest,
    CapacitasTerreniSearchResult,
    CapacitasTerrenoCertificato,
    CapacitasTerrenoDetail,
    CapacitasTerrenoRow,
)
from app.modules.utenze.models import (
    AnagraficaCompany,
    AnagraficaPerson,
    AnagraficaSubject,
)
from app.services import elaborazioni_capacitas_terreni as terreni

COLLECTED_AT = datetime(2026, 5, 4, 8, 30, tzinfo=UTC)
PERSON_CF = "RSSMRA80A01H501U"
OTHER_PERSON_CF = "BNCLCU75B02F205X"
COMPANY_VAT = "00050540384"


# --------------------------------------------------------------------------- fixtures


@pytest.fixture()
def session_factory() -> Generator[Callable[[], Session], None, None]:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(bind=engine)
    factory = sessionmaker(bind=engine, autocommit=False, autoflush=False)
    try:
        yield factory
    finally:
        engine.dispose()


@pytest.fixture()
def db(session_factory: Callable[[], Session]) -> Generator[Session, None, None]:
    session = session_factory()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture()
def sleeps(monkeypatch: pytest.MonkeyPatch) -> list[float]:
    recorded: list[float] = []

    async def fake_sleep(delay: float) -> None:
        recorded.append(delay)

    monkeypatch.setattr(terreni.asyncio, "sleep", fake_sleep)
    return recorded


class FakeClient:
    def __init__(
        self,
        *,
        search: Callable[[CapacitasTerreniSearchRequest], CapacitasTerreniSearchResult]
        | None = None,
        certificato: CapacitasTerrenoCertificato | None = None,
        details: dict[str, CapacitasAnagraficaDetail] | None = None,
        frazioni: list[CapacitasLookupOption] | None = None,
    ) -> None:
        self._search = search or (lambda request: _search_result([]))
        self._certificato = certificato or CapacitasTerrenoCertificato()
        self._details = details or {}
        self._frazioni = frazioni or []
        self.search_calls: list[CapacitasTerreniSearchRequest] = []
        self.detail_calls: list[str] = []
        self.history_calls: list[str] = []
        self.frazioni_calls: list[str] = []
        self.certificato_calls: list[dict[str, str]] = []

    async def search_terreni(
        self, request: CapacitasTerreniSearchRequest
    ) -> CapacitasTerreniSearchResult:
        self.search_calls.append(request)
        return self._search(request)

    async def fetch_certificato(self, **kwargs: str) -> CapacitasTerrenoCertificato:
        self.certificato_calls.append(kwargs)
        return self._certificato

    async def fetch_anagrafica_detail(self, *, history_id: str) -> CapacitasAnagraficaDetail:
        self.detail_calls.append(history_id)
        return self._details[history_id]

    async def fetch_anagrafica_history(self, *, idxana: str) -> list[CapacitasStoricoAnagraficaRow]:
        self.history_calls.append(idxana)
        return []

    async def search_frazioni(self, comune: str) -> list[CapacitasLookupOption]:
        self.frazioni_calls.append(comune)
        return self._frazioni

    async def fetch_terreno_detail(self, *, external_row_id: str) -> CapacitasTerrenoDetail:
        raise AssertionError("fetch_terreno_detail must not be called in these tests")


def _search_result(rows: list[CapacitasTerrenoRow]) -> CapacitasTerreniSearchResult:
    return CapacitasTerreniSearchResult(total=len(rows), rows=rows)


def _bare_row(**overrides: str | None) -> CapacitasTerrenoRow:
    return CapacitasTerrenoRow(**overrides)


def _detail(**overrides: object) -> CapacitasAnagraficaDetail:
    values: dict[str, object] = {"created_at": COLLECTED_AT, "updated_at": COLLECTED_AT}
    values.update(overrides)
    return CapacitasAnagraficaDetail(**values)


def _history_row(**overrides: str | None) -> CapacitasStoricoAnagraficaRow:
    values: dict[str, str | None] = {"history_id": "H1"}
    values.update(overrides)
    return CapacitasStoricoAnagraficaRow(**values)


def _subject(
    db: Session,
    *,
    subject_type: str,
    source_system: str = "capacitas",
    source_external_id: str | None = None,
    source_name_raw: str = "Esistente",
) -> AnagraficaSubject:
    subject = AnagraficaSubject(
        subject_type=subject_type,
        source_system=source_system,
        source_external_id=source_external_id,
        source_name_raw=source_name_raw,
    )
    db.add(subject)
    db.flush()
    return subject


def _person(
    db: Session,
    subject_id: uuid.UUID,
    *,
    codice_fiscale: str = PERSON_CF,
    indirizzo: str | None = None,
) -> AnagraficaPerson:
    person = AnagraficaPerson(
        subject_id=subject_id,
        cognome="Bianchi",
        nome="Luca",
        codice_fiscale=codice_fiscale,
        indirizzo=indirizzo,
        comune_residenza="Uras",
        cap="09099",
    )
    db.add(person)
    db.flush()
    return person


def _company(
    db: Session,
    subject_id: uuid.UUID,
    *,
    partita_iva: str = COMPANY_VAT,
    codice_fiscale: str | None = None,
) -> AnagraficaCompany:
    company = AnagraficaCompany(
        subject_id=subject_id,
        ragione_sociale="Vecchia Srl",
        partita_iva=partita_iva,
        codice_fiscale=codice_fiscale,
        sede_legale="Via Vecchia",
        comune_sede="Uras",
        cap="09099",
    )
    db.add(company)
    db.flush()
    return company


def _comune(db: Session, *, nome: str, belfiore: str, cod: int) -> CatComune:
    comune = CatComune(nome_comune=nome, codice_catastale=belfiore, cod_comune_capacitas=cod)
    db.add(comune)
    db.flush()
    return comune


def _particella(
    db: Session,
    comune: CatComune,
    *,
    foglio: str = "1",
    particella: str = "680",
    subalterno: str | None = None,
) -> CatParticella:
    row = CatParticella(
        comune_id=comune.id,
        cod_comune_capacitas=comune.cod_comune_capacitas,
        codice_catastale=comune.codice_catastale,
        foglio=foglio,
        particella=particella,
        subalterno=subalterno,
        is_current=True,
    )
    db.add(row)
    db.flush()
    return row


def _utenza(
    db: Session,
    *,
    cco: str = "0A1",
    anno: int = 2025,
    com: int = 289,
    fra: int | None = 38,
    foglio: str | None = "1",
    particella: str | None = "680",
    subalterno: str | None = None,
) -> CatUtenzaIrrigua:
    utenza = CatUtenzaIrrigua(
        import_batch_id=uuid.uuid4(),
        anno_campagna=anno,
        cco=cco,
        cod_comune_capacitas=com,
        cod_frazione=fra,
        foglio=foglio,
        particella=particella,
        subalterno=subalterno,
    )
    db.add(utenza)
    db.flush()
    return utenza


def _create_job(db: Session, payload: CapacitasTerreniBatchRequest) -> CapacitasTerreniSyncJob:
    return terreni.create_terreni_sync_job(
        db, requested_by_user_id=None, credential_id=None, payload=payload
    )


# --------------------------------------------------------------------------- small helpers


def test_sync_counters_keeps_explicit_units_set() -> None:
    units = {"unit-a"}
    counters = terreni.SyncCounters(units=units)
    assert counters.units is units
    assert terreni.SyncCounters().units == set()


def test_scalar_parsers_cover_invalid_and_empty_inputs() -> None:
    assert terreni._parse_date_ddmmyyyy(None) is None
    assert terreni._parse_date_ddmmyyyy("31/02/2020") is None
    assert terreni._parse_date_ddmmyyyy(" 01/02/2020 ") == date(2020, 2, 1)
    assert terreni._parse_datetime_value(None) is None
    assert terreni._parse_datetime_value("non una data") is None
    assert terreni._parse_datetime_value("01/02/2020 10:11") == datetime(
        2020, 2, 1, 10, 11, tzinfo=UTC
    )
    assert terreni._to_int(None) is None
    assert terreni._to_int("  ") is None
    assert terreni._to_int("x1") is None
    assert terreni._to_int(" 7 ") == 7
    assert terreni._to_decimal(None) is None
    assert terreni._to_decimal(" ") is None
    assert terreni._to_decimal("abc") is None
    assert terreni._to_decimal("1.234,5") == Decimal("1234.5")


def test_text_helpers_compose_split_and_extract_labels() -> None:
    assert terreni._compose_address(None, None, None, " 4 ") == "4"
    assert terreni._compose_address("Via", "Roma", "1", "B") == "Via Roma 1/B"
    assert terreni._compose_address(None, " ", None, None) is None
    assert terreni._split_denominazione(None, fallback_cognome="Rossi") == ("Rossi", "Capacitas")
    assert terreni._split_denominazione("   ") == ("Sconosciuto", "Capacitas")
    assert terreni._split_denominazione("Mario") == ("Mario", "Mario")
    assert terreni._split_denominazione("Mario", fallback_nome="Nome") == ("Mario", "Nome")
    assert terreni._split_denominazione("Rossi Mario Luigi") == ("Rossi", "Mario Luigi")
    assert terreni._extract_lookup_suffix("03 SANTA GIUSTA*CABRAS") == "CABRAS"
    assert terreni._extract_lookup_suffix("03 CABRAS") == "CABRAS"
    assert terreni._extract_lookup_frazione("11 DONIGALA*ORISTANO") == "DONIGALA"


def test_section_hints_keep_order_when_no_hint_applies() -> None:
    assert terreni._apply_section_frazione_hints("Oristano", "z", ["01", "02"]) == ["01", "02"]
    assert terreni._apply_section_frazione_hints("Oristano", "a", ["01", "02"]) == ["01", "02"]
    assert terreni._apply_section_frazione_hints("Oristano", "a", ["04", " 11 "]) == ["11", "04"]
    assert terreni._apply_section_frazione_hints(None, "a", ["04"]) == ["04"]


def test_build_residenza_without_comune_falls_back_to_address_or_intestatario() -> None:
    intestatario = CapacitasIntestatario(residenza="Via Intestatario 2")
    assert terreni._build_residenza_from_detail(
        _detail(residenza_indirizzo="Via Roma"), intestatario
    ) == (
        "Via Roma",
        None,
        None,
    )
    assert terreni._build_residenza_from_detail(_detail(), intestatario) == (
        "Via Intestatario 2",
        None,
        None,
    )


def test_normalize_job_datetime_converts_aware_values_to_utc() -> None:
    aware = datetime(2026, 1, 1, 12, 0, tzinfo=timezone(timedelta(hours=2)))
    assert terreni._normalize_job_datetime(aware) == datetime(2026, 1, 1, 10, 0, tzinfo=UTC)
    assert terreni._normalize_job_datetime(aware).tzinfo is UTC
    assert terreni._normalize_job_datetime(None) is None


# --------------------------------------------------------------------------- sync_terreni_for_request


def test_sync_terreni_for_request_retries_without_sezione_then_raises(db: Session) -> None:
    client = FakeClient()
    request = CapacitasTerreniSearchRequest(
        frazione_id="38", sezione="B", foglio="10", particella="20", sub="3"
    )

    with pytest.raises(RuntimeError) as exc_info:
        asyncio.run(terreni.sync_terreni_for_request(db, client, request))

    assert str(exc_info.value) == "Particella 10/20/3 non trovata"
    assert [call.sezione for call in client.search_calls] == ["B", ""]


def test_sync_terreni_for_request_throttles_between_rows_without_units(
    db: Session, sleeps: list[float]
) -> None:
    rows = [_bare_row(ID="R1"), _bare_row(ID="R2")]
    client = FakeClient(search=lambda request: _search_result(rows))
    request = CapacitasTerreniSearchRequest(frazione_id="38", foglio="1", particella="2")

    response = asyncio.run(
        terreni.sync_terreni_for_request(
            db, client, request, fetch_certificati=False, fetch_details=False, throttle_ms=40
        )
    )

    assert response.imported_rows == 2
    assert response.linked_units == 0
    assert response.linked_occupancies == 0
    assert response.search_key == "38||1|2|"
    assert sleeps == [0.04]


def test_refetch_certificati_throttles_between_certificati(
    db: Session, sleeps: list[float]
) -> None:
    for cco in ("0A1", "0A2"):
        db.add(CatCapacitasCertificato(cco=cco, com="289", pvc="097", collected_at=COLLECTED_AT))
    db.commit()
    client = FakeClient()

    refetched = asyncio.run(
        terreni.refetch_certificati_senza_intestatari(db, client, throttle_ms=20)
    )

    assert refetched == 2
    assert sleeps == [0.02]
    assert sorted(call["cco"] for call in client.certificato_calls) == ["0A1", "0A2"]


class _RefetchRecorder:
    """Records sync/commit/rollback/sleep in call order around refetch_certificati."""

    def __init__(self, monkeypatch: pytest.MonkeyPatch, db: Session, *, failing: set[str]) -> None:
        self.events: list[tuple[object, ...]] = []
        self.calls: list[dict[str, object]] = []
        self._failing = failing
        original_commit = db.commit
        original_rollback = db.rollback

        def commit() -> None:
            self.events.append(("commit",))
            original_commit()

        def rollback() -> None:
            self.events.append(("rollback",))
            original_rollback()

        async def fake_sleep(delay: float) -> None:
            self.events.append(("sleep", delay))

        monkeypatch.setattr(db, "commit", commit)
        monkeypatch.setattr(db, "rollback", rollback)
        monkeypatch.setattr(terreni.asyncio, "sleep", fake_sleep)
        monkeypatch.setattr(terreni, "sync_certificato_snapshot", self.sync)

    async def sync(self, db: Session, client: object, **kwargs: object) -> None:
        self.calls.append({"client": client, **kwargs})
        self.events.append(("sync", kwargs["cco"]))
        if kwargs["cco"] in self._failing:
            raise RuntimeError("synthetic Capacitas failure")


def _refetch_cert(
    db: Session,
    *,
    cco: str,
    minutes: int,
    com: str | None = "289",
    pvc: str | None = "097",
    fra: str | None = None,
    ccs: str | None = None,
) -> CatCapacitasCertificato:
    cert = CatCapacitasCertificato(
        cco=cco,
        com=com,
        pvc=pvc,
        fra=fra,
        ccs=ccs,
        collected_at=COLLECTED_AT + timedelta(minutes=minutes),
    )
    db.add(cert)
    db.flush()
    return cert


def test_refetch_certificati_without_candidates_has_no_side_effects(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    with_intestatario = _refetch_cert(db, cco="0B0", minutes=0)
    db.add(
        CatCapacitasIntestatario(
            certificato_id=with_intestatario.id, denominazione="Rossi", collected_at=COLLECTED_AT
        )
    )
    _refetch_cert(db, cco="0B1", minutes=1, com=None)
    _refetch_cert(db, cco="0B2", minutes=2, pvc=None)
    db.commit()
    recorder = _RefetchRecorder(monkeypatch, db, failing=set())

    refetched = asyncio.run(
        terreni.refetch_certificati_senza_intestatari(db, FakeClient(), throttle_ms=30)
    )

    assert refetched == 0
    assert recorder.events == []
    assert recorder.calls == []


def test_refetch_certificati_call_sequence_targets_and_shared_caches(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    _refetch_cert(db, cco="0C1", minutes=30, com="289", pvc="097", fra="38", ccs="00001")
    _refetch_cert(db, cco="0C2", minutes=20, com="165", pvc="097")
    _refetch_cert(db, cco="0C3", minutes=10, com="289", pvc="098", fra="x")
    _refetch_cert(db, cco="0C4", minutes=0)
    older = _utenza(db, cco="0C1", anno=2024, com=289, fra=38)
    newer = _utenza(db, cco="0C1", anno=2025, com=289, fra=38)
    _utenza(db, cco="0C1", anno=2026, com=289, fra=31)
    only = _utenza(db, cco="0C3", anno=2023, com=289, fra=None)
    db.commit()
    newer_id, only_id = newer.id, only.id
    assert older.id != newer_id
    recorder = _RefetchRecorder(monkeypatch, db, failing={"0C2"})
    client = FakeClient()
    storico_cache: dict[str, list[CapacitasStoricoAnagraficaRow]] = {}
    detail_cache: dict[str, CapacitasAnagraficaDetail] = {}

    refetched = asyncio.run(
        terreni.refetch_certificati_senza_intestatari(
            db,
            client,
            limit=3,
            throttle_ms=25,
            storico_cache=storico_cache,
            anagrafica_detail_cache=detail_cache,
        )
    )

    assert refetched == 2
    assert recorder.events == [
        ("sync", "0C1"),
        ("commit",),
        ("sleep", 0.025),
        ("sync", "0C2"),
        ("rollback",),
        ("sleep", 0.025),
        ("sync", "0C3"),
        ("commit",),
    ]
    expected_args = [
        ("0C1", "289", "097", "38", "00001", [newer_id]),
        ("0C2", "165", "097", "", "", None),
        ("0C3", "289", "098", "x", "", [only_id]),
    ]
    for call, (*expected, target_ids) in zip(recorder.calls, expected_args, strict=True):
        assert call["client"] is client
        assert [call[key] for key in ("cco", "com", "pvc", "fra", "ccs")] == expected
        targets = call["target_utenze"]
        assert (None if targets is None else [item.id for item in targets]) == target_ids
        assert call["storico_cache"] is storico_cache
        assert call["anagrafica_detail_cache"] is detail_cache
    assert len({call["collected_at"] for call in recorder.calls}) == 1
    assert set(recorder.calls[0]) == {
        "client",
        "cco",
        "com",
        "pvc",
        "fra",
        "ccs",
        "collected_at",
        "target_utenze",
        "storico_cache",
        "anagrafica_detail_cache",
    }


def test_refetch_certificati_defaults_share_fresh_caches_and_skip_throttle(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    _refetch_cert(db, cco="0D1", minutes=1)
    _refetch_cert(db, cco="0D2", minutes=0)
    db.commit()
    recorder = _RefetchRecorder(monkeypatch, db, failing={"0D1", "0D2"})

    refetched = asyncio.run(terreni.refetch_certificati_senza_intestatari(db, FakeClient()))

    assert refetched == 0
    assert recorder.events == [("sync", "0D1"), ("rollback",), ("sync", "0D2"), ("rollback",)]
    first, second = recorder.calls
    assert first["storico_cache"] == {}
    assert first["anagrafica_detail_cache"] == {}
    assert first["storico_cache"] is second["storico_cache"]
    assert first["anagrafica_detail_cache"] is second["anagrafica_detail_cache"]
    assert first["target_utenze"] is None


# --------------------------------------------------------------------------- sync_terreni_batch


def _batch_request(
    *items: CapacitasTerreniBatchItem, **overrides: object
) -> CapacitasTerreniBatchRequest:
    values: dict[str, object] = {
        "items": list(items),
        "fetch_certificati": False,
        "fetch_details": False,
    }
    values.update(overrides)
    return CapacitasTerreniBatchRequest(**values)


def _one_row_client() -> FakeClient:
    return FakeClient(search=lambda request: _search_result([_bare_row(ID="R1")]))


def test_sync_terreni_batch_reports_progress_and_throttles(
    db: Session, sleeps: list[float]
) -> None:
    client = _one_row_client()
    request = _batch_request(
        CapacitasTerreniBatchItem(label="primo", frazione_id="38", foglio="1", particella="2"),
        CapacitasTerreniBatchItem(label="secondo", frazione_id="38", foglio="3", particella="4"),
    )
    progress: list[CapacitasTerreniBatchItemResult] = []

    async def callback(item_result: CapacitasTerreniBatchItemResult) -> None:
        progress.append(item_result)

    response = asyncio.run(
        terreni.sync_terreni_batch(
            db,
            client,
            request,
            policy=terreni.compute_terreni_sync_policy(throttle_ms=10),
            progress_callback=callback,
        )
    )

    assert response.processed_items == 2
    assert response.failed_items == 0
    assert response.imported_rows == 2
    assert [(item.label, item.ok) for item in progress] == [("primo", True), ("secondo", True)]
    assert sleeps == [0.01]


def test_sync_terreni_batch_callback_failure_keeps_search_key_and_stops(db: Session) -> None:
    client = _one_row_client()
    request = _batch_request(
        CapacitasTerreniBatchItem(label="primo", frazione_id="38", foglio="1", particella="2"),
        CapacitasTerreniBatchItem(label="secondo", frazione_id="38", foglio="3", particella="4"),
        continue_on_error=False,
    )
    progress: list[tuple[bool, str | None]] = []

    async def callback(item_result: CapacitasTerreniBatchItemResult) -> None:
        progress.append((item_result.ok, item_result.error))
        if item_result.ok:
            raise ValueError("callback boom")

    response = asyncio.run(
        terreni.sync_terreni_batch(db, client, request, progress_callback=callback)
    )

    assert progress == [(True, None), (False, "callback boom")]
    assert [(item.ok, item.search_key, item.error) for item in response.items] == [
        (True, "38||1|2|", None),
        (False, "38||1|2|", "callback boom"),
    ]
    assert response.processed_items == 2
    assert response.failed_items == 1
    assert len(client.search_calls) == 1


def test_sync_terreni_batch_stops_on_session_expired_even_when_continuing(db: Session) -> None:
    def search(request: CapacitasTerreniSearchRequest) -> CapacitasTerreniSearchResult:
        raise CapacitasSessionExpiredError("sessione scaduta")

    client = FakeClient(search=search)
    request = _batch_request(
        CapacitasTerreniBatchItem(frazione_id="38", foglio="1", particella="2"),
        CapacitasTerreniBatchItem(frazione_id="38", foglio="3", particella="4"),
        continue_on_error=True,
    )

    response = asyncio.run(terreni.sync_terreni_batch(db, client, request))

    assert response.processed_items == 1
    assert response.failed_items == 1
    assert response.items[0].error == "sessione scaduta"
    assert response.items[0].search_key == "38||1|2|"


# --------------------------------------------------------------------------- certificato / intestatari


def test_sync_certificato_uses_cached_history_and_can_skip_snapshot_intestatari(
    db: Session,
) -> None:
    subject = _subject(db, subject_type="person")
    _person(db, subject.id)
    certificato = CapacitasTerrenoCertificato(
        cco="0A1",
        com="289",
        fra="38",
        intestatari=[
            CapacitasIntestatario(
                idxana="IDX1", codice_fiscale=PERSON_CF, denominazione="Bianchi Luca"
            )
        ],
    )
    client = FakeClient(certificato=certificato)
    storico_cache = {"IDX1": [_history_row(idxana="IDX1", anno="2025")]}

    _, snapshot = asyncio.run(
        terreni.sync_certificato_snapshot(
            db,
            client,
            cco="0A1",
            com="289",
            pvc="097",
            fra="38",
            ccs="00000",
            collected_at=COLLECTED_AT,
            persist_snapshot_intestatari=False,
            storico_cache=storico_cache,
        )
    )
    db.flush()

    assert snapshot.cco == "0A1"
    assert client.history_calls == []
    assert db.scalar(select(CatCapacitasIntestatario).limit(1)) is None


@pytest.mark.parametrize(
    ("ruolo_status", "partita_status", "expected"),
    [
        ("Iscrivibile a ruolo", "Attiva", "Iscrivibile a ruolo"),
        (None, "Attiva", "Attiva"),
        ("", "Attiva", "Attiva"),
        (None, None, None),
    ],
)
def test_sync_certificato_snapshot_ruolo_status_on_create_reuse_and_change(
    db: Session, ruolo_status: str | None, partita_status: str | None, expected: str | None
) -> None:
    def certificato(partita_code: str) -> CapacitasTerrenoCertificato:
        return CapacitasTerrenoCertificato(
            cco="0A1",
            com="289",
            pvc="097",
            fra="38",
            ccs="00000",
            partita_code=partita_code,
            ruolo_status=ruolo_status,
            partita_status=partita_status,
            raw_html=f"<html>{partita_code}</html>",
        )

    def sync(client: FakeClient, collected_at: datetime) -> CatCapacitasCertificato:
        _, snapshot = asyncio.run(
            terreni.sync_certificato_snapshot(
                db,
                client,
                cco="0A1",
                com="289",
                pvc="097",
                fra="38",
                ccs="00000",
                collected_at=collected_at,
                persist_snapshot_intestatari=False,
            )
        )
        db.flush()
        return snapshot

    created = sync(FakeClient(certificato=certificato("P1")), COLLECTED_AT)
    reused = sync(FakeClient(certificato=certificato("P1")), COLLECTED_AT + timedelta(hours=1))
    changed = sync(FakeClient(certificato=certificato("P2")), COLLECTED_AT + timedelta(hours=2))

    assert reused.id == created.id
    assert changed.id != created.id
    assert (reused.ruolo_status, reused.partita_code, reused.collected_at) == (
        expected,
        "P1",
        COLLECTED_AT + timedelta(hours=1),
    )
    assert (changed.ruolo_status, changed.partita_code, changed.raw_html) == (
        expected,
        "P2",
        "<html>P2</html>",
    )
    assert db.scalar(select(func.count()).select_from(CatCapacitasCertificato)) == 2


def test_persist_utenza_intestatari_uses_storico_and_detail_caches(db: Session) -> None:
    utenza = _utenza(db, anno=2025)
    history_row = _history_row(
        history_id="H9", idxana="IDX2", anno="2025", data_agg="02/03/2025 10:00:00"
    )
    detail = _detail(
        codice_fiscale=PERSON_CF,
        cognome="Rossi",
        nome="Mario",
        residenza_indirizzo="Via Roma 1",
        residenza_belfiore="Uras",
        residenza_cap="09099",
        note=["nota a", ""],
    )
    client = FakeClient()
    intestatario = CapacitasIntestatario(
        idxana="IDX2", denominazione="Rossi Mario", titoli="Proprieta 1/1"
    )

    resolved = asyncio.run(
        terreni._persist_utenza_intestatari_from_history(
            db,
            client,
            [utenza],
            intestatario,
            COLLECTED_AT,
            storico_cache={"IDX2": [history_row]},
            anagrafica_detail_cache={"H9": detail},
            fallback_subject=None,
        )
    )
    db.flush()

    assert client.history_calls == []
    assert client.detail_calls == []
    assert resolved is not None
    assert resolved.subject_type == "person"
    assert resolved.source_external_id == "IDX2"
    person = db.get(AnagraficaPerson, resolved.id)
    assert person is not None
    assert (person.cognome, person.nome, person.codice_fiscale, person.note) == (
        "Rossi",
        "Mario",
        PERSON_CF,
        "nota a",
    )
    link = db.scalar(select(CatUtenzaIntestatario))
    assert link is not None
    assert (link.subject_id, link.history_id, link.anno_riferimento) == (resolved.id, "H9", 2025)
    # With autoflush disabled (as in production SessionLocal) the freshly created
    # person is still pending, so the link keeps the intestatario residence fields.
    assert (link.residenza, link.comune_residenza, link.cap) == (None, None, None)


# --------------------------------------------------------------------------- subject lookups


def test_find_company_subject_falls_back_from_vat_to_codice_fiscale(db: Session) -> None:
    subject = _subject(db, subject_type="company")
    company = _company(db, subject.id, partita_iva="11111111111", codice_fiscale="CFAZIENDA")

    assert (
        terreni._find_company_subject(db, codice_fiscale="cfazienda", partita_iva=COMPANY_VAT)
        is company
    )
    assert terreni._find_company_subject(db, codice_fiscale=None, partita_iva=None) is None


def test_find_existing_subject_from_intestatario_resolution_order(db: Session) -> None:
    vat_subject = _subject(db, subject_type="company")
    _company(db, vat_subject.id, partita_iva=COMPANY_VAT)
    person_subject = _subject(db, subject_type="person")
    _person(db, person_subject.id, codice_fiscale=PERSON_CF)
    cf_company_subject = _subject(db, subject_type="company")
    _company(db, cf_company_subject.id, partita_iva="22222222222", codice_fiscale=OTHER_PERSON_CF)
    idx_subject = _subject(db, subject_type="person", source_external_id="IDX7")

    def find(**values: str | None) -> AnagraficaSubject | None:
        return terreni._find_existing_subject_from_intestatario(db, CapacitasIntestatario(**values))

    assert find(codice_fiscale=COMPANY_VAT) is vat_subject
    assert find(codice_fiscale="99999999999") is None
    assert find(codice_fiscale=PERSON_CF) is person_subject
    assert find(codice_fiscale=OTHER_PERSON_CF) is cf_company_subject
    assert find(idxana="IDX7") is idx_subject
    assert find() is None


def _run_history_match(
    db: Session,
    history_row: CapacitasStoricoAnagraficaRow,
    intestatario: CapacitasIntestatario,
    detail: CapacitasAnagraficaDetail,
) -> tuple[AnagraficaSubject | None, FakeClient]:
    client = FakeClient(details={history_row.history_id: detail})
    cache: dict[str, CapacitasAnagraficaDetail] = {}
    subject = asyncio.run(
        terreni._match_or_create_subject_from_history_row(
            db, client, history_row, intestatario, anagrafica_detail_cache=cache
        )
    )
    assert cache == {history_row.history_id: detail}
    return subject, client


def test_history_match_creates_company_from_partita_iva(db: Session) -> None:
    subject, client = _run_history_match(
        db,
        _history_row(idxana="IDXC", data_agg="01/02/2025 09:30"),
        CapacitasIntestatario(),
        _detail(partita_iva=COMPANY_VAT, is_persona_fisica=False, pec="pec@example.test"),
    )
    db.flush()

    assert client.detail_calls == ["H1"]
    assert subject is not None
    assert (subject.subject_type, subject.source_external_id, subject.source_name_raw) == (
        "company",
        "IDXC",
        COMPANY_VAT,
    )
    company = db.get(AnagraficaCompany, subject.id)
    assert company is not None
    assert (company.ragione_sociale, company.partita_iva, company.email_pec) == (
        COMPANY_VAT,
        COMPANY_VAT,
        "pec@example.test",
    )


def test_history_match_creates_person_from_codice_fiscale(db: Session) -> None:
    subject, _ = _run_history_match(
        db,
        _history_row(denominazione="Verdi Anna", data_nascita="05/06/1970"),
        CapacitasIntestatario(idxana="IDXP"),
        _detail(codice_fiscale=PERSON_CF),
    )
    db.flush()

    assert subject is not None
    assert (subject.subject_type, subject.source_external_id, subject.source_name_raw) == (
        "person",
        "IDXP",
        "Verdi Anna",
    )
    person = db.get(AnagraficaPerson, subject.id)
    assert person is not None
    assert (person.cognome, person.nome, person.data_nascita) == ("Verdi", "Anna", date(1970, 6, 5))


def test_history_match_updates_existing_company_and_fills_missing_name(db: Session) -> None:
    existing = _subject(db, subject_type="company", source_external_id="KEEP", source_name_raw="")
    company = _company(db, existing.id)

    subject, _ = _run_history_match(
        db,
        _history_row(),
        CapacitasIntestatario(denominazione="Nuova Srl"),
        _detail(partita_iva=COMPANY_VAT, is_persona_fisica=False),
    )

    assert subject is existing
    assert subject.source_external_id == "KEEP"
    assert subject.source_name_raw == "Nuova Srl"
    assert company.ragione_sociale == "Nuova Srl"
    assert company.partita_iva == COMPANY_VAT


def test_history_match_resolves_company_and_person_by_idxana(db: Session) -> None:
    company_subject = _subject(db, subject_type="company", source_external_id="IDXCO")
    company = _company(db, company_subject.id)
    person_subject = _subject(db, subject_type="person", source_external_id="IDXPE")
    person = _person(db, person_subject.id)

    company_match, _ = _run_history_match(
        db,
        _history_row(idxana="IDXCO"),
        CapacitasIntestatario(denominazione="Idx Srl"),
        _detail(is_persona_fisica=False),
    )
    person_match, _ = _run_history_match(
        db,
        _history_row(idxana="IDXPE", history_id="H2"),
        CapacitasIntestatario(denominazione="Neri Paolo"),
        _detail(),
    )
    db.flush()

    assert company_match is company_subject
    assert company.ragione_sociale == "Idx Srl"
    assert person_match is person_subject
    assert (person.cognome, person.nome, person.codice_fiscale) == ("Neri", "Paolo", "")


def test_history_match_returns_none_without_identifiers_or_subject(db: Session) -> None:
    company_none, _ = _run_history_match(
        db, _history_row(), CapacitasIntestatario(), _detail(is_persona_fisica=False)
    )
    person_none, _ = _run_history_match(
        db, _history_row(idxana="MISSING"), CapacitasIntestatario(), _detail()
    )

    dangling = _person(db, uuid.uuid4(), codice_fiscale=OTHER_PERSON_CF)
    dangling_match, _ = _run_history_match(
        db, _history_row(), CapacitasIntestatario(), _detail(codice_fiscale=dangling.codice_fiscale)
    )

    assert company_none is None
    assert person_none is None
    assert dangling_match is None


# --------------------------------------------------------------------------- utenza intestatario links


def test_upsert_link_skips_existing_and_uses_available_residence(db: Session) -> None:
    utenza = _utenza(db)
    intestatario = CapacitasIntestatario(
        idxana="IDXL", residenza="Via Intestatario", comune_residenza="Uras", cap="09099"
    )
    company_subject = _subject(db, subject_type="company")
    _company(db, company_subject.id)
    person_subject = _subject(db, subject_type="person")
    _person(db, person_subject.id, indirizzo=None)

    terreni._upsert_utenza_intestatario_link(
        db,
        utenza,
        history_row=_history_row(history_id="HA"),
        intestatario=intestatario,
        subject=None,
        collected_at=COLLECTED_AT,
    )
    terreni._upsert_utenza_intestatario_link(
        db,
        utenza,
        history_row=_history_row(history_id="HB"),
        intestatario=intestatario,
        subject=company_subject,
        collected_at=COLLECTED_AT,
    )
    terreni._upsert_utenza_intestatario_link(
        db,
        utenza,
        history_row=_history_row(history_id="HC"),
        intestatario=intestatario,
        subject=person_subject,
        collected_at=COLLECTED_AT,
    )
    db.flush()
    terreni._upsert_utenza_intestatario_link(
        db,
        utenza,
        history_row=_history_row(history_id="HA"),
        intestatario=intestatario,
        subject=None,
        collected_at=COLLECTED_AT,
    )
    db.flush()

    links = list(
        db.scalars(select(CatUtenzaIntestatario).order_by(CatUtenzaIntestatario.history_id)).all()
    )
    assert [
        (link.history_id, link.residenza, link.comune_residenza, link.cap) for link in links
    ] == [
        ("HA", "Via Intestatario", "Uras", "09099"),
        ("HB", "Via Intestatario", "Uras", "09099"),
        ("HC", "Via Intestatario", "Uras", "09099"),
    ]
    assert [link.subject_id for link in links] == [None, company_subject.id, person_subject.id]


# --------------------------------------------------------------------------- intestatario matching


def test_intestatario_match_returns_none_without_identifiers(db: Session) -> None:
    assert (
        terreni._match_or_create_subject_from_intestatario(
            db, CapacitasIntestatario(), COLLECTED_AT
        )
        is None
    )
    assert (
        terreni._match_or_create_subject_from_intestatario(
            db, CapacitasIntestatario(denominazione="Agricola Srl"), COLLECTED_AT
        )
        is None
    )


def test_intestatario_match_resolves_by_idxana_for_company_and_person(db: Session) -> None:
    company_subject = _subject(db, subject_type="company", source_external_id="IDXCO")
    company = _company(db, company_subject.id)
    person_subject = _subject(db, subject_type="person", source_external_id="IDXPE")
    person = _person(db, person_subject.id)

    company_match = terreni._match_or_create_subject_from_intestatario(
        db, CapacitasIntestatario(idxana="IDXCO", denominazione="Agricola Srl"), COLLECTED_AT
    )
    person_match = terreni._match_or_create_subject_from_intestatario(
        db, CapacitasIntestatario(idxana="IDXPE", denominazione="Neri Paolo"), COLLECTED_AT
    )

    assert company_match is company_subject
    assert company.ragione_sociale == "Agricola Srl"
    assert person_match is person_subject
    assert (person.cognome, person.nome, person.codice_fiscale) == ("Neri", "Paolo", PERSON_CF)


def test_intestatario_match_with_dangling_person_returns_none(db: Session) -> None:
    _person(db, uuid.uuid4(), codice_fiscale=PERSON_CF)

    assert (
        terreni._match_or_create_subject_from_intestatario(
            db, CapacitasIntestatario(codice_fiscale=PERSON_CF), COLLECTED_AT
        )
        is None
    )


def test_intestatario_match_keeps_foreign_external_id_and_fills_name(db: Session) -> None:
    subject = _subject(
        db,
        subject_type="person",
        source_system="manual",
        source_external_id="OLD",
        source_name_raw="",
    )
    _person(db, subject.id)

    match = terreni._match_or_create_subject_from_intestatario(
        db,
        CapacitasIntestatario(idxana="NEW", codice_fiscale=PERSON_CF, denominazione="Bianchi Luca"),
        COLLECTED_AT,
    )

    assert match is subject
    assert subject.source_external_id == "OLD"
    assert subject.source_name_raw == "Bianchi Luca"


# --------------------------------------------------------------------------- batch candidates / frazioni


def test_sync_batch_item_retries_retryable_errors_across_candidates(db: Session) -> None:
    client = FakeClient()
    item = CapacitasTerreniBatchItem(foglio="1", particella="2", sub="3")

    with pytest.raises(RuntimeError) as exc_info:
        asyncio.run(
            terreni._sync_batch_item_with_candidates(
                db, client, _batch_request(item), item, ["10", "11"]
            )
        )

    assert str(exc_info.value) == (
        "Particella 1/2/3 non trovata in nessuna delle 2 frazioni candidate per comune 'n/d'. "
        "Ultimo esito: Particella 1/2/3 non trovata"
    )
    assert [call.frazione_id for call in client.search_calls] == ["10", "11", "10", "11"]


def test_sync_batch_item_reraises_non_retryable_and_unexpected_errors(db: Session) -> None:
    def runtime_failure(request: CapacitasTerreniSearchRequest) -> CapacitasTerreniSearchResult:
        raise RuntimeError("errore server")

    def value_failure(request: CapacitasTerreniSearchRequest) -> CapacitasTerreniSearchResult:
        raise ValueError("payload rotto")

    item = CapacitasTerreniBatchItem(foglio="1", particella="2")

    runtime_client = FakeClient(search=runtime_failure)
    with pytest.raises(RuntimeError, match=r"^errore server$"):
        asyncio.run(
            terreni._sync_batch_item_with_candidates(
                db, runtime_client, _batch_request(item), item, ["10", "11"]
            )
        )
    assert [call.frazione_id for call in runtime_client.search_calls] == ["10", "11", "10"]

    value_client = FakeClient(search=value_failure)
    with pytest.raises(ValueError, match=r"^payload rotto$"):
        asyncio.run(
            terreni._sync_batch_item_with_candidates(
                db, value_client, _batch_request(item), item, ["10"]
            )
        )


def test_retryable_missing_result_error_markers() -> None:
    assert terreni._is_retryable_missing_result_error("Particella NON TROVATA") is True
    assert terreni._is_retryable_missing_result_error("Nessun risultato") is True
    assert terreni._is_retryable_missing_result_error("No result") is True
    assert terreni._is_retryable_missing_result_error("errore server") is False


def test_resolve_frazione_candidates_validation_cache_and_empty_options() -> None:
    client = FakeClient()

    with pytest.raises(RuntimeError, match="serve 'comune' oppure 'frazione_id'"):
        asyncio.run(terreni._resolve_batch_frazione_candidates(client, "  ", None, {}))
    assert asyncio.run(
        terreni._resolve_batch_frazione_candidates(client, " Uras ", None, {"uras|": ["09"]})
    ) == ["09"]
    with pytest.raises(RuntimeError) as exc_info:
        asyncio.run(terreni._resolve_batch_frazione_candidates(client, "Uras", None, {}))

    assert str(exc_info.value) == "Nessuna frazione Capacitas trovata per comune 'Uras'."
    assert client.frazioni_calls == ["Uras"]


def test_resolve_frazione_candidates_matches_frazione_part_or_reports_ambiguity() -> None:
    client = FakeClient(
        frazioni=[
            CapacitasLookupOption(id="10", display="10 SANTA GIUSTA*ORISTANO"),
            CapacitasLookupOption(id="11", display="11 DONIGALA*ORISTANO"),
        ]
    )
    cache: dict[str, list[str]] = {}

    assert asyncio.run(
        terreni._resolve_batch_frazione_candidates(client, "Donigala", None, cache)
    ) == ["11"]
    assert cache == {"donigala|": ["11"]}
    with pytest.raises(RuntimeError) as exc_info:
        asyncio.run(terreni._resolve_batch_frazione_candidates(client, "Cabras", None, cache))

    assert str(exc_info.value) == (
        "Comune 'Cabras' ambiguo in Capacitas: trovate 2 frazioni. "
        "Usa un nome piu specifico oppure risolvi prima il lookup manuale."
    )


# --------------------------------------------------------------------------- units / comuni / particelle


def test_find_or_create_unit_skips_rows_without_particella(db: Session) -> None:
    assert terreni._find_or_create_unit(db, _bare_row(Foglio="1")) is None


def test_find_or_create_unit_backfills_missing_fields_on_existing_unit(db: Session) -> None:
    comune = _comune(db, nome="Uras", belfiore="L496", cod=289)
    particella = _particella(db, comune, subalterno="2")
    unit = CatConsorzioUnit(foglio="1", particella="680", subalterno="2", sezione_catastale="A")
    db.add(unit)
    db.flush()

    result = terreni._find_or_create_unit(
        db, _bare_row(Foglio="1", Partic="680", Sub=" 2 ", Sez="A", Belfiore="L496", COM="289")
    )

    assert result is unit
    assert (unit.particella_id, unit.comune_id, unit.cod_comune_capacitas) == (
        particella.id,
        comune.id,
        289,
    )
    assert (unit.source_comune_id, unit.source_cod_comune_capacitas) == (comune.id, 289)
    assert (unit.source_codice_catastale, unit.source_comune_label) == ("L496", "Uras")
    assert unit.comune_resolution_mode == "source_match"
    assert unit.source_last_seen == date.today()


def test_find_source_comune_falls_back_to_capacitas_code(db: Session) -> None:
    comune = _comune(db, nome="Uras", belfiore="L496", cod=289)

    assert terreni._find_source_comune(db, _bare_row(Belfiore="ZZZZ", COM="289")) is comune
    assert terreni._find_source_comune(db, _bare_row(COM="289")) is comune
    assert terreni._find_source_comune(db, _bare_row(Belfiore="ZZZZ", COM="X1")) is None


def test_resolve_real_comune_from_particella_without_source_comune(db: Session) -> None:
    comune = _comune(db, nome="Uras", belfiore="L496", cod=289)
    particella = _particella(db, comune, foglio="5", particella="55")

    resolved = terreni._resolve_real_comune_and_particella(
        db, _bare_row(Foglio="5", Partic="55"), None
    )

    assert resolved == (comune, particella, "resolved_from_particella")


def test_resolve_real_comune_swap_without_alternate_or_match(db: Session) -> None:
    arborea = _comune(db, nome="Arborea", belfiore="A357", cod=165)
    row = _bare_row(Foglio="9", Partic="99")

    assert terreni._resolve_real_comune_and_particella(db, row, arborea) == (
        arborea,
        None,
        "source_only",
    )

    _comune(db, nome="Terralba", belfiore="L122", cod=280)
    assert terreni._resolve_real_comune_and_particella(db, row, arborea) == (
        arborea,
        None,
        "source_only",
    )


# --------------------------------------------------------------------------- segments / occupancies / utenze


def test_find_or_create_segment_reuses_current_segment(db: Session) -> None:
    unit = CatConsorzioUnit(foglio="1", particella="680")
    db.add(unit)
    db.flush()
    detail = CapacitasTerrenoDetail(riordino_code="R1", riordino_maglia="M1", riordino_lotto="L1")

    first = terreni._find_or_create_segment(db, unit, detail)
    second = terreni._find_or_create_segment(db, unit, detail)

    assert first is not None
    assert second is first
    assert len(list(db.scalars(select(CatConsorzioUnitSegment)).all())) == 1


def test_find_or_create_occupancy_skips_without_unit_and_links_existing_utenza(db: Session) -> None:
    unit = CatConsorzioUnit(foglio="1", particella="680")
    db.add(unit)
    db.flush()
    row = _bare_row(CCO="0A1", COM="289", FRA="38", Foglio="1", Partic="680", Anno="2025")
    occupancy = CatConsorzioOccupancy(
        unit_id=unit.id,
        cco="0A1",
        valid_from=date(2025, 1, 1),
        valid_to=date(2025, 12, 31),
        source_type="capacitas_terreni",
    )
    db.add(occupancy)
    db.flush()
    utenza = _utenza(db)

    assert terreni._find_or_create_occupancy(db, None, None, row) is False
    assert terreni._find_or_create_occupancy(db, unit, None, row) is False
    assert occupancy.utenza_id == utenza.id


def test_find_utenze_for_cert_context_ignores_non_numeric_frazione(db: Session) -> None:
    first = _utenza(db, fra=38)
    second = _utenza(db, fra=12, anno=2026)

    assert terreni._find_utenze_for_cert_context(db, cco="0A1", com="289", fra="x") == [
        second,
        first,
    ]


def test_find_utenza_for_terreno_row_geo_filters_and_missing_anno(db: Session) -> None:
    _utenza(db, anno=2025, foglio="9")
    _utenza(db, anno=2025, particella="999")
    _utenza(db, anno=2025, subalterno="7")
    fallback = _utenza(db, anno=2024, subalterno="")

    with_anno = _bare_row(
        CCO="0A1", COM="289", FRA="38", Foglio="1", Partic="680", Sub="", Anno="2025"
    )
    without_anno = _bare_row(CCO="0A1", COM="289", FRA="38", Foglio="1", Partic="680", Sub="")

    assert terreni._find_utenza_for_terreno_row(db, with_anno) is fallback
    assert terreni._find_utenza_for_terreno_row(db, without_anno) is fallback


# --------------------------------------------------------------------------- job lifecycle


def test_mark_stale_job_leaves_non_dict_result_untouched() -> None:
    job = CapacitasTerreniSyncJob(
        status="processing", result_json=["legacy"], error_detail="precedente"
    )

    terreni._mark_stale_terreni_job(job, completed_at=COLLECTED_AT, detail="scaduto")

    assert job.status == "failed"
    assert job.completed_at == COLLECTED_AT
    assert job.error_detail == "precedente\nscaduto"
    assert job.result_json == ["legacy"]


def test_prepare_recovery_without_jobs_or_without_auto_resume(db: Session) -> None:
    assert terreni.prepare_terreni_sync_jobs_for_recovery(db) == []

    job = _create_job(
        db, _batch_request(CapacitasTerreniBatchItem(frazione_id="38", foglio="1", particella="2"))
    )

    assert terreni.prepare_terreni_sync_jobs_for_recovery(db) == []
    db.refresh(job)
    assert job.status == "pending"
    assert job.result_json is None


def test_record_job_item_progress_handles_missing_and_partial_results(db: Session) -> None:
    item_result = CapacitasTerreniBatchItemResult(
        label="primo", search_key="38||1|2|", ok=False, error="boom"
    )
    terreni._record_terreni_job_item_progress(db, job_id=999, item_result=item_result)

    request = _batch_request(
        CapacitasTerreniBatchItem(frazione_id="38", foglio="1", particella="2")
    )
    without_total = _create_job(db, request)
    terreni._record_terreni_job_item_progress(db, job_id=without_total.id, item_result=item_result)
    db.refresh(without_total)

    assert without_total.result_json == {
        "items": [
            {
                "label": "primo",
                "search_key": "38||1|2|",
                "ok": False,
                "total_rows": 0,
                "imported_rows": 0,
                "imported_certificati": 0,
                "imported_details": 0,
                "linked_units": 0,
                "linked_occupancies": 0,
                "error": "boom",
            }
        ],
        "processed_items": 1,
        "failed_items": 1,
        "total_rows": 0,
        "imported_rows": 0,
        "imported_certificati": 0,
        "imported_details": 0,
        "linked_units": 0,
        "linked_occupancies": 0,
        "current_label": None,
    }

    with_total = _create_job(db, request)
    with_total.result_json = {"items": "corrotto", "total_items": 3, "processed_items": 0}
    db.commit()
    ok_result = CapacitasTerreniBatchItemResult(
        search_key="38||3|4|", ok=True, total_rows=2, imported_rows=2
    )
    terreni._record_terreni_job_item_progress(db, job_id=with_total.id, item_result=ok_result)
    db.refresh(with_total)

    assert with_total.result_json["processed_items"] == 1
    assert with_total.result_json["failed_items"] == 0
    assert with_total.result_json["total_rows"] == 2
    assert with_total.result_json["progress_percent"] == 33.33
    assert with_total.result_json["current_label"] == "38||3|4|"
    assert [item["search_key"] for item in with_total.result_json["items"]] == ["38||3|4|"]


def test_run_terreni_sync_job_sequential_records_progress_on_same_session(db: Session) -> None:
    request = _batch_request(
        CapacitasTerreniBatchItem(label="primo", frazione_id="38", foglio="1", particella="2")
    )
    job = _create_job(db, request)

    result = asyncio.run(terreni.run_terreni_sync_job(db, _one_row_client(), job))

    assert result.status == "succeeded"
    assert result.started_at is not None
    assert result.completed_at is not None
    assert result.result_json["processed_items"] == 1
    assert result.result_json["imported_rows"] == 1
    assert result.result_json["speed_multiplier"] == 1
    assert result.result_json["parallel_workers"] == 1
    assert result.result_json["throttle_ms"] == 300


def test_run_terreni_sync_job_parallel_merges_worker_results(
    db: Session, session_factory: Callable[[], Session], sleeps: list[float]
) -> None:
    request = _batch_request(
        CapacitasTerreniBatchItem(label="primo", frazione_id="38", foglio="1", particella="2"),
        CapacitasTerreniBatchItem(label="secondo", frazione_id="38", foglio="3", particella="4"),
        parallel_workers=2,
        double_speed=True,
    )
    job = _create_job(db, request)
    first_client = _one_row_client()
    second_client = _one_row_client()

    result = asyncio.run(
        terreni.run_terreni_sync_job(
            db,
            first_client,
            job,
            session_factory=session_factory,
            clients=[first_client, second_client],
        )
    )

    assert result.status == "succeeded"
    assert result.result_json["processed_items"] == 2
    assert result.result_json["imported_rows"] == 2
    assert result.result_json["parallel_workers"] == 2
    assert result.result_json["speed_multiplier"] == 2
    assert result.result_json["throttle_ms"] == 150
    assert sorted(item["label"] for item in result.result_json["items"]) == ["primo", "secondo"]
    assert [call.foglio for call in first_client.search_calls] == ["1"]
    assert [call.foglio for call in second_client.search_calls] == ["3"]
    assert sleeps == []


def test_run_terreni_sync_job_marks_failure_and_reraises(db: Session) -> None:
    job = _create_job(db, _batch_request(CapacitasTerreniBatchItem(foglio="1", particella="2")))

    with pytest.raises(RuntimeError, match="serve 'comune' oppure 'frazione_id'"):
        asyncio.run(terreni.run_terreni_sync_job(db, FakeClient(), job))

    failed = db.get(CapacitasTerreniSyncJob, job.id)
    assert failed is not None
    assert failed.status == "failed"
    assert failed.error_detail == "Riga batch non valida: serve 'comune' oppure 'frazione_id'."
    assert failed.completed_at is not None


def test_merge_terreni_batch_responses_sums_totals() -> None:
    first = terreni.CapacitasTerreniBatchResponse(
        items=[CapacitasTerreniBatchItemResult(search_key="a", ok=True)],
        processed_items=1,
        failed_items=0,
        total_rows=2,
        imported_rows=2,
        imported_certificati=1,
        imported_details=1,
        linked_units=1,
        linked_occupancies=1,
    )
    second = terreni.CapacitasTerreniBatchResponse(
        items=[CapacitasTerreniBatchItemResult(search_key="b", ok=False)],
        processed_items=1,
        failed_items=1,
        total_rows=0,
        imported_rows=0,
        imported_certificati=0,
        imported_details=0,
        linked_units=0,
        linked_occupancies=0,
    )

    merged = terreni._merge_terreni_batch_responses([first, second])

    assert [item.search_key for item in merged.items] == ["a", "b"]
    assert (
        merged.processed_items,
        merged.failed_items,
        merged.total_rows,
        merged.linked_units,
    ) == (2, 1, 2, 1)


# --------------------------------------------------------------------------- W1244 characterization


def test_job_recovery_and_expiry_without_jobs_do_not_commit(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    commits: list[str] = []
    monkeypatch.setattr(db, "commit", lambda: commits.append("commit"))

    assert terreni.prepare_terreni_sync_jobs_for_recovery(db) == []
    assert terreni.expire_stale_terreni_sync_jobs(db) is None
    assert commits == []


def test_resolve_real_comune_with_source_comune_matches_only_its_particelle(db: Session) -> None:
    uras = _comune(db, nome="Uras", belfiore="L496", cod=289)
    other = _comune(db, nome="Mogoro", belfiore="F272", cod=200)
    particella = _particella(db, uras, foglio="5", particella="55")
    _particella(db, other, foglio="6", particella="66")

    assert terreni._resolve_real_comune_and_particella(
        db, _bare_row(Foglio="5", Partic="55"), uras
    ) == (uras, particella, "source_match")
    assert terreni._resolve_real_comune_and_particella(
        db, _bare_row(Foglio="6", Partic="66"), uras
    ) == (uras, None, "source_only")
