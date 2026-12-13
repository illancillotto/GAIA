"""Characterization of ``_CapacitasLiveResolver.enrich_match`` and live hydration.

Every Capacitas interaction goes through a fake client: no login, no credential,
no network. The tests pin the order of the live sync / rebuild / certificate
calls, the arguments sent to the client and the resulting match payload.
"""

from __future__ import annotations

import asyncio
import logging
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest

from app.modules.catasto.routes.anagrafica import resolvers
from app.modules.elaborazioni.capacitas.models import (
    CapacitasIntestatario,
    CapacitasTerrenoCertificato,
    CapacitasTerrenoRow,
)
from app.schemas.catasto_phase1 import (
    CatAnagraficaMatch,
    CatAnagraficaUtenzaSummary,
    CatIntestatarioResponse,
)

PARAMS = ("CCO1", "165", "080", "38", "00000")
OWNER_IDS = {
    "A": UUID("00000000-0000-0000-0000-00000000000a"),
    "B": UUID("00000000-0000-0000-0000-00000000000b"),
    "NOCF": UUID("00000000-0000-0000-0000-0000000000cf"),
}


class _FakeClient:
    def __init__(self, events: list[tuple], certificato: object) -> None:
        self.events = events
        self.certificato = certificato

    async def fetch_certificato(self, **kwargs: str) -> CapacitasTerrenoCertificato:
        self.events.append(("client.fetch_certificato", kwargs))
        if isinstance(self.certificato, Exception):
            raise self.certificato
        return self.certificato


def _owner(key: str) -> CatIntestatarioResponse:
    return CatIntestatarioResponse(
        id=OWNER_IDS[key],
        codice_fiscale="" if key == "NOCF" else key,
        denominazione=f"Owner {key}",
        tipo="PG",
        cognome=None,
        nome=None,
        data_nascita=None,
        luogo_nascita=None,
        indirizzo=None,
        comune_residenza=None,
        cap=None,
        email=None,
        telefono=None,
        ragione_sociale=f"Owner {key}",
        source="test",
        last_verified_at=None,
        deceduto=False,
    )


def _match(tag: str, *, utenza: bool, skip: bool = False) -> CatAnagraficaMatch:
    match = CatAnagraficaMatch(
        particella_id=uuid4(),
        unit_id=uuid4() if skip else None,
        foglio="1",
        particella="2",
        utenza_latest=CatAnagraficaUtenzaSummary(id=uuid4(), cco="CCO1") if utenza else None,
        stato_ruolo="old-ruolo",
        stato_cnc="old-cnc",
    )
    match.note = "Presenti dati non aggiornati/storici del sub: 3" if skip else tag
    return match


def _cert(owners: list[str] | None, *, ruolo: str | None = "R", cnc: str | None = "C") -> object:
    if owners is None:
        return None
    return CapacitasTerrenoCertificato(
        ruolo_status=ruolo,
        utenza_status=cnc,
        intestatari=[CapacitasIntestatario(codice_fiscale=cf) for cf in owners],
    )


def _wire(
    monkeypatch: pytest.MonkeyPatch,
    *,
    syncs: list[bool],
    cert_params: list[tuple | None],
    certificato: object,
    owners: dict[str, str | None],
) -> tuple[resolvers._CapacitasLiveResolver, list[tuple], list[CatAnagraficaMatch]]:
    events: list[tuple] = []
    rebuilt: list[CatAnagraficaMatch] = []
    resolver = resolvers._CapacitasLiveResolver(SimpleNamespace())
    client = _FakeClient(events, certificato)
    sync_answers = iter(syncs)
    param_answers = iter(cert_params)

    async def ensure_client() -> _FakeClient:
        events.append(("ensure_client",))
        return client

    async def sync(p: object) -> bool:
        events.append(("sync", p.id))
        return next(sync_answers)

    def build_match(
        db: object, p: object, *, presente_in_catasto_consorzio: bool
    ) -> CatAnagraficaMatch:
        events.append(("build_match", p.id, presente_in_catasto_consorzio))
        built = _match(f"rebuilt-{len(rebuilt)}", utenza=True)
        rebuilt.append(built)
        return built

    def presence(db: object, ids: set) -> set:
        events.append(("presence", tuple(ids)))
        return set(ids)

    def resolve_cert_params(p: object, match: CatAnagraficaMatch) -> tuple | None:
        events.append(("cert_params", match.note))
        return next(param_answers)

    async def resolve_intestatario(value: CapacitasIntestatario) -> CatIntestatarioResponse | None:
        events.append(("intestatario", value.codice_fiscale))
        key = owners.get(value.codice_fiscale)
        return None if key is None else _owner(key)

    monkeypatch.setattr(resolver, "_ensure_client", ensure_client)
    monkeypatch.setattr(resolver, "_sync_particella_from_live_terreni", sync)
    monkeypatch.setattr(resolver, "_resolve_cert_params", resolve_cert_params)
    monkeypatch.setattr(resolver, "_resolve_intestatario", resolve_intestatario)
    monkeypatch.setattr(resolvers, "_build_match", build_match)
    monkeypatch.setattr(resolvers, "_load_consorzio_presence_by_particella_ids", presence)
    return resolver, events, rebuilt


def _payload(match: CatAnagraficaMatch) -> dict:
    return {
        "note": match.note,
        "cert": (match.cert_com, match.cert_pvc, match.cert_fra, match.cert_ccs),
        "stato": (match.stato_ruolo, match.stato_cnc),
        "intestatari": [item.denominazione for item in match.intestatari],
        "presente": match.presente_in_catasto_consorzio,
    }


FETCH = (
    "client.fetch_certificato",
    {"cco": "CCO1", "com": "165", "pvc": "080", "fra": "38", "ccs": "00000"},
)
CERT_SET = ("165", "080", "38", "00000")
NO_CERT = (None, None, None, None)
OLD_STATO = ("old-ruolo", "old-cnc")
OWNER_MAP = {"A": "A", "A2": "A", "B": "B", "X": "NOCF", "N": None}

ENRICH_CASES = [
    pytest.param(
        dict(
            utenza=False, skip=False, syncs=[True], params=[PARAMS], cert=["N", "A", "A2", "B", "X"]
        ),
        [
            "sync",
            "presence",
            "build_match",
            "cert_params:rebuilt-0",
            "ensure_client",
            "fetch",
            "intestatario:N",
            "intestatario:A",
            "intestatario:A2",
            "intestatario:B",
            "intestatario:X",
        ],
        {
            "note": "rebuilt-0",
            "cert": CERT_SET,
            "stato": ("R", "C"),
            "intestatari": ["Owner A", "Owner B", "Owner NOCF"],
            "presente": True,
        },
        ["Capacitas live terreni sync riuscita: "],
        id="first-sync-rebuild-and-owner-dedup",
    ),
    pytest.param(
        dict(utenza=False, skip=False, syncs=[False, False], params=[None], cert=None),
        ["sync", "cert_params:orig", "sync"],
        {"note": "orig", "cert": NO_CERT, "stato": OLD_STATO, "intestatari": [], "presente": False},
        ["Capacitas live contesto certificato mancante: "],
        id="no-context-both-syncs-fail",
    ),
    pytest.param(
        dict(
            utenza=False,
            skip=False,
            syncs=[False, True],
            params=[None, PARAMS],
            cert=[],
            ruolo=None,
            cnc="C2",
        ),
        [
            "sync",
            "cert_params:orig",
            "sync",
            "presence",
            "build_match",
            "cert_params:rebuilt-0",
            "ensure_client",
            "fetch",
        ],
        {
            "note": "rebuilt-0",
            "cert": CERT_SET,
            "stato": ("old-ruolo", "C2"),
            "intestatari": [],
            "presente": False,
        },
        [
            "Capacitas live contesto certificato mancante: ",
            "Capacitas live terreni sync riuscita dopo contesto mancante: ",
        ],
        id="second-sync-recovers-context-empty-owners",
    ),
    pytest.param(
        dict(utenza=True, skip=False, syncs=[True], params=[None, None], cert=None),
        ["cert_params:orig", "sync", "presence", "build_match", "cert_params:rebuilt-0"],
        {
            "note": "rebuilt-0",
            "cert": NO_CERT,
            "stato": OLD_STATO,
            "intestatari": [],
            "presente": False,
        },
        [
            "Capacitas live contesto certificato mancante: ",
            "Capacitas live terreni sync riuscita dopo contesto mancante: ",
        ],
        id="second-sync-still-without-context",
    ),
    pytest.param(
        dict(utenza=False, skip=True, syncs=[], params=[None], cert=None),
        ["cert_params:skip"],
        {"note": "skip", "cert": NO_CERT, "stato": OLD_STATO, "intestatari": [], "presente": False},
        ["Capacitas live contesto certificato mancante: "],
        id="historical-sub-skips-sync",
    ),
    pytest.param(
        dict(utenza=True, skip=True, syncs=[], params=[PARAMS], cert=RuntimeError("boom")),
        ["cert_params:skip", "ensure_client", "fetch"],
        {
            "note": "skip",
            "cert": CERT_SET,
            "stato": OLD_STATO,
            "intestatari": [],
            "presente": False,
        },
        ["Capacitas live certificato fallito: "],
        id="certificate-fetch-error",
    ),
    pytest.param(
        dict(utenza=True, skip=False, syncs=[], params=[PARAMS], cert=["N"], ruolo=None, cnc=None),
        ["cert_params:orig", "ensure_client", "fetch", "intestatario:N"],
        {
            "note": "orig",
            "cert": CERT_SET,
            "stato": OLD_STATO,
            "intestatari": [],
            "presente": False,
        },
        [],
        id="owners-all-unresolved",
    ),
]


def _normalize(events: list[tuple], original: CatAnagraficaMatch) -> list[str]:
    names: list[str] = []
    for event in events:
        if event == FETCH:
            names.append("fetch")
        elif event[0] in {"cert_params", "intestatario"}:
            label = event[1]
            if event[0] == "cert_params" and label == original.note:
                label = "skip" if original.unit_id else "orig"
            names.append(f"{event[0]}:{label}")
        else:
            assert event[0] != "client.fetch_certificato", event
            names.append(event[0])
    return names


@pytest.mark.parametrize(
    ("case", "expected_events", "expected_payload", "expected_logs"), ENRICH_CASES
)
def test_enrich_match_call_sequence_and_payload(
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
    case: dict,
    expected_events: list[str],
    expected_payload: dict,
    expected_logs: list[str],
) -> None:
    owners = case["cert"]
    certificato = (
        owners
        if isinstance(owners, Exception)
        else _cert(owners, ruolo=case.get("ruolo", "R"), cnc=case.get("cnc", "C"))
    )
    resolver, events, rebuilt = _wire(
        monkeypatch,
        syncs=case["syncs"],
        cert_params=case["params"],
        certificato=certificato,
        owners=OWNER_MAP,
    )
    particella = SimpleNamespace(
        id=uuid4(), nome_comune="Uras", sezione_catastale=None, foglio="1", particella="2"
    )
    original = _match("skip" if case["skip"] else "orig", utenza=case["utenza"], skip=case["skip"])

    caplog.set_level(logging.INFO, logger=resolvers.logger.name)
    result = asyncio.run(resolver.enrich_match(particella, original))

    assert _normalize(events, original) == expected_events
    assert all(event[1] == particella.id for event in events if event[0] in {"sync", "build_match"})
    assert all(event[2] is True for event in events if event[0] == "build_match")
    payload = _payload(result)
    if expected_payload["note"] in {"orig", "skip"}:
        assert result is original
        payload["note"] = expected_payload["note"]
    else:
        assert result is rebuilt[int(expected_payload["note"].split("-")[1])]
    assert payload == expected_payload
    messages = [record.getMessage() for record in caplog.records]
    assert len(messages) == len(expected_logs)
    for message, prefix in zip(messages, expected_logs, strict=True):
        assert message.startswith(prefix), message


HYDRATE_CASES = [
    pytest.param(
        None,
        ["fetch"],
        {"stato": OLD_STATO, "intestatari": [], "presente": False},
        id="no-certificate",
    ),
    pytest.param(
        _cert([], ruolo=None, cnc="C"),
        ["fetch"],
        {"stato": ("old-ruolo", "C"), "intestatari": [], "presente": False},
        id="empty-owners",
    ),
    pytest.param(
        _cert(["A", "N", "A2", "B"]),
        ["fetch", "intestatario:A", "intestatario:N", "intestatario:A2", "intestatario:B"],
        {"stato": ("R", "C"), "intestatari": ["Owner A", "Owner B"], "presente": True},
        id="owner-dedup",
    ),
]


@pytest.mark.parametrize(("certificato", "expected_events", "expected"), HYDRATE_CASES)
def test_hydrate_live_match_from_row_payload(
    monkeypatch: pytest.MonkeyPatch, certificato: object, expected_events: list[str], expected: dict
) -> None:
    resolver, events, _ = _wire(
        monkeypatch, syncs=[], cert_params=[], certificato=certificato, owners=OWNER_MAP
    )
    match = _match("live", utenza=False)
    row = CapacitasTerrenoRow.model_validate(
        {"CCO": "CCO1", "COM": "165", "PVC": "080", "FRA": "38"}
    )

    result = asyncio.run(resolver._hydrate_live_match_from_row(match, row))

    assert result is match
    assert [
        name for name in _normalize(events, match) if name != "ensure_client"
    ] == expected_events
    payload = _payload(result)
    assert payload["cert"] == CERT_SET
    assert {key: payload[key] for key in expected} == expected


class _FakeManager:
    """Stand-in for CapacitasSessionManager: never opens a real session."""

    def __init__(self, username: str, password: str) -> None:
        self.calls: list[tuple] = [("init", username, password)]

    async def login(self) -> None:
        self.calls.append(("login",))

    async def activate_app(self, app: str) -> None:
        self.calls.append(("activate_app", app))

    async def close(self) -> None:
        self.calls.append(("close",))


def test_ensure_client_with_fake_session_is_cached_and_closed(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    used: list[int] = []
    credential = SimpleNamespace(id=7, username="synthetic-user")
    monkeypatch.setattr(resolvers, "pick_credential", lambda db, key: (credential, "synthetic-pw"))
    monkeypatch.setattr(resolvers, "CapacitasSessionManager", _FakeManager)
    monkeypatch.setattr(resolvers, "InVoltureClient", lambda manager: ("client", manager))
    monkeypatch.setattr(resolvers, "mark_credential_used", lambda db, cred_id: used.append(cred_id))
    resolver = resolvers._CapacitasLiveResolver(SimpleNamespace())

    async def exercise() -> tuple:
        await resolver.close()
        first = await resolver._ensure_client()
        second = await resolver._ensure_client()
        manager = resolver._manager
        await resolver.close()
        return first, second, manager

    first, second, manager = asyncio.run(exercise())

    assert first is second and first == ("client", manager)
    assert manager.calls == [
        ("init", "synthetic-user", "synthetic-pw"),
        ("login",),
        ("activate_app", "involture"),
        ("close",),
    ]
    assert used == [7] and resolver._credential_id == 7
    assert resolver._manager is None and resolver._client is None


def test_disabled_resolver_short_circuits_live_lookups(monkeypatch: pytest.MonkeyPatch) -> None:
    resolver = resolvers._CapacitasLiveResolver(SimpleNamespace())
    resolver._disabled = True
    particella = SimpleNamespace(
        id=uuid4(),
        nome_comune="Uras",
        sezione_catastale=None,
        foglio="1",
        particella="2",
        subalterno=None,
    )

    async def exercise() -> tuple:
        return (
            await resolver.find_live_only_matches(comune="Uras", foglio="1", particella="2"),
            await resolver._sync_particella_from_live_terreni(particella),
        )

    assert asyncio.run(exercise()) == ([], False)
    assert resolver._sync_attempted_particelle == {particella.id}


def test_find_live_only_matches_skips_failed_lookups(monkeypatch: pytest.MonkeyPatch) -> None:
    lookups: list[str] = []
    resolver = resolvers._CapacitasLiveResolver(SimpleNamespace())

    async def ensure_client() -> object:
        return object()

    async def collect(client: object, **kwargs: object) -> list:
        lookups.append(kwargs["comune"])
        raise RuntimeError("synthetic lookup failure")

    monkeypatch.setattr(resolver, "_ensure_client", ensure_client)
    monkeypatch.setattr(resolvers, "_collect_live_search_hits", collect)
    monkeypatch.setattr(resolvers, "_alternate_live_lookup_comune", lambda comune: "Alt")

    result = asyncio.run(resolver.find_live_only_matches(comune="Uras", foglio="1", particella="2"))

    assert result == [] and lookups == ["Uras", "Alt"]


def test_resolve_intestatario_prefers_local_owner(monkeypatch: pytest.MonkeyPatch) -> None:
    resolver = resolvers._CapacitasLiveResolver(SimpleNamespace())
    local = _owner("A")
    # The hook is provided by the authoritative subclass; the base class only calls it.
    monkeypatch.setattr(resolver, "_find_local_intestatario", lambda value: local, raising=False)

    async def unexpected(value: object) -> None:
        raise AssertionError("detail fetch must not run for a local owner")

    monkeypatch.setattr(resolver, "_fetch_intestatario_detail", unexpected)

    assert (
        asyncio.run(resolver._resolve_intestatario(CapacitasIntestatario(codice_fiscale="A")))
        is local
    )
