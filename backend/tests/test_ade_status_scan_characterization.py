from __future__ import annotations

from collections.abc import Generator
from datetime import UTC, datetime
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.models.catasto import CatastoBatch, CatastoComune, CatastoParcel, CatastoVisuraRequest
from app.modules.catasto.services import ade_status_scan
from app.modules.catasto.services.ade_status_scan import (
    ADE_SCAN_PURPOSE,
    AdeStatusScanCandidate,
    create_ade_status_scan_batch,
    get_ade_status_scan_summary,
    list_ade_status_scan_candidates,
    resolve_ade_section,
)
from app.modules.ruolo.models import RuoloAvviso, RuoloImportJob, RuoloParticella, RuoloPartita


@pytest.mark.parametrize(
    ("comune_codice", "partita_comune_nome", "expected"),
    [
        (None, " donigala  fenughedu ", "B"),
        ("A357", "Massama", "C"),
        (" a357 ", "arborea", "C"),
        ("B000", "ARBOREA", None),
        (None, None, None),
    ],
)
def test_resolve_ade_section(
    comune_codice: str | None, partita_comune_nome: str | None, expected: str | None
) -> None:
    assert resolve_ade_section(comune_codice, partita_comune_nome) == expected


@pytest.fixture
def db() -> Generator[Session, None, None]:
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(bind=engine)
    session = sessionmaker(bind=engine, autocommit=False, autoflush=False)()
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)


def _seed_particelle(db: Session) -> dict[str, RuoloParticella]:
    import_job = RuoloImportJob(anno_tributario=2025, filename="storico", status="completed")
    db.add(import_job)
    db.flush()
    avviso = RuoloAvviso(import_job_id=import_job.id, codice_cnc="CNC1", anno_tributario=2025)
    db.add(avviso)
    db.flush()
    partita = RuoloPartita(
        avviso_id=avviso.id, codice_partita="0000000", comune_nome="MASSAMA", comune_codice="F000"
    )
    db.add(partita)
    parcel = CatastoParcel(
        comune_codice="F000",
        comune_nome="ORISTANO",
        foglio="1",
        particella="10",
        subalterno=None,
        valid_from=2025,
        source="ruolo_import",
    )
    db.add(parcel)
    db.flush()
    rows = {
        "reason_a": RuoloParticella(
            partita_id=partita.id,
            anno_tributario=2025,
            foglio="1",
            particella="10",
            subalterno="2",
            catasto_parcel_id=parcel.id,
            cat_particella_match_status="unmatched",
            cat_particella_match_reason="reason_a",
        ),
        "reason_b_failed": RuoloParticella(
            partita_id=partita.id,
            anno_tributario=2024,
            foglio="1",
            particella="11",
            cat_particella_match_status="unmatched",
            cat_particella_match_reason="reason_b",
            ade_scan_status="failed",
            ade_scan_checked_at=datetime(2026, 1, 1),
        ),
        "pending": RuoloParticella(
            partita_id=partita.id,
            anno_tributario=2025,
            foglio="1",
            particella="12",
            cat_particella_match_status="unmatched",
            cat_particella_match_reason="reason_a",
            ade_scan_status="pending",
            ade_scan_classification="suppressed",
            ade_scan_checked_at=datetime(2026, 2, 1),
        ),
    }
    db.add_all(rows.values())
    db.commit()
    return rows


def test_list_candidates_filters_by_match_reason_and_maps_rows(db: Session) -> None:
    rows = _seed_particelle(db)

    all_candidates = list_ade_status_scan_candidates(db, limit=None)
    filtered = list_ade_status_scan_candidates(db, limit=5, match_reasons=["reason_a"])

    assert [item.ruolo_particella_id for item in all_candidates] == [
        rows["reason_a"].id,
        rows["reason_b_failed"].id,
    ]
    assert filtered == [
        AdeStatusScanCandidate(
            ruolo_particella_id=rows["reason_a"].id,
            anno_tributario=2025,
            comune_nome="MASSAMA",
            comune_codice="F000",
            sezione="C",
            foglio="1",
            particella="10",
            subalterno="2",
            match_reason="reason_a",
            ade_scan_status=None,
            ade_scan_classification=None,
            ade_scan_checked_at=None,
            ade_scan_document_id=None,
        )
    ]


def test_summary_counts_buckets(db: Session) -> None:
    _seed_particelle(db)

    summary = get_ade_status_scan_summary(db)

    assert summary["total_unmatched"] == 3
    assert summary["pending"] == 1
    assert summary["last_checked_at"] == datetime(2026, 2, 1)
    assert sorted(summary["buckets"], key=lambda item: item["status"]) == [
        {"status": "failed", "classification": "unknown", "count": 1},
        {"status": "not_scanned", "classification": "unknown", "count": 1},
        {"status": "pending", "classification": "suppressed", "count": 1},
    ]


class FakeScalars:
    def __init__(self, items: list[object]) -> None:
        self._items = items

    def all(self) -> list[object]:
        return self._items


class FakeBatchSession:
    def __init__(self, comuni: list[object], ruolo_rows: dict[UUID, object]) -> None:
        self.comuni = comuni
        self.ruolo_rows = ruolo_rows
        self.events: list[tuple[str, object]] = []
        self.added: list[object] = []

    def scalars(self, statement: object) -> FakeScalars:
        self.events.append(("scalars", statement.column_descriptions[0]["entity"]))
        return FakeScalars(self.comuni)

    def add(self, obj: object) -> None:
        self.events.append(("add", type(obj).__name__))
        self.added.append(obj)

    def flush(self) -> None:
        self.events.append(("flush", None))
        for obj in self.added:
            if obj.id is None:
                obj.id = uuid4()

    def get(self, model: object, object_id: UUID) -> object | None:
        self.events.append(("get", object_id))
        assert model is RuoloParticella
        return self.ruolo_rows.get(object_id)

    def commit(self) -> None:
        self.events.append(("commit", None))


def _candidate(
    comune_codice: str | None, *, particella: str = "1", sezione: str | None = None
) -> AdeStatusScanCandidate:
    return AdeStatusScanCandidate(
        ruolo_particella_id=uuid4(),
        anno_tributario=2025,
        comune_nome="X",
        comune_codice=comune_codice,
        sezione=sezione,
        foglio="7",
        particella=particella,
        subalterno=None,
        match_reason="no_cat_particella_match",
        ade_scan_status=None,
        ade_scan_classification=None,
        ade_scan_checked_at=None,
        ade_scan_document_id=None,
    )


def _ruolo_row() -> SimpleNamespace:
    return SimpleNamespace(
        ade_scan_status=None,
        ade_scan_error="old",
        ade_scan_checked_at=None,
        ade_scan_request_id=None,
    )


def _patch_dependencies(
    monkeypatch: pytest.MonkeyPatch, candidates: list[AdeStatusScanCandidate]
) -> list[tuple]:
    calls: list[tuple] = []

    def fake_require(db: object, user_id: int) -> None:
        calls.append(("require", user_id))

    def fake_list(
        db: object, *, limit: int | None, match_reasons: list[str] | None
    ) -> list[AdeStatusScanCandidate]:
        calls.append(("list", limit, match_reasons))
        return candidates

    monkeypatch.setattr(ade_status_scan, "require_credentials_for_user", fake_require)
    monkeypatch.setattr(ade_status_scan, "list_ade_status_scan_candidates", fake_list)
    return calls


def test_create_batch_without_candidates_returns_empty_result(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls = _patch_dependencies(monkeypatch, [])
    session = FakeBatchSession([], {})

    result = create_ade_status_scan_batch(session, user_id=3, limit=4, match_reasons=["r"])

    assert result == {"batch_id": None, "created": 0, "skipped": 0}
    assert calls == [("require", 3), ("list", 4, ["r"])]
    assert session.events == []


def test_create_batch_mixes_created_and_skipped_candidates(monkeypatch: pytest.MonkeyPatch) -> None:
    missing_row = _candidate("A357")
    unresolved_none = _candidate(None)
    unresolved_code = _candidate(" zz99 ")
    first = _candidate(" a357 ", particella="10", sezione="C")
    second = _candidate("G113", particella="11")
    candidates = [missing_row, first, unresolved_none, unresolved_code, second]
    calls = _patch_dependencies(monkeypatch, candidates)
    rows = {c.ruolo_particella_id: _ruolo_row() for c in candidates if c is not missing_row}
    comuni = [
        SimpleNamespace(nome="Arborea", codice_sister="a357#ARBOREA#3#0"),
        SimpleNamespace(nome="Oristano", codice_sister="G113#ORISTANO#5#5"),
        SimpleNamespace(nome="Vuoto", codice_sister=""),
    ]
    session = FakeBatchSession(comuni, rows)

    before = datetime.now(UTC)
    result = create_ade_status_scan_batch(session, user_id=9)

    assert calls == [("require", 9), ("list", None, None)]
    batch, request_one, request_two = session.added
    assert isinstance(batch, CatastoBatch)
    assert result == {"batch_id": str(batch.id), "created": 2, "skipped": 3}
    assert list(result) == ["batch_id", "created", "skipped"]
    assert session.events == [
        ("scalars", CatastoComune),
        ("add", "CatastoBatch"),
        ("flush", None),
        ("get", missing_row.ruolo_particella_id),
        ("get", first.ruolo_particella_id),
        ("add", "CatastoVisuraRequest"),
        ("flush", None),
        ("get", unresolved_none.ruolo_particella_id),
        ("get", unresolved_code.ruolo_particella_id),
        ("get", second.ruolo_particella_id),
        ("add", "CatastoVisuraRequest"),
        ("flush", None),
        ("commit", None),
    ]
    assert batch.user_id == 9
    assert batch.name.startswith("Visure storiche AdE particelle non collegate ")
    assert batch.status == "processing"
    assert batch.total_items == 2
    assert batch.current_operation == "2 visure storiche sintetiche AdE in coda"
    assert batch.completed_at is None

    for request, candidate, row_index, comune_nome, comune_codice in (
        (request_one, first, 1, "Arborea", "a357#ARBOREA#3#0"),
        (request_two, second, 2, "Oristano", "G113#ORISTANO#5#5"),
    ):
        assert isinstance(request, CatastoVisuraRequest)
        assert request.batch_id == batch.id
        assert request.user_id == 9
        assert request.row_index == row_index
        assert request.purpose == ADE_SCAN_PURPOSE
        assert request.target_ruolo_particella_id == candidate.ruolo_particella_id
        assert request.search_mode == "immobile"
        assert request.comune == comune_nome
        assert request.comune_codice == comune_codice
        assert request.catasto == "Terreni"
        assert request.sezione == candidate.sezione
        assert request.foglio == "7"
        assert request.particella == candidate.particella
        assert request.subalterno is None
        assert request.tipo_visura == "Sintetica"
        assert request.request_type == "STORICA"
        assert request.status == "pending"
        assert request.current_operation == "In coda per visura storica sintetica AdE"
        row = rows[candidate.ruolo_particella_id]
        assert row.ade_scan_status == "pending"
        assert row.ade_scan_request_id == request.id
        assert row.ade_scan_error is None
        assert row.ade_scan_checked_at is None

    none_row = rows[unresolved_none.ruolo_particella_id]
    code_row = rows[unresolved_code.ruolo_particella_id]
    assert none_row.ade_scan_status == "failed"
    assert none_row.ade_scan_error == "Comune SISTER non risolto per codice catastale -"
    assert code_row.ade_scan_status == "failed"
    assert code_row.ade_scan_error == "Comune SISTER non risolto per codice catastale ZZ99"
    assert none_row.ade_scan_request_id is None
    assert none_row.ade_scan_checked_at == code_row.ade_scan_checked_at
    assert none_row.ade_scan_checked_at >= before


def test_create_batch_with_only_skipped_candidates_completes_batch(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    missing_row = _candidate("A357")
    unresolved = _candidate("ZZ99")
    _patch_dependencies(monkeypatch, [unresolved, missing_row])
    rows = {unresolved.ruolo_particella_id: _ruolo_row()}
    session = FakeBatchSession([], rows)

    result = create_ade_status_scan_batch(session, user_id=1, limit=2)

    (batch,) = session.added
    assert result == {"batch_id": str(batch.id), "created": 0, "skipped": 2}
    assert session.events[-1] == ("commit", None)
    assert batch.status == "completed"
    assert batch.total_items == 0
    assert batch.current_operation == "Nessuna richiesta SISTER creata"
    assert batch.completed_at == rows[unresolved.ruolo_particella_id].ade_scan_checked_at
    assert batch.completed_at is not None
