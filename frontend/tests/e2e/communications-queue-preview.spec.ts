import { expect, test } from "@playwright/test";

const pending = [
  ["dispatch_pec", "pec", "Invio PEC"],
  ["dispatch_email", "email", "Invio email"],
  ["test", "pec", "Test SMTP e IMAP"],
  ["reconcile_pec", "pec", "Acquisizione ricevute PEC"],
  ["reconcile_email", "email", "Acquisizione ricevute email"],
].map(([kind, channel, label], index) => ({
  job: {
    kind, channel, id: String(index), account: "Tributi " + channel, created_at: "2026-11-30T16:12:51Z",
    notice_number: index < 2 ? "2021-123" : null,
    recipient: index < 2 ? "ufficio@example.test" : null,
  },
  label,
}));

for (const width of [1440, 390]) {
  test(`Anteprima coda e aggiornamento da tastiera a ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 920 });
    await page.addInitScript(() => localStorage.setItem("gaia.access_token", "synthetic-queue-preview"));
    let queued = pending;
    const writes: string[] = [];
    await page.route("**/api/**", async route => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      if (request.method() !== "GET" && path.startsWith("/api/communications/")) writes.push(path);
      let data: unknown = [];
      if (path.endsWith("/auth/me")) data = { id: 1, username: "synthetic", role: "admin", is_active: true, enabled_modules: ["ruolo", "accessi"] };
      if (path.endsWith("/auth/my-permissions")) data = { granted_keys: ["ruolo.tributi.view"], sections: [] };
      if (path.endsWith("/admin/monitor")) data = {
        paused: true, transport_enabled: false, uncertain: 0, unmatched_receipts: 0, worker_seen_at: null,
        queues: { pending: queued.length },
        pending_preview: { total: queued.length, dispatches: queued.filter(({ job }) => job.kind.startsWith("dispatch_")).length, items: queued.map(({ job }) => job) },
      };
      await route.fulfill({ json: data });
    });
    await page.goto("/gaia/communications");
    const summary = page.locator("summary").filter({ hasText: "Anteprima coda" });
    await expect(summary).toContainText("Spedizioni: 2 · Operazioni di servizio: 3");
    const table = page.getByRole("table", { name: /In ordine di accodamento/ });
    await expect(table).toBeHidden();
    await summary.focus();
    await page.keyboard.press("Enter");
    for (const { job, label } of pending) {
      const row = table.getByRole("row").filter({ has: page.getByRole("cell", { name: label, exact: true }) });
      await expect(row).toContainText(job.account);
      await expect(row.getByRole("cell").nth(3)).toHaveText(job.notice_number ?? "—");
      await expect(row.getByRole("cell").nth(4)).toHaveText(job.recipient ?? "—");
    }
    queued = pending.slice(1);
    await page.getByRole("button", { name: "Aggiorna monitoraggio" }).click();
    await expect(summary).toContainText("Spedizioni: 1 · Operazioni di servizio: 3");
    await expect(table).toBeVisible();
    await expect(table.getByRole("row")).toHaveCount(5);
    await expect(table.getByRole("cell", { name: "Invio PEC", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Riprendi coda invii" })).toBeVisible();
    expect(writes).toEqual([]);
  });
}
