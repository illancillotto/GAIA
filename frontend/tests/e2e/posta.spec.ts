import { expect, test } from "@playwright/test";

const message = {
  id: "m1", mailbox_id: "b1", direction: "in", kind: "pec", receipt_type: null, subject: "Richiesta di chiarimenti sul canone 2026", sender: "Mario Rossi <mario.rossi@pec.esempio.it>",
  recipients: "tributi@pec.esempio.it", sent_at: "2026-12-07T09:05:00Z", attachment_count: 2,
  preview: [{ text: "Con la presente chiedo chiarimenti sul ", hit: false }, { text: "canone", hit: true }, { text: " irriguo del terreno di Cabras", hit: false }], found_in: null, outcome: null, purge_after: null,
};
const detail = {
  ...message, folder_label: "INBOX", copies: "", body_text: "Con la presente chiedo chiarimenti sul canone irriguo.\n\nCordiali saluti\nMario Rossi", readable: true, size: 20480, sha256: "a", archived_at: message.sent_at,
  deleted_at: null, delete_reason: null, can_delete: true, original_id: null, receipts: [],
  attachments: [{ position: 1, filename: "istanza firmata.pdf", content_type: "application/pdf", size: 184320 }, { position: 2, filename: "delega.p7m", content_type: "x", size: 5120 }],
};
const mailbox = {
  id: "b1", name: "Tributi PEC", address: "tributi@pec.esempio.it", kind: "pec", messages: 320, last_sync_at: message.sent_at, can_delete: true, imap_host: "imaps.esempio.it", username: "t",
  state: "da_confermare", measured_messages: 12840, measured_bytes: 9_800_000_000, archived_bytes: 0, backfill_done: false, last_error: null, skipped: [], skipped_total: 0, people: 2,
};
// A hostile message: the page must show its text and let nothing out.
const hostile = '<p>Testo in grafica</p><img src="https://spia.esempio/pixel.png"><a href="https://truffa.esempio/">Accedi</a><script>parent.document.title = "preso"</script>';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("gaia.access_token", "synthetic-posta-session"));
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const answers: Record<string, unknown> = {
      "/api/auth/me": { id: 7, username: "sintetico", role: "super_admin", is_active: true, enabled_modules: ["posta"] },
      "/api/auth/my-permissions": { granted_keys: [] },
      "/api/posta/caselle": [mailbox, { ...mailbox, id: "b2", name: "Tributi email", kind: "email" }],
      "/api/posta/gestione/caselle": [mailbox, { ...mailbox, id: "b2", name: "Tributi email", state: "attiva", messages: 5100 }],
      "/api/posta/messaggi": { items: [message, { ...message, id: "m2", direction: "out", subject: "Avviso di pagamento", recipients: "anna@pec.esempio.it", outcome: "consegnata", preview: [], found_in: null }], total: 2, page: 1, page_size: 50 },
      "/api/posta/messaggi/m1": detail,
      "/api/posta/messaggi/m1/html": { html: hostile },
    };
    await route.fulfill({ json: answers[path] ?? {} });
  });
});

for (const [name, viewport] of [["computer", { width: 1440, height: 900 }], ["telefono", { width: 390, height: 844 }]] as const) {
  test(`search, open and read a message from ${name}`, async ({ page }, info) => {
    const outside: string[] = [];
    // The browser announces a refused request too: only one that is not refused by the policy would go out.
    page.on("requestfailed", (request) => { if (request.failure()?.errorText !== "csp") outside.push(request.url()); });
    page.on("requestfinished", (request) => { if (/spia|truffa/.test(request.url())) outside.push(request.url()); });
    await page.setViewportSize(viewport);
    await page.goto("/posta");
    await page.getByPlaceholder(/Cerca un nome/).fill("canone");
    await page.getByRole("button", { name: /Richiesta di chiarimenti/ }).click();
    const opened = page.getByRole("article", { name: "Messaggio aperto" });
    await expect(opened.getByText("Cordiali saluti")).toBeVisible();
    await info.attach("messaggio", { body: await page.screenshot(), contentType: "image/png" });
    await opened.getByRole("button", { name: "Mostra con la grafica originale" }).click();
    const frame = page.frameLocator('iframe[title="Messaggio con la grafica originale"]');
    await expect(frame.getByText("Testo in grafica")).toBeVisible();
    await frame.getByText("Accedi").click();
    await expect(frame.getByText("Testo in grafica")).toBeVisible();
    expect(await page.title()).not.toBe("preso");
    expect(outside).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}

test("mailboxes show their size before anything is copied", async ({ page }, info) => {
  await page.goto("/posta/caselle");
  await expect(page.getByText(/12.840 messaggi, 9,1 GB/).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Conferma e copia lo storico" })).toHaveCount(1);
  await page.getByRole("button", { name: "Aggiungi una casella" }).click();
  await info.attach("caselle", { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });
});
