"""Characterization of HTTP enrichment probing (R747).

Only fake httpx clients are used: no real network connection is opened.
"""

from types import SimpleNamespace
from unittest.mock import MagicMock, call

import pytest

from app.modules.network import services

USER_AGENT = {"User-Agent": "GAIA-Network-Monitor/1.0"}


def _fake_httpx(monkeypatch, responses):
    client = MagicMock()
    get = client.return_value.__enter__.return_value.get
    get.side_effect = responses
    monkeypatch.setattr(services, "httpx", SimpleNamespace(Client=client))
    return client, get


def _page(text, server=None, status_code=200):
    headers = {"server": server} if server else {}
    return SimpleNamespace(status_code=status_code, text=text, headers=headers)


@pytest.mark.parametrize(
    ("open_ports", "expected_urls", "expected_source"),
    [
        ((port for port in [22, 443]), ["https://10.0.0.9:443/"], "https:443"),
        ([443, 80], ["http://10.0.0.9:80/"], "http:80"),
        ([80], ["http://10.0.0.9:80/"], "http:80"),
    ],
)
def test_http_probe_order_follows_scheme_table(
    monkeypatch, open_ports, expected_urls, expected_source
):
    client, get = _fake_httpx(monkeypatch, [_page("<title>Router</title>")])
    result = services._resolve_http_metadata("10.0.0.9", open_ports)
    assert [entry.args[0] for entry in get.call_args_list] == expected_urls
    assert get.call_args_list == [call(url, headers=USER_AGENT) for url in expected_urls]
    assert client.call_args_list == [
        call(
            follow_redirects=True,
            verify=False,
            timeout=services.settings.network_enrichment_timeout_seconds,
        )
    ]
    assert result == services.EnrichmentMetadata(
        model_name="Router",
        metadata_sources={"http_title": "Router", "http": expected_source},
        http_title="Router",
    )


@pytest.mark.parametrize("open_ports", [[], [22, 8080, 161], (port for port in [21])])
def test_http_probe_skips_ports_without_web_scheme(monkeypatch, open_ports):
    client, get = _fake_httpx(monkeypatch, [])
    assert services._resolve_http_metadata("10.0.0.9", open_ports) == services.EnrichmentMetadata()
    client.assert_not_called()
    get.assert_not_called()


def test_http_metadata_sources_keep_insertion_order(monkeypatch):
    landing = _page('<meta http-equiv="refresh" content="0;url=/status.html">')
    status = _page(
        '<title>Canon MF Office</title><span id="deviceName">Front desk</span>',
        server="Canon HTTP Server",
    )
    _, get = _fake_httpx(monkeypatch, [landing, status])
    result = services._resolve_http_metadata("10.0.0.9", [80, 443])
    assert get.call_args_list == [
        call("http://10.0.0.9:80/", headers=USER_AGENT),
        call("http://10.0.0.9:80/status.html", headers=USER_AGENT),
    ]
    assert list(result.metadata_sources.items()) == [
        ("http_title", "Canon MF Office"),
        ("http_device_name", "Front desk"),
        ("http_server", "Canon HTTP Server"),
        ("http_refresh_target", "/status.html"),
        ("http", "http:80"),
    ]
    assert (result.vendor, result.operating_system) == ("Canon", "Embedded/Web appliance")
    assert (result.http_title, result.http_server) == ("Canon MF Office", "Canon HTTP Server")


@pytest.mark.parametrize(
    ("text", "server", "expected_sources"),
    [
        ("", None, None),
        ("", "nginx", {"http_server": "nginx", "http": "http:80"}),
        (
            '<span id="deviceName">Lab</span>',
            None,
            {"http_device_name": "Lab", "http": "http:80"},
        ),
    ],
)
def test_http_metadata_sources_only_for_present_values(monkeypatch, text, server, expected_sources):
    _fake_httpx(monkeypatch, [_page(text, server=server)])
    result = services._resolve_http_metadata("10.0.0.9", [80])
    assert result.metadata_sources == expected_sources
