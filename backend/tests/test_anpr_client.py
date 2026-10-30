from __future__ import annotations

import json
import ssl
from datetime import date
from types import SimpleNamespace

import httpx
import pytest

from app.modules.utenze.anpr.client import AnprClient


class AuthStub:
    async def get_voucher(self, purpose_id: str | None = None, tracking_digest: str | None = None) -> str:
        return "voucher-token"

    def build_agid_jwt_signature(self, payload_bytes: bytes, *, endpoint_url: str, digest_header: str) -> str:
        return "signature-token"

    def build_agid_jwt_tracking_evidence(self, *, endpoint_url: str, purpose_id: str | None = None) -> str:
        return f"tracking-{purpose_id or 'none'}"


class _JsonErrorResponse:
    status_code = 418
    text = "teapot"

    def json(self):
        raise ValueError("bad json")


@pytest.mark.anyio
async def test_c030_get_anpr_id_returns_success_payload() -> None:
    requests: list[httpx.Request] = []

    async def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return httpx.Response(
            200,
            json={
                "idOperazioneANPR": "anpr-op-1",
                "listaSoggetti": {
                    "datiSoggetto": [
                        {
                            "identificativi": {
                                "idANPR": "123456789",
                            }
                        }
                    ]
                },
            },
        )

    transport = httpx.MockTransport(handler)

    class FakeAsyncClient(httpx.AsyncClient):
        def __init__(self, *args, **kwargs) -> None:
            super().__init__(transport=transport)

    client = AnprClient(auth_manager=AuthStub(), base_url="https://anpr.example.test")

    from app.modules.utenze.anpr import client as client_module

    original_async_client = client_module.httpx.AsyncClient
    client_module.httpx.AsyncClient = FakeAsyncClient
    try:
        result = await client.c030_get_anpr_id("RSSMRA80A01H501U", "SUBJ123")
    finally:
        client_module.httpx.AsyncClient = original_async_client

    assert result.success is True
    assert result.esito == "anpr_id_found"
    assert result.anpr_id == "123456789"
    assert requests[0].headers["Authorization"] == "Bearer voucher-token"
    assert requests[0].headers["Accept"] == "application/json"
    assert requests[0].headers["Digest"].startswith("SHA-256=")
    assert requests[0].headers["Agid-JWT-Signature"] == "signature-token"
    assert requests[0].headers["Agid-JWT-TrackingEvidence"].startswith("tracking-")
    payload = json.loads(requests[0].content.decode("utf-8"))
    assert payload["datiRichiesta"]["casoUso"] == "C030"
    assert payload["idOperazioneClient"].isdigit()
    assert len(payload["idOperazioneClient"]) <= 30


@pytest.mark.anyio
async def test_c030_get_anpr_id_returns_not_found_for_404_http_error() -> None:
    async def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(404, json={"idOperazioneANPR": "anpr-404", "listaErrori": [{"testoErroreAnomalia": "Soggetto non trovato"}]})

    transport = httpx.MockTransport(handler)

    class FakeAsyncClient(httpx.AsyncClient):
        def __init__(self, *args, **kwargs) -> None:
            super().__init__(transport=transport)

    client = AnprClient(auth_manager=AuthStub(), base_url="https://anpr.example.test")
    from app.modules.utenze.anpr import client as client_module

    original_async_client = client_module.httpx.AsyncClient
    client_module.httpx.AsyncClient = FakeAsyncClient
    try:
        result = await client.c030_get_anpr_id("RSSMRA80A01H501U", "SUBJ123")
    finally:
        client_module.httpx.AsyncClient = original_async_client

    assert result.esito == "not_found"
    assert result.id_operazione_anpr == "anpr-404"


@pytest.mark.anyio
async def test_c030_get_anpr_id_returns_error_for_non_404_http_error() -> None:
    async def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(500, json={"idOperazioneANPR": "anpr-500", "listaErrori": [{"testoErroreAnomalia": "Errore tecnico"}]})

    transport = httpx.MockTransport(handler)

    class FakeAsyncClient(httpx.AsyncClient):
        def __init__(self, *args, **kwargs) -> None:
            super().__init__(transport=transport)

    client = AnprClient(auth_manager=AuthStub(), base_url="https://anpr.example.test")
    from app.modules.utenze.anpr import client as client_module

    original_async_client = client_module.httpx.AsyncClient
    client_module.httpx.AsyncClient = FakeAsyncClient
    try:
        result = await client.c030_get_anpr_id("RSSMRA80A01H501U", "SUBJ123")
    finally:
        client_module.httpx.AsyncClient = original_async_client

    assert result.esito == "error"
    assert result.id_operazione_anpr == "anpr-500"


@pytest.mark.anyio
async def test_c030_get_anpr_id_returns_error_for_request_exception(monkeypatch: pytest.MonkeyPatch) -> None:
    client = AnprClient(auth_manager=AuthStub(), base_url="https://anpr.example.test")

    async def fake_post_json(*args, **kwargs):
        request = httpx.Request("POST", "https://anpr.example.test")
        raise httpx.ReadTimeout("timeout", request=request)

    monkeypatch.setattr(client, "_post_json", fake_post_json)

    result = await client.c030_get_anpr_id("RSSMRA80A01H501U", "SUBJ123")

    assert result.esito == "error"
    assert "timeout" in (result.error_detail or "")


@pytest.mark.anyio
async def test_c030_get_anpr_id_handles_not_found_cancelled_and_missing_id_payloads(monkeypatch: pytest.MonkeyPatch) -> None:
    client = AnprClient(auth_manager=AuthStub(), base_url="https://anpr.example.test")
    payloads = [
        {"idOperazioneANPR": "op-a", "listaAnomalie": [{"testoErroreAnomalia": "Soggetto non trovato"}]},
        {"idOperazioneANPR": "op-b", "listaAnomalie": [{"testoErroreAnomalia": "Posizione cancellata per irreperibilita"}]},
        {"idOperazioneANPR": "op-c", "listaSoggetti": {"datiSoggetto": [{}]}},
    ]

    async def fake_post_json(*args, **kwargs):
        payload = payloads.pop(0)
        return httpx.Response(200, json=payload)

    monkeypatch.setattr(client, "_post_json", fake_post_json)

    not_found = await client.c030_get_anpr_id("RSSMRA80A01H501U", "SUBJ123")
    cancelled = await client.c030_get_anpr_id("RSSMRA80A01H501U", "SUBJ123")
    missing_id = await client.c030_get_anpr_id("RSSMRA80A01H501U", "SUBJ123")

    assert not_found.esito == "not_found"
    assert cancelled.esito == "cancelled"
    assert missing_id.esito == "error"


@pytest.mark.anyio
async def test_c004_check_death_returns_deceased_when_info_flag_present() -> None:
    async def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "idOperazioneANPR": "anpr-op-2",
                "listaSoggetti": {
                    "datiSoggetto": [
                        {
                            "infoSoggettoEnte": [
                                {
                                    "chiave": "dataDecesso",
                                    "valore": "S",
                                    "valoreData": "2025-01-15",
                                    "dettaglio": "soggetto deceduto",
                                }
                            ]
                        }
                    ]
                },
            },
        )

    transport = httpx.MockTransport(handler)

    class FakeAsyncClient(httpx.AsyncClient):
        def __init__(self, *args, **kwargs) -> None:
            super().__init__(transport=transport)

    client = AnprClient(auth_manager=AuthStub(), base_url="https://anpr.example.test")

    from app.modules.utenze.anpr import client as client_module

    original_async_client = client_module.httpx.AsyncClient
    client_module.httpx.AsyncClient = FakeAsyncClient
    try:
        result = await client.c004_check_death("123456789", "SUBJ123")
    finally:
        client_module.httpx.AsyncClient = original_async_client

    assert result.success is True
    assert result.esito == "deceased"
    assert result.data_decesso == date(2025, 1, 15)
    assert result.id_operazione_anpr == "anpr-op-2"
    assert result.raw_response is not None


@pytest.mark.anyio
async def test_c004_check_death_returns_deceased_when_death_verification_is_mismatched() -> None:
    async def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "idOperazioneANPR": "anpr-op-2b",
                "listaSoggetti": {
                    "datiSoggetto": [
                        {
                            "infoSoggettoEnte": [
                                {
                                    "chiave": "Verifica dichiarazione morte",
                                    "dettaglio": "Dato non corrispondente",
                                    "id": "1007",
                                    "valore": "N",
                                }
                            ]
                        }
                    ]
                },
            },
        )

    transport = httpx.MockTransport(handler)

    class FakeAsyncClient(httpx.AsyncClient):
        def __init__(self, *args, **kwargs) -> None:
            super().__init__(transport=transport)

    client = AnprClient(auth_manager=AuthStub(), base_url="https://anpr.example.test")

    from app.modules.utenze.anpr import client as client_module

    original_async_client = client_module.httpx.AsyncClient
    client_module.httpx.AsyncClient = FakeAsyncClient
    try:
        result = await client.c004_check_death(
            "123456789",
            "SUBJ123",
            reference_date=date(2025, 8, 22),
            death_event_date=date(2025, 8, 22),
        )
    finally:
        client_module.httpx.AsyncClient = original_async_client

    assert result.success is True
    assert result.esito == "deceased"
    assert result.data_decesso is None


@pytest.mark.anyio
async def test_c004_check_death_handles_cancelled_non_404_http_error_and_request_error(monkeypatch: pytest.MonkeyPatch) -> None:
    client = AnprClient(auth_manager=AuthStub(), base_url="https://anpr.example.test")
    responses = [
        httpx.Response(200, json={"idOperazioneANPR": "cancel-op", "listaAnomalie": [{"testoErroreAnomalia": "Soggetto cancellato per espatrio"}]}),
        httpx.Response(500, json={"idOperazioneANPR": "err-op", "listaErrori": [{"testoErroreAnomalia": "Errore tecnico"}]}),
    ]

    async def fake_post_json(*args, **kwargs):
        payload = responses.pop(0)
        if payload.status_code >= 400:
            raise httpx.HTTPStatusError("boom", request=httpx.Request("POST", "https://anpr.example.test"), response=payload)
        return payload

    monkeypatch.setattr(client, "_post_json", fake_post_json)

    cancelled = await client.c004_check_death("123456789", "SUBJ123")
    error_http = await client.c004_check_death("123456789", "SUBJ123")

    async def fake_post_json_request_error(*args, **kwargs):
        raise httpx.ConnectTimeout("timeout", request=httpx.Request("POST", "https://anpr.example.test"))

    monkeypatch.setattr(client, "_post_json", fake_post_json_request_error)
    error_request = await client.c004_check_death("123456789", "SUBJ123")

    assert cancelled.esito == "cancelled"
    assert error_http.esito == "error"
    assert error_http.id_operazione_anpr == "err-op"
    assert error_request.esito == "error"
    assert error_request.id_operazione_anpr is None


def test_resolve_verify_returns_system_cas_when_bundle_missing(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("app.modules.utenze.anpr.client.settings.anpr_ssl_verify", True)
    monkeypatch.setattr("app.modules.utenze.anpr.client.settings.anpr_ca_bundle_path", "/tmp/does-not-exist.pem")

    verify = AnprClient._resolve_verify()

    assert verify is True


def test_resolve_verify_returns_false_when_ssl_verification_disabled(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("app.modules.utenze.anpr.client.settings.anpr_ssl_verify", False)

    assert AnprClient._resolve_verify() is False


def test_resolve_verify_returns_ssl_context_when_bundle_exists(monkeypatch: pytest.MonkeyPatch, tmp_path) -> None:
    bundle = tmp_path / "bundle.pem"
    bundle.write_text("dummy", encoding="utf-8")
    monkeypatch.setattr("app.modules.utenze.anpr.client.settings.anpr_ssl_verify", True)
    monkeypatch.setattr("app.modules.utenze.anpr.client.settings.anpr_ca_bundle_path", str(bundle))

    loaded: list[str] = []

    class FakeContext:
        def load_verify_locations(self, *, cafile: str) -> None:
            loaded.append(cafile)

    monkeypatch.setattr("app.modules.utenze.anpr.client.ssl.create_default_context", lambda cafile=None: FakeContext())

    verify = AnprClient._resolve_verify()

    assert isinstance(verify, FakeContext)
    assert loaded == [str(bundle)]


@pytest.mark.anyio
async def test_c004_check_death_returns_not_found_on_404() -> None:
    async def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            404,
            json={
                "idOperazioneANPR": "anpr-op-404",
                "listaErrori": [
                    {
                        "codiceErroreAnomalia": "404",
                        "testoErroreAnomalia": "Soggetto non trovato",
                    }
                ],
            },
        )

    transport = httpx.MockTransport(handler)

    class FakeAsyncClient(httpx.AsyncClient):
        def __init__(self, *args, **kwargs) -> None:
            super().__init__(transport=transport)

    client = AnprClient(auth_manager=AuthStub(), base_url="https://anpr.example.test")

    from app.modules.utenze.anpr import client as client_module

    original_async_client = client_module.httpx.AsyncClient
    client_module.httpx.AsyncClient = FakeAsyncClient
    try:
        result = await client.c004_check_death("123456789", "SUBJ123")
    finally:
        client_module.httpx.AsyncClient = original_async_client

    assert result.success is False
    assert result.esito == "not_found"
    assert result.id_operazione_anpr == "anpr-op-404"


@pytest.mark.anyio
async def test_c004_check_death_sends_verifica_dati_decesso_payload() -> None:
    requests: list[httpx.Request] = []

    async def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return httpx.Response(
            200,
            json={
                "idOperazioneANPR": "anpr-op-3",
                "listaSoggetti": {
                    "datiSoggetto": [
                        {
                            "infoSoggettoEnte": []
                        }
                    ]
                },
            },
        )

    transport = httpx.MockTransport(handler)

    class FakeAsyncClient(httpx.AsyncClient):
        def __init__(self, *args, **kwargs) -> None:
            super().__init__(transport=transport)

    client = AnprClient(auth_manager=AuthStub(), base_url="https://anpr.example.test")

    from app.modules.utenze.anpr import client as client_module

    original_async_client = client_module.httpx.AsyncClient
    client_module.httpx.AsyncClient = FakeAsyncClient
    try:
        result = await client.c004_check_death("123456789", "SUBJ123")
    finally:
        client_module.httpx.AsyncClient = original_async_client

    payload = json.loads(requests[0].content.decode("utf-8"))
    assert result.success is True
    assert payload["criteriRicerca"]["idANPR"] == "123456789"
    assert payload["datiRichiesta"]["casoUso"] == "C004"
    assert payload["idOperazioneClient"].isdigit()
    assert len(payload["idOperazioneClient"]) <= 30
    assert payload["verifica"]["datiDecesso"]["dataEvento"] == payload["datiRichiesta"]["dataRiferimentoRichiesta"]


def test_client_helpers_cover_fallback_and_edge_cases() -> None:
    assert AnprClient._safe_json(_JsonErrorResponse()) is None
    assert AnprClient._extract_id_operazione_anpr(_JsonErrorResponse()) is None
    assert AnprClient._extract_problem_detail(_JsonErrorResponse()) == "teapot"
    assert AnprClient._safe_json(SimpleNamespace(json=lambda: ["not", "a", "dict"])) is None
    assert AnprClient._extract_id_operazione_anpr(SimpleNamespace(json=lambda: {"idOperazioneANPR": "opx"})) == "opx"
    assert AnprClient._extract_problem_detail(SimpleNamespace(json=lambda: {"listaAnomalie": [{"testoErroreAnomalia": "x"}]}, text="fallback", status_code=400)) == "x"
    assert AnprClient._extract_problem_detail(SimpleNamespace(json=lambda: {"listaAnomalie": []}, text="fallback", status_code=400)) == "fallback"
    assert AnprClient._extract_info_soggetto_ente({}) == []
    assert AnprClient._extract_anomalies({"listaAnomalie": ["bad", {"ok": 1}]}) == [{"ok": 1}]
    assert AnprClient._anomalies_to_text([{}]) == "ANPR anomaly"
    assert AnprClient._contains_any({"foo": "bar"}, ["nope"]) is False
    assert AnprClient._contains_text("foo morto", ["morto"]) is True
    assert AnprClient._is_death_related_text("verifica morte") is True
    assert AnprClient._has_not_found_anomaly([{"testoErroreAnomalia": "utente assente"}]) is True
    assert AnprClient._has_cancelled_anomaly([{"testoErroreAnomalia": "soggetto cancellato"}]) is True
    assert AnprClient._has_cancelled_anomaly([{"testoErroreAnomalia": "soggetto cancellato per decesso"}]) is False
    assert AnprClient._has_deceased_anomaly([{"testoErroreAnomalia": "soggetto deceduto"}]) is True
    assert AnprClient._has_deceased_info([{"chiave": "stato", "valore": "S", "dettaglio": "evento morte registrato"}]) is True
    assert AnprClient._has_deceased_info([{"chiave": "verifica dichiarazione morte", "valore": "N", "dettaglio": "dato non corrispondente"}]) is True
    assert AnprClient._has_deceased_info([{"chiave": "data morte", "valore": "A", "valoreTesto": "si"}]) is True
    assert AnprClient._has_deceased_info([{"chiave": "data morte", "valore": "A", "dettaglio": ""}]) is True
    assert AnprClient._has_deceased_info([{"chiave": "data morte", "valore": "N", "dettaglio": "nessun match"}]) is False
    assert AnprClient._has_deceased_info([{"chiave": "stato", "valore": "N"}]) is False
    assert AnprClient._extract_death_date([{"valoreErroreAnomalia": "2025-02-01"}], []) == date(2025, 2, 1)
    assert AnprClient._extract_death_date([], [{"valoreData": "2025-01-31"}]) == date(2025, 1, 31)
    assert AnprClient._parse_iso_date("2025-13-99") is None


@pytest.mark.anyio
async def test_c004_check_death_skips_warning_when_response_map_marked_valid(monkeypatch: pytest.MonkeyPatch) -> None:
    client = AnprClient(auth_manager=AuthStub(), base_url="https://anpr.example.test")

    async def fake_post_json(*args, **kwargs):
        return httpx.Response(200, json={"idOperazioneANPR": "alive-op", "listaSoggetti": {"datiSoggetto": [{"infoSoggettoEnte": []}]}})

    monkeypatch.setattr(client, "_post_json", fake_post_json)
    monkeypatch.setattr("app.modules.utenze.anpr.client._RESPONSE_MAP_VALIDATED", True)

    result = await client.c004_check_death("123456789", "SUBJ123")

    assert result.esito == "alive"


@pytest.mark.anyio
async def test_post_json_and_build_headers_cover_transport_and_verify(monkeypatch: pytest.MonkeyPatch) -> None:
    requests: list[httpx.Request] = []

    async def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return httpx.Response(200, json={"ok": True})

    transport = httpx.MockTransport(handler)

    class FakeAsyncClient(httpx.AsyncClient):
        def __init__(self, *args, **kwargs) -> None:
            assert kwargs["timeout"] == 30.0
            assert isinstance(kwargs["verify"], ssl.SSLContext) or kwargs["verify"] is True
            super().__init__(transport=transport)

    monkeypatch.setattr("app.modules.utenze.anpr.client.httpx.AsyncClient", FakeAsyncClient)
    monkeypatch.setattr("app.modules.utenze.anpr.client.settings.anpr_ssl_verify", True)
    monkeypatch.setattr("app.modules.utenze.anpr.client.settings.anpr_ca_bundle_path", "")

    client = AnprClient(auth_manager=AuthStub(), base_url="https://anpr.example.test")
    response = await client._post_json("/path", {"a": 1}, motivo_richiesta="x", purpose_id="p1")
    headers = await client._build_headers(b"{}", endpoint_url="https://anpr.example.test/path", motivo_richiesta="x", purpose_id="p2")

    assert response.status_code == 200
    assert requests[0].url.path == "/path"
    assert headers["Authorization"] == "Bearer voucher-token"


@pytest.mark.parametrize(
    ("info_items", "expected"),
    [
        ([], False),
        ([{}], False),
        ([{"chiave": None, "valore": None, "valoreTesto": None, "dettaglio": None}], False),
        # Death-related chiave: each positive signal on its own.
        ([{"chiave": "data morte", "valore": "S"}], True),
        ([{"chiave": "  Data MORTE ", "valore": " a "}], True),
        ([{"chiave": "data morte", "valoreTesto": "SI"}], True),
        ([{"chiave": "data morte", "valoreTesto": "  casi "}], True),
        ([{"chiave": "data morte", "valoreTesto": "sì"}], False),
        ([{"chiave": "data morte", "dettaglio": "Soggetto DECEDUTO"}], True),
        ([{"chiave": "data morte", "dettaglio": "dato corrispondente"}], True),
        ([{"chiave": "data morte", "dettaglio": "dato non corrispondente"}], False),
        ([{"chiave": "Verifica data MORTE", "dettaglio": " DATO NON CORRISPONDENTE "}], True),
        ([{"chiave": "verifica data morte", "dettaglio": "nessun match"}], False),
        ([{"chiave": "verifica stato", "dettaglio": "dato non corrispondente"}], False),
        ([{"chiave": "decesso", "valore": "N", "valoreTesto": "no"}], False),
        ([{"chiave": "deceduto", "valore": "X", "valoreData": "2025-01-31"}], False),
        # Death-related text outside chiave only counts with valore A/S.
        ([{"chiave": "stato", "valore": "S", "dettaglio": "evento morte registrato"}], True),
        ([{"chiave": "stato", "valore": "a", "descrizione": "Decesso"}], True),
        ([{"chiave": "stato", "valore": "S", "extra": {"nota": "morto"}}], True),
        ([{"chiave": "stato", "valore": "S", "extra": ["deceduto"]}], True),
        ([{"chiave": "stato", "valore": "S", "valoreData": "2025-01-31"}], False),
        ([{"chiave": "stato", "valore": "N", "dettaglio": "evento morte registrato"}], False),
        ([{"chiave": "stato", "valoreTesto": "si", "dettaglio": "deceduto"}], False),
        ([{"chiave": "stato", "valore": "S", "dettaglio": "dato corrispondente"}], False),
        # Non-string values and flags are stringified, falsy ones are blanked.
        ([{"chiave": 0, "valore": "S", "dettaglio": "morte"}], True),
        ([{"chiave": "data morte", "valore": True}], False),
        ([{"chiave": "data morte", "valore": False, "valoreTesto": 0, "dettaglio": []}], False),
        ([{"chiave": ["data morte"], "valore": "N", "valoreTesto": "si"}], True),
        ([{"chiave": "stato", "valore": ["S"], "dettaglio": "morte"}], False),
        # Death text outside chiave: case, nesting, non-string values and value boundaries.
        ([{"chiave": "stato", "valore": "S", "nota": "  SOGGETTO MORTO  "}], True),
        ([{"chiave": "stato", "valore": "A", "extra": {"Esito": "DECEDUTO"}}], True),
        ([{"chiave": "stato", "valore": "S", "a": "mor", "b": "to"}], False),
        ([{"chiave": "stato", "valore": "S", "a": "dece", "b": "sso"}], False),
        ([{"chiave": "stato", "valore": "S", "nota": None, "codice": 7}], False),
        ([{"chiave": "stato", "valore": "S", "nota": "ΑΣ morte"}], True),
        ([{"chiave": "stato", "valore": "S", "nota": "ΑΣ"}], False),
        ([{"valore": "S", "chiave": "stato", "flag": False, "n": 0, "x": "Morte"}], True),
        # Any matching item wins, regardless of position.
        ([{"chiave": "stato", "valore": "N"}, {"chiave": "data morte", "valore": "S"}], True),
        ([{"chiave": "data morte", "valore": "N"}, {"chiave": "stato", "valore": "S"}], False),
    ],
)
def test_has_deceased_info_characterization(info_items: list[dict], expected: bool) -> None:
    assert AnprClient._has_deceased_info(info_items) is expected


# Each item is negative only because of the blanked field: any needle leaking from a falsy JSON value flips it.
_FALSY_FIELD_ITEMS = {
    "chiave": {"valore": "N", "valoreTesto": "si", "dettaglio": "deceduto"},
    "valoreTesto": {"chiave": "data morte", "valore": "N", "dettaglio": "nessun match"},
    "dettaglio": {"chiave": "verifica data morte", "valore": "N", "valoreTesto": "no"},
    "valore": {"chiave": "stato", "dettaglio": "evento morte registrato"},
}


@pytest.mark.parametrize("field", list(_FALSY_FIELD_ITEMS))
@pytest.mark.parametrize("falsy", [None, False, 0, 0.0, -0.0, "", [], {}], ids=repr)
def test_has_deceased_info_falsy_json_values_never_signal_death(field: str, falsy: object) -> None:
    item = {**_FALSY_FIELD_ITEMS[field], field: falsy}

    assert AnprClient._has_deceased_info([item]) is False
    assert AnprClient._has_deceased_info([item, {"chiave": "data morte", "valore": "S"}]) is True


_C004_DEATH_INFO = {"chiave": "data decesso", "valoreTesto": "si", "valoreData": "2024-02-03"}


@pytest.mark.anyio
@pytest.mark.parametrize(
    ("payload", "expected"),
    [
        (
            {
                "idOperazioneANPR": "c-1",
                "listaAnomalie": [{"tipoErroreAnomalia": "soggetto cancellato"}],
            },
            ("cancelled", None, "soggetto cancellato"),
        ),
        (
            {
                "idOperazioneANPR": "c-2",
                "listaAnomalie": [{"stato": "cancellato", "valoreErroreAnomalia": "2024-01-01"}],
            },
            ("cancelled", None, "2024-01-01"),
        ),
        (
            # Without the anomaly text fields the detail falls back to the default text, never None.
            {"idOperazioneANPR": "c-3", "listaAnomalie": [{"stato": "cancellato"}]},
            ("cancelled", None, "ANPR anomaly"),
        ),
        (
            {
                "idOperazioneANPR": "d-1",
                "listaAnomalie": [
                    {
                        "testoErroreAnomalia": "soggetto deceduto",
                        "valoreErroreAnomalia": "2023-05-06",
                    }
                ],
            },
            ("deceased", date(2023, 5, 6), None),
        ),
        (
            {
                "idOperazioneANPR": "d-2",
                "listaSoggetti": {"datiSoggetto": [{"infoSoggettoEnte": [_C004_DEATH_INFO]}]},
            },
            ("deceased", date(2024, 2, 3), None),
        ),
        (
            {
                "idOperazioneANPR": "a-1",
                "listaSoggetti": {
                    "datiSoggetto": [
                        {"infoSoggettoEnte": [{"chiave": "x", "valoreData": "2022-07-08"}]}
                    ]
                },
            },
            ("alive", date(2022, 7, 8), None),
        ),
        ({"idOperazioneANPR": "a-2"}, ("alive", None, None)),
    ],
)
async def test_c004_check_death_success_outcomes_characterization(
    monkeypatch: pytest.MonkeyPatch, payload: dict, expected: tuple
) -> None:
    client = AnprClient(auth_manager=AuthStub(), base_url="https://anpr.example.test")

    async def fake_post_json(*args, **kwargs):
        return httpx.Response(200, json=payload)

    monkeypatch.setattr(client, "_post_json", fake_post_json)
    monkeypatch.setattr(client, "_build_operation_id", lambda: "op-client")

    result = await client.c004_check_death("123456789", "SUBJ123")

    assert (result.esito, result.data_decesso, result.error_detail) == expected
    assert result.success is True
    assert result.id_operazione_anpr == payload["idOperazioneANPR"]
    assert result.id_operazione_client == "op-client"
    assert result.raw_response == payload
    assert result.calls_used == 1
