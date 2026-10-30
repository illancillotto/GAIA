"""Characterization of HTTP enrichment sources and fallbacks (R1051).

Only fake httpx clients are used: no real network connection is opened.
"""

from types import SimpleNamespace
from unittest.mock import MagicMock, call

import pytest

from app.modules.network import services

USER_AGENT = {"User-Agent": "GAIA-Network-Monitor/1.0"}
REFRESH = '<meta http-equiv="refresh" content="0;url={target}">'


def _fake_httpx(monkeypatch, responses):
    client = MagicMock()
    get = client.return_value.__enter__.return_value.get
    get.side_effect = responses
    monkeypatch.setattr(services, "httpx", SimpleNamespace(Client=client))
    return get


def _page(text, server=None, status_code=200):
    headers = {"server": server} if server else {}
    return SimpleNamespace(status_code=status_code, text=text, headers=headers)


@pytest.mark.parametrize(
    ("responses", "expected_urls", "expected_title", "expected_sources"),
    [
        pytest.param(
            [_page(REFRESH.format(target="http://10.0.0.7/ui")), _page("<title>Switch</title>")],
            ["http://10.0.0.9:80/", "http://10.0.0.7/ui"],
            "Switch",
            {
                "http_title": "Switch",
                "http_refresh_target": "http://10.0.0.7/ui",
                "http": "http:80",
            },
            id="absolute-refresh-followed",
        ),
        pytest.param(
            [
                _page(REFRESH.format(target="/err") + "<title>Landing</title>"),
                _page("<title>Boom</title>", status_code=500),
            ],
            ["http://10.0.0.9:80/", "http://10.0.0.9:80/err"],
            "Landing",
            {"http_title": "Landing", "http_refresh_target": "/err", "http": "http:80"},
            id="refresh-5xx-keeps-landing",
        ),
        pytest.param(
            [_page(REFRESH.format(target="/down")), RuntimeError("refresh failed")],
            ["http://10.0.0.9:80/", "http://10.0.0.9:80/down"],
            None,
            {"http_refresh_target": "/down", "http": "http:80"},
            id="refresh-error-keeps-landing",
        ),
        pytest.param(
            [RuntimeError("http down"), _page("<title>Secure</title>")],
            ["http://10.0.0.9:80/", "https://10.0.0.9:443/"],
            "Secure",
            {"http_title": "Secure", "http": "https:443"},
            id="http-error-falls-back-to-https",
        ),
    ],
)
def test_http_probe_fallbacks(
    monkeypatch, responses, expected_urls, expected_title, expected_sources
):
    get = _fake_httpx(monkeypatch, responses)
    result = services._resolve_http_metadata("10.0.0.9", [80, 443])
    assert get.call_args_list == [call(url, headers=USER_AGENT) for url in expected_urls]
    assert result.http_title == expected_title
    assert result.metadata_sources == expected_sources


@pytest.mark.parametrize(
    ("text", "expected_sources"),
    [
        ("", None),
        ("<title> </title>", None),
        ("<title>Cam</title>", {"http_title": "Cam", "http": "http:80"}),
    ],
)
def test_http_metadata_sources_none_when_nothing_found(monkeypatch, text, expected_sources):
    _fake_httpx(monkeypatch, [_page(text)])
    result = services._resolve_http_metadata("10.0.0.9", [80])
    assert result.metadata_sources == expected_sources
    assert result == services.EnrichmentMetadata(
        model_name=None if expected_sources is None else "Cam",
        metadata_sources=expected_sources,
        http_title=None if expected_sources is None else "Cam",
    )


def test_http_probe_all_schemes_failing_returns_empty(monkeypatch):
    get = _fake_httpx(monkeypatch, [RuntimeError("a"), RuntimeError("b")])
    assert services._resolve_http_metadata("10.0.0.9", [443, 80]) == services.EnrichmentMetadata()
    assert get.call_count == 2


def test_http_probe_without_httpx_returns_empty(monkeypatch):
    monkeypatch.setattr(services, "httpx", None)
    assert services._resolve_http_metadata("10.0.0.9", [80]) == services.EnrichmentMetadata()
