"""Characterization of Phase 2 promotion parcel links (R685).

Pins which block snapshots become ``RiordinoParcelLink`` rows when a Phase 2
practice is created from a block: snapshots without foglio or particella are
dropped before promotion, ``include_only_reviewed`` keeps only aligned or
resolved reviews, links are written sorted by (foglio, particella) with the
snapshot values verbatim, and the closing event counts the promoted parcels.
In-memory fakes only.
"""

from __future__ import annotations

from types import SimpleNamespace
from typing import Any
from uuid import UUID, uuid4

import pytest
from fastapi import HTTPException

from app.modules.riordino.models import RiordinoEvent, RiordinoParcelLink
from app.modules.riordino.services import block_service

PRACTICE_ID = UUID("33333333-3333-3333-3333-333333333333")


class FakeSession:
    def __init__(self) -> None:
        self.added: list[Any] = []
        self.flushes = 0

    def add(self, item: Any) -> None:
        self.added.append(item)

    def flush(self) -> None:
        self.flushes += 1

    def scalar(self, _stmt: Any) -> Any:
        return None

    def scalars(self, _stmt: Any) -> list[Any]:
        return []


def _snapshot(foglio: str | None, particella: str | None, review: str = "aligned") -> Any:
    return SimpleNamespace(
        id=uuid4(),
        foglio=foglio,
        particella=particella,
        national_cadastral_reference=f"H501_{foglio}_{particella}",
        cat_particella_match_status="matched",
        capacitas_payload_json={"match_status": "missing"},
        operator_review_status=review,
    )


SNAPSHOTS = (
    ("2", "5", "mismatch"),
    ("1", "9", "resolved"),
    ("", "3", "aligned"),
    ("1", "10", "pending"),
    (None, "4", "aligned"),
    ("3", "", "aligned"),
    ("1", None, "resolved"),
    ("1", "1", "aligned"),
)


@pytest.mark.parametrize(
    ("data", "expected"),
    [
        (
            {},
            [
                ("1", "1", "aligned"),
                ("1", "10", "pending"),
                ("1", "9", "resolved"),
                ("2", "5", "mismatch"),
            ],
        ),
        (
            {"include_only_reviewed": False},
            [
                ("1", "1", "aligned"),
                ("1", "10", "pending"),
                ("1", "9", "resolved"),
                ("2", "5", "mismatch"),
            ],
        ),
        ({"include_only_reviewed": True}, [("1", "1", "aligned"), ("1", "9", "resolved")]),
    ],
)
def test_phase2_links_follow_snapshot_filters_and_order(
    monkeypatch: pytest.MonkeyPatch, data: dict[str, Any], expected: list[tuple[str, str, str]]
) -> None:
    block = SimpleNamespace(
        id=uuid4(),
        code="BLK-2026-009",
        coordinator_user_id=2,
        selection_json={},
        municipality="Comune",
        status="open",
        parcel_snapshots=[_snapshot(*values) for values in SNAPSHOTS],
    )
    monkeypatch.setattr(block_service, "get_block", lambda *_args: block)
    practice = SimpleNamespace(id=PRACTICE_ID, code="RIO-2026-009")
    monkeypatch.setattr(block_service, "create_practice", lambda *_args: practice)
    db = FakeSession()

    result = block_service.create_phase2_practice_from_block(
        db, block.id, data, SimpleNamespace(id=1, role="admin")
    )

    assert result is practice
    links = db.added[:-1]
    assert all(type(link) is RiordinoParcelLink for link in links)
    assert [(link.foglio, link.particella) for link in links] == [
        (foglio, particella) for foglio, particella, _ in expected
    ]
    assert [link.practice_id for link in links] == [PRACTICE_ID] * len(expected)
    assert [link.source for link in links] == ["riordino_block"] * len(expected)
    assert [link.notes for link in links] == [
        f"Snapshot H501_{foglio}_{particella}; Catasto=matched; Capacitas=missing; Review={review}"
        for foglio, particella, review in expected
    ]
    event = db.added[-1]
    assert type(event) is RiordinoEvent
    assert event.event_type == "block_phase2_practice_created"
    assert event.payload_json == {
        "practice_id": str(PRACTICE_ID),
        "practice_code": "RIO-2026-009",
        "parcel_count": len(expected),
    }
    assert block.status == "in_progress"


@pytest.mark.parametrize(
    "snapshots",
    [
        [
            ("", "3", "aligned"),
            (None, "4", "aligned"),
            ("3", "", "aligned"),
            ("1", None, "resolved"),
        ],
        [],
    ],
)
def test_phase2_without_promotable_snapshots_is_rejected(
    monkeypatch: pytest.MonkeyPatch, snapshots: list[tuple[str | None, str | None, str]]
) -> None:
    block = SimpleNamespace(
        id=uuid4(),
        code="BLK-2026-010",
        coordinator_user_id=2,
        parcel_snapshots=[_snapshot(*values) for values in snapshots],
    )
    monkeypatch.setattr(block_service, "get_block", lambda *_args: block)
    db = FakeSession()

    with pytest.raises(HTTPException) as exc_info:
        block_service.create_phase2_practice_from_block(
            db, block.id, {}, SimpleNamespace(id=1, role="admin")
        )

    assert exc_info.value.status_code == 422
    assert exc_info.value.detail == "No reviewed parcel snapshots can be promoted"
    assert db.added == []
