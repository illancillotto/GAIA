"""Characterization of the inCass mailing receipt client against a fake transport."""

from __future__ import annotations

import asyncio
import json

import pytest

from app.modules.elaborazioni.capacitas.apps.incass.client import (
    AJAX_MAILING_LIST_URL,
    DLG_SPEDIZIONI_URL,
    CapacitasInCassSessionExpiredError,
    InCassClient,
)
from app.modules.elaborazioni.capacitas.models import (
    CapacitasInCassMailingReceiptParent,
    CapacitasInCassMailingShipmentRow,
)

_MAILING_URL = "https://incass3.servizicapacitas.com/pages/ajax/ajaxMailingList.aspx"
_EXPECTED_HEADERS = {
    "Accept": "*/*",
    "X-Requested-With": "XMLHttpRequest",
    "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
    "sec-fetch-dest": "empty",
    "sec-fetch-mode": "cors",
    "sec-fetch-site": "same-origin",
    "Referer": DLG_SPEDIZIONI_URL,
}


class _HttpStatusError(Exception):
    pass


class _Response:
    def __init__(self, text: str, *, url: str = _MAILING_URL, status_error: bool = False) -> None:
        self.text = text
        self.url = url
        self._status_error = status_error

    def raise_for_status(self) -> None:
        if self._status_error:
            raise _HttpStatusError("boom")


class _Http:
    def __init__(self, responses: list[_Response]) -> None:
        self._responses = responses
        self.posts: list[tuple[str, dict, dict]] = []
        self.gets: list[str] = []

    async def post(
        self, url: str, data: dict | None = None, headers: dict | None = None
    ) -> _Response:
        self.posts.append((url, data, headers))
        return self._responses.pop(0)

    async def get(self, url: str) -> _Response:
        self.gets.append(url)
        return self._responses.pop(0)


class _Manager:
    def __init__(self, responses: list[_Response]) -> None:
        self.http = _Http(responses)

    def get_http_client(self) -> _Http:
        return self.http


def _fetch(
    shipment: CapacitasInCassMailingShipmentRow, response: _Response
) -> tuple[object, _Http]:
    manager = _Manager([response])
    client = InCassClient(manager)  # type: ignore[arg-type]
    result = asyncio.run(client.fetch_mailing_receipt_parents(shipment))
    return result, manager.http


_FULL_SHIPMENT = CapacitasInCassMailingShipmentRow(
    external_id="sped/1 è&",
    avviso="0202 5/1",
    recipient="mario.rossi+pec@example.it",
    subject="Emissione avviso & ruolo",
    campaign="R2025/ML",
    send_code=7,
)
_EMPTY_SHIPMENT = CapacitasInCassMailingShipmentRow(external_id="sped-2")


@pytest.mark.parametrize(
    ("shipment", "expected_data"),
    [
        (
            _FULL_SHIPMENT,
            [
                ("op", "get-ricevute-pec"),
                ("id", "sped%2F1%20%C3%A8%26"),
                ("avviso", "0202%205%2F1"),
                ("dest", "mario.rossi%2Bpec%40example.it"),
                ("oggetto", "Emissione%20avviso%20%26%20ruolo"),
                ("account", "R2025%2FML"),
                ("codiceInvio", "7"),
            ],
        ),
        (
            _EMPTY_SHIPMENT,
            [
                ("op", "get-ricevute-pec"),
                ("id", "sped-2"),
                ("avviso", ""),
                ("dest", ""),
                ("oggetto", ""),
                ("account", ""),
                ("codiceInvio", ""),
            ],
        ),
        (
            CapacitasInCassMailingShipmentRow(
                external_id="sped-3", avviso="", recipient="", subject="", campaign="", send_code=0
            ),
            [
                ("op", "get-ricevute-pec"),
                ("id", "sped-3"),
                ("avviso", ""),
                ("dest", ""),
                ("oggetto", ""),
                ("account", ""),
                ("codiceInvio", "0"),
            ],
        ),
    ],
)
def test_fetch_mailing_receipt_parents_posts_exact_request(
    shipment: CapacitasInCassMailingShipmentRow, expected_data: list[tuple[str, str]]
) -> None:
    result, http = _fetch(shipment, _Response("[]"))

    assert result == []
    assert len(http.posts) == 1
    url, data, headers = http.posts[0]
    assert url == AJAX_MAILING_LIST_URL
    assert list(data.items()) == expected_data
    assert list(headers.items()) == list(_EXPECTED_HEADERS.items())


@pytest.mark.parametrize("external_id", [None, ""])
def test_fetch_mailing_receipt_parents_without_external_id_skips_transport(
    external_id: str | None,
) -> None:
    manager = _Manager([])
    client = InCassClient(manager)  # type: ignore[arg-type]

    result = asyncio.run(
        client.fetch_mailing_receipt_parents(
            CapacitasInCassMailingShipmentRow(external_id=external_id)
        )
    )

    assert result == []
    assert manager.http.posts == []


_ROW_A = {"IDParent": "parent-1", "Gruppo": "CONSEGNA", "Account": "R2025-ML", "Data": "17/12/2021"}
_ROW_B = {"IDParent": "parent-2"}


@pytest.mark.parametrize(
    ("body", "expected_ids"),
    [
        (json.dumps([_ROW_A, _ROW_B]), ["parent-1", "parent-2"]),
        (json.dumps(json.dumps([_ROW_B, _ROW_A])), ["parent-2", "parent-1"]),
        (
            json.dumps([_ROW_A, {"IDParent": ""}, {"IDParent": None}, {}, "bad", 3, None, _ROW_B]),
            ["parent-1", "parent-2"],
        ),
        (json.dumps({"results": [_ROW_A]}), []),
        (json.dumps(json.dumps({"results": [_ROW_A]})), []),
        (json.dumps(json.dumps(json.dumps([_ROW_A]))), []),
        ("", []),
        ("   ", []),
        (json.dumps(7), []),
    ],
)
def test_fetch_mailing_receipt_parents_parses_payload_shapes(
    body: str, expected_ids: list[str]
) -> None:
    result, _http = _fetch(_EMPTY_SHIPMENT, _Response(body))

    assert [parent.parent_id for parent in result] == expected_ids
    assert all(isinstance(parent, CapacitasInCassMailingReceiptParent) for parent in result)


def test_fetch_mailing_receipt_parents_maps_receipt_fields() -> None:
    result, _http = _fetch(_EMPTY_SHIPMENT, _Response(json.dumps([_ROW_A])))

    assert result == [
        CapacitasInCassMailingReceiptParent(
            parent_id="parent-1", group="CONSEGNA", account="R2025-ML", date="17/12/2021"
        )
    ]


def test_fetch_mailing_receipt_parents_propagates_http_status_error() -> None:
    with pytest.raises(_HttpStatusError, match="boom"):
        _fetch(_EMPTY_SHIPMENT, _Response("[]", status_error=True))


def test_fetch_mailing_receipt_parents_rejects_sso_redirect() -> None:
    response = _Response("[]", url="https://sso.servizicapacitas.com/pages/login.aspx")

    with pytest.raises(CapacitasInCassSessionExpiredError, match="Sessione inCass scaduta"):
        _fetch(_EMPTY_SHIPMENT, response)


def test_fetch_mailing_receipt_parents_rejects_error_redirect() -> None:
    response = _Response("[]", url="https://incass3.servizicapacitas.com/pages/errore.aspx")

    with pytest.raises(RuntimeError, match=r"errore\.aspx durante la chiamata ajaxmailinglist"):
        _fetch(_EMPTY_SHIPMENT, response)


@pytest.mark.parametrize("body", ["not-json{", json.dumps("plain")])
def test_fetch_mailing_receipt_parents_propagates_invalid_payload(body: str) -> None:
    with pytest.raises(json.JSONDecodeError):
        _fetch(_EMPTY_SHIPMENT, _Response(body))


def test_open_objman_dialog_keeps_url_that_already_has_parent() -> None:
    dialog_url = "https://objman.servizicapacitas.com/pages/allegati.aspx?idParent=parent-9&otp=x"
    final_url = "https://objman.servizicapacitas.com/pages/allegati.aspx?final=1"
    manager = _Manager(
        [
            _Response(
                f"dlgobjman <a href='{dialog_url}'>",
                url="https://incass3/pages/dialog/dlgObjMan.aspx",
            ),
            _Response("objman", url=final_url),
        ]
    )
    client = InCassClient(manager)  # type: ignore[arg-type]
    parent = CapacitasInCassMailingReceiptParent(parent_id="parent-9")

    assert asyncio.run(client._open_objman_dialog(parent)) == final_url
    assert manager.http.gets == [dialog_url]
    assert [post[1]["IDDlg"] for post in manager.http.posts] == ["dlgObjManCodex"]


@pytest.mark.parametrize(
    "payload",
    [{"results": ["not-a-dict"]}, {"results": []}, {"other": 1}, [], ["not-a-dict"], "text"],
)
def test_fetch_objman_otp_returns_none_without_dict_rows(payload: object) -> None:
    manager = _Manager([_Response(json.dumps(payload))])
    client = InCassClient(manager)  # type: ignore[arg-type]

    assert asyncio.run(client._fetch_objman_otp()) is None
