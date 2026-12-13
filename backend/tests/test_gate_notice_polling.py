import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

from app.scripts import gate_notice_polling as polling

CONFIGURED = SimpleNamespace(
    gate_mobile_gateway_base_url="https://gate.test/", gate_mobile_connector_token="token"
)


def test_starts_the_notice_thread_beside_the_refresh_thread(monkeypatch):
    refresh, notices = Mock(), Mock()
    monkeypatch.setattr(polling, "start_refresh_polling", lambda _stop: refresh)
    monkeypatch.setattr(polling.threading, "Thread", Mock(return_value=notices))
    monkeypatch.setattr(polling, "settings", CONFIGURED)
    stop = Mock()
    assert polling.start_gate_polling(stop) == [refresh, notices]
    notices.start.assert_called_once()
    assert polling.threading.Thread.call_args.kwargs["name"] == "gate-notices"


def test_nothing_starts_without_gateway_configuration(monkeypatch):
    monkeypatch.setattr(polling, "start_refresh_polling", lambda _stop: None)
    monkeypatch.setattr(
        polling,
        "settings",
        SimpleNamespace(gate_mobile_gateway_base_url="", gate_mobile_connector_token=""),
    )
    assert polling.start_gate_polling(Mock()) == []


def test_notices_are_polled_every_30_seconds_and_survive_errors(monkeypatch):
    calls = []

    async def poll():
        calls.append(len(calls))
        if len(calls) == 1:
            raise RuntimeError("temporary")

    monkeypatch.setattr(polling, "_poll_notices", poll)
    stop = Mock()
    stop.is_set.side_effect = [False, False, True]
    stop.wait.return_value = False
    polling._run_notices(stop)
    assert calls == [0, 1]
    stop.wait.assert_called_with(30)
    stop.is_set.side_effect = [False]
    stop.wait.return_value = True
    polling._run_notices(stop)
    assert len(calls) == 3


def test_poll_uses_its_own_session_and_connector_token(monkeypatch):
    db = Mock()
    db.__enter__ = Mock(return_value=db)
    db.__exit__ = Mock()
    client = Mock()
    client.__aenter__ = AsyncMock(return_value=client)
    client.__aexit__ = AsyncMock()
    factory = Mock(return_value=client)
    notices = AsyncMock()
    monkeypatch.setattr(polling, "SessionLocal", lambda: db)
    monkeypatch.setattr(polling.httpx, "AsyncClient", factory)
    monkeypatch.setattr(polling, "process_notice_commands", notices)
    monkeypatch.setattr(polling, "settings", CONFIGURED)
    asyncio.run(polling._poll_notices())
    assert factory.call_args.kwargs["base_url"] == "https://gate.test"
    notices.assert_awaited_once_with(db, client, {"Authorization": "Bearer token"})
