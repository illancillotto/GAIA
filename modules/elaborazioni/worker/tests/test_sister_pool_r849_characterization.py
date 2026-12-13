"""Characterization of the run_dynamic_credential_pool polling loop (R849)."""

from __future__ import annotations

import asyncio
from types import SimpleNamespace
from uuid import uuid4

import pytest

from sister_credential_pool import run_dynamic_credential_pool


def _credential(username: str) -> SimpleNamespace:
    return SimpleNamespace(id=uuid4(), sister_username=username)


def test_dynamic_pool_keeps_waiting_when_refresh_adds_nothing() -> None:
    selected = _credential("slow")
    open_answers = [True, False]
    refresh_snapshots: list[set[object]] = []
    announcements: list[str] = []
    finished: list[object] = []

    async def scenario() -> None:
        release = asyncio.Event()

        async def run_credential(current: SimpleNamespace) -> None:
            await release.wait()
            finished.append(current.id)

        def has_open_requests() -> bool:
            answer = open_answers.pop(0)
            if not answer:
                release.set()
            return answer

        def refresh(started_ids: set[object]) -> tuple[SimpleNamespace, ...]:
            refresh_snapshots.append(set(started_ids))
            return ()

        await asyncio.wait_for(
            run_dynamic_credential_pool(
                (selected,),
                run_credential,
                refresh,
                has_open_requests,
                lambda: announcements.append("added"),
                0,
            ),
            timeout=10,
        )

    asyncio.run(scenario())

    assert open_answers == []
    assert refresh_snapshots == [{selected.id}]
    assert announcements == []
    assert finished == [selected.id]


def test_dynamic_pool_propagates_the_first_runner_failure() -> None:
    failing = _credential("failing")
    waiting = _credential("waiting")
    refresh_calls: list[set[object]] = []

    async def run_credential(current: SimpleNamespace) -> None:
        if current.id == failing.id:
            raise RuntimeError("runner failed")
        await asyncio.sleep(30)

    def refresh(started_ids: set[object]) -> tuple[SimpleNamespace, ...]:
        refresh_calls.append(set(started_ids))
        return ()

    with pytest.raises(RuntimeError, match="runner failed"):
        asyncio.run(
            asyncio.wait_for(
                run_dynamic_credential_pool(
                    (failing, waiting),
                    run_credential,
                    refresh,
                    lambda: True,
                    lambda: None,
                    1,
                ),
                timeout=10,
            )
        )

    assert refresh_calls == []
