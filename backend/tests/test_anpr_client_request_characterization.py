"""Characterization of the C030/C004 request bytes, failure results and error logs.

Every ANPR call is served by ``httpx.MockTransport`` with synthetic identifiers only.
"""

from __future__ import annotations

import dataclasses
import logging
from datetime import date

import httpx
import pytest

from app.modules.utenze.anpr import client as client_module
from app.modules.utenze.anpr.client import AnprClient

BASE_URL = "https://anpr.example.test"
C030_URL = f"{BASE_URL}/C030-servizioAccertamentoIdUnicoNazionale/v1/anpr-service-e002"
C004_URL = f"{BASE_URL}/C004-servizioVerificaDichDecesso/v1/anpr-service-e002"
LOGGER_NAME = "app.modules.utenze.anpr.client"


class RecordingAuthStub:
    def __init__(self) -> None:
        self.calls: list[tuple] = []

    async def get_voucher(
        self, purpose_id: str | None = None, tracking_digest: str | None = None
    ) -> str:
        self.calls.append(("voucher", purpose_id, tracking_digest))
        return "voucher-token"

    def build_agid_jwt_signature(
        self, payload_bytes: bytes, *, endpoint_url: str, digest_header: str
    ) -> str:
        self.calls.append(("signature", payload_bytes, endpoint_url, digest_header))
        return "signature-token"

    def build_agid_jwt_tracking_evidence(
        self, *, endpoint_url: str, purpose_id: str | None = None
    ) -> str:
        self.calls.append(("tracking", endpoint_url, purpose_id))
        return f"tracking-{purpose_id or 'none'}"


@pytest.fixture
def anpr_env(monkeypatch: pytest.MonkeyPatch):
    sent: list[httpx.Request] = []
    replies: list[httpx.Response | Exception] = []

    async def handler(request: httpx.Request) -> httpx.Response:
        sent.append(request)
        reply = replies.pop(0)
        if isinstance(reply, Exception):
            raise reply
        return reply

    transport = httpx.MockTransport(handler)

    class FakeAsyncClient(httpx.AsyncClient):
        def __init__(self, *args, **kwargs) -> None:
            super().__init__(transport=transport)

    monkeypatch.setattr(client_module.httpx, "AsyncClient", FakeAsyncClient)
    monkeypatch.setattr(client_module.time, "time", lambda: 1700000000.123)
    monkeypatch.setattr(client_module.settings, "purpose_id_c030", " purpose-c030 ")
    monkeypatch.setattr(client_module.settings, "purpose_id_c004", "")
    monkeypatch.setattr(client_module, "_RESPONSE_MAP_VALIDATED", True)
    auth = RecordingAuthStub()
    return AnprClient(auth_manager=auth, base_url=f"{BASE_URL}/"), auth, sent, replies


def _error_logs(caplog: pytest.LogCaptureFixture) -> list[tuple]:
    return [
        (record.levelname, record.msg, record.args, record.exc_info is not None)
        for record in caplog.records
        if record.name == LOGGER_NAME
    ]


@pytest.mark.anyio
async def test_c030_emits_exact_request_bytes_and_headers(anpr_env) -> None:
    client, auth, sent, replies = anpr_env
    replies.append(httpx.Response(200, json={"idOperazioneANPR": "op-1"}))

    await client.c030_get_anpr_id("AAAAAA00A00A000A", "SUBJ-1", reference_date=date(2026, 1, 2))

    body = (
        b'{"idOperazioneClient":"1700000000123","criteriRicerca":{"codiceFiscale":"AAAAAA00A00A000A"},'
        b'"datiRichiesta":{"dataRiferimentoRichiesta":"2026-01-02","motivoRichiesta":"GAIA-CHECK-SUBJ-1",'
        b'"casoUso":"C030"}}'
    )
    assert len(sent) == 1
    assert sent[0].method == "POST"
    assert str(sent[0].url) == C030_URL
    assert sent[0].content == body
    assert sent[0].headers["Authorization"] == "Bearer voucher-token"
    assert sent[0].headers["Agid-JWT-TrackingEvidence"] == "tracking-purpose-c030"
    assert sent[0].headers["Content-Type"] == "application/json"
    assert auth.calls[0] == ("tracking", C030_URL, "purpose-c030")
    assert auth.calls[1][:2] == ("voucher", "purpose-c030")
    assert auth.calls[2][:3] == ("signature", body, C030_URL)


@pytest.mark.anyio
async def test_c004_emits_exact_request_bytes_and_headers(anpr_env) -> None:
    client, auth, sent, replies = anpr_env
    replies.append(httpx.Response(200, json={"idOperazioneANPR": "op-2"}))

    await client.c004_check_death(
        "ID-ANPR-1",
        "SUBJ-2",
        reference_date=date(2026, 3, 4),
        death_event_date=date(2025, 12, 31),
    )

    body = (
        b'{"idOperazioneClient":"1700000000123","criteriRicerca":{"idANPR":"ID-ANPR-1"},'
        b'"verifica":{"datiDecesso":{"dataEvento":"2025-12-31"}},'
        b'"datiRichiesta":{"dataRiferimentoRichiesta":"2026-03-04","motivoRichiesta":"GAIA-CHECK-SUBJ-2",'
        b'"casoUso":"C004"}}'
    )
    assert len(sent) == 1
    assert str(sent[0].url) == C004_URL
    assert sent[0].content == body
    assert sent[0].headers["Agid-JWT-TrackingEvidence"] == "tracking-none"
    assert auth.calls[0] == ("tracking", C004_URL, None)
    assert auth.calls[1][:2] == ("voucher", None)


HTTP_FAILURES = [
    pytest.param(
        httpx.Response(
            404,
            json={
                "idOperazioneANPR": "op-404",
                "listaErrori": [{"testoErroreAnomalia": "Soggetto non trovato"}],
            },
        ),
        "not_found",
        "op-404",
        "Soggetto non trovato",
        {
            "idOperazioneANPR": "op-404",
            "listaErrori": [{"testoErroreAnomalia": "Soggetto non trovato"}],
        },
        False,
        id="404-json",
    ),
    pytest.param(
        httpx.Response(404, text="plain not found"),
        "not_found",
        None,
        "plain not found",
        None,
        False,
        id="404-text",
    ),
    pytest.param(
        httpx.Response(
            503, json={"idOperazioneANPR": 77, "listaAnomalie": [{"codiceErroreAnomalia": "E1"}]}
        ),
        "error",
        "77",
        "E1",
        {"idOperazioneANPR": 77, "listaAnomalie": [{"codiceErroreAnomalia": "E1"}]},
        True,
        id="503-json",
    ),
    pytest.param(
        httpx.Response(500, content=b""),
        "error",
        None,
        "HTTP 500",
        None,
        True,
        id="500-empty",
    ),
]


@pytest.mark.anyio
@pytest.mark.parametrize(("reply", "esito", "op_id", "detail", "raw", "logged"), HTTP_FAILURES)
async def test_c030_http_status_failures(
    anpr_env, caplog, reply, esito, op_id, detail, raw, logged
) -> None:
    client, _auth, _sent, replies = anpr_env
    replies.append(reply)
    caplog.set_level(logging.DEBUG, logger=LOGGER_NAME)

    result = await client.c030_get_anpr_id("AAAAAA00A00A000A", "SUBJ-3")

    assert dataclasses.asdict(result) == {
        "success": False,
        "anpr_id": None,
        "id_operazione_anpr": op_id,
        "esito": esito,
        "error_detail": detail,
        "id_operazione_client": "1700000000123",
    }
    expected_logs = (
        [("ERROR", "ANPR C030 HTTP error for subject=%s", ("SUBJ-3",), True)] if logged else []
    )
    assert _error_logs(caplog) == expected_logs


@pytest.mark.anyio
@pytest.mark.parametrize(("reply", "esito", "op_id", "detail", "raw", "logged"), HTTP_FAILURES)
async def test_c004_http_status_failures(
    anpr_env, caplog, reply, esito, op_id, detail, raw, logged
) -> None:
    client, _auth, _sent, replies = anpr_env
    replies.append(reply)
    caplog.set_level(logging.DEBUG, logger=LOGGER_NAME)

    result = await client.c004_check_death("ID-ANPR-1", "SUBJ-4")

    assert dataclasses.asdict(result) == {
        "success": False,
        "esito": esito,
        "data_decesso": None,
        "id_operazione_anpr": op_id,
        "error_detail": detail,
        "id_operazione_client": "1700000000123",
        "raw_response": raw,
        "calls_used": 1,
    }
    expected_logs = (
        [("ERROR", "ANPR C004 HTTP error for subject=%s", ("SUBJ-4",), True)] if logged else []
    )
    assert _error_logs(caplog) == expected_logs


@pytest.mark.anyio
async def test_c030_and_c004_request_errors(anpr_env, caplog) -> None:
    client, _auth, _sent, replies = anpr_env
    replies.append(httpx.ConnectError("connection refused"))
    replies.append(httpx.ReadTimeout("read timed out"))
    caplog.set_level(logging.DEBUG, logger=LOGGER_NAME)

    c030 = await client.c030_get_anpr_id("AAAAAA00A00A000A", "SUBJ-5")
    c004 = await client.c004_check_death("ID-ANPR-1", "SUBJ-6")

    assert dataclasses.asdict(c030) == {
        "success": False,
        "anpr_id": None,
        "id_operazione_anpr": None,
        "esito": "error",
        "error_detail": "connection refused",
        "id_operazione_client": "1700000000123",
    }
    assert dataclasses.asdict(c004) == {
        "success": False,
        "esito": "error",
        "data_decesso": None,
        "id_operazione_anpr": None,
        "error_detail": "read timed out",
        "id_operazione_client": "1700000000123",
        "raw_response": None,
        "calls_used": 1,
    }
    assert _error_logs(caplog) == [
        ("ERROR", "ANPR C030 request error for subject=%s", ("SUBJ-5",), True),
        ("ERROR", "ANPR C004 request error for subject=%s", ("SUBJ-6",), True),
    ]


@pytest.mark.anyio
async def test_success_results_are_unchanged(anpr_env, caplog) -> None:
    client, _auth, _sent, replies = anpr_env
    c030_body = {
        "idOperazioneANPR": "op-7",
        "listaSoggetti": {"datiSoggetto": [{"identificativi": {"idANPR": 42}}]},
    }
    c004_body = {
        "idOperazioneANPR": "op-8",
        "listaSoggetti": {"datiSoggetto": [{"infoSoggettoEnte": []}]},
    }
    replies.append(httpx.Response(200, json=c030_body))
    replies.append(httpx.Response(200, json=c004_body))
    caplog.set_level(logging.DEBUG, logger=LOGGER_NAME)

    c030 = await client.c030_get_anpr_id("AAAAAA00A00A000A", "SUBJ-7")
    c004 = await client.c004_check_death("ID-ANPR-1", "SUBJ-8")

    assert dataclasses.asdict(c030) == {
        "success": True,
        "anpr_id": "42",
        "id_operazione_anpr": "op-7",
        "esito": "anpr_id_found",
        "error_detail": None,
        "id_operazione_client": "1700000000123",
    }
    assert dataclasses.asdict(c004) == {
        "success": True,
        "esito": "alive",
        "data_decesso": None,
        "id_operazione_anpr": "op-8",
        "error_detail": None,
        "id_operazione_client": "1700000000123",
        "raw_response": c004_body,
        "calls_used": 1,
    }
    assert _error_logs(caplog) == []
