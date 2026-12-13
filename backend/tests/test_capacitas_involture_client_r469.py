"""Characterization of InVoltureClient with a fake HTTP client (no network, no Capacitas login)."""

from __future__ import annotations

from typing import Any

import httpx
import pytest

from app.modules.elaborazioni.capacitas.apps.involture import client as involture_client
from app.modules.elaborazioni.capacitas.apps.involture.client import (
    AJAX_FOGLI_URL,
    AJAX_FRAZIONI_URL,
    AJAX_GRID_URL,
    AJAX_RICERCA_URL,
    AJAX_SEZIONI_URL,
    AJAX_STORICO_URL,
    CERTIFICATO_URL,
    DETTAGLIO_ANAG_URL,
    DETTAGLIO_TERRENO_URL,
    DLG_DETTAGLIO_ANAG_URL,
    DLG_STORICO_ANAG_URL,
    RICERCA_TERRENI_URL,
    CapacitasSessionExpiredError,
    InVoltureClient,
    _is_retryable_invalid_certificato,
    _parse_search_result,
)
from app.modules.elaborazioni.capacitas.models import (
    CapacitasCertificatoTerreno,
    CapacitasIntestatario,
    CapacitasLookupOption,
    CapacitasTerreniSearchRequest,
    CapacitasTerrenoCertificato,
)

TOKEN = "tok-r469"
LOOKUP_REFERER = f"{RICERCA_TERRENI_URL}?token={TOKEN}&app=involture&tenant="


class FakeHttp:
    def __init__(self, responses: list[tuple[int, str]]) -> None:
        self._responses = list(responses)
        self.calls: list[tuple[str, str, dict[str, Any]]] = []

    def _next(self, method: str, url: str) -> httpx.Response:
        status, text = self._responses.pop(0)
        return httpx.Response(status, text=text, request=httpx.Request(method, url))

    async def get(self, url: str, **kwargs: Any) -> httpx.Response:
        self.calls.append(("GET", url, kwargs))
        return self._next("GET", url)

    async def post(self, url: str, **kwargs: Any) -> httpx.Response:
        self.calls.append(("POST", url, kwargs))
        return self._next("POST", url)


class FakeManager:
    """Session manager stub: never logs in to Capacitas, only records calls."""

    def __init__(self, http: FakeHttp) -> None:
        self.http = http
        self.events: list[str] = []

    def get_http_client(self) -> FakeHttp:
        self.events.append("get_http_client")
        return self.http

    def get_token(self) -> str:
        self.events.append("get_token")
        return TOKEN

    def stop_keepalive(self, app: str) -> None:
        self.events.append(f"stop_keepalive:{app}")

    async def login(self) -> None:
        self.events.append("login")

    async def activate_app(self, app: str) -> None:
        self.events.append(f"activate_app:{app}")

    async def start_keepalive(self, app: str) -> None:
        self.events.append(f"start_keepalive:{app}")


def _client(responses: list[tuple[int, str]]) -> tuple[InVoltureClient, FakeManager, FakeHttp]:
    http = FakeHttp(responses)
    manager = FakeManager(http)
    return InVoltureClient(manager), manager, http  # type: ignore[arg-type]


def _patch_decode(
    monkeypatch: pytest.MonkeyPatch, value: object, seen: list[str] | None = None
) -> None:
    def fake_decode(payload: str) -> object:
        if seen is not None:
            seen.append(payload)
        return value

    monkeypatch.setattr(involture_client, "decode_response", fake_decode)


def _lookup_headers() -> dict[str, str]:
    return {**involture_client._AJAX_HEADERS, "Referer": LOOKUP_REFERER}


# --- _lookup: request shape -------------------------------------------------


@pytest.mark.anyio
async def test_lookup_methods_post_expected_payloads(monkeypatch: pytest.MonkeyPatch) -> None:
    seen: list[str] = []
    _patch_decode(monkeypatch, [{"ID": "38", "Display": "URAS"}], seen)
    api, manager, http = _client([(200, "  SZa  "), (200, "SZb"), (200, "SZc")])

    frazioni = await api.search_frazioni("uras centro")
    sezioni = await api.load_sezioni("38/x")
    fogli = await api.load_fogli("38", sezione="A B")

    assert frazioni == sezioni == fogli == [CapacitasLookupOption(id="38", display="URAS")]
    assert seen == ["SZa", "SZb", "SZc"]
    assert http.calls == [
        (
            "POST",
            AJAX_FRAZIONI_URL,
            {
                "data": {"op": "get_frazioni", "filter": "uras%20centro"},
                "headers": _lookup_headers(),
            },
        ),
        (
            "POST",
            AJAX_SEZIONI_URL,
            {"data": {"op": "sez_t", "fra": "38%2Fx"}, "headers": _lookup_headers()},
        ),
        (
            "POST",
            AJAX_FOGLI_URL,
            {"data": {"op": "fog_t", "fra": "38", "sez": "A%20B"}, "headers": _lookup_headers()},
        ),
    ]
    assert manager.events == ["get_http_client", "get_token"] * 3
    assert "login" not in manager.events


@pytest.mark.anyio
async def test_load_fogli_default_sezione_is_empty(monkeypatch: pytest.MonkeyPatch) -> None:
    _patch_decode(monkeypatch, [])
    api, _manager, http = _client([(200, "SZ")])

    assert await api.load_fogli("38") == []
    assert http.calls[0][2]["data"] == {"op": "fog_t", "fra": "38", "sez": ""}


# --- _lookup: decoded payload shapes ----------------------------------------


@pytest.mark.anyio
async def test_lookup_dict_with_rows_key(monkeypatch: pytest.MonkeyPatch) -> None:
    _patch_decode(
        monkeypatch,
        {"rows": [{"ID": "1", "Display": "Uno"}], "Rows": [{"ID": "2", "Display": "Due"}]},
    )
    api, _manager, _http = _client([(200, "SZ")])

    assert await api.search_frazioni("x") == [CapacitasLookupOption(id="1", display="Uno")]


@pytest.mark.anyio
async def test_lookup_dict_falls_back_to_capital_rows_key(monkeypatch: pytest.MonkeyPatch) -> None:
    _patch_decode(monkeypatch, {"Rows": [{"ID": "2", "Display": "Due"}, "skip"]})
    api, _manager, _http = _client([(200, "SZ")])

    assert await api.search_frazioni("x") == [CapacitasLookupOption(id="2", display="Due")]


@pytest.mark.anyio
async def test_lookup_dict_without_rows_returns_empty_list(monkeypatch: pytest.MonkeyPatch) -> None:
    _patch_decode(monkeypatch, {"total": 0})
    api, _manager, _http = _client([(200, "SZ")])

    assert await api.search_frazioni("x") == []


@pytest.mark.anyio
async def test_lookup_string_payload_uses_text_parser(monkeypatch: pytest.MonkeyPatch) -> None:
    parsed: list[str] = []

    def fake_parse_lookup_options(payload: str) -> list[CapacitasLookupOption]:
        parsed.append(payload)
        return [CapacitasLookupOption(id="9", display="Nove")]

    _patch_decode(monkeypatch, "[{ID:'9',Display:'Nove'}]")
    monkeypatch.setattr(involture_client, "parse_lookup_options", fake_parse_lookup_options)
    api, _manager, _http = _client([(200, "SZ")])

    assert await api.search_frazioni("x") == [CapacitasLookupOption(id="9", display="Nove")]
    assert parsed == ["[{ID:'9',Display:'Nove'}]"]


@pytest.mark.anyio
@pytest.mark.parametrize(
    ("decoded", "cause_message"),
    [
        ({"rows": "[{ID:'1',Display:'Uno'}]"}, "lookup payload type inatteso: dict"),
        ({"Rows": {"ID": "1"}}, "lookup payload type inatteso: dict"),
        (42, "lookup payload type inatteso: int"),
        (None, "lookup payload type inatteso: NoneType"),
    ],
)
async def test_lookup_unexpected_payload_shape_raises_runtime_error(
    monkeypatch: pytest.MonkeyPatch, decoded: object, cause_message: str
) -> None:
    parsed: list[str] = []
    _patch_decode(monkeypatch, decoded)
    monkeypatch.setattr(
        involture_client, "parse_lookup_options", lambda payload: parsed.append(payload) or []
    )
    api, _manager, _http = _client([(200, "  payload \n  strano  ")])

    with pytest.raises(RuntimeError) as exc_info:
        await api.search_frazioni("x")

    assert not isinstance(exc_info.value, CapacitasSessionExpiredError)
    assert str(exc_info.value) == (
        f"Capacitas lookup fallito su {AJAX_FRAZIONI_URL}: payload non riconosciuto. "
        f"final_url={AJAX_FRAZIONI_URL} snippet=payload strano"
    )
    assert isinstance(exc_info.value.__cause__, ValueError)
    assert str(exc_info.value.__cause__) == cause_message
    assert parsed == []


# --- _lookup: errors --------------------------------------------------------


@pytest.mark.anyio
async def test_lookup_parser_failure_is_wrapped(monkeypatch: pytest.MonkeyPatch) -> None:
    boom = KeyError("boom")

    def failing_rows(rows: list[object]) -> list[CapacitasLookupOption]:
        raise boom

    _patch_decode(monkeypatch, [{"ID": "1"}])
    monkeypatch.setattr(involture_client, "parse_lookup_option_rows", failing_rows)
    api, _manager, _http = _client([(200, "ok")])

    with pytest.raises(RuntimeError, match="payload non riconosciuto") as exc_info:
        await api.search_frazioni("x")
    assert exc_info.value.__cause__ is boom


@pytest.mark.anyio
async def test_lookup_session_expired_snippet_is_normalized_and_truncated() -> None:
    body = "NOSessione   scaduta\n" + ("x" * 400)
    api, _manager, _http = _client([(200, body)])

    with pytest.raises(CapacitasSessionExpiredError) as exc_info:
        await api.load_sezioni("38")

    snippet = " ".join(body.split())[:240]
    assert len(snippet) == 240
    assert (
        str(exc_info.value)
        == f"Sessione Capacitas scaduta su {AJAX_SEZIONI_URL}. snippet={snippet}"
    )
    assert exc_info.value.__cause__ is not None


@pytest.mark.anyio
async def test_lookup_session_expired_lowercase_variant(monkeypatch: pytest.MonkeyPatch) -> None:
    _patch_decode(monkeypatch, 3.5)
    api, _manager, _http = _client([(200, "La SESSIONE SCADUTA, rientrare")])

    with pytest.raises(CapacitasSessionExpiredError) as exc_info:
        await api.load_fogli("38")
    assert isinstance(exc_info.value.__cause__, ValueError)


@pytest.mark.anyio
async def test_lookup_http_error_is_not_wrapped(monkeypatch: pytest.MonkeyPatch) -> None:
    def unexpected_decode(payload: str) -> object:
        raise AssertionError("decode must not run on HTTP errors")

    monkeypatch.setattr(involture_client, "decode_response", unexpected_decode)
    api, _manager, http = _client([(500, "NOSessione scaduta")])

    with pytest.raises(httpx.HTTPStatusError):
        await api.search_frazioni("x")
    assert len(http.calls) == 1


# --- other client methods ---------------------------------------------------


@pytest.mark.anyio
async def test_relogin_sequence() -> None:
    api, manager, http = _client([])

    await api.relogin()

    assert manager.events == [
        "stop_keepalive:involture",
        "login",
        "activate_app:involture",
        "start_keepalive:involture",
    ]
    assert http.calls == []


@pytest.mark.anyio
async def test_search_anagrafica_variants(monkeypatch: pytest.MonkeyPatch) -> None:
    seen: list[str] = []
    _patch_decode(monkeypatch, {"rows": [{"CCO": "123"}], "total": "7"}, seen)
    api, _manager, http = _client([(200, " a "), (200, "b"), (200, "c")])

    result = await api.search_anagrafica("rossi mario", solo_con_beni=True)
    await api.search_by_cf("RSSMRA")
    await api.search_by_cco("123", fra="38")

    assert result.total == 7
    assert result.rows[0].cco == "123"
    assert seen == ["a", "b", "c"]
    referer = f"{involture_client.INVOLTURE_APP.base_url}/pages/ricercaAnagrafica.aspx?token={TOKEN}&app=involture&tenant="
    headers = {**involture_client._AJAX_HEADERS, "Referer": referer}
    assert http.calls == [
        (
            "GET",
            AJAX_RICERCA_URL,
            {
                "params": {
                    "q": "rossi%20mario",
                    "tipo": "ricanag",
                    "soloConBeni": "true",
                    "opz": "1",
                },
                "headers": headers,
            },
        ),
        (
            "GET",
            AJAX_RICERCA_URL,
            {
                "params": {"q": "RSSMRA", "tipo": "ricanag", "soloConBeni": "false", "opz": "2"},
                "headers": headers,
            },
        ),
        (
            "GET",
            AJAX_RICERCA_URL,
            {
                "params": {"q": "123~38~", "tipo": "ricanag", "soloConBeni": "false", "opz": "3"},
                "headers": headers,
            },
        ),
    ]


def test_parse_search_result_shapes(caplog: pytest.LogCaptureFixture) -> None:
    listed = _parse_search_result([{"CCO": "1"}, {"CCO": "2"}])
    assert (listed.total, [row.cco for row in listed.rows]) == (2, ["1", "2"])

    records = _parse_search_result({"Rows": [{"CCO": "3"}], "records": "4"})
    assert (records.total, [row.cco for row in records.rows]) == (4, ["3"])

    implicit = _parse_search_result({"rows": [{"CCO": "5"}]})
    assert implicit.total == 1

    invalid_row = _parse_search_result([{"CCO": 1.5}, {"CCO": "6"}])
    assert (invalid_row.total, [row.cco for row in invalid_row.rows]) == (2, ["6"])
    assert "Parse row Capacitas fallito" in caplog.text

    unexpected = _parse_search_result("testo")
    assert (unexpected.total, unexpected.rows) == (0, [])
    assert "Struttura risposta inattesa Capacitas" in caplog.text


@pytest.mark.anyio
async def test_search_terreni_posts_grid_payload(monkeypatch: pytest.MonkeyPatch) -> None:
    seen: list[str] = []
    _patch_decode(monkeypatch, [{"ID": "r1"}], seen)
    monkeypatch.setattr(
        involture_client, "parse_terreni_search_result", lambda decoded: ("parsed", decoded)
    )
    api, _manager, http = _client([(200, "SZgrid "), (200, "SZgrid2")])

    request = CapacitasTerreniSearchRequest(
        frazione_id="38",
        sezione="A",
        foglio="1",
        particella="2/3",
        sub="4",
        qualita="q",
        caratura="c",
        caratura_val="v",
        in_essere=True,
        in_dom_irr=True,
        limita_risultati=True,
    )
    assert await api.search_terreni(request) == ("parsed", [{"ID": "r1"}])
    await api.search_terreni(CapacitasTerreniSearchRequest(frazione_id="38"))

    assert seen == ["SZgrid", "SZgrid2"]
    method, url, kwargs = http.calls[0]
    assert (method, url) == ("POST", AJAX_GRID_URL)
    assert kwargs["headers"] == _lookup_headers()
    assert kwargs["data"] == {
        "op": "get-data-source",
        "modulo": "terreni_ricerca",
        "salva": "true",
        "frazione": "38",
        "sezione": "A",
        "foglio": "1",
        "mappale": "2%2F3",
        "sub": "4",
        "qualita": "q",
        "caratura": "c",
        "caraturaVal": "v",
        "inEssere": "true",
        "inDomIrr": "true",
        "limitaRisultati": "true",
    }
    flags = {
        key: http.calls[1][2]["data"][key] for key in ("inEssere", "inDomIrr", "limitaRisultati")
    }
    assert flags == {"inEssere": "false", "inDomIrr": "false", "limitaRisultati": "false"}


def _valid_certificato() -> CapacitasTerrenoCertificato:
    return CapacitasTerrenoCertificato(partita_code="P1", raw_text="Certificato")


def _certificato_params() -> dict[str, str]:
    return {
        "CCO": "c1",
        "COM": "m1",
        "PVC": "p1",
        "FRA": "f1",
        "CCS": "s1",
        "BC": "HomRicTer",
        "token": TOKEN,
        "app": "involture",
        "tenant": "",
    }


async def _no_sleep(seconds: float) -> None:
    return None


@pytest.mark.anyio
async def test_fetch_certificato_returns_first_valid(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        involture_client, "parse_certificato_html", lambda html: _valid_certificato()
    )
    api, manager, http = _client([(200, "<html/>")])

    result = await api.fetch_certificato(cco="c1", com="m1", pvc="p1", fra="f1", ccs="s1")

    assert result.partita_code == "P1"
    assert http.calls == [("GET", CERTIFICATO_URL, {"params": _certificato_params()})]
    assert "login" not in manager.events


@pytest.mark.anyio
async def test_fetch_certificato_retries_then_succeeds(monkeypatch: pytest.MonkeyPatch) -> None:
    sleeps: list[float] = []

    async def record_sleep(seconds: float) -> None:
        sleeps.append(seconds)

    results = iter([CapacitasTerrenoCertificato(raw_text="deadlock"), _valid_certificato()])
    monkeypatch.setattr(involture_client, "parse_certificato_html", lambda html: next(results))
    monkeypatch.setattr(involture_client.asyncio, "sleep", record_sleep)
    api, manager, http = _client([(200, "a"), (200, "b")])

    result = await api.fetch_certificato(cco="c1", com="m1", pvc="p1", fra="f1", ccs="s1", bc="X")

    assert result.partita_code == "P1"
    assert sleeps == [1]
    assert manager.events.count("login") == 1
    assert [call[2]["params"]["BC"] for call in http.calls] == ["X", "X"]


@pytest.mark.anyio
async def test_fetch_certificato_gives_up_after_three_attempts(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    sleeps: list[float] = []

    async def record_sleep(seconds: float) -> None:
        sleeps.append(seconds)

    monkeypatch.setattr(
        involture_client, "parse_certificato_html", lambda html: CapacitasTerrenoCertificato()
    )
    monkeypatch.setattr(involture_client.asyncio, "sleep", record_sleep)
    api, manager, http = _client([(200, "a"), (200, "b"), (200, "c")])

    with pytest.raises(RuntimeError) as exc_info:
        await api.fetch_certificato(cco="c1", com="m1", pvc="p1", fra="f1", ccs="s1")

    assert (
        str(exc_info.value)
        == "Capacitas certificato transient error: cco=c1 com=m1 fra=f1 attempt=3"
    )
    assert sleeps == [1, 2]
    assert manager.events.count("login") == 2
    assert len(http.calls) == 3


@pytest.mark.anyio
async def test_fetch_certificato_http_error_propagates(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(involture_client.asyncio, "sleep", _no_sleep)
    api, _manager, _http = _client([(503, "down")])

    with pytest.raises(httpx.HTTPStatusError):
        await api.fetch_certificato(cco="c1", com="m1", pvc="p1", fra="f1", ccs="s1")


@pytest.mark.anyio
async def test_fetch_certificato_fallback_error_when_loop_never_runs(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # The retry loop always returns or breaks on its 3rd attempt, so the
    # "loop exhausted" arc and the fallback message are only reachable with an
    # empty attempt range: shadow ``range`` in the module globals (test only).
    monkeypatch.setattr(involture_client, "range", lambda start, stop: [], raising=False)
    api, _manager, http = _client([])

    with pytest.raises(
        RuntimeError, match="Capacitas certificato non valido: cco=c1 com=m1 fra=f1"
    ):
        await api.fetch_certificato(cco="c1", com="m1", pvc="p1", fra="f1", ccs="s1")
    assert http.calls == []


@pytest.mark.parametrize(
    ("certificato", "expected"),
    [
        (CapacitasTerrenoCertificato(partita_code="P", raw_text="Deadlock victim"), True),
        (CapacitasTerrenoCertificato(utenza_code="U", raw_text="Ripetere la transazione"), True),
        (CapacitasTerrenoCertificato(partita_code="P", raw_text="errore transazione"), False),
        (CapacitasTerrenoCertificato(utenza_code="U"), False),
        (CapacitasTerrenoCertificato(terreni=[CapacitasCertificatoTerreno()]), False),
        (CapacitasTerrenoCertificato(intestatari=[CapacitasIntestatario()]), False),
        (CapacitasTerrenoCertificato(raw_text="Errore nella transazione"), True),
        (CapacitasTerrenoCertificato(raw_text="errore generico"), True),
        (CapacitasTerrenoCertificato(), True),
    ],
)
def test_is_retryable_invalid_certificato(
    certificato: CapacitasTerrenoCertificato, expected: bool
) -> None:
    assert _is_retryable_invalid_certificato(certificato) is expected


@pytest.mark.anyio
async def test_fetch_terreno_detail(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        involture_client, "parse_terreno_detail_html", lambda html: ("detail", html)
    )
    api, _manager, http = _client([(200, "<terreno/>")])

    assert await api.fetch_terreno_detail(external_row_id="77") == ("detail", "<terreno/>")
    assert http.calls == [
        (
            "GET",
            DETTAGLIO_TERRENO_URL,
            {
                "params": {
                    "BC": "HomRicTer",
                    "ID": "77",
                    "token": TOKEN,
                    "app": "involture",
                    "tenant": "",
                }
            },
        )
    ]


@pytest.mark.anyio
async def test_fetch_anagrafica_history_success(monkeypatch: pytest.MonkeyPatch) -> None:
    seen: list[str] = []
    _patch_decode(monkeypatch, [{"x": 1}], seen)
    monkeypatch.setattr(
        involture_client, "parse_storico_anagrafica_rows", lambda decoded: ["row", decoded]
    )
    api, _manager, http = _client([(200, " SZstorico ")])

    assert await api.fetch_anagrafica_history(idxana="A1") == ["row", [{"x": 1}]]
    assert seen == ["SZstorico"]
    referer = f"{DLG_STORICO_ANAG_URL}?IDXana=A1&token={TOKEN}&app=involture&tenant="
    assert http.calls == [
        (
            "GET",
            AJAX_STORICO_URL,
            {
                "params": {"op": "ana", "IDXAna": "A1"},
                "headers": {**involture_client._AJAX_HEADERS, "Referer": referer},
            },
        )
    ]


@pytest.mark.anyio
@pytest.mark.parametrize(
    "message", ["Errore applicativo Capacitas: storico", "ERRORE APPLICATIVO CAPACITAS anagrafica"]
)
async def test_fetch_anagrafica_history_empty_on_known_application_error(
    monkeypatch: pytest.MonkeyPatch, message: str
) -> None:
    def failing_decode(payload: str) -> object:
        raise ValueError(message)

    monkeypatch.setattr(involture_client, "decode_response", failing_decode)
    api, _manager, _http = _client([(200, "err")])

    assert await api.fetch_anagrafica_history(idxana="A1") == []


@pytest.mark.anyio
@pytest.mark.parametrize(
    "message", ["Errore applicativo Capacitas: altro", "payload rotto storico"]
)
async def test_fetch_anagrafica_history_reraises_other_errors(
    monkeypatch: pytest.MonkeyPatch, message: str
) -> None:
    def failing_decode(payload: str) -> object:
        raise ValueError(message)

    monkeypatch.setattr(involture_client, "decode_response", failing_decode)
    api, _manager, _http = _client([(200, "err")])

    with pytest.raises(ValueError, match=message):
        await api.fetch_anagrafica_history(idxana="A1")


@pytest.mark.anyio
async def test_fetch_anagrafica_details(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        involture_client, "parse_anagrafica_detail_html", lambda html: ("anag", html)
    )
    api, _manager, http = _client([(200, "<storica/>"), (200, "<corrente/>")])

    assert await api.fetch_anagrafica_detail(history_id="H1") == ("anag", "<storica/>")
    assert await api.fetch_current_anagrafica_detail(idxana="A1", idxesa="E1") == (
        "anag",
        "<corrente/>",
    )
    assert http.calls == [
        (
            "GET",
            DLG_DETTAGLIO_ANAG_URL,
            {
                "params": {
                    "ID": "H1",
                    "storica": "1",
                    "token": TOKEN,
                    "app": "involture",
                    "tenant": "",
                }
            },
        ),
        (
            "GET",
            DETTAGLIO_ANAG_URL,
            {
                "params": {
                    "IDXANA": "A1",
                    "IDXEsa": "E1",
                    "token": TOKEN,
                    "app": "involture",
                    "tenant": "",
                }
            },
        ),
    ]
