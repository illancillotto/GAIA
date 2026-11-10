from __future__ import annotations

import asyncio
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest
from browser_test_support import ScriptedPage, make_session

TOP_BOX = {"x": 20.0, "y": 30.0, "width": 200.0, "height": 20.0}
BOTTOM_BOX = {"x": 10.0, "y": 100.0, "width": 300.0, "height": 30.0}


def run(coro):
    return asyncio.run(coro)


async def async_value(value):
    return value


@pytest.mark.parametrize(
    ("page_size", "expected_clip"),
    [
        (
            {"width": 500, "height": 400},
            {"x": 0, "y": 6.0, "width": 334.0, "height": 196.0},
        ),
        (
            {"width": 250.5, "height": 150},
            {"x": 0, "y": 6.0, "width": 250.5, "height": 144.0},
        ),
        (
            {"width": 0, "height": 0},
            {"x": 0, "y": 6.0, "width": 1, "height": 1},
        ),
    ],
)
def test_subject_not_found_preview_clip_uses_page_size(
    tmp_path: Path, page_size: dict[str, float], expected_clip: dict[str, float]
) -> None:
    page = ScriptedPage()
    page.evaluate_results = [page_size]
    screenshots: list[dict[str, Any]] = []

    async def screenshot(**kwargs: Any) -> None:
        screenshots.append(kwargs)

    page.screenshot = screenshot
    session = make_session(page)
    boxes = iter((TOP_BOX, BOTTOM_BOX))
    session._first_visible_bounding_box = lambda _selectors: async_value(next(boxes))

    preview = run(session.capture_subject_not_found_preview(tmp_path, "clip"))

    assert preview == str(tmp_path / "clip.png")
    assert screenshots == [{"path": str(tmp_path / "clip.png"), "clip": expected_clip}]


def correlation_request(**values: Any) -> SimpleNamespace:
    defaults = {
        "id": "LOCAL-W1245",
        "subject_id": "RSSMRA80A01H501U",
        "comune": None,
        "foglio": None,
        "particella": None,
        "subalterno": None,
        "sister_remote_request_id": "REMOTE-W1245",
        "sister_remote_baseline_keys": ["baseline"],
    }
    defaults.update(values)
    return SimpleNamespace(**defaults)


@pytest.mark.parametrize(
    ("state_values", "restored"),
    [
        ({}, False),
        ({"sister_remote_state": None}, False),
        ({"sister_remote_state": ""}, False),
        ({"sister_remote_state": "none"}, False),
        ({"sister_remote_state": "orphaned"}, False),
        ({"sister_remote_state": " ready"}, False),
        ({"sister_remote_state": "submitted"}, True),
        ({"sister_remote_state": "Pending"}, True),
        ({"sister_remote_state": "READY"}, True),
    ],
)
def test_begin_request_correlation_remote_state_selects_restore_or_snapshot(
    state_values: dict[str, Any], restored: bool
) -> None:
    session = make_session()
    snapshots: list[str] = []

    async def snapshot() -> list[Any]:
        snapshots.append("snapshot")
        return []

    session._snapshot_remote_request_rows = snapshot
    request = correlation_request(**state_values)

    run(session.begin_request_correlation(request))

    correlation = session.get_request_correlation()
    assert correlation.local_request_id == "LOCAL-W1245"
    if restored:
        assert snapshots == []
        assert correlation.remote_id == "REMOTE-W1245"
        assert correlation.baseline_keys == frozenset({"baseline"})
    else:
        assert snapshots == ["snapshot"]
        assert correlation.remote_id is None
        assert correlation.baseline_keys == frozenset()
