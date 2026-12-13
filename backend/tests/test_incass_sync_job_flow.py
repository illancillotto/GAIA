"""Characterization of run_incass_sync_job: job states, writes and commit/rollback order."""

import asyncio
import uuid
from types import SimpleNamespace

import pytest

from app.models.capacitas import CapacitasInCassSyncJob
from app.modules.elaborazioni.capacitas.models import (
    CapacitasInCassSyncItemResult,
    CapacitasInCassSyncJobCreateRequest,
)
from app.services import elaborazioni_capacitas_incass as incass

SUBJECT_IDS = [uuid.UUID(int=index) for index in (1, 2, 3)]
NO_SUBJECTS = "Nessun soggetto con codice fiscale o partita IVA disponibile per il sync inCASS"


class Interrupted(BaseException):
    pass


class RecordingSession:
    def __init__(self, job: CapacitasInCassSyncJob) -> None:
        self.job = job
        self.trace: list[tuple[object, ...]] = []

    def _snapshot(self, operation: str) -> tuple[object, ...]:
        items = (self.job.result_json or {}).get("items", [])
        return (
            operation,
            self.job.status,
            self.job.error_detail,
            self.job.completed_at is not None,
            tuple((item["subject_id"][-1], item["status"]) for item in items),
        )

    def commit(self) -> None:
        self.trace.append(self._snapshot("commit"))

    def rollback(self) -> None:
        self.trace.append(("rollback",))

    def refresh(self, target: object) -> None:
        assert target is self.job
        self.trace.append(("refresh",))


class FakeClient:
    def __init__(self, trace: list[tuple[object, ...]]) -> None:
        self.trace = trace

    async def warmup_search_page(self) -> None:
        self.trace.append(("warmup",))


def _previous_result(statuses: dict[int, str]) -> dict[str, object]:
    items = [
        CapacitasInCassSyncItemResult(
            subject_id=str(SUBJECT_IDS[index]),
            identifier=f"CF{index}",
            display_name=f"Name {index}",
            status=status,
            error="old" if status == "failed" else None,
        )
        for index, status in statuses.items()
    ]
    return incass._build_incass_job_result({item.subject_id: item for item in items}).model_dump(
        mode="json"
    )


def _run(
    monkeypatch: pytest.MonkeyPatch,
    *,
    outcomes: list[str],
    continue_on_error: bool,
    previous: dict[int, str] | None = None,
    sessions: list[RecordingSession] | None = None,
) -> tuple[CapacitasInCassSyncJob, list[tuple[object, ...]], list[str]]:
    job = CapacitasInCassSyncJob(
        mode="subjects_sync",
        requested_by_user_id=1,
        status="processing",
        payload_json=CapacitasInCassSyncJobCreateRequest(
            continue_on_error=continue_on_error
        ).model_dump(mode="json"),
        result_json=_previous_result(previous) if previous is not None else None,
    )
    db = RecordingSession(job)
    if sessions is not None:
        sessions.append(db)
    subjects = [
        (SimpleNamespace(id=SUBJECT_IDS[index]), f"CF{index}", f"Name {index}")
        for index in range(len(outcomes))
    ]
    behaviour = {str(SUBJECT_IDS[index]): outcome for index, outcome in enumerate(outcomes)}
    called: list[str] = []

    async def fake_sync(**kwargs: object) -> CapacitasInCassSyncItemResult:
        subject_key = str(kwargs["subject_id"])
        called.append(subject_key[-1])
        db.trace.append(("sync", subject_key[-1]))
        if behaviour[subject_key] == "error":
            raise ValueError(f"boom {subject_key[-1]}")
        if behaviour[subject_key] == "interrupt":
            raise Interrupted
        return CapacitasInCassSyncItemResult(
            subject_id=subject_key,
            identifier=str(kwargs["identifier"]),
            display_name=str(kwargs["display_name"]),
            status="succeeded",
        )

    monkeypatch.setattr(incass, "_resolve_subjects", lambda *_args: subjects)
    monkeypatch.setattr(incass, "_sync_incass_subject", fake_sync)
    result = asyncio.run(incass.run_incass_sync_job(db, FakeClient(db.trace), job))
    assert result is job
    return job, db.trace, called


def test_no_subjects_fails_without_warmup(monkeypatch: pytest.MonkeyPatch) -> None:
    job, trace, called = _run(monkeypatch, outcomes=[], continue_on_error=True)
    assert called == []
    assert trace == [("commit", "failed", NO_SUBJECTS, True, ()), ("refresh",)]
    assert job.result_json is None


@pytest.mark.parametrize(
    ("outcomes", "continue_on_error", "previous", "expected_trace", "expected_called"),
    [
        (
            ["ok", "ok"],
            False,
            None,
            [
                ("warmup",),
                ("sync", "1"),
                ("commit", "processing", None, False, ()),
                ("commit", "processing", None, False, (("1", "succeeded"),)),
                ("sync", "2"),
                ("commit", "processing", None, False, (("1", "succeeded"),)),
                ("commit", "processing", None, False, (("1", "succeeded"), ("2", "succeeded"))),
                ("commit", "succeeded", None, True, (("1", "succeeded"), ("2", "succeeded"))),
                ("refresh",),
            ],
            ["1", "2"],
        ),
        (
            ["error", "ok"],
            True,
            None,
            [
                ("warmup",),
                ("sync", "1"),
                ("rollback",),
                ("commit", "processing", None, False, (("1", "failed"),)),
                ("sync", "2"),
                ("commit", "processing", None, False, (("1", "failed"),)),
                ("commit", "processing", None, False, (("1", "failed"), ("2", "succeeded"))),
                (
                    "commit",
                    "completed_with_errors",
                    "1 soggetti falliti durante il sync inCASS",
                    True,
                    (("1", "failed"), ("2", "succeeded")),
                ),
                ("refresh",),
            ],
            ["1", "2"],
        ),
        (
            ["ok", "error", "ok"],
            False,
            None,
            [
                ("warmup",),
                ("sync", "1"),
                ("commit", "processing", None, False, ()),
                ("commit", "processing", None, False, (("1", "succeeded"),)),
                ("sync", "2"),
                ("rollback",),
                ("commit", "processing", None, False, (("1", "succeeded"), ("2", "failed"))),
                ("commit", "failed", "boom 2", True, (("1", "succeeded"), ("2", "failed"))),
                ("refresh",),
            ],
            ["1", "2"],
        ),
        (
            ["ok", "ok", "ok"],
            False,
            {0: "succeeded", 1: "failed"},
            [
                ("warmup",),
                ("sync", "2"),
                ("commit", "processing", None, False, (("1", "succeeded"), ("2", "failed"))),
                ("commit", "processing", None, False, (("1", "succeeded"), ("2", "succeeded"))),
                ("sync", "3"),
                ("commit", "processing", None, False, (("1", "succeeded"), ("2", "succeeded"))),
                (
                    "commit",
                    "processing",
                    None,
                    False,
                    (("1", "succeeded"), ("2", "succeeded"), ("3", "succeeded")),
                ),
                (
                    "commit",
                    "succeeded",
                    None,
                    True,
                    (("1", "succeeded"), ("2", "succeeded"), ("3", "succeeded")),
                ),
                ("refresh",),
            ],
            ["2", "3"],
        ),
        (
            ["ok"],
            False,
            {0: "succeeded"},
            [
                ("warmup",),
                ("commit", "succeeded", None, True, (("1", "succeeded"),)),
                ("refresh",),
            ],
            [],
        ),
    ],
    ids=["all-succeed", "continue-on-error", "stop-on-error", "resume-skips-succeeded", "all-done"],
)
def test_job_states_writes_and_transaction_order(
    monkeypatch: pytest.MonkeyPatch,
    outcomes: list[str],
    continue_on_error: bool,
    previous: dict[int, str] | None,
    expected_trace: list[tuple[object, ...]],
    expected_called: list[str],
) -> None:
    _job, trace, called = _run(
        monkeypatch, outcomes=outcomes, continue_on_error=continue_on_error, previous=previous
    )
    assert called == expected_called
    assert trace == expected_trace


def test_base_exception_still_records_progress_and_propagates(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    sessions: list[RecordingSession] = []
    with pytest.raises(Interrupted):
        _run(monkeypatch, outcomes=["ok", "interrupt"], continue_on_error=True, sessions=sessions)
    assert sessions[0].trace == [
        ("warmup",),
        ("sync", "1"),
        ("commit", "processing", None, False, ()),
        ("commit", "processing", None, False, (("1", "succeeded"),)),
        ("sync", "2"),
        ("commit", "processing", None, False, (("1", "succeeded"),)),
    ]
