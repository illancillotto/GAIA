"""Characterization tests for ``execute_ade_sync_run`` with a fake session and a mocked WFS client."""

from __future__ import annotations

import re
import uuid
from datetime import datetime
from decimal import Decimal
from typing import Any

import pytest

from app.models.catasto_phase1 import CatAdeSyncRun
from app.modules.catasto.services import ade_wfs
from app.modules.catasto.services.ade_wfs import (
    AdeParcelFeature,
    execute_ade_sync_run,
    parse_national_cadastral_reference,
)

SMALL_BBOX = {"min_lon": 8.6, "min_lat": 39.9, "max_lon": 8.61, "max_lat": 39.91}
# About 4.6 km2: split into 4 tiles with max_tile_km2=2.
WIDE_BBOX = {"min_lon": 8.6, "min_lat": 39.9, "max_lon": 8.625, "max_lat": 39.92}


class FakeSession:
    """Records add/commit/rollback; ``get`` returns the run or None on scripted call numbers."""

    def __init__(
        self, run: CatAdeSyncRun | None, *, missing_on_get: set[int] | None = None
    ) -> None:
        self.run = run
        self.missing_on_get = missing_on_get or set()
        self.get_calls = 0
        self.get_keys: list[Any] = []
        self.events: list[Any] = []

    def get(self, model: type, key: Any) -> CatAdeSyncRun | None:
        assert model is CatAdeSyncRun
        self.get_calls += 1
        self.get_keys.append(key)
        self.events.append(("get", self.get_calls))
        if self.get_calls in self.missing_on_get:
            return None
        return self.run

    def add(self, obj: Any) -> None:
        assert obj is self.run
        self.events.append("add")

    def commit(self) -> None:
        run = self.run
        assert run is not None
        self.events.append(
            (
                "commit",
                run.status,
                run.progress_phase,
                run.progress_message,
                run.tiles_completed,
                run.features,
                run.upserted,
                run.with_geometry,
                run.error,
                run.completed_at is not None,
            )
        )

    def rollback(self) -> None:
        self.events.append("rollback")


class FakeClient:
    def __init__(
        self, pages: list[list[AdeParcelFeature]], *, fail_on_tile: int | None = None
    ) -> None:
        self.pages = pages
        self.fail_on_tile = fail_on_tile
        self.calls: list[tuple[Any, int, int]] = []

    def fetch_parcels_bbox(
        self, tile: Any, *, count: int, max_pages: int
    ) -> list[AdeParcelFeature]:
        self.calls.append((tile, count, max_pages))
        if self.fail_on_tile == len(self.calls):
            raise RuntimeError("WFS non raggiungibile")
        return self.pages[len(self.calls) - 1]


def _feature(ref: str, geometry: str | None) -> AdeParcelFeature:
    return AdeParcelFeature(
        national_cadastral_reference=ref,
        inspire_id_local_id=ref,
        inspire_id_namespace="IT.AGE.PLA.",
        administrative_unit="A357",
        label="12",
        cadastral_reference=parse_national_cadastral_reference(ref),
        geometry_wkt_6706=geometry,
        raw_payload={"ref": ref},
    )


def _run(bbox: dict[str, float], **overrides: Any) -> CatAdeSyncRun:
    values: dict[str, Any] = {
        "id": uuid.uuid4(),
        "status": "queued",
        "progress_phase": "queued",
        "progress_message": "In coda",
        "request_bbox_json": bbox,
        "max_tile_km2": Decimal("2.000"),
        "max_tiles": 25,
        "count_per_page": 500,
        "max_pages_per_tile": 3,
        "tiles": 4,
        "tiles_completed": 7,
        "features": 7,
        "upserted": 7,
        "with_geometry": 7,
        "error": "old error",
        "completed_at": datetime(2026, 1, 1),
    }
    values.update(overrides)
    return CatAdeSyncRun(**values)


GEOM = "MULTIPOLYGON(((8.6 39.9,8.61 39.9,8.61 39.91,8.6 39.9)))"


def _record_upsert(
    monkeypatch: pytest.MonkeyPatch, session: FakeSession, result: dict[str, int]
) -> list[Any]:
    calls: list[Any] = []

    def fake_upsert(
        db: Any, features: list[AdeParcelFeature], *, run_id: str | None = None
    ) -> dict[str, int]:
        assert db is session
        calls.append(([f.national_cadastral_reference for f in features], run_id))
        session.events.append("upsert")
        return result

    monkeypatch.setattr(ade_wfs, "upsert_ade_parcels", fake_upsert)
    return calls


def test_execute_rejects_invalid_run_id() -> None:
    session = FakeSession(None)
    with pytest.raises(ValueError, match=r"^Run AdE non valido\.$"):
        execute_ade_sync_run(session, "not-a-uuid")  # type: ignore[arg-type]
    assert session.events == []


def test_execute_rejects_missing_run() -> None:
    session = FakeSession(None)
    with pytest.raises(ValueError, match=r"^Run AdE non trovato\.$"):
        execute_ade_sync_run(session, str(uuid.uuid4()))  # type: ignore[arg-type]
    assert session.events == [("get", 1)]


def test_execute_rejects_too_many_tiles_without_writes() -> None:
    run = _run(WIDE_BBOX, max_tiles=3)
    session = FakeSession(run)
    with pytest.raises(ValueError, match=r"^Area troppo ampia: 4 tile stimati, limite 3\.$"):
        execute_ade_sync_run(session, str(run.id), client=FakeClient([]))  # type: ignore[arg-type]
    assert session.events == [("get", 1)]
    assert run.status == "queued"


def test_execute_completes_with_dedup_and_geometry_tracking(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    run = _run(WIDE_BBOX)
    session = FakeSession(run)
    pages = [
        # A: geometry first, then a later duplicate without geometry -> still counted with geometry.
        [_feature("A357_000012.00012", GEOM), _feature("A357_000012.00013", None)],
        [_feature("A357_000012.00012", None)],
        # B: no geometry first, then geometry -> counted once.
        [_feature("A357_000012.00013", GEOM)],
        [_feature("A357_000012.00014", None)],
    ]
    client = FakeClient(pages)
    upsert_calls = _record_upsert(monkeypatch, session, {"upserted": 3, "with_geometry": 2})

    result = execute_ade_sync_run(session, str(run.id), client=client)  # type: ignore[arg-type]

    assert [(call[1], call[2]) for call in client.calls] == [(500, 3)] * 4
    assert upsert_calls == [
        (["A357_000012.00012", "A357_000012.00013", "A357_000012.00014"], str(run.id))
    ]
    assert session.get_keys == [run.id] * 7
    completed = "Run AdE completato: 3 particelle, 2 con geometria, 3 upsert."
    assert session.events == [
        ("get", 1),
        "add",
        (
            "commit",
            "processing",
            "fetching",
            "Download AdE avviato: 0/4 tile completate.",
            0,
            0,
            0,
            0,
            None,
            False,
        ),
        ("get", 2),
        "add",
        (
            "commit",
            "processing",
            "fetching",
            "Scaricate 1/4 tile AdE. Particelle univoche rilevate: 2.",
            1,
            2,
            0,
            1,
            None,
            False,
        ),
        ("get", 3),
        "add",
        (
            "commit",
            "processing",
            "fetching",
            "Scaricate 2/4 tile AdE. Particelle univoche rilevate: 2.",
            2,
            2,
            0,
            1,
            None,
            False,
        ),
        ("get", 4),
        "add",
        (
            "commit",
            "processing",
            "fetching",
            "Scaricate 3/4 tile AdE. Particelle univoche rilevate: 2.",
            3,
            2,
            0,
            2,
            None,
            False,
        ),
        ("get", 5),
        "add",
        (
            "commit",
            "processing",
            "fetching",
            "Scaricate 4/4 tile AdE. Particelle univoche rilevate: 3.",
            4,
            3,
            0,
            2,
            None,
            False,
        ),
        ("get", 6),
        "add",
        (
            "commit",
            "processing",
            "persisting",
            "Persistenza staging AdE in corso: 3 particelle univoche.",
            4,
            3,
            0,
            2,
            None,
            False,
        ),
        "upsert",
        ("get", 7),
        "add",
        ("commit", "completed", "completed", completed, 4, 3, 3, 2, None, True),
    ]
    assert result == {
        "run_id": str(run.id),
        "status": "completed",
        "progress_phase": "completed",
        "progress_message": completed,
        "requested_bbox": WIDE_BBOX,
        "tiles": 4,
        "tiles_completed": 4,
        "progress_percent": 100.0,
        "features": 3,
        "upserted": 3,
        "with_geometry": 2,
    }


def test_execute_uses_defaults_and_default_client(monkeypatch: pytest.MonkeyPatch) -> None:
    run = _run(
        SMALL_BBOX, max_tile_km2=None, max_tiles=None, count_per_page=None, max_pages_per_tile=None
    )
    session = FakeSession(run)
    client = FakeClient([[]])
    monkeypatch.setattr(ade_wfs, "AdeWfsClient", lambda: client)
    _record_upsert(monkeypatch, session, {"upserted": 0, "with_geometry": 0})

    result = execute_ade_sync_run(session, str(run.id))  # type: ignore[arg-type]

    assert [(call[1], call[2]) for call in client.calls] == [
        (ade_wfs.DEFAULT_COUNT, ade_wfs.DEFAULT_MAX_PAGES)
    ]
    assert result["tiles"] == 1
    assert result["features"] == 0
    assert (
        result["progress_message"] == "Run AdE completato: 0 particelle, 0 con geometria, 0 upsert."
    )


@pytest.mark.parametrize(
    ("missing_get", "message", "tiles_completed"),
    [
        (2, "Run AdE non trovato durante l'aggiornamento progresso.", 0),
        (6, "Run AdE non trovato prima della persistenza.", 4),
        (7, "Run AdE non trovato dopo persistenza.", 4),
    ],
)
def test_execute_marks_failed_when_run_disappears(
    monkeypatch: pytest.MonkeyPatch, missing_get: int, message: str, tiles_completed: int
) -> None:
    run = _run(WIDE_BBOX)
    session = FakeSession(run, missing_on_get={missing_get})
    _record_upsert(monkeypatch, session, {"upserted": 0, "with_geometry": 0})

    with pytest.raises(ValueError, match=f"^{re.escape(message)}$"):
        execute_ade_sync_run(session, str(run.id), client=FakeClient([[]] * 4))  # type: ignore[arg-type]

    assert session.events[-4:] == [
        "rollback",
        ("get", missing_get + 1),
        "add",
        (
            "commit",
            "failed",
            "failed",
            f"Run AdE fallito dopo {tiles_completed}/4 tile: {message}",
            tiles_completed,
            0,
            0,
            0,
            message,
            True,
        ),
    ]


def test_execute_marks_failed_on_client_error_and_reraises() -> None:
    run = _run(WIDE_BBOX, tiles=None)
    session = FakeSession(run)
    client = FakeClient([[_feature("A357_000012.00012", GEOM)]], fail_on_tile=2)

    with pytest.raises(RuntimeError, match=r"^WFS non raggiungibile$"):
        execute_ade_sync_run(session, str(run.id), client=client)  # type: ignore[arg-type]

    assert session.events[-5:] == [
        (
            "commit",
            "processing",
            "fetching",
            "Scaricate 1/4 tile AdE. Particelle univoche rilevate: 1.",
            1,
            1,
            0,
            1,
            None,
            False,
        ),
        "rollback",
        ("get", 3),
        "add",
        (
            "commit",
            "failed",
            "failed",
            "Run AdE fallito dopo 1/0 tile: WFS non raggiungibile",
            1,
            1,
            0,
            1,
            "WFS non raggiungibile",
            True,
        ),
    ]


def test_execute_skips_failure_update_when_run_is_gone_after_rollback() -> None:
    run = _run(WIDE_BBOX)
    session = FakeSession(run, missing_on_get={2, 3})

    with pytest.raises(
        ValueError, match=r"^Run AdE non trovato durante l'aggiornamento progresso\.$"
    ):
        execute_ade_sync_run(session, str(run.id), client=FakeClient([[]] * 4))  # type: ignore[arg-type]

    assert session.events[-2:] == ["rollback", ("get", 3)]
