"""Characterization of matching._current_base_match_data (R652).

Synthetic fakes only: the DB double returns the latest utenza and the current
occupancy in query order, and the anagrafica helpers are replaced by recorders
so the cascade identity -> cert context -> utenza fallback and the status
lookup are pinned call by call.
"""

from __future__ import annotations

from types import SimpleNamespace

import pytest

from app.modules.catasto.routes.anagrafica import matching

CTX_FULL = ("165", "1", "2", "3")
CTX_PARTIAL = ("165", None, "2", "3")
CTX_EMPTY = (None, None, None, None)


class _Result:
    def __init__(self, value: object) -> None:
        self.value = value

    def scalars(self) -> _Result:
        return self

    def first(self) -> object:
        return self.value


class _DB:
    def __init__(self, latest: object, occupancy: object) -> None:
        self.results = [_Result(latest), _Result(occupancy)]

    def execute(self, statement: object) -> _Result:
        return self.results.pop(0)


def _install(monkeypatch: pytest.MonkeyPatch, case: dict[str, object]) -> list[tuple]:
    calls: list[tuple] = []

    def summary_from_record(row: object) -> object:
        calls.append(("summary_record", row))
        return None if row is None else ("record", row.cco)

    def summary_from_occupancy(occ: object) -> object:
        calls.append(("summary_occupancy", occ))
        return None if occ is None else ("occupancy", occ.cco)

    def resolve_ctx(db: object, p: object, cco: object, latest: object, occ: object) -> tuple:
        calls.append(("resolve_ctx", cco, latest, occ))
        return case["ctx"]

    def by_identity(db: object, latest: object) -> list[str]:
        calls.append(("identity", latest))
        return list(case["identity"])

    def from_cert(db: object, **kwargs: object) -> list[str]:
        calls.append(("cert", kwargs))
        return list(case["cert"])

    def fallback(row: object) -> object:
        calls.append(("fallback", row))
        return case["fallback"]

    def status(db: object, **kwargs: object) -> tuple:
        calls.append(("status", kwargs))
        return ("ruolo", "cnc")

    monkeypatch.setattr(matching, "_utenza_summary_from_record", summary_from_record)
    monkeypatch.setattr(matching, "_utenza_summary_from_occupancy", summary_from_occupancy)
    monkeypatch.setattr(matching, "_resolve_particella_cert_context", resolve_ctx)
    monkeypatch.setattr(matching, "_load_base_intestatari_by_identity", by_identity)
    monkeypatch.setattr(matching, "_load_intestatari_from_cert_context", from_cert)
    monkeypatch.setattr(matching, "_intestatario_response_from_utenza_record", fallback)
    monkeypatch.setattr(matching, "_load_cert_status_from_context", status)
    return calls


LATEST = SimpleNamespace(cco="0100", codice_fiscale="CF")
LATEST_NO_CCO = SimpleNamespace(cco=None, codice_fiscale="CF")
LATEST_SENTINEL = SimpleNamespace(cco="014099999", codice_fiscale="CF")
OCC = SimpleNamespace(cco="0200")


def _ctx_kwargs(ctx: tuple) -> dict[str, object]:
    return {"com": ctx[0], "pvc": ctx[1], "fra": ctx[2], "ccs": ctx[3]}


CASES = [
    # id, latest, occ, live, ctx, identity, cert, fallback, expected owners, expected cco,
    # expected chain of intestatari calls after resolve_ctx
    ("live", LATEST, OCC, True, CTX_FULL, ["I"], ["C"], "F", [], "0100", []),
    ("identity", LATEST, OCC, False, CTX_FULL, ["I"], ["C"], "F", ["I"], "0100", ["identity"]),
    ("cert", LATEST, OCC, False, CTX_FULL, [], ["C"], "F", ["C"], "0100", ["identity", "cert"]),
    (
        "fallback",
        LATEST,
        OCC,
        False,
        CTX_FULL,
        [],
        [],
        "F",
        ["F"],
        "0100",
        ["identity", "cert", "fallback"],
    ),
    (
        "fallback-none",
        LATEST,
        None,
        False,
        CTX_FULL,
        [],
        [],
        None,
        [],
        "0100",
        ["identity", "cert", "fallback"],
    ),
    ("no-latest", None, OCC, False, CTX_FULL, [], [], "F", [], "0200", ["identity", "cert"]),
    (
        "latest-without-cco",
        LATEST_NO_CCO,
        OCC,
        False,
        CTX_PARTIAL,
        [],
        ["C"],
        "F",
        ["C"],
        "0200",
        ["identity", "cert"],
    ),
    (
        "sentinel",
        LATEST_SENTINEL,
        OCC,
        False,
        CTX_FULL,
        [],
        ["C"],
        "F",
        ["F"],
        "014099999",
        ["identity", "fallback"],
    ),
    (
        "no-cco",
        LATEST_NO_CCO,
        None,
        False,
        CTX_EMPTY,
        [],
        ["C"],
        "F",
        ["F"],
        None,
        ["identity", "fallback"],
    ),
    ("nothing", None, None, False, CTX_EMPTY, [], ["C"], "F", [], None, ["identity"]),
]


@pytest.mark.parametrize(
    ("latest", "occ", "live", "ctx", "identity", "cert", "fallback", "owners", "cco", "chain"),
    [case[1:] for case in CASES],
    ids=[case[0] for case in CASES],
)
def test_current_base_match_data_cascade(
    monkeypatch: pytest.MonkeyPatch,
    latest: object,
    occ: object,
    live: bool,
    ctx: tuple,
    identity: list[str],
    cert: list[str],
    fallback: object,
    owners: list[str],
    cco: str | None,
    chain: list[str],
) -> None:
    case = {"ctx": ctx, "identity": identity, "cert": cert, "fallback": fallback}
    calls = _install(monkeypatch, case)
    p = SimpleNamespace(id="particella")

    summary, intestatari, cert_context, status = matching._current_base_match_data(
        _DB(latest, occ), p, live_authoritative=live
    )

    expected_summary = (
        ("record", latest.cco)
        if latest is not None
        else (("occupancy", occ.cco) if occ is not None else None)
    )
    assert summary == expected_summary
    assert intestatari == owners
    assert cert_context == ctx
    head = [("summary_record", latest)]
    if latest is None:
        head.append(("summary_occupancy", occ))
    head.append(("resolve_ctx", cco, latest, occ))
    assert calls[: len(head)] == head
    tail = calls[len(head) :]
    assert [call[0] for call in tail] == [*chain, *([] if live else ["status"])]
    for call in tail:
        if call[0] == "identity":
            assert call == ("identity", latest)
        if call[0] == "cert":
            assert call == ("cert", {"cco": cco, **_ctx_kwargs(ctx)})
        if call[0] == "fallback":
            assert call == ("fallback", latest)
    if live:
        assert status == (None, None)
    else:
        assert status == ("ruolo", "cnc")
        status_cco = cco if all(ctx[:3]) else None
        assert tail[-1] == ("status", {"cco": status_cco, **_ctx_kwargs(ctx)})
