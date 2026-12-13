from __future__ import annotations

import httpx
import pytest

from app.modules.elaborazioni.capacitas.apps.involture.domande_irrigue import (
    CapacitasDomandaIrriguaRow,
    CapacitasDomandeIrrigueResult,
    DomandeIrrigueScraper,
    _decode_js_string_literal,
)
from app.modules.elaborazioni.capacitas.models import CapacitasAnagrafica
from app.modules.elaborazioni.capacitas.session import CapacitasSession, CapacitasSessionManager

INCOMPLETE = "Contesto Capacitas incompleto: richiesti CCO, COM, PVC e Fraz."


@pytest.mark.anyio
@pytest.mark.parametrize("missing", ["CCO", "COM", "PVC", "Fraz"])
async def test_fetch_for_anagrafica_rows_keeps_order_and_skips_each_incomplete_field(
    missing: str,
) -> None:
    calls: list[dict[str, object]] = []
    scraper = DomandeIrrigueScraper.__new__(DomandeIrrigueScraper)

    async def fake_fetch_domande_irrigue(self, **kwargs):
        calls.append(kwargs)
        if kwargs["cco"] == "000000003":
            raise ValueError("remote down")
        return CapacitasDomandeIrrigueResult(cco="fetched-cco", ccs=kwargs["ccs"], total_domande=2)

    scraper.fetch_domande_irrigue = fake_fetch_domande_irrigue.__get__(
        scraper, DomandeIrrigueScraper
    )
    context = {"PVC": "097", "COM": "179", "CCO": "000000002", "Fraz": "16"}
    rows = [
        CapacitasAnagrafica(
            id="row-1",
            IDXANA="idx-1",
            Patrimonio="T--------D",
            PVC="097",
            COM="179",
            CCO="000000001",
            Fraz="16",
            Sche=None,
            Denominazione="Primo",
            CodiceFiscale="CF1",
        ),
        CapacitasAnagrafica(
            id="row-2", IDXANA="idx-2", Denominazione="Secondo", **{**context, missing: ""}
        ),
        CapacitasAnagrafica(
            id="row-3",
            IDXANA="idx-3",
            PVC="097",
            COM="179",
            CCO="000000003",
            Fraz="16",
            Sche="00007",
        ),
    ]

    result = await scraper.fetch_for_anagrafica_rows(rows, include_details=True)

    assert calls == [
        {
            "cco": "000000001",
            "com": "179",
            "pvc": "097",
            "fra": "16",
            "ccs": "00000",
            "include_details": True,
        },
        {
            "cco": "000000003",
            "com": "179",
            "pvc": "097",
            "fra": "16",
            "ccs": "00007",
            "include_details": True,
        },
    ]
    assert result.source_total == 3
    assert result.checked_records == 3
    assert result.records_with_domande == 1
    assert [item.source_row_id for item in result.items] == ["row-1", "row-2", "row-3"]
    assert result.items[0].cco == "fetched-cco"
    assert result.items[0].ccs == "00000"
    assert result.items[0].source_denominazione == "Primo"
    assert result.items[0].source_codice_fiscale == "CF1"
    assert result.items[0].patrimonio_has_domanda_hint is True
    assert result.items[0].error is None
    assert result.items[1].error == INCOMPLETE
    assert result.items[1].total_domande == 0
    assert result.items[1].source_denominazione == "Secondo"
    assert result.items[2].error == "remote down"
    assert result.items[2].cco == "000000003"
    assert result.items[2].ccs == "00007"


@pytest.mark.anyio
async def test_fetch_for_anagrafica_rows_fail_fast_stops_before_later_rows() -> None:
    calls: list[str] = []
    boom = ValueError("remote down")
    scraper = DomandeIrrigueScraper.__new__(DomandeIrrigueScraper)

    async def fake_fetch_domande_irrigue(self, **kwargs):
        calls.append(kwargs["cco"])
        raise boom

    scraper.fetch_domande_irrigue = fake_fetch_domande_irrigue.__get__(
        scraper, DomandeIrrigueScraper
    )
    complete = CapacitasAnagrafica(id="row-1", PVC="097", COM="179", CCO="000000001", Fraz="16")
    incomplete = CapacitasAnagrafica(id="row-2", PVC="097", COM="179", CCO="000000002", Fraz=None)

    with pytest.raises(ValueError) as remote_error:
        await scraper.fetch_for_anagrafica_rows([complete, incomplete], continue_on_error=False)
    assert remote_error.value is boom
    assert remote_error.value.__cause__ is None
    assert calls == ["000000001"]

    with pytest.raises(RuntimeError) as context_error:
        await scraper.fetch_for_anagrafica_rows([incomplete, complete], continue_on_error=False)
    assert type(context_error.value) is RuntimeError
    assert context_error.value.args == (INCOMPLETE,)
    assert context_error.value.__cause__ is None
    assert context_error.value.__context__ is None
    assert calls == ["000000001"]


@pytest.mark.anyio
async def test_fetch_domande_irrigue_without_details_falls_back_to_request_context() -> None:
    paths: list[str] = []

    async def handler(request: httpx.Request) -> httpx.Response:
        paths.append(request.url.path)
        if request.url.path.endswith("/pages/domandeIrrigaz.aspx"):
            return httpx.Response(
                200,
                text="""<script>loadDataGridV2(jQuery("#grdRis"), "[ {ID: '', Domanda: '1'} ]", false);</script>""",
            )
        return httpx.Response(200, text="<html></html>")

    manager = CapacitasSessionManager("user", "pass")
    manager._http = httpx.AsyncClient(
        transport=httpx.MockTransport(handler), base_url="https://involture1.servizicapacitas.com"
    )
    manager._session = CapacitasSession(token="tok-123")
    try:
        scraper = DomandeIrrigueScraper(manager)
        result = await scraper.fetch_domande_irrigue(
            cco="000000001", com="179", pvc="097", fra="16", ccs="00000"
        )
        detailed = CapacitasDomandeIrrigueResult(domande=[CapacitasDomandaIrriguaRow(ID=None)])
        await scraper._append_details(detailed, "ref")
    finally:
        await manager.close()

    assert paths == ["/pages/rptCertificato.aspx", "/pages/domandeIrrigaz.aspx"]
    assert (result.cco, result.com, result.pvc, result.fra, result.ccs) == (
        "000000001",
        "179",
        "097",
        "16",
        "00000",
    )
    assert result.total_domande == 1
    assert result.details_by_domanda_id == {}
    assert detailed.details_by_domanda_id == {}
    assert _decode_js_string_literal("123") == "2"
