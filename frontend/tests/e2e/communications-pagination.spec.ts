import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";

const pdf = readFileSync(join(__dirname, "../fixtures/communications-multipage.pdf"));
const sha256 = createHash("sha256").update(pdf).digest("hex");

for (const [channel, total] of [["pec", 230], ["email", 140]] as const) {
  test(`scorrimento continuo ${channel} fino all'ultimo avviso, aggiornamento e filtro`, async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    // Serve synthetic API data only; exercise the frontend bundle at baseURL.
    await page.addInitScript(() => localStorage.setItem("gaia.access_token", "pagination-synthetic"));
    const requested: string[] = [];
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/api/**", async route => {
      const url = new URL(route.request().url());
      let data: unknown = [];
      if (url.pathname.endsWith("/preview")) {
        await route.fulfill({ contentType: "application/pdf", body: pdf,
          headers: { "X-Content-SHA256": sha256, "X-PDF-Pages": "3" } });
        return;
      }
      if (url.pathname.endsWith("/auth/me")) {
        data = { id: 1, username: "synthetic", role: "operator", is_active: true, enabled_modules: ["ruolo"] };
      } else if (url.pathname.endsWith("/auth/my-permissions")) {
        data = { sections: [], granted_keys: ["ruolo.tributi.view", "ruolo.tributi.manage_status"] };
      } else if (url.pathname.endsWith("/communications/ruolo/candidates")) {
        expect(url.searchParams.get(`has_${channel}`)).toBe("true");
        const current = Number(url.searchParams.get("page"));
        if (url.searchParams.get("only_postal_sent") === "true") {
          expect(current).toBe(1);
          expect(url.searchParams.get("step_assigned")).toBe("false");
          await route.fulfill({ json: { total: 0, items: [] } });
          return;
        }
        const size = Number(url.searchParams.get("page_size"));
        requested.push(`${current}/${size}`);
        const start = (current - 1) * size;
        data = { total, page: current, page_size: size, items: Array.from({ length: Math.min(size, total - start) }, (_, i) => ({
          id: `synthetic-${start + i + 1}`, notice_number: `${start + i + 1}/2021`, batch_title: "Lotto sintetico",
          display_name: `Contribuente sintetico ${start + i + 1}`, tax_code: "SYNTHETIC", year: 2021,
          amount: "10.00", pec: "synthetic@example.org", email: "synthetic@example.org", document_state: "generated",
          payment_state: "unpaid", notification_state: "nessuna_evidenza",
        })) };
        // Preserve asynchronous loading, including a late fourth-page response.
        if (current === 4) await new Promise(resolve => setTimeout(resolve, 250));
      }
      await route.fulfill({ status: 200, json: data });
    });
    await page.goto(`/ruolo/tributi/solleciti/${channel}?embedded=1`);
    const list = page.getByRole("region", { name: "Elenco avvisi" });
    const scroller = list.locator("div").first();
    const rows = list.getByRole("row", { name: /^Apri avviso/ });
    await expect(list.getByText(`Mostrati 25 di ${total}`)).toBeVisible();
    await page.getByRole("row", { name: "Apri avviso 1/2021", exact: true }).click();
    await expect(page.locator("canvas[data-page]")).toHaveCount(3);
    for (let shown = 50; shown < total + 25; shown += 25) {
      await scroller.evaluate(element => { element.scrollTop = element.scrollHeight; });
      await expect(list.getByText(`Mostrati ${Math.min(shown, total)} di ${total}`)).toBeVisible();
    }
    await expect(rows).toHaveCount(total);
    await expect(list.getByRole("button", { name: "Carica altri" })).toHaveCount(0);
    expect(new Set(await rows.evaluateAll(items => items.map(item => item.getAttribute("aria-label")))).size).toBe(total);
    await scroller.evaluate(element => { element.scrollTop = element.scrollHeight / 2; });
    const position = await scroller.evaluate(element => element.scrollTop);
    const before = requested.length;
    await page.getByRole("button", { name: "Aggiorna stati" }).click();
    await expect.poll(() => requested.slice(before)).toEqual(Array.from({ length: Math.ceil(total / 100) }, (_, i) => `${i + 1}/100`));
    await expect(page.getByRole("status").filter({ hasText: "Caricamento candidati" })).toHaveCount(0);
    await expect(rows).toHaveCount(total);
    expect(await scroller.evaluate(element => element.scrollTop)).toBe(position);
    const postal = page.getByRole("combobox", { name: "Spedizione Poste" });
    await postal.selectOption({ label: "Solo spediti tramite Poste" });
    await expect(page.getByText("Solleciti e cumulativi · 0 risultati")).toBeVisible();
    await postal.selectOption({ label: "Tutti gli avvisi" });
    await expect(list.getByText(`Mostrati 25 di ${total}`)).toBeVisible();
    expect(await scroller.evaluate(element => element.scrollTop)).toBe(0);
    expect(errors).toEqual([]);
  });
}
