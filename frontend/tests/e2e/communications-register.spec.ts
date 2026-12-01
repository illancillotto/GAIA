import { expect, test } from "@playwright/test";

for (const role of ["operator", "admin", "super_admin"]) {
  test(`registro PEC ed email da ${role}`, async ({ page }) => {
    const manages = role !== "operator";
    const override = role === "super_admin";
    await page.addInitScript(() => localStorage.setItem("gaia.access_token", "register-test"));
    await page.route("**/api/**", async route => {
      const url = new URL(route.request().url());
      let data: unknown = [];
      if (url.pathname.endsWith("/auth/me")) {
        data = { id: 1, username: "synthetic", role, is_active: true, enabled_modules: ["ruolo"] };
      } else if (url.pathname.endsWith("/auth/my-permissions")) {
        data = { sections: [], granted_keys: manages ? ["ruolo.tributi.view", "ruolo.tributi.manage_status"] : ["ruolo.tributi.view"] };
      } else if (url.pathname.endsWith("/admin/monitor")) {
        data = {
          paused: true, queues: { pending: 2, done: 52, failed: 8 },
          queue_counts: { dispatches: { pending: 1, failed: 1, done: 0 }, service: { pending: 1, failed: 7, done: 52 } },
        };
      } else if (url.pathname.endsWith("/candidates")) {
        data = { items: [], total: 0 };
      } else if (url.pathname.endsWith("/register")) {
        expect(route.request().method()).toBe("GET");
        const row = { id: "1", created_at: "2026-12-01T10:00:00Z", sender: "ufficio@example.org", channel: "pec" };
        const items = url.searchParams.get("view") === "dispatches"
          ? [{ ...row, state: "failed", error_code: "pdf_access_denied", message_id: "original", can_resend: manages, smtp_attempts: 0, notice_number: "AVV-001", recipient: "dest@example.org" }, { ...row, id:"sent", notice_number:"AVV-002", channel:"email", state:"submitted", smtp_attempts:1, sent_copy:"done" }]
          : manages ? [{ ...row, state: "unverified_pec", message_id: null }] : [];
        data = { items, total: items.length };
      }
      if (url.pathname.endsWith("/messages/original")) {
        data = { id:"original", notice_number:"AVV-001", channel:"pec", version:1, recipient:"dest@example.org", eligibility_override: override ? {reason:"Copia"} : null };
      } else if (url.pathname.endsWith("/messages/original/resend")) {
        expect(route.request().postDataJSON()).toEqual({ expected_version:1, reason: override ? "Richiesta aggiornata" : null });
        data = { id:"replacement", notice_number:"AVV-001", channel:"pec", state:"draft", version:1, sender:"ufficio@example.org", recipient:"dest@example.org", subject:"Avviso", body:"Testo", attachments:[] };
      } else if (url.pathname.endsWith("/dispatch")) throw new Error("Invio prima della revisione");
      await route.fulfill({ json: data });
    });
    await page.goto(manages ? "/gaia/communications" : "/ruolo/tributi/solleciti/pec");
    if (manages) {
      const dispatches = page.getByRole("region", { name: "Spedizioni PEC ed email" });
      await expect(dispatches.getByText("52", { exact: true })).toHaveCount(0);
      await expect(dispatches.getByText("Trasmesse al provider")).toBeVisible();
      const completed = page.getByText("Completate", { exact: true });
      await expect(completed).toBeHidden();
      await page.getByText("Attività di servizio delle caselle", { exact: true }).click();
      await expect(completed).toBeVisible();
      await expect(page.getByText("52", { exact: true })).toBeVisible();
    }
    await page.getByRole("link", { name: "Registro invii e ricevute", exact: true }).click();
    await expect(page.getByRole("cell", { name: "AVV-001" })).toBeVisible();
    await expect(page.getByRole("cell", { name: /^0(?: Reinvia)?$/ })).toBeVisible();
    await expect(page.getByText("Il servizio di invio non ha i permessi per leggere il PDF originale.")).toBeVisible();
    await expect(page.getByText("Copia in Inviati archiviata")).toBeVisible();
    const retry = page.getByRole("link", { name: "Reinvia", exact: true });
    if (manages) {
      await retry.click();
      const prepare = page.getByRole("button", { name:"Prepara reinvio" });
      if (override) {
        await expect(prepare).toBeDisabled();
        await page.getByLabel("Motivo della nuova deroga").fill("Richiesta aggiornata");
      }
      await prepare.click();
      await expect(page.getByRole("region", {name:"Compositore comunicazione"})).toBeVisible();
      await expect(page.getByRole("button", {name:"Invia PEC"})).toBeDisabled();
      await page.getByRole("link", {name:"Torna al registro"}).click();
    } else await expect(retry).toHaveCount(0);
    await page.getByLabel("Visualizza").selectOption("receipts");
    await expect(page.getByText(manages ? "Non correlata" : "Nessun risultato.")).toBeVisible();
  });
}
