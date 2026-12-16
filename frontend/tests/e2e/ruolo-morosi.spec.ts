import { expect, test } from "@playwright/test";
import { noticeFixture } from "../unit/notice-register-fixtures";
import { debtorDetailFixture, debtorFixture, debtorPageFixture } from "../unit/ruolo-morosi-fixtures";

for (const width of [1440, 390]) {
  test(`avvisi morosi: elenco, contribuente e atto ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const errors: string[] = [];
    const methods = new Set<string>();
    const queries: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript(() => localStorage.setItem("gaia.access_token", "morosi-browser-test"));
    await page.route("**/api/**", async (route) => {
      const url = new URL(route.request().url());
      let data: unknown = { items: [], total: 0, page: 1, page_size: 10 };
      if (url.pathname.endsWith("/auth/me")) data = { id: 1, username: "operatore", email: "test@example.local", role: "admin", is_active: true, module_ruolo: true, enabled_modules: ["ruolo"] };
      if (url.pathname.endsWith("/auth/my-permissions")) data = { sections: [], granted_keys: ["ruolo.tributi.view"] };
      if (url.pathname.endsWith("/dashboard/summary")) data = { nas_users: 0, nas_groups: 0, shares: 0, reviews: 0, snapshots: 0, sync_runs: 0 };
      if (url.pathname.includes("/ruolo/")) methods.add(route.request().method());
      if (url.pathname.endsWith("/ruolo/morosi")) {
        queries.push(url.search);
        data = debtorPageFixture({ items: [debtorFixture(), debtorFixture({ subject_id: "subject-2", display_name: "AZIENDA AGRICOLA CON UN NOME MOLTO LUNGO SOCIETA SEMPLICE", tax_code: "01234567890", deceased: false, years: [2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025] })] });
      }
      if (url.pathname.endsWith("/morosi/subject-1")) data = debtorDetailFixture();
      if (url.pathname.endsWith("/registro-avvisi/doc-1")) data = noticeFixture({ document_number: "2023_0001" });
      if (url.pathname.endsWith("/ammissibilita")) data = { document_id: "doc-1", version: 1, checked_at: "2026-12-11T10:00:00Z", eligible: false, authorizes_dispatch: false, reasons: [], positions: [] };
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(data) });
    });
    const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

    await page.goto("/ruolo/morosi?embedded=1");
    await expect(page.getByRole("table", { name: "Contribuenti morosi" })).toBeVisible();
    await page.screenshot({ path: `/tmp/gaia-morosi-${width}-elenco.png`, fullPage: true });
    expect(await fits()).toBe(true);
    await page.getByLabel("Situazione").selectOption("senza_atto");
    await expect.poll(() => queries.at(-1)).toContain("situation=senza_atto");
    await page.getByRole("button", { name: "ROSSI MARIO" }).click();
    await expect(page.getByRole("dialog", { name: "Scheda contribuente" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Apri pagina" })).toHaveAttribute("href", "/ruolo/morosi/subject-1");
    await expect(page.getByRole("table", { name: "Avvisi aperti" })).toBeVisible();
    await page.screenshot({ path: `/tmp/gaia-morosi-${width}-contribuente.png`, fullPage: true });
    expect(await fits()).toBe(true);
    await page.getByRole("button", { name: "Apri atto 2023_0001" }).click();
    await expect(page.getByRole("heading", { name: "2023_0001" })).toBeVisible();
    await page.getByRole("button", { name: "Torna al contribuente" }).click();
    await page.getByRole("button", { name: "Chiudi" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByLabel("Situazione")).toHaveValue("senza_atto");
    expect([...methods]).toEqual(["GET"]);
    expect(errors).toEqual([]);
  });
}
