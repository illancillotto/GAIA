"""Verify the stored HR account using the worker's native INAZ login."""

import asyncio
import json
import re
from pathlib import Path

from playwright.async_api import async_playwright

from .inaz_hr_password import login_state

POLICY = Path("/var/lib/gaia/inaz-query-hr/portal-policy.json")


async def verify_hr_login(username: str, password: str) -> str:
    # The GAIA HR Compose overlay supplies the same connector used by the worker.
    from inaz_kb.portal_login import Credentials, PortalAuthenticator

    tenant = json.loads(POLICY.read_text())["tenant_path"]
    if not re.fullmatch(r"/[A-Za-z0-9_-]+", tenant):
        raise ValueError("Percorso tenant INAZ non valido")
    auth = PortalAuthenticator(None, credentials=Credentials(username, password))
    async with async_playwright() as driver:
        browser = await driver.chromium.launch(headless=True)
        try:
            context = await browser.new_context(service_workers="block", accept_downloads=False)
            page = await context.new_page()
            result = await asyncio.wait_for(auth.login(browser, tenant), timeout=45)
            return await login_state(result, page, tenant)
        finally:
            await browser.close()
