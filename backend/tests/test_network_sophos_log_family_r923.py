"""Characterization of the Sophos log family classification (R923)."""

from typing import Any

import pytest

from app.modules.network.router.helpers.firewalls import (
    _classify_sophos_log_family_from_values,
)

EVENT_TYPE_ONLY_CASES: list[tuple[str, str]] = [
    # firewall: only the "firewall." prefix on event_type
    ("firewall.rule", "firewall"),
    ("Firewall.Allowed", "firewall"),
    ("firewall", "firewall"),
    ("x.firewall", "x"),
    ("x.firewall.drop", "x"),
    # vpn: substring anywhere in event_type
    ("remote.vpn", "vpn"),
    ("VPN", "vpn"),
    ("ssl-vpn.tunnel", "vpn"),
    # ips: substring anywhere in event_type
    ("network.ips", "ips"),
    ("IPS", "ips"),
    ("tips.daily", "ips"),
    # authentication: "auth" substring anywhere in event_type
    ("user.auth", "authentication"),
    ("AUTH.login", "authentication"),
    ("oauth", "authentication"),
    ("authentication.failed", "authentication"),
    # system: only the two prefixes on event_type
    ("system_health.cpu", "system"),
    ("System_Health.Memory", "system"),
    ("event.gui.login", "system"),
    ("event.other", "event"),
    ("x.system_health.cpu", "x"),
    ("system.boot", "system"),
    ("system", "system"),
    # content_filtering: only the prefix on event_type
    ("content_filtering.web", "content_filtering"),
    ("Content_Filtering.App", "content_filtering"),
    ("x.content_filtering", "x"),
    ("content_filtering", "content_filtering"),
    # anti-virus: prefix or substring on event_type
    ("anti-virus.scan", "anti-virus"),
    ("Anti-Virus.Scan", "anti-virus"),
    ("mail.anti-virus", "anti-virus"),
    ("anti-virus", "anti-virus"),
    ("antivirus.scan", "antivirus"),
    # fallback: first dotted segment, whole value, or "other"
    ("custom.event", "custom"),
    ("CUSTOM.Event", "custom"),
    ("a.b.c", "a"),
    ("custom", "custom"),
    (".hidden", ""),
    (".", ""),
    ("", "other"),
    # precedence: the first matching family wins
    ("firewall.vpn", "firewall"),
    ("firewall.auth.ips", "firewall"),
    ("vpn.ips", "vpn"),
    ("ips.auth", "ips"),
    ("auth.system_health", "authentication"),
    ("system_health.vpn", "vpn"),
    ("system_health.anti-virus", "system"),
    ("event.gui.auth", "authentication"),
    ("content_filtering.anti-virus", "content_filtering"),
    ("content_filtering.ips", "ips"),
]


@pytest.mark.parametrize(("event_type", "expected"), EVENT_TYPE_ONLY_CASES)
def test_classify_event_type_without_parsed(event_type: str, expected: str) -> None:
    assert _classify_sophos_log_family_from_values(event_type=event_type, parsed=None) == expected


PARSED_CASES: list[tuple[str, Any, str]] = [
    # firewall: log_type only, never log_component
    ("other", {"log_type": "Firewall"}, "firewall"),
    ("other", {"log_type": " Firewall Rule "}, "firewall"),
    ("other", {"log_component": "firewall"}, "other"),
    # vpn: log_type or log_component
    ("other", {"log_type": "VPN"}, "vpn"),
    ("other", {"log_component": " SSL VPN "}, "vpn"),
    # ips: "intrusion" or "ips" in log_type, "ips" in log_component
    ("other", {"log_type": "Intrusion Prevention"}, "ips"),
    ("other", {"log_type": "IPS"}, "ips"),
    ("other", {"log_component": "IPS"}, "ips"),
    ("other", {"log_component": "intrusion"}, "other"),
    # authentication: full word only in parsed fields
    ("other", {"log_type": "Authentication"}, "authentication"),
    ("other", {"log_component": "authentication"}, "authentication"),
    ("other", {"log_type": "auth"}, "other"),
    ("other", {"log_component": "auth"}, "other"),
    # system: log_type or log_component
    ("other", {"log_type": "System"}, "system"),
    ("other", {"log_component": "system health"}, "system"),
    # prefix-only families are not detected from parsed fields
    ("other", {"log_type": "content_filtering"}, "other"),
    ("other", {"log_type": "anti-virus"}, "other"),
    ("other", {"log_component": "anti-virus"}, "other"),
    # falsy, blank, non-string and non-dict parsed values
    ("other", {}, "other"),
    ("other", {"log_type": None, "log_component": None}, "other"),
    ("other", {"log_type": "", "log_component": ""}, "other"),
    ("other", {"log_type": "   ", "log_component": "  "}, "other"),
    ("other", {"log_type": 0, "log_component": False}, "other"),
    ("other", {"log_type": 123, "log_component": 456}, "other"),
    ("", {}, "other"),
    ("", {"log_type": "  "}, "other"),
    ("Custom.Event", {"unrelated": "vpn"}, "custom"),
    ("Custom.Event", ["log_type", "vpn"], "custom"),
    ("Custom.Event", "vpn", "custom"),
    # precedence across event_type and parsed fields
    ("remote.vpn", {"log_type": "firewall"}, "firewall"),
    ("x.y", {"log_type": "vpn", "log_component": "system"}, "vpn"),
    ("x.y", {"log_type": "system", "log_component": "ips"}, "ips"),
    ("user.auth", {"log_component": "vpn"}, "vpn"),
    ("network.ips", {"log_type": "authentication"}, "ips"),
    ("anti-virus.scan", {"log_type": "system"}, "system"),
    ("content_filtering.web", {"log_component": "authentication"}, "authentication"),
    ("firewall.rule", {"log_type": "vpn"}, "firewall"),
]


@pytest.mark.parametrize(("event_type", "parsed", "expected"), PARSED_CASES)
def test_classify_with_parsed_fields(event_type: str, parsed: Any, expected: str) -> None:
    assert _classify_sophos_log_family_from_values(event_type=event_type, parsed=parsed) == expected
