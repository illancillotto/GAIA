"""Characterization of BonificaUsersClient._fetch_users (R419).

Everything runs against a fake HTTP transport and a fake session manager:
no network and no real portal are involved.
"""

from __future__ import annotations

import asyncio
from types import SimpleNamespace

import httpx
import pytest

from app.modules.elaborazioni.bonifica_oristanese.apps.users.client import (
    BonificaUsersClient,
    _field_text,
)


def _link(wc_id: object) -> str:
    return f'<a href="/users/{wc_id}">Scheda</a>'


class FakeSessionManager:
    def __init__(self, pages: dict[tuple[str, int], dict], details: dict[str, str]) -> None:
        self.pages = pages
        self.details = details
        self.requests: list[tuple[str, str, str, str, str, str, str]] = []
        self.detail_paths: list[str] = []
        self.active = 0
        self.max_active = 0
        self._client = httpx.AsyncClient(transport=httpx.MockTransport(self._handle))

    def _handle(self, request: httpx.Request) -> httpx.Response:
        params = request.url.params
        self.requests.append(
            (
                request.method,
                str(request.url.copy_with(query=None)),
                params["filter_role"],
                params["filter_enabled"],
                params["start"],
                params["length"],
                params["draw"],
            )
        )
        payload = self.pages.get((params["filter_role"], int(params["start"])))
        if payload is None:
            return httpx.Response(500, json={"error": "boom"})
        return httpx.Response(200, json=payload)

    def get_http_client(self) -> httpx.AsyncClient:
        return self._client

    def resolve_url(self, path: str) -> str:
        return f"https://wc.test{path}"

    async def fetch_page(self, path: str) -> SimpleNamespace:
        self.detail_paths.append(path)
        self.active += 1
        self.max_active = max(self.max_active, self.active)
        try:
            await asyncio.sleep(0.001)
            if path not in self.details:
                raise RuntimeError(f"detail failed for {path}")
            return SimpleNamespace(text=self.details[path])
        finally:
            self.active -= 1


def _detail(wc_id: int, role: str | None = None) -> str:
    role_input = f'<input name="role" value="{role}">' if role is not None else ""
    return f"""
    <form>
      <input name="username" value="user-{wc_id}">
      <input name="enabled" value="1">
      {role_input}
    </form>
    """


@pytest.fixture(autouse=True)
def _no_delays(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("app.core.config.settings.wc_sync_detail_delay_ms", 0)
    monkeypatch.setattr("app.core.config.settings.wc_sync_request_delay_ms", 0)
    monkeypatch.setattr("app.core.config.settings.wc_sync_user_detail_concurrency", 1)


def _run(manager: FakeSessionManager, **kwargs):
    client = BonificaUsersClient(manager)  # type: ignore[arg-type]
    return asyncio.run(client._fetch_users(**kwargs))


def test_fetch_users_requests_dedup_parse_and_exclusion() -> None:
    pages = {
        ("30", 0): {
            "recordsTotal": 300,
            "data": [
                "not-a-row",
                ["", "Corto", "", ""],
                ["", "Senza link", "", "", "nessun link"],
                ["", "Link non numerico", "", "", _link("abc")],
                ["", "Acquaiolo", "", "", _link(101)],
                ["", "Duplicato stesso ruolo", "", "", _link(101)],
            ],
        },
        ("30", 250): {
            "recordsTotal": 300,
            "data": [["", " CONSORZIATO ", "", "", _link(104)]],
        },
        ("49", 0): {
            "recordsTotal": 3,
            "data": [
                ["", "Operatore", "", "", _link(102)],
                ["", "Duplicato altro ruolo", "", "", _link(101)],
                ["", "", "", "", _link(103)],
            ],
        },
    }
    details = {
        "/users/101": _detail(101),
        "/users/102": _detail(102, role="Consorziato"),
        "/users/103": _detail(103),
        "/users/104": _detail(104),
    }
    manager = FakeSessionManager(pages, details)

    rows, total = _run(manager, filter_roles=["30", "49"], exclude_role=" Consorziato ")

    url = "https://wc.test/users/list"
    assert manager.requests == [
        ("GET", url, "30", "", "0", "250", "1"),
        ("GET", url, "30", "", "250", "250", "2"),
        ("GET", url, "49", "", "0", "250", "1"),
    ]
    assert manager.detail_paths == ["/users/101", "/users/104", "/users/102", "/users/103"]
    assert total == 4
    assert [(row.wc_id, row.username, row.role) for row in rows] == [
        (101, "user-101", "Acquaiolo"),
        (103, "user-103", None),
    ]
    assert all(row.enabled for row in rows)


def test_fetch_users_without_exclusion_keeps_every_parsed_row() -> None:
    pages = {
        ("3", 0): {
            "recordsTotal": 2,
            "data": [
                ["", "Consorziato", "", "", _link(201)],
                ["", "Consorziato", "", "", _link(202)],
            ],
        }
    }
    details = {"/users/201": _detail(201), "/users/202": _detail(202, role="Altro")}
    manager = FakeSessionManager(pages, details)

    rows, total = _run(manager, filter_roles=["3"])

    assert total == 2
    assert [(row.wc_id, row.role) for row in rows] == [(201, "Consorziato"), (202, "Altro")]


def test_fetch_users_with_no_roles_makes_no_requests() -> None:
    manager = FakeSessionManager({}, {})

    assert _run(manager, filter_roles=[], exclude_role="consorziato") == ([], 0)
    assert manager.requests == []
    assert manager.detail_paths == []


@pytest.mark.parametrize(("configured", "expected"), [(0, 1), (-5, 1), (2, 2)])
def test_fetch_users_detail_concurrency_is_at_least_one(
    monkeypatch: pytest.MonkeyPatch, configured: int, expected: int
) -> None:
    monkeypatch.setattr("app.core.config.settings.wc_sync_user_detail_concurrency", configured)
    pages = {
        ("1", 0): {"recordsTotal": 3, "data": [["", "R", "", "", _link(i)] for i in (1, 2, 3)]}
    }
    details = {f"/users/{i}": _detail(i) for i in (1, 2, 3)}
    manager = FakeSessionManager(pages, details)

    rows, total = _run(manager, filter_roles=["1"])

    assert total == 3
    assert [row.wc_id for row in rows] == [1, 2, 3]
    assert manager.max_active == expected


def test_fetch_users_propagates_http_errors_without_retry() -> None:
    manager = FakeSessionManager({}, {})

    with pytest.raises(httpx.HTTPStatusError):
        _run(manager, filter_roles=["30"])

    assert manager.requests == [("GET", "https://wc.test/users/list", "30", "", "0", "250", "1")]
    assert manager.detail_paths == []


def test_fetch_users_propagates_detail_errors_without_retry() -> None:
    pages = {("30", 0): {"recordsTotal": 1, "data": [["", "R", "", "", _link(9)]]}}
    manager = FakeSessionManager(pages, {})

    with pytest.raises(RuntimeError, match="detail failed for /users/9"):
        _run(manager, filter_roles=["30"])

    assert manager.detail_paths == ["/users/9"]


def test_field_text_skips_empty_and_non_text_values() -> None:
    fields = {
        "empty_list": [],
        "blank_list": ["  "],
        "flag": True,
        "blank": " ",
        "listed": ["<b>Val</b>"],
    }

    assert (
        _field_text(fields, "missing", "empty_list", "blank_list", "flag", "blank", "listed")
        == "Val"
    )
    assert _field_text(fields, "missing", "empty_list", "blank_list", "flag", "blank") is None


def test_parse_user_row_rejects_malformed_rows_without_detail_requests() -> None:
    manager = FakeSessionManager({}, {})
    client = BonificaUsersClient(manager)  # type: ignore[arg-type]

    assert asyncio.run(client._parse_user_row("row")) is None
    assert asyncio.run(client._parse_user_row(["", "", "", ""])) is None
    assert asyncio.run(client._parse_user_row(["", "", "", "", "nessun link"])) is None
    assert manager.detail_paths == []


def test_public_fetchers_pass_configured_roles(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("app.core.config.settings.wc_sync_users_role_ids", "30,49")
    monkeypatch.setattr("app.core.config.settings.wc_sync_consorziati_role_id", "3")
    calls: list[dict] = []

    async def fake_fetch_users(self, **kwargs):
        calls.append(kwargs)
        return [], 0

    monkeypatch.setattr(BonificaUsersClient, "_fetch_users", fake_fetch_users)
    client = BonificaUsersClient(FakeSessionManager({}, {}))  # type: ignore[arg-type]

    assert asyncio.run(client.fetch_users()) == ([], 0)
    assert asyncio.run(client.fetch_consorziati()) == ([], 0)
    assert calls == [
        {"filter_roles": ["30", "49"], "exclude_role": "consorziato"},
        {"filter_roles": ["3"]},
    ]
