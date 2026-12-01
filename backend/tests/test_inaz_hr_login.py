import asyncio
import sys
from types import ModuleType, SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest

from app.modules.presenze.services import inaz_hr_login as login


def test_login_is_bounded_and_closes_browser(tmp_path, monkeypatch):
    policy = tmp_path / "portal-policy.json"
    monkeypatch.setattr(login, "POLICY", policy)
    connector = ModuleType("inaz_kb.portal_login")
    connector.Credentials = MagicMock()
    authenticate = AsyncMock(return_value={"authentication_state": "authenticated"})
    connector.PortalAuthenticator = MagicMock(return_value=SimpleNamespace(login=authenticate))
    monkeypatch.setitem(sys.modules, "inaz_kb.portal_login", connector)
    browser = AsyncMock()
    driver = SimpleNamespace(chromium=SimpleNamespace(launch=AsyncMock(return_value=browser)))
    manager = MagicMock()
    manager.__aenter__.return_value = driver
    monkeypatch.setattr(login, "async_playwright", lambda: manager)

    policy.write_text('{"tenant_path":"//other.example"}')
    with pytest.raises(ValueError):
        asyncio.run(login.verify_hr_login("hr", "synthetic"))
    driver.chromium.launch.assert_not_awaited()

    policy.write_text('{"tenant_path":"/portalecbo"}')
    assert asyncio.run(login.verify_hr_login("hr", "synthetic")) == "authenticated"
    authenticate.assert_awaited_once_with(browser, "/portalecbo")
    connector.Credentials.assert_called_once_with("hr", "synthetic")
    browser.new_context.assert_awaited_once_with(service_workers="block", accept_downloads=False)
    browser.close.assert_awaited_once()
    authenticate.side_effect = TimeoutError()
    with pytest.raises(TimeoutError):
        asyncio.run(login.verify_hr_login("hr", "synthetic"))
    assert browser.close.await_count == 2
