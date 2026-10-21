from __future__ import annotations

import asyncio
import html
import logging
import os
import random
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

from playwright.async_api import (
    Browser,
    BrowserContext,
    Page,
    Playwright,
    async_playwright,
)
from playwright.async_api import (
    TimeoutError as PlaywrightTimeoutError,
)

logger = logging.getLogger(__name__)

POSTA_ONLINE_HOME_URL = "https://www.posta-online.it/"
POSTA_ONLINE_LOGIN_URL = "https://idp-business.poste.it/jod-idp-business/cas/login.html"
POSTA_ONLINE_CORRESPONDENCE_HOME_URL = "https://corrispondenza.poste.it/"
POSTA_ONLINE_ARCHIVE_URL = "https://corrispondenza.poste.it/col/archivio.do"
POSTA_ONLINE_ARCHIVE_ENTRY_URL = f"{POSTA_ONLINE_ARCHIVE_URL}?callback_url=https://corrispondenza.poste.it:443/col/archivio.do"
POSTA_ONLINE_CONTACTS_URL = "https://corrispondenza.poste.it/col/gestioneListeContatti.do"
POSTA_ONLINE_DETAIL_URL = "https://corrispondenza.poste.it/col/dettaglio.do"
POSTA_ONLINE_BROWSER_USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.7339.16 Safari/537.36"
POSTA_ONLINE_STORAGE_STATE_PATH = os.getenv("POSTA_ONLINE_STORAGE_STATE_PATH")
POSTA_ONLINE_CDP_URL = os.getenv("POSTA_ONLINE_CDP_URL")

_INVIO_ID_RE = re.compile(r"(?:idInvio|id_invio)[^0-9]{0,40}([0-9]{4,})", re.IGNORECASE)
_COOKIE_BUTTON_SELECTORS = (
    "#truste-consent-button",
    "#truste-consent-required",
    "#truste-consent-required2",
    "button:has-text('Accetta')",
    "button:has-text('Accetto')",
    "button:has-text('Accetta tutti')",
    "button:has-text('Rifiuta')",
    "button:has-text('Continua')",
)
_OVERLAY_SELECTORS = (
    ".pageLoader",
    "#trustarc-banner-overlay",
    "#truste-consent-track",
    ".truste_box_overlay",
    ".content-alert-browser",
)
_INTERACTIVE_AUTH_MARKERS = ("otp", "codice temporaneo", "notifica", "autorizza", "posteid")
_LOGIN_ERROR_MARKERS = (
    "credenziali",
    "password errata",
    "nome utente o la password",
    "utenza bloccata",
    "accesso non riuscito",
    "mancato accesso",
    "errore",
)


@dataclass(slots=True)
class PostaOnlineScrapeConfig:
    min_delay_ms: int = 3500
    max_delay_ms: int = 9000
    burst_request_limit: int = 25
    burst_pause_min_ms: int = 60000
    burst_pause_max_ms: int = 180000
    retry_base_delay_ms: int = 30000
    retry_max_delay_ms: int = 300000
    max_retries: int = 1
    max_pages: int | None = None
    max_details: int | None = None
    include_contacts: bool = True
    include_details: bool = True
    continue_on_error: bool = True
    headless: bool = True
    shipment_ids: list[str] | None = None
    storage_state_path: str | None = POSTA_ONLINE_STORAGE_STATE_PATH
    cdp_url: str | None = POSTA_ONLINE_CDP_URL


class PoliteThrottle:
    def __init__(
        self,
        *,
        min_delay_ms: int,
        max_delay_ms: int,
        burst_request_limit: int = 25,
        burst_pause_min_ms: int = 60000,
        burst_pause_max_ms: int = 180000,
        retry_base_delay_ms: int = 30000,
        retry_max_delay_ms: int = 300000,
    ) -> None:
        self.min_delay_ms = max(1000, min_delay_ms)
        self.max_delay_ms = max(self.min_delay_ms, max_delay_ms)
        self.burst_request_limit = max(1, burst_request_limit)
        self.burst_pause_min_ms = max(self.max_delay_ms, burst_pause_min_ms)
        self.burst_pause_max_ms = max(self.burst_pause_min_ms, burst_pause_max_ms)
        self.retry_base_delay_ms = max(1000, retry_base_delay_ms)
        self.retry_max_delay_ms = max(self.retry_base_delay_ms, retry_max_delay_ms)
        self._request_count = 0

    async def wait(self, label: str) -> None:
        delay_ms = random.randint(self.min_delay_ms, self.max_delay_ms)
        logger.info("Poste Online throttle %s: attesa %.1fs", label, delay_ms / 1000)
        await asyncio.sleep(delay_ms / 1000)
        self._request_count += 1
        if self._request_count % self.burst_request_limit == 0:
            pause_ms = random.randint(self.burst_pause_min_ms, self.burst_pause_max_ms)
            logger.info(
                "Poste Online throttle %s: pausa lunga anti-rate-limit dopo %d richieste: %.1fs",
                label,
                self._request_count,
                pause_ms / 1000,
            )
            await asyncio.sleep(pause_ms / 1000)

    async def wait_retry(self, label: str, attempt: int, retry_after_seconds: int | None = None) -> None:
        exponential_ms = min(self.retry_max_delay_ms, self.retry_base_delay_ms * (2 ** max(0, attempt - 1)))
        jitter_ms = random.randint(0, max(1000, exponential_ms // 3))
        delay_ms = max(exponential_ms + jitter_ms, (retry_after_seconds or 0) * 1000)
        logger.warning("Poste Online %s retry %d: backoff %.1fs", label, attempt, delay_ms / 1000)
        await asyncio.sleep(delay_ms / 1000)


class PostaOnlineTransientError(RuntimeError):
    """A remote failure that may clear after a cooldown."""


class PostaOnlineCircuitOpen(RuntimeError):
    """Stop this session while keeping its checkpoint available for resumption."""


class PostaOnlineBrowserClient:
    def __init__(self, config: PostaOnlineScrapeConfig) -> None:
        self.config = config
        self.throttle = PoliteThrottle(
            min_delay_ms=config.min_delay_ms,
            max_delay_ms=config.max_delay_ms,
            burst_request_limit=config.burst_request_limit,
            burst_pause_min_ms=config.burst_pause_min_ms,
            burst_pause_max_ms=config.burst_pause_max_ms,
            retry_base_delay_ms=config.retry_base_delay_ms,
            retry_max_delay_ms=config.retry_max_delay_ms,
        )
        self._playwright: Playwright | None = None
        self._browser: Browser | None = None
        self._context: BrowserContext | None = None
        self._page: Page | None = None
        self._external_browser = False

    @property
    def page(self) -> Page:
        if self._page is None:
            raise RuntimeError("Pagina Poste Online non inizializzata")
        return self._page

    @property
    def context(self) -> BrowserContext:
        if self._context is None:
            raise RuntimeError("Context Poste Online non inizializzato")
        return self._context

    async def __aenter__(self) -> PostaOnlineBrowserClient:
        self._playwright = await async_playwright().start()
        if self.config.cdp_url:
            self._browser = await self._playwright.chromium.connect_over_cdp(self.config.cdp_url)
            self._external_browser = True
            self._context = self._browser.contexts[0] if self._browser.contexts else await self._browser.new_context()
            self._page = self._pick_existing_page(self._context) or await self._context.new_page()
            self._page.set_default_timeout(60000)
            return self

        self._browser = await self._playwright.chromium.launch(headless=self.config.headless)
        storage_state = self.config.storage_state_path if self.config.storage_state_path and Path(self.config.storage_state_path).exists() else None
        self._context = await self._browser.new_context(
            accept_downloads=False,
            locale="it-IT",
            storage_state=storage_state,
            user_agent=POSTA_ONLINE_BROWSER_USER_AGENT,
            viewport={"width": 1366, "height": 768},
        )
        self._page = await self._context.new_page()
        self._page.set_default_timeout(60000)
        return self

    async def __aexit__(self, *_exc_info: object) -> None:
        if self._context is not None:
            if self.config.storage_state_path:
                Path(self.config.storage_state_path).parent.mkdir(parents=True, exist_ok=True)
                await self._context.storage_state(path=self.config.storage_state_path)
            if not self._external_browser:
                await self._context.close()
        if self._browser is not None and not self._external_browser:
            await self._browser.close()
        if self._playwright is not None:
            await self._playwright.stop()

    async def login(self, username: str, password: str) -> None:
        page = self.page
        if await self._try_reuse_authenticated_archive(page):
            return
        if await self._open_login_from_archive_entry(page):
            return
        await self._prepare_login_page(page)
        await self._fill_first_available(page, ["input[name='username']", "#username", "input[type='text']"], username)
        await self._fill_first_available(page, ["input[name='password']", "#password", "input[type='password']"], password)
        await self._prepare_login_page(page)
        await self._click_first_available(page, ["button[type='submit']", "input[type='submit']", "button:has-text('Accedi')"])
        await page.wait_for_load_state("domcontentloaded")
        await self.throttle.wait("post-login")

        if _is_business_portal_url(page.url):
            diagnostics = _diagnose_login_failure(page.url, await page.locator("body").inner_text(timeout=10000))
            raise RuntimeError(f"Login Poste Online non completato: {diagnostics}")

        if await self._requires_interactive_authentication(page):
            raise RuntimeError("Login Poste Online richiede autenticazione interattiva o OTP non gestibile dal worker")

        await self._goto_allowing_redirect_abort(page, POSTA_ONLINE_ARCHIVE_ENTRY_URL)
        await self._ensure_authenticated_archive(page)

    async def _try_reuse_authenticated_archive(self, page: Page) -> bool:
        if not self.config.storage_state_path and not self.config.cdp_url:
            return False
        await self._goto_allowing_redirect_abort(page, POSTA_ONLINE_ARCHIVE_ENTRY_URL)
        try:
            await self._ensure_authenticated_archive(page)
            return True
        except Exception:
            logger.info("Poste Online: storage state non riusabile, procedo con login interattivo/headless", exc_info=True)
            return False

    async def _open_login_from_archive_entry(self, page: Page) -> bool:
        await page.goto(POSTA_ONLINE_CORRESPONDENCE_HOME_URL, wait_until="domcontentloaded")
        await self._prepare_login_page(page)
        await self._goto_allowing_redirect_abort(page, POSTA_ONLINE_ARCHIVE_ENTRY_URL)
        try:
            await self._ensure_authenticated_archive(page)
            return True
        except RuntimeError:
            await self._prepare_login_page(page)
            return False

    @staticmethod
    async def _goto_allowing_redirect_abort(page: Page, url: str) -> None:
        try:
            await page.goto(url, wait_until="domcontentloaded")
        except Exception as exc:
            if "net::ERR_ABORTED" not in str(exc):
                raise
            await page.wait_for_load_state("domcontentloaded", timeout=30000)

    @staticmethod
    def _pick_existing_page(context: BrowserContext) -> Page | None:
        for page in context.pages:
            if "corrispondenza.poste.it" in page.url or "amministrazione-pto.poste.it" in page.url:
                return page
        return context.pages[0] if context.pages else None

    async def _open_login_from_home(self, page: Page) -> None:
        await page.goto(POSTA_ONLINE_HOME_URL, wait_until="domcontentloaded")
        await self._prepare_login_page(page)
        await self._click_first_available(
            page,
            [
                "#login",
                "input.n_pulsanteLogin",
                "input[type='submit'][value='Accedi']",
                "a.dropdown-toggle-login:has-text('AREA PERSONALE')",
            ],
        )
        await page.wait_for_load_state("domcontentloaded")
        try:
            await page.wait_for_url(lambda url: "idp-business.poste.it" in str(url) or "login" in str(url).lower(), timeout=30000)
        except TimeoutError:
            logger.info("Poste Online login start: URL dopo click home=%s", page.url)

    async def scrape_registered_mails(self, *, resume_payload: dict[str, Any] | None = None, progress_callback=None) -> dict[str, Any]:
        state = _ScrapeState.from_checkpoint(resume_payload, self.config.shipment_ids)

        if self.config.include_contacts:
            await self._scrape_contacts_phase(state, progress_callback)

        if not state.archive_ids:
            state.archive_ids = await self.discover_archive_invii()
            state.completed_scopes.add("archive")
            await _emit_scrape_progress(progress_callback, state)

        if self.config.include_details:
            await self._scrape_details_phase(state, progress_callback)

        return state.result()

    async def _scrape_contacts_phase(self, state: _ScrapeState, progress_callback) -> None:
        if state.contacts or "contacts" in state.completed_scopes:
            state.completed_scopes.add("contacts")
            return
        with _suppress_scrape_error(state.errors, "contacts", self.config.continue_on_error):
            state.contacts = await self.fetch_contacts()
            state.completed_scopes.add("contacts")
        await _emit_scrape_progress(progress_callback, state)

    async def _scrape_details_phase(self, state: _ScrapeState, progress_callback) -> None:
        detail_ids = state.archive_ids if self.config.max_details is None else state.archive_ids[: self.config.max_details]
        fetched_detail_ids = state.fetched_detail_ids()
        consecutive_transient_errors = 0
        for id_invio in detail_ids:
            scope = f"detail:{id_invio}"
            if id_invio in fetched_detail_ids or scope in state.completed_scopes:
                continue
            if await self._scrape_one_detail(state, id_invio, fetched_detail_ids):
                consecutive_transient_errors += 1
            else:
                consecutive_transient_errors = 0
            await _emit_scrape_progress(progress_callback, state)
            if consecutive_transient_errors >= 2:
                raise PostaOnlineCircuitOpen("Poste Online indisponibile dopo due dettagli consecutivi")

    async def _scrape_one_detail(self, state: _ScrapeState, id_invio: str, fetched_detail_ids: set[str]) -> bool:
        """Fetch one detail; return True only when it failed with a transient error."""
        scope = f"detail:{id_invio}"
        try:
            html = await self.fetch_detail_html(id_invio)
            state.details.append({"idInvio": id_invio, "html": html})
            fetched_detail_ids.add(id_invio)
            state.completed_scopes.add(scope)
            state.errors[:] = [item for item in state.errors if item.get("scope") != scope]
        except Exception as exc:
            state.errors.append({"scope": scope, "error": str(exc)})
            if not self.config.continue_on_error:
                raise
            if isinstance(exc, PostaOnlineTransientError):
                self.throttle.min_delay_ms = min(30000, int(self.throttle.min_delay_ms * 1.5))
                self.throttle.max_delay_ms = min(45000, int(self.throttle.max_delay_ms * 1.5))
                return True
        return False

    async def fetch_contacts(self) -> list[dict[str, Any]]:
        await self.throttle.wait("contacts")
        response = await self._request_with_backoff(
            "contacts",
            lambda: self.context.request.post(
                POSTA_ONLINE_CONTACTS_URL,
                headers={
                    "Accept": "application/json, text/javascript, */*; q=0.01",
                    "X-Requested-With": "XMLHttpRequest",
                    "Referer": POSTA_ONLINE_ARCHIVE_URL,
                },
            ),
        )
        payload = await response.json()
        return [item for item in payload if isinstance(item, dict)] if isinstance(payload, list) else []

    async def discover_archive_invii(self) -> list[str]:
        page = self.page
        await page.goto(POSTA_ONLINE_ARCHIVE_URL, wait_until="domcontentloaded")
        seen: set[str] = set()
        ordered_ids: list[str] = []
        page_index = 0
        while self.config.max_pages is None or page_index < self.config.max_pages:
            page_index += 1
            await self.throttle.wait(f"archive-page:{page_index}")
            html = await page.content()
            for id_invio in _extract_invio_ids(html):
                if id_invio not in seen:
                    seen.add(id_invio)
                    ordered_ids.append(id_invio)
            if self.config.max_details is not None and len(ordered_ids) >= self.config.max_details:
                break
            if not await self._goto_next_archive_page(page):
                break
        return ordered_ids

    async def fetch_detail_html(self, id_invio: str) -> str:
        await self.throttle.wait(f"detail:{id_invio}")
        response = await self._request_with_backoff(
            f"detail:{id_invio}",
            lambda: self.context.request.post(
                POSTA_ONLINE_DETAIL_URL,
                multipart={
                    "idInvio": id_invio,
                    "numrows": "",
                    "controller": "archivio.do",
                },
                headers={
                    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                    "Referer": POSTA_ONLINE_ARCHIVE_URL,
                },
            ),
        )
        text = await _response_text(response)
        if _is_login_or_auth_html(text):
            raise RuntimeError(f"Poste Online detail {id_invio}: sessione non autenticata o pagina login ricevuta")
        if not _has_registered_mail_detail_table(text):
            raise RuntimeError(f"Poste Online detail {id_invio}: tabella destinatario non trovata o incompleta")
        return text

    async def _request_with_backoff(self, label: str, factory):
        for attempt in range(1, self.config.max_retries + 2):
            try:
                response = await factory()
            except (TimeoutError, PlaywrightTimeoutError) as exc:
                if attempt > self.config.max_retries:
                    raise PostaOnlineTransientError(f"Poste Online {label}: timeout") from exc
                await self.throttle.wait_retry(label, attempt)
                continue
            if response.status < 400:
                return response
            if response.status not in {429, 500, 502, 503, 504}:
                raise RuntimeError(f"Poste Online {label} HTTP {response.status}")
            if attempt > self.config.max_retries:
                raise PostaOnlineTransientError(f"Poste Online {label} HTTP {response.status}")
            await self.throttle.wait_retry(label, attempt, _retry_after_seconds(response))
        raise RuntimeError(f"Poste Online {label} fallito")

    async def _goto_next_archive_page(self, page: Page) -> bool:
        for locator in (
            page.locator("ul.pagination a").filter(has_text="\u203a").last,
            page.locator("ul.pagination a").filter(has_text=">").last,
        ):
            try:
                if await locator.count() == 0:
                    continue
                href = await locator.get_attribute("href")
                if not href:
                    continue
                await locator.click()
                await page.wait_for_load_state("domcontentloaded")
                return True
            except TimeoutError:
                return False
        return False

    @staticmethod
    async def _fill_first_available(page: Page, selectors: list[str], value: str) -> None:
        for selector in selectors:
            locator = page.locator(selector).first
            if await locator.count() > 0:
                await locator.fill(value)
                return
        raise RuntimeError("Campo login Poste Online non trovato")

    @staticmethod
    async def _click_first_available(page: Page, selectors: list[str]) -> None:
        for selector in selectors:
            locator = page.locator(selector).first
            if await locator.count() > 0:
                await locator.click()
                return
        raise RuntimeError("Pulsante login Poste Online non trovato")

    @classmethod
    async def _prepare_login_page(cls, page: Page) -> None:
        await cls._wait_for_loader(page)
        await cls._dismiss_cookie_overlays(page)
        await cls._wait_for_loader(page)

    @staticmethod
    async def _wait_for_loader(page: Page) -> None:
        for selector in (".pageLoader",):
            try:
                await page.locator(selector).first.wait_for(state="hidden", timeout=10000)
            except TimeoutError:
                await page.locator(selector).first.evaluate("element => element.style.pointerEvents = 'none'")

    @staticmethod
    async def _dismiss_cookie_overlays(page: Page) -> None:
        for selector in _COOKIE_BUTTON_SELECTORS:
            locator = page.locator(selector).first
            try:
                if await locator.count() == 0:
                    continue
                if not await locator.is_visible(timeout=1000):
                    continue
                await locator.click(timeout=3000)
                await page.wait_for_timeout(500)
                return
            except TimeoutError:
                continue
        for selector in _OVERLAY_SELECTORS:
            locator = page.locator(selector).first
            try:
                if await locator.count() > 0:
                    await locator.evaluate("element => element.style.pointerEvents = 'none'")
            except Exception:
                logger.debug("Poste Online: overlay non neutralizzato: %s", selector, exc_info=True)

    @staticmethod
    async def _requires_interactive_authentication(page: Page) -> bool:
        text = (await page.locator("body").inner_text(timeout=5000)).lower()
        return any(marker in text for marker in _INTERACTIVE_AUTH_MARKERS)

    @staticmethod
    async def _ensure_authenticated_archive(page: Page) -> None:
        url = page.url.lower()
        text = (await page.locator("body").inner_text(timeout=10000)).lower()
        if "login" in url or ("accedi" in text and "archivio" not in text):
            diagnostics = _diagnose_login_failure(page.url, text)
            raise RuntimeError(f"Archivio Poste Online non raggiunto dopo login: {diagnostics}")


def _diagnose_login_failure(url: str, body_text: str) -> str:
    signals: list[str] = []
    normalized = body_text.lower()
    if "login" in url.lower():
        signals.append("redirect_login")
    if _is_business_portal_url(url):
        signals.append("redirect_business")
    if any(marker in normalized for marker in _INTERACTIVE_AUTH_MARKERS):
        signals.append("autenticazione_interattiva")
    if any(marker in normalized for marker in _LOGIN_ERROR_MARKERS):
        signals.append("messaggio_login")
    if "username" in normalized and "password" in normalized:
        signals.append("form_login_visibile")
    signal_text = ",".join(signals) if signals else "nessun_segnale_specifico"
    return f"url={url}; segnali={signal_text}; testo={_clean_text_excerpt(body_text)}"


def _is_login_or_auth_html(value: str) -> bool:
    normalized = _clean_text_excerpt(value, limit=5000).lower()
    return (
        ("accedi o registrati" in normalized and "username" in normalized and "password" in normalized)
        or ("idp-business.poste.it" in value.lower())
        or ("accesso richiesto" in normalized and "username" in normalized and "password" in normalized)
    )


def _has_registered_mail_detail_table(value: str) -> bool:
    table = re.search(r'<table\b[^>]*id=["\']destinatario["\'][^>]*>(.*?)</table>', value, re.IGNORECASE | re.DOTALL)
    if table is None:
        return False
    return any(
        len(cells := [html.unescape(re.sub(r'<[^>]+>', ' ', cell)).strip() for cell in re.findall(r'<t[dh]\b[^>]*>(.*?)</t[dh]>', row, re.IGNORECASE | re.DOTALL)]) >= 4
        and cells[1].lower() != "servizio" and cells[2] and cells[3]
        for row in re.findall(r'<tr\b[^>]*>(.*?)</tr>', table.group(1), re.IGNORECASE | re.DOTALL)
    )


def _clean_text_excerpt(value: str, *, limit: int = 300) -> str:
    cleaned = html.unescape(value)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned[:limit]


def _is_business_portal_url(url: str) -> bool:
    return urlparse(url).hostname == "business.poste.it"


def _retry_after_seconds(response) -> int | None:
    value = response.headers.get("retry-after") if hasattr(response, "headers") else None
    if not value:
        return None
    try:
        return max(0, int(value))
    except ValueError:
        return None


def _extract_invio_ids(html: str) -> list[str]:
    ids: list[str] = []
    seen: set[str] = set()
    for match in _INVIO_ID_RE.finditer(html):
        id_invio = match.group(1)
        if id_invio not in seen:
            seen.add(id_invio)
            ids.append(id_invio)
    return ids


@dataclass(slots=True)
class _ScrapeState:
    details: list[dict[str, Any]]
    contacts: list[dict[str, Any]]
    errors: list[dict[str, str]]
    archive_ids: list[str]
    completed_scopes: set[str]

    @classmethod
    def from_checkpoint(cls, resume_payload: dict[str, Any] | None, shipment_ids: list[str] | None) -> _ScrapeState:
        checkpoint = resume_payload if isinstance(resume_payload, dict) else {}
        details = _checkpoint_dicts(checkpoint, "details")
        contacts = _checkpoint_dicts(checkpoint, "contacts")
        errors = _checkpoint_dicts(checkpoint, "errors")
        archive_ids = _checkpoint_archive_ids(checkpoint, shipment_ids)
        completed_scopes = {str(item) for item in checkpoint.get("completed_scopes") or []}
        return cls(details, contacts, errors, archive_ids, completed_scopes)

    def fetched_detail_ids(self) -> set[str]:
        return {str(item.get("idInvio") or item.get("id_invio")) for item in self.details if isinstance(item, dict)}

    def snapshot(self) -> dict[str, Any]:
        return {
            "source": "posta_online_worker",
            "details": list(self.details),
            "contacts": list(self.contacts),
            "errors": list(self.errors),
            "archive_ids": list(self.archive_ids),
            "completed_scopes": sorted(self.completed_scopes),
        }

    def result(self) -> dict[str, Any]:
        return {
            "source": "posta_online_worker",
            "details": self.details,
            "contacts": self.contacts,
            "errors": self.errors,
            "archive_ids": self.archive_ids,
            "completed_scopes": sorted(self.completed_scopes),
        }


def _checkpoint_dicts(checkpoint: dict[str, Any], key: str) -> list[dict[str, Any]]:
    return [item for item in checkpoint.get(key) or [] if isinstance(item, dict)]


def _checkpoint_archive_ids(checkpoint: dict[str, Any], shipment_ids: list[str] | None) -> list[str]:
    archive_ids = [str(item) for item in checkpoint.get("archive_ids") or [] if str(item).strip()]
    if shipment_ids is not None:
        if archive_ids and archive_ids != shipment_ids:
            raise ValueError("Gli ID del checkpoint Poste non coincidono con quelli richiesti")
        archive_ids = list(shipment_ids)
    return archive_ids


async def _emit_scrape_progress(progress_callback, state: _ScrapeState) -> None:
    if progress_callback is None:
        return
    await progress_callback(state.snapshot())


async def _response_text(response) -> str:
    content_type = response.headers.get("content-type", "") if hasattr(response, "headers") else ""
    charset_match = re.search(r"charset=([^;]+)", content_type, re.IGNORECASE)
    charset = charset_match.group(1).strip() if charset_match else "iso-8859-1"
    body = await response.body()
    return body.decode(charset, errors="replace")


class _suppress_scrape_error:
    def __init__(self, errors: list[dict[str, str]], scope: str, continue_on_error: bool) -> None:
        self.errors = errors
        self.scope = scope
        self.continue_on_error = continue_on_error

    def __enter__(self) -> None:
        return None

    def __exit__(self, exc_type, exc, _traceback) -> bool:
        if exc is None:
            return False
        self.errors.append({"scope": self.scope, "error": str(exc)})
        return self.continue_on_error
