from __future__ import annotations

import logging
import sys
import types
import urllib.error
from unittest.mock import Mock, patch

import pytest

from app.modules.wiki.services import openai_client


def test_is_wiki_available_uses_authorization_header(monkeypatch) -> None:
    monkeypatch.setattr(openai_client.settings, "codex_lb_url", "http://wiki-proxy.local/v1")
    monkeypatch.setattr(openai_client.settings, "codex_lb_api_key", "test-api-key")

    response = Mock()
    response.__enter__ = Mock(return_value=response)
    response.__exit__ = Mock(return_value=False)

    with patch("app.modules.wiki.services.openai_client.urllib.request.urlopen", return_value=response) as mocked_urlopen:
        assert openai_client.is_wiki_available() is True

    request = mocked_urlopen.call_args.args[0]
    assert request.full_url == "http://wiki-proxy.local/v1/models"
    assert request.get_header("Authorization") == "Bearer test-api-key"


def test_is_wiki_provider_degraded_error_detects_no_accounts_message() -> None:
    exc = RuntimeError(
        "Error code: 503 - {'error': {'message': 'No available accounts. Service is operating in degraded mode: all upstream accounts are unavailable', 'code': 'no_accounts'}}"
    )

    assert openai_client.is_wiki_provider_degraded_error(exc) is True


def test_is_wiki_provider_degraded_error_ignores_other_errors() -> None:
    exc = RuntimeError("Error code: 503 - temporary upstream timeout")

    assert openai_client.is_wiki_provider_degraded_error(exc) is False


def test_get_openai_client_caches_client(monkeypatch) -> None:
    monkeypatch.setattr(openai_client.settings, "codex_lb_url", "http://wiki-proxy.local/v1")
    monkeypatch.setattr(openai_client.settings, "codex_lb_api_key", "test-api-key")
    openai_client._client = None

    created_clients: list[object] = []

    class FakeOpenAI:
        def __init__(self, **kwargs):
            created_clients.append(kwargs)

    monkeypatch.setitem(sys.modules, "openai", types.SimpleNamespace(OpenAI=FakeOpenAI))

    client_one = openai_client.get_openai_client()
    client_two = openai_client.get_openai_client()

    assert client_one is client_two
    assert created_clients == [{"base_url": "http://wiki-proxy.local/v1", "api_key": "test-api-key"}]
    openai_client._client = None


def test_is_wiki_available_treats_4xx_as_reachable(monkeypatch) -> None:
    monkeypatch.setattr(openai_client.settings, "codex_lb_url", "http://wiki-proxy.local/v1")
    monkeypatch.setattr(openai_client.settings, "codex_lb_api_key", "test-api-key")

    request = urllib.request.Request("http://wiki-proxy.local/v1/models")
    error = urllib.error.HTTPError(request.full_url, 401, "Unauthorized", hdrs=None, fp=None)

    with patch("app.modules.wiki.services.openai_client.urllib.request.urlopen", side_effect=error):
        assert openai_client.is_wiki_available() is True


def test_is_wiki_available_returns_false_on_5xx(monkeypatch) -> None:
    monkeypatch.setattr(openai_client.settings, "codex_lb_url", "http://wiki-proxy.local/v1")
    monkeypatch.setattr(openai_client.settings, "codex_lb_api_key", "test-api-key")

    request = urllib.request.Request("http://wiki-proxy.local/v1/models")
    error = urllib.error.HTTPError(request.full_url, 503, "Unavailable", hdrs=None, fp=None)

    with (
        patch("app.modules.wiki.services.openai_client.urllib.request.urlopen", side_effect=error),
        patch("app.modules.wiki.services.openai_client.is_agent_fallback_enabled", return_value=False),
    ):
        assert openai_client.is_wiki_available() is False


def test_is_wiki_available_uses_agent_fallback_on_5xx(monkeypatch) -> None:
    monkeypatch.setattr(openai_client.settings, "codex_lb_url", "http://wiki-proxy.local/v1")
    monkeypatch.setattr(openai_client.settings, "codex_lb_api_key", "test-api-key")

    request = urllib.request.Request("http://wiki-proxy.local/v1/models")
    error = urllib.error.HTTPError(request.full_url, 503, "Unavailable", hdrs=None, fp=None)

    with (
        patch("app.modules.wiki.services.openai_client.urllib.request.urlopen", side_effect=error),
        patch("app.modules.wiki.services.openai_client.is_agent_fallback_enabled", return_value=True),
    ):
        assert openai_client.is_wiki_available() is True


def test_is_wiki_available_returns_false_on_generic_exception(monkeypatch) -> None:
    monkeypatch.setattr(openai_client.settings, "codex_lb_url", "http://wiki-proxy.local/v1")
    monkeypatch.setattr(openai_client.settings, "codex_lb_api_key", "test-api-key")

    with (
        patch("app.modules.wiki.services.openai_client.urllib.request.urlopen", side_effect=OSError("boom")),
        patch("app.modules.wiki.services.openai_client.is_agent_fallback_enabled", return_value=False),
    ):
        assert openai_client.is_wiki_available() is False


def test_is_wiki_available_retries_transport_errors_before_succeeding(monkeypatch) -> None:
    monkeypatch.setattr(openai_client.settings, "codex_lb_url", "http://wiki-proxy.local/v1")
    monkeypatch.setattr(openai_client.settings, "codex_lb_api_key", "test-api-key")

    response = Mock()
    response.__enter__ = Mock(return_value=response)
    response.__exit__ = Mock(return_value=False)

    with patch(
        "app.modules.wiki.services.openai_client.urllib.request.urlopen",
        side_effect=[OSError("boom"), response],
    ) as mocked_urlopen:
        assert openai_client.is_wiki_available() is True

    assert mocked_urlopen.call_count == 2


def test_is_wiki_available_retries_http_5xx_before_succeeding(monkeypatch) -> None:
    monkeypatch.setattr(openai_client.settings, "codex_lb_url", "http://wiki-proxy.local/v1")
    monkeypatch.setattr(openai_client.settings, "codex_lb_api_key", "test-api-key")

    request = urllib.request.Request("http://wiki-proxy.local/v1/models")
    error = urllib.error.HTTPError(request.full_url, 503, "Unavailable", hdrs=None, fp=None)
    response = Mock()
    response.__enter__ = Mock(return_value=response)
    response.__exit__ = Mock(return_value=False)

    with patch(
        "app.modules.wiki.services.openai_client.urllib.request.urlopen",
        side_effect=[error, response],
    ) as mocked_urlopen:
        assert openai_client.is_wiki_available() is True

    assert mocked_urlopen.call_count == 2


def test_is_wiki_available_uses_agent_fallback_on_generic_exception(monkeypatch) -> None:
    monkeypatch.setattr(openai_client.settings, "codex_lb_url", "http://wiki-proxy.local/v1")
    monkeypatch.setattr(openai_client.settings, "codex_lb_api_key", "test-api-key")

    with (
        patch("app.modules.wiki.services.openai_client.urllib.request.urlopen", side_effect=OSError("boom")),
        patch("app.modules.wiki.services.openai_client.is_agent_fallback_enabled", return_value=True),
    ):
        assert openai_client.is_wiki_available() is True


def test_is_wiki_provider_degraded_error_uses_response_status_code() -> None:
    exc = RuntimeError("Proxy says no available accounts")
    exc.response = types.SimpleNamespace(status_code=503)

    assert openai_client.is_wiki_provider_degraded_error(exc) is True


_MODELS_URL = "http://wiki-proxy.local/v1/models"
_PROBE_PREFIX = "Wiki availability probe"


def _http_error(code: int) -> urllib.error.HTTPError:
    return urllib.error.HTTPError(_MODELS_URL, code, "Unavailable", hdrs=None, fp=None)


def _ok_response() -> Mock:
    response = Mock()
    response.__enter__ = Mock(return_value=response)
    response.__exit__ = Mock(return_value=False)
    return response


@pytest.mark.parametrize(
    ("outcomes", "fallback_env", "expected", "expected_logs", "fallback_calls"),
    [
        pytest.param(
            [_http_error(503), _http_error(502)],
            None,
            False,
            [
                ("INFO", f"retry 2/2 after HTTP 503 on {_MODELS_URL}", None),
                ("WARNING", f"failed with HTTP 502 on {_MODELS_URL}", None),
            ],
            1,
            id="http-http-no-fallback",
        ),
        pytest.param(
            [_http_error(500), _http_error(503)],
            "yes",
            True,
            [
                ("INFO", f"retry 2/2 after HTTP 500 on {_MODELS_URL}", None),
                ("WARNING", f"failed with HTTP 503 on {_MODELS_URL}", None),
                ("WARNING", "falling back to local agent after HTTP 503", None),
            ],
            1,
            id="http-http-fallback",
        ),
        pytest.param(
            [OSError("first"), TimeoutError("second")],
            "0",
            False,
            [("INFO", f"retry 2/2 after transport error on {_MODELS_URL}", 0)],
            1,
            id="transport-transport-no-fallback",
        ),
        pytest.param(
            [OSError("first"), TimeoutError("second")],
            " TRUE ",
            True,
            [
                ("INFO", f"retry 2/2 after transport error on {_MODELS_URL}", 0),
                ("WARNING", "falling back to local agent after transport error", 1),
            ],
            1,
            id="transport-transport-fallback",
        ),
        pytest.param(
            [_http_error(503), OSError("second")],
            "on",
            True,
            [
                ("INFO", f"retry 2/2 after HTTP 503 on {_MODELS_URL}", None),
                ("WARNING", "falling back to local agent after transport error", 1),
            ],
            1,
            id="http-transport-fallback",
        ),
        pytest.param(
            [OSError("first"), _http_error(504)],
            None,
            False,
            [
                ("INFO", f"retry 2/2 after transport error on {_MODELS_URL}", 0),
                ("WARNING", f"failed with HTTP 504 on {_MODELS_URL}", None),
            ],
            1,
            id="transport-http-no-fallback",
        ),
        pytest.param(
            [_http_error(503), _http_error(404)],
            "1",
            True,
            [
                ("INFO", f"retry 2/2 after HTTP 503 on {_MODELS_URL}", None),
                ("WARNING", f"reached codex-lb but got HTTP 404 on {_MODELS_URL}", None),
            ],
            0,
            id="http-then-4xx",
        ),
        pytest.param(
            [_http_error(499)],
            "1",
            True,
            [("WARNING", f"reached codex-lb but got HTTP 499 on {_MODELS_URL}", None)],
            0,
            id="4xx-upper-bound",
        ),
        pytest.param(
            [_http_error(400)],
            None,
            True,
            [("WARNING", f"reached codex-lb but got HTTP 400 on {_MODELS_URL}", None)],
            0,
            id="4xx-lower-bound",
        ),
        pytest.param(
            [_http_error(399), _http_error(500)],
            None,
            False,
            [
                ("INFO", f"retry 2/2 after HTTP 399 on {_MODELS_URL}", None),
                ("WARNING", f"failed with HTTP 500 on {_MODELS_URL}", None),
            ],
            1,
            id="below-4xx-is-failure",
        ),
        pytest.param(
            [OSError("first"), _ok_response()],
            "1",
            True,
            [("INFO", f"retry 2/2 after transport error on {_MODELS_URL}", 0)],
            0,
            id="transport-then-ok",
        ),
        pytest.param([_ok_response()], "1", True, [], 0, id="first-ok"),
    ],
)
def test_is_wiki_available_outcome_and_logs_for_every_probe_sequence(
    monkeypatch, caplog, outcomes, fallback_env, expected, expected_logs, fallback_calls
) -> None:
    monkeypatch.setattr(openai_client.settings, "codex_lb_url", "http://wiki-proxy.local/v1/")
    monkeypatch.setattr(openai_client.settings, "codex_lb_api_key", "test-api-key")
    if fallback_env is None:
        monkeypatch.delenv("WIKI_AGENT_FALLBACK_ENABLED", raising=False)
    else:
        monkeypatch.setenv("WIKI_AGENT_FALLBACK_ENABLED", fallback_env)
    fallback_spy = Mock(wraps=openai_client.is_agent_fallback_enabled)
    monkeypatch.setattr(openai_client, "is_agent_fallback_enabled", fallback_spy)
    urlopen = Mock(side_effect=outcomes)
    monkeypatch.setattr(openai_client.urllib.request, "urlopen", urlopen)

    with caplog.at_level(logging.INFO, logger=openai_client.logger.name):
        assert openai_client.is_wiki_available() is expected

    assert urlopen.call_count == len(outcomes)
    for call in urlopen.call_args_list:
        assert call.args[0].full_url == _MODELS_URL
        assert call.kwargs == {"timeout": 2}
    assert fallback_spy.call_count == fallback_calls
    records = [r for r in caplog.records if r.name == openai_client.logger.name]
    assert [(r.levelname, r.getMessage()) for r in records] == [
        (level, f"{_PROBE_PREFIX} {message}") for level, message, _ in expected_logs
    ]
    for record, (_, _, error_index) in zip(records, expected_logs, strict=True):
        if error_index is None:
            assert record.exc_info is None
        else:
            assert record.exc_info[0] is type(outcomes[error_index])
            assert record.exc_info[1] is outcomes[error_index]
            assert record.exc_info[2] is outcomes[error_index].__traceback__


def test_is_wiki_provider_degraded_error_uses_own_status_code() -> None:
    exc = RuntimeError("Proxy says no available accounts")
    exc.status_code = 503
    exc.response = types.SimpleNamespace(status_code=200)

    assert openai_client.is_wiki_provider_degraded_error(exc) is True
