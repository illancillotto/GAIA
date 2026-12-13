"""Characterization of ``_infer_payload_kind`` edge cases (slice R712).

Complements the per-rule table of slice R171: exact keys must match the whole
string, prefixes match any suffix (also empty) but need the trailing dot, and
matching is case- and whitespace-sensitive.
"""

from __future__ import annotations

import pytest

from app.modules.wiki.services import response_composer
from app.modules.wiki.services.response_composer import _infer_payload_kind

EDGE_CASES = [
    ("", None),
    (".", None),
    ("accessi", None),
    ("accessi.nas-users", None),
    ("accessi.nas-users.", "accessi_nas_user_detail"),
    ("accessi.nas-users..x", "accessi_nas_user_detail"),
    ("accessi.nas-users.accessi.shares.1", "accessi_nas_user_detail"),
    ("accessi.shares.rete.devices.1", "accessi_share_detail"),
    ("rete.devices.", "rete_device_detail"),
    ("rete.devices", None),
    ("rete.device.1", None),
    ("ruolo.stats.", None),
    ("ruolo.stats ", None),
    (" ruolo.stats", None),
    ("RUOLO.STATS", None),
    ("Rete.devices.1", None),
    ("utenze.stats.extra", None),
    ("utenze.subjects.utenze.stats", "utenze_subject_detail"),
    ("operazioni.analytics.summary.1", None),
    ("operazioni.analytics.", None),
    ("operazioni.dashboard.pending-approvals.1", None),
    ("operazioni.activities", None),
    ("operazioni.activity-approvals", None),
    ("operazioni.activity-approvals.", "operazioni_activity_approval_detail"),
    ("operazioni.activities.operazioni.activity-approvals.1", "operazioni_activity_detail"),
    ("operazioni.autodoc-sync.", "operazioni_autodoc_sync_status"),
    ("operazioni.autodoc-sync", None),
    ("x.rete.devices.1", None),
    ("riordino.practices.ruolo.stats", "riordino_practice_detail"),
]


@pytest.mark.parametrize(("source_key", "expected_kind"), EDGE_CASES)
def test_infer_payload_kind_edge_cases(source_key: str, expected_kind: str | None) -> None:
    assert _infer_payload_kind(source_key) == expected_kind


def test_payload_kind_rules_do_not_overlap() -> None:
    exact_keys = list(response_composer._EXACT_PAYLOAD_KINDS)
    prefixes = list(response_composer._PREFIX_PAYLOAD_KINDS)

    assert len(exact_keys) == 14
    assert len(prefixes) == 16
    assert [(k, p) for k in exact_keys for p in prefixes if k.startswith(p)] == []
    assert [
        p
        for p in prefixes
        if p.count(".") != 2 or not p.endswith(".") or ".." in p or p.startswith(".")
    ] == []
