"""Characterization of the phases of ``PostaOnlineBrowserClient.scrape_registered_mails``.

Covers checkpoint resume, contacts/archive/detail ordering, progress emissions,
throttle escalation and the circuit breaker using fakes only (no browser, no network).
"""

from __future__ import annotations

import asyncio
from typing import Any

import pytest

# Importing the existing client test module installs the Playwright stub first.
import test_posta_online_client  # noqa: F401

from posta_online_client import (
    PostaOnlineBrowserClient,
    PostaOnlineCircuitOpen,
    PostaOnlineScrapeConfig,
    PostaOnlineTransientError,
)


class ScriptedClient(PostaOnlineBrowserClient):
    """Client whose remote calls are scripted and recorded in a shared event log."""

    def __init__(
        self,
        config: PostaOnlineScrapeConfig,
        *,
        events: list[str],
        contacts: list[dict[str, Any]] | Exception | None = None,
        archive: list[str] | None = None,
        detail_outcomes: dict[str, list[object]] | None = None,
    ) -> None:
        super().__init__(config)
        self.events = events
        self._contacts = contacts if contacts is not None else [{"id": "contact"}]
        self._archive = archive if archive is not None else []
        self._detail_outcomes = {key: list(value) for key, value in (detail_outcomes or {}).items()}

    async def fetch_contacts(self) -> list[dict[str, Any]]:
        self.events.append("contacts")
        if isinstance(self._contacts, Exception):
            raise self._contacts
        return self._contacts

    async def discover_archive_invii(self) -> list[str]:
        self.events.append("archive")
        return list(self._archive)

    async def fetch_detail_html(self, id_invio: str) -> str:
        self.events.append(f"detail:{id_invio}")
        outcomes = self._detail_outcomes.get(id_invio) or [f"<html>{id_invio}</html>"]
        outcome = outcomes.pop(0) if len(outcomes) > 1 else outcomes[0]
        if isinstance(outcome, Exception):
            raise outcome
        return str(outcome)


def _recorder(events: list[str]) -> tuple[list[dict[str, Any]], Any]:
    payloads: list[dict[str, Any]] = []

    async def record(payload: dict[str, Any]) -> None:
        events.append("progress")
        payloads.append(payload)

    return payloads, record


def _payload(
    *,
    details: list[dict[str, Any]] | None = None,
    contacts: list[dict[str, Any]] | None = None,
    errors: list[dict[str, str]] | None = None,
    archive_ids: list[str] | None = None,
    completed_scopes: list[str] | None = None,
) -> dict[str, Any]:
    return {
        "source": "posta_online_worker",
        "details": details or [],
        "contacts": contacts or [],
        "errors": errors or [],
        "archive_ids": archive_ids or [],
        "completed_scopes": completed_scopes or [],
    }


def test_full_scrape_emits_exact_progress_sequence_and_result() -> None:
    events: list[str] = []
    payloads, record = _recorder(events)
    client = ScriptedClient(
        PostaOnlineScrapeConfig(),
        events=events,
        archive=["A", "B"],
        detail_outcomes={"B": [RuntimeError("detail boom")]},
    )

    result = asyncio.run(client.scrape_registered_mails(progress_callback=record))

    assert events == [
        "contacts",
        "progress",
        "archive",
        "progress",
        "detail:A",
        "progress",
        "detail:B",
        "progress",
    ]
    contacts = [{"id": "contact"}]
    detail_a = {"idInvio": "A", "html": "<html>A</html>"}
    error_b = {"scope": "detail:B", "error": "detail boom"}
    assert payloads == [
        _payload(contacts=contacts, completed_scopes=["contacts"]),
        _payload(
            contacts=contacts, archive_ids=["A", "B"], completed_scopes=["archive", "contacts"]
        ),
        _payload(
            details=[detail_a],
            contacts=contacts,
            archive_ids=["A", "B"],
            completed_scopes=["archive", "contacts", "detail:A"],
        ),
        _payload(
            details=[detail_a],
            contacts=contacts,
            errors=[error_b],
            archive_ids=["A", "B"],
            completed_scopes=["archive", "contacts", "detail:A"],
        ),
    ]
    assert result == payloads[-1]
    assert list(result) == [
        "source",
        "details",
        "contacts",
        "errors",
        "archive_ids",
        "completed_scopes",
    ]
    assert client.throttle.min_delay_ms == 3500
    assert client.throttle.max_delay_ms == 9000


def test_empty_archive_still_marks_scope_and_emits_without_details() -> None:
    events: list[str] = []
    payloads, record = _recorder(events)
    client = ScriptedClient(
        PostaOnlineScrapeConfig(include_contacts=False), events=events, archive=[]
    )

    result = asyncio.run(client.scrape_registered_mails(progress_callback=record))

    assert events == ["archive", "progress"]
    assert payloads == [_payload(completed_scopes=["archive"])]
    assert result == _payload(completed_scopes=["archive"])


def test_shipment_ids_empty_list_triggers_archive_discovery() -> None:
    events: list[str] = []
    client = ScriptedClient(
        PostaOnlineScrapeConfig(include_contacts=False, include_details=False, shipment_ids=[]),
        events=events,
        archive=["Z"],
    )

    result = asyncio.run(client.scrape_registered_mails())

    assert events == ["archive"]
    assert result["archive_ids"] == ["Z"]
    assert result["completed_scopes"] == ["archive"]


def test_shipment_ids_matching_checkpoint_are_accepted_and_copied() -> None:
    events: list[str] = []
    shipment_ids = ["1", "2"]
    client = ScriptedClient(
        PostaOnlineScrapeConfig(include_contacts=False, shipment_ids=shipment_ids),
        events=events,
    )

    result = asyncio.run(
        client.scrape_registered_mails(resume_payload={"archive_ids": [1, "2", " ", ""]})
    )

    assert events == ["detail:1", "detail:2"]
    assert result["archive_ids"] == ["1", "2"]
    assert result["archive_ids"] is not shipment_ids
    assert result["completed_scopes"] == ["detail:1", "detail:2"]


@pytest.mark.parametrize(
    ("shipment_ids", "checkpoint_ids"),
    [(["A"], ["B"]), ([], ["A"]), (["A", "B"], ["B", "A"])],
)
def test_checkpoint_mismatch_raises_before_any_remote_call(
    shipment_ids: list[str], checkpoint_ids: list[str]
) -> None:
    events: list[str] = []
    payloads, record = _recorder(events)
    client = ScriptedClient(PostaOnlineScrapeConfig(shipment_ids=shipment_ids), events=events)

    with pytest.raises(
        ValueError, match=r"^Gli ID del checkpoint Poste non coincidono con quelli richiesti$"
    ):
        asyncio.run(
            client.scrape_registered_mails(
                resume_payload={"archive_ids": checkpoint_ids},
                progress_callback=record,
            )
        )

    assert events == []
    assert payloads == []


def test_non_dict_resume_payload_is_ignored() -> None:
    events: list[str] = []
    client = ScriptedClient(
        PostaOnlineScrapeConfig(include_details=False),
        events=events,
        archive=["A"],
    )

    result = asyncio.run(client.scrape_registered_mails(resume_payload=["not", "a", "dict"]))  # type: ignore[arg-type]

    assert events == ["contacts", "archive"]
    assert result == _payload(
        contacts=[{"id": "contact"}], archive_ids=["A"], completed_scopes=["archive", "contacts"]
    )


def test_checkpoint_filters_entries_and_skips_already_fetched_details() -> None:
    events: list[str] = []
    payloads, record = _recorder(events)
    client = ScriptedClient(PostaOnlineScrapeConfig(include_contacts=False), events=events)
    checkpoint = {
        "archive_ids": ["A", "B", "None", "C", "D"],
        "details": [
            {"idInvio": "A", "html": "cached-A"},
            "not-a-dict",
            {"id_invio": "B", "html": "cached-B"},
            {"html": "no-id"},
        ],
        "contacts": ["ignored"],
        "errors": [
            "ignored",
            {"scope": "detail:C", "error": "old"},
            {"scope": "detail:D", "error": "keep"},
        ],
        "completed_scopes": ["archive", 7],
    }

    result = asyncio.run(
        client.scrape_registered_mails(resume_payload=checkpoint, progress_callback=record)
    )

    assert events == ["detail:C", "progress", "detail:D", "progress"]
    assert result["details"] == [
        {"idInvio": "A", "html": "cached-A"},
        {"id_invio": "B", "html": "cached-B"},
        {"html": "no-id"},
        {"idInvio": "C", "html": "<html>C</html>"},
        {"idInvio": "D", "html": "<html>D</html>"},
    ]
    assert result["contacts"] == []
    # The stale checkpoint error of each detail is removed once that detail succeeds.
    assert payloads[0]["errors"] == [{"scope": "detail:D", "error": "keep"}]
    assert result["errors"] == []
    assert result["completed_scopes"] == ["7", "archive", "detail:C", "detail:D"]


def test_completed_detail_scope_is_skipped_without_emission_and_max_details_applies() -> None:
    events: list[str] = []
    payloads, record = _recorder(events)
    client = ScriptedClient(
        PostaOnlineScrapeConfig(include_contacts=False, max_details=3), events=events
    )

    result = asyncio.run(
        client.scrape_registered_mails(
            resume_payload={"archive_ids": ["A", "B", "C", "D"], "completed_scopes": ["detail:A"]},
            progress_callback=record,
        )
    )

    assert events == ["detail:B", "progress", "detail:C", "progress"]
    assert len(payloads) == 2
    assert [item["idInvio"] for item in result["details"]] == ["B", "C"]
    assert result["completed_scopes"] == ["detail:A", "detail:B", "detail:C"]


def test_contacts_checkpoint_or_scope_skip_fetch_without_emission() -> None:
    for checkpoint in ({"contacts": [{"id": "cached"}]}, {"completed_scopes": ["contacts"]}):
        events: list[str] = []
        payloads, record = _recorder(events)
        client = ScriptedClient(
            PostaOnlineScrapeConfig(include_details=False), events=events, archive=["A"]
        )
        result = asyncio.run(
            client.scrape_registered_mails(
                resume_payload={**checkpoint, "archive_ids": ["A"]}, progress_callback=record
            )
        )
        assert events == []
        assert payloads == []
        assert result["completed_scopes"] == ["contacts"]


def test_suppressed_contacts_error_still_emits_progress() -> None:
    events: list[str] = []
    payloads, record = _recorder(events)
    client = ScriptedClient(
        PostaOnlineScrapeConfig(include_details=False),
        events=events,
        contacts=RuntimeError("contacts boom"),
        archive=["A"],
    )

    result = asyncio.run(client.scrape_registered_mails(progress_callback=record))

    assert events == ["contacts", "progress", "archive", "progress"]
    assert payloads[0] == _payload(errors=[{"scope": "contacts", "error": "contacts boom"}])
    assert result["completed_scopes"] == ["archive"]


def test_contacts_error_without_continue_on_error_raises_before_progress() -> None:
    events: list[str] = []
    payloads, record = _recorder(events)
    client = ScriptedClient(
        PostaOnlineScrapeConfig(continue_on_error=False),
        events=events,
        contacts=RuntimeError("contacts boom"),
    )

    with pytest.raises(RuntimeError, match=r"^contacts boom$"):
        asyncio.run(client.scrape_registered_mails(progress_callback=record))

    assert events == ["contacts"]
    assert payloads == []


def test_transient_error_reset_by_success_does_not_open_circuit() -> None:
    events: list[str] = []
    _payloads, record = _recorder(events)
    client = ScriptedClient(
        PostaOnlineScrapeConfig(include_contacts=False, shipment_ids=["A", "B", "C", "D"]),
        events=events,
        detail_outcomes={
            "A": [PostaOnlineTransientError("HTTP 503")],
            "C": [PostaOnlineTransientError("HTTP 503")],
            "D": [RuntimeError("tabella")],
        },
    )

    result = asyncio.run(client.scrape_registered_mails(progress_callback=record))

    assert events == [
        "detail:A",
        "progress",
        "detail:B",
        "progress",
        "detail:C",
        "progress",
        "detail:D",
        "progress",
    ]
    assert result["errors"] == [
        {"scope": "detail:A", "error": "HTTP 503"},
        {"scope": "detail:C", "error": "HTTP 503"},
        {"scope": "detail:D", "error": "tabella"},
    ]
    # Two transient failures escalate twice; the non transient one does not.
    assert client.throttle.min_delay_ms == int(int(3500 * 1.5) * 1.5)
    assert client.throttle.max_delay_ms == int(int(9000 * 1.5) * 1.5)


def test_non_transient_error_resets_consecutive_transient_counter() -> None:
    events: list[str] = []
    client = ScriptedClient(
        PostaOnlineScrapeConfig(include_contacts=False, shipment_ids=["A", "B", "C", "D"]),
        events=events,
        detail_outcomes={
            "A": [PostaOnlineTransientError("t1")],
            "B": [RuntimeError("hard")],
            "C": [PostaOnlineTransientError("t2")],
            "D": [PostaOnlineTransientError("t3")],
        },
    )

    with pytest.raises(
        PostaOnlineCircuitOpen, match=r"^Poste Online indisponibile dopo due dettagli consecutivi$"
    ):
        asyncio.run(client.scrape_registered_mails())

    assert events == ["detail:A", "detail:B", "detail:C", "detail:D"]


def test_circuit_opens_after_progress_of_second_transient_failure() -> None:
    events: list[str] = []
    payloads, record = _recorder(events)
    client = ScriptedClient(
        PostaOnlineScrapeConfig(include_contacts=False, shipment_ids=["A", "B", "C"]),
        events=events,
        detail_outcomes={
            "A": [PostaOnlineTransientError("x")],
            "B": [PostaOnlineTransientError("y")],
        },
    )

    with pytest.raises(PostaOnlineCircuitOpen):
        asyncio.run(client.scrape_registered_mails(progress_callback=record))

    assert events == ["detail:A", "progress", "detail:B", "progress"]
    assert payloads[-1] == _payload(
        errors=[{"scope": "detail:A", "error": "x"}, {"scope": "detail:B", "error": "y"}],
        archive_ids=["A", "B", "C"],
    )


def test_throttle_escalation_is_capped() -> None:
    events: list[str] = []
    client = ScriptedClient(
        PostaOnlineScrapeConfig(include_contacts=False, shipment_ids=["A"]),
        events=events,
        detail_outcomes={"A": [PostaOnlineTransientError("slow")]},
    )
    client.throttle.min_delay_ms = 25000
    client.throttle.max_delay_ms = 40000

    asyncio.run(client.scrape_registered_mails())

    assert client.throttle.min_delay_ms == 30000
    assert client.throttle.max_delay_ms == 45000


def test_transient_error_without_continue_on_error_raises_without_escalation() -> None:
    events: list[str] = []
    payloads, record = _recorder(events)
    client = ScriptedClient(
        PostaOnlineScrapeConfig(
            include_contacts=False, continue_on_error=False, shipment_ids=["A", "B"]
        ),
        events=events,
        detail_outcomes={"A": [PostaOnlineTransientError("HTTP 502")]},
    )

    with pytest.raises(PostaOnlineTransientError, match=r"^HTTP 502$"):
        asyncio.run(client.scrape_registered_mails(progress_callback=record))

    assert events == ["detail:A"]
    assert payloads == []
    assert client.throttle.min_delay_ms == 3500
    assert client.throttle.max_delay_ms == 9000


def test_progress_callback_failure_propagates() -> None:
    events: list[str] = []
    client = ScriptedClient(
        PostaOnlineScrapeConfig(include_contacts=False, shipment_ids=["A", "B"]), events=events
    )

    async def failing_progress(_payload: dict[str, Any]) -> None:
        events.append("progress")
        raise RuntimeError("progress boom")

    with pytest.raises(RuntimeError, match=r"^progress boom$"):
        asyncio.run(client.scrape_registered_mails(progress_callback=failing_progress))

    assert events == ["detail:A", "progress"]
