"""Acquire GAIA's two pilot months with the worker-mounted INAZ connector."""

import asyncio
import fcntl
import os
from pathlib import Path

from inaz_kb.hr_month_pilot import COLUMNS, run_months
from inaz_kb.hr_worker import WorkerTransport
from inaz_kb.portal_login import HOST, Credentials, login_page
from inaz_kb.portal_service import PortalService
from playwright.async_api import async_playwright

from .inaz_hr_password import PasswordChangeRequired, login_state


class HrTransport(WorkerTransport):
    async def execute_select(self, policy, sql):
        result = await super().execute_select(policy, sql)
        # ComSql adds a "clear" control to populated column headers. Only the
        # pilot's known labels may be mapped. read_rows checks the ordered schema.
        aliases = {
            label + suffix: label
            for schema in COLUMNS.values()
            for label in schema
            for suffix in ("", "clear")
        }
        columns = [aliases[column.lower()] for column in result["columns"]]
        return {**result, "columns": columns}


async def isolate_home(browser, tenant):
    home = login_page(browser)
    page = await home.context.new_page()
    await home.close()
    url = f"https://{HOST}{tenant}/gaia-hr-worker.html"

    async def document(route):
        await route.fulfill(
            content_type="text/html",
            headers={"Content-Security-Policy": "default-src 'none'; connect-src 'self'"},
            body="<!doctype html><title>GAIA HR</title>",
        )

    await page.route(url, document)
    try:
        await page.goto(url, wait_until="load", timeout=15000)
    finally:
        await page.unroute(url, document)


async def acquire(service, browser, credentials):
    context = await browser.new_context(service_workers="block", accept_downloads=False)
    page = await context.new_page()
    service.transport = WorkerTransport(browser, credentials)
    login = await asyncio.wait_for(service.transport.login(service.policy), 45)
    state = await login_state(login, page, service.policy["tenant_path"])
    ensure_authenticated(state)
    await isolate_home(browser, service.policy["tenant_path"])


def ensure_authenticated(state):
    if state == "password_change_required":
        raise PasswordChangeRequired
    if state != "authenticated":
        raise PermissionError("Autenticazione INAZ HR incompleta")


async def pilot_months(service):
    service.transport = HrTransport(
        service.transport.browser, service.transport.authenticator.credentials
    )
    await run_months(service, True)


async def run_worker(private: Path, username: str, password: str) -> None:
    await run_acquisition(private, Credentials(username, password), pilot_months)


async def run_acquisition(private, credentials, collect):
    service = PortalService(private)
    policy = service.policy
    if not (
        policy["execution_enabled"]
        and policy.get("select", {}).get("enabled")
        and policy.get("transport", "comsql") == "comsql"
    ):
        raise PermissionError("Query HR disabilitate nella policy INAZ")
    fd = os.open(private / "hr-worker.lock", os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, "w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        async with async_playwright() as driver:
            browser = await driver.chromium.launch(headless=True)
            try:
                await acquire(service, browser, credentials)
                await collect(service)
            finally:
                await browser.close()
