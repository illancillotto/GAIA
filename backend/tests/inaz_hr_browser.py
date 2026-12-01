"""Explicit worker integration suite with Chromium and the connector's synthetic fixture DB."""

import asyncio
import fcntl
import json
import os
from html import escape
from urllib.parse import parse_qs

import pytest
from comsql_fixtures import EDITOR_FORM, START_FORM, grid, menu
from inaz_kb.portal_comsql import EDITOR, MENU, START
from inaz_kb.portal_http import fetch
from playwright.async_api import Browser, BrowserType
from test_hr_month_pilot import sample_service

from app.modules.presenze.services import inaz_hr_acquisition as pilot


def table(data, mode):
    names = [name.capitalize() for name in data["columns"]]
    if mode == "unknown":
        names[0] += "_other"
    if mode == "duplicate":
        names[0] = names[1]
    if mode == "reordered":
        names.reverse()
    labels = [escape(name) + ("<i>clear</i>" if data["rows"] else "") for name in names]
    rows = ["<tr><th>filter_list</th><th>" + "</th><th>".join(labels) + "</th><th></th></tr>"]
    for index, cells in enumerate(data["rows"], 1):
        values = [str(index), *cells, ""]
        rows.append("<tr>" + "".join(f"<td>{escape(v)}</td>" for v in values) + "</tr>")
    return (
        grid().split('<table id="com0"')[0]
        + '<table id="com0" class="LstTable">'
        + "".join(rows)
        + "</table>"
    )


@pytest.mark.parametrize("mode", ["ok", "unknown", "duplicate", "reordered", "mfa", "expired"])
def test_worker_browser(tmp_path, monkeypatch, mode):
    fixture = sample_service(tmp_path)
    base = "https://serviziweb.inaz.it" + fixture.policy["tenant_path"]
    logins = []
    queries = []
    november = tmp_path / "hr-pilota-2026-11.json"
    november.write_text("previous")

    async def serve(route):
        req = route.request
        path = req.url.removeprefix(base)
        if path == "/":
            body = "<iframe src='FunPers/Login.aspx'></iframe>"
        elif path == "/FunPers/Login.aspx":
            body = """<form method=post action='../PageFun/Verif1Login.aspx'>
            <input id=login name=login><input id=pwd name=pwd type=password>
            <input id=CmdInvia type=submit></form>"""
        elif path == "/PageFun/Verif1Login.aspx":
            logins.append(parse_qs(req.post_data))
            dest = "../HomeCliente/Home.aspx" if mode != "mfa" else "../FunPers/Login.aspx?mfa=1"
            body = f"<iframe src='{dest}'></iframe>"
        elif path == "/FunPers/Login.aspx?mfa=1":
            body = "<input id='IdAuthCode'>"
        elif path == "/HomeCliente/Home.aspx":
            body = "<b>Password scaduta</b>" if mode == "expired" else "<p>Home</p>"
        elif path == MENU:
            await asyncio.sleep(0.06)
            body = menu()
        elif path == START:
            body = START_FORM
        elif path == EDITOR:
            fields = parse_qs(req.post_data)
            if "CampoComando" in fields:
                sql = fields["CampoComando"][0]
                queries.append(sql)
                data = await fixture.transport.execute_select({}, sql)
                body = table(data, mode if "20261201" in sql else "ok")
            else:
                body = EDITOR_FORM
        else:
            await route.abort()
            return
        await route.fulfill(body=body, content_type="text/html; charset=utf-8")

    original_launch = BrowserType.launch
    original_context = Browser.new_context

    async def launch(browser_type, **kwargs):
        return await original_launch(
            browser_type, executable_path=os.getenv("INAZ_TEST_BROWSER"), **kwargs
        )

    async def context(browser, **kwargs):
        ctx = await original_context(browser, **kwargs)
        await ctx.route("**/*", serve)
        return ctx

    monkeypatch.setattr(BrowserType, "launch", launch)
    monkeypatch.setattr(Browser, "new_context", context)
    run = pilot.run_worker(tmp_path, "synthetic", "synthetic-password")
    if mode == "ok":
        asyncio.run(run)
        result = json.loads(november.read_text())
        assert len(result["rapporti"]) == 104
        assert result["campioni"]["operai"] is None
        assert november.stat().st_mode & 0o777 == 0o600
    else:
        expected = {
            "expired": pilot.PasswordChangeRequired,
            "mfa": PermissionError,
            "duplicate": ValueError,
            "unknown": KeyError,
            "reordered": ValueError,
        }
        with pytest.raises(expected[mode]):
            asyncio.run(run)
        assert november.read_text() == "previous"
    assert logins == [{"login": ["synthetic"], "pwd": ["synthetic-password"]}]
    october = tmp_path / "hr-pilota-2026-10.json"
    if mode in {"mfa", "expired"}:
        assert not october.exists() and not queries
    else:
        result = json.loads(october.read_text())
        assert len(result["rapporti"]) == 104
        assert result["campioni"]["operai"]["rapporto"] == 3
        assert result["campioni"]["impiegati"]["movimenti"][0]["causale"] == "FERIE"


def test_policy_and_lock_precede_browser(tmp_path):
    fixture = sample_service(tmp_path)
    with (tmp_path / "hr-worker.lock").open("w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        with pytest.raises(BlockingIOError):
            asyncio.run(pilot.run_worker(tmp_path, "synthetic", "synthetic"))
    policy = fixture.policy
    for changes in (
        {"execution_enabled": False},
        {"select": {**policy["select"], "enabled": False}},
        {"transport": "visualizza_script", "editor_query_id": "1"},
    ):
        (tmp_path / "portal-policy.json").write_text(json.dumps({**policy, **changes}))
        with pytest.raises(PermissionError):
            asyncio.run(pilot.run_worker(tmp_path, "synthetic", "synthetic"))


def test_noisy_home_rejected_then_isolated():
    async def exercise():
        async with pilot.async_playwright() as driver:
            browser = await driver.chromium.launch(executable_path=os.getenv("INAZ_TEST_BROWSER"))
            context = await browser.new_context(service_workers="block")
            page = await context.new_page()
            base = "https://serviziweb.inaz.it/synthetic"

            async def server(route):
                if route.request.url == base + "/menu":
                    if route.request.frame.page == page:
                        await page.evaluate("fetch('/synthetic/widget').catch(()=>{})")
                await route.fulfill(body="ok", content_type="text/html")

            await context.route("**/*", server)
            await page.goto(base + "/home")
            with pytest.raises(PermissionError, match="Unexpected portal request"):
                await fetch(page, base + "/menu")
            await pilot.isolate_home(browser, "/synthetic")
            assert page.is_closed()
            (isolated,) = context.pages
            assert await fetch(isolated, base + "/menu") == "ok"
            await browser.close()

    asyncio.run(exercise())
