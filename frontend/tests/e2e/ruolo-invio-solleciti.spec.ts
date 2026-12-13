import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const noticePdf = readFileSync(join(__dirname, "../fixtures/notice-preview.pdf"));
test.use({ channel: "chromium" });

for (const width of [1440, 390]) {
  test(`anteprima, selezione e caricamento su Poste ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() => {
      if (window.top === window) localStorage.setItem("gaia.access_token", "invio-solleciti-browser-test");
    });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const item = {
      id: "item-1", batch_id: "batch-1", display_name: "Societa Agricola Quattro Mori", codice_fiscale: "00048250955", status: "generated",
      years_json: [2021], payload_json: {}, generated_document_path: "/nas/solleciti/00048250955.pdf",
      download_url: "/ruolo/tributi/solleciti/items/item-1/download",
    };
    const batch = {
      id: "batch-1", title: "Sollecito tributi 00048250955 - Template GAIA", status: "generated",
      items_total: 1, items_generated: 1, items_failed: 0, created_at: "2026-10-29T10:57:00Z", generated_at: "2026-10-29T10:57:00Z", items: [item],
    };
    const lot = {
      id: "lot-1", title: "Solleciti 2021", status: "open", created_by: 1, created_at: "2026-10-29T11:00:00Z", counts: { address_pending: 1 },
      priced_total: 0, postal_options: {}, portal_snapshot: null, draft_expires_at: null, active_job: null, events: [], items: [],
    };
    let created: unknown = null;
    let generatedYear: unknown = null;
    await page.route("**/api/**", async (route) => {
      const path = new URL(route.request().url()).pathname;
      let data: unknown = {};
      if (path.endsWith("/solleciti/workspace")) data = { items: [], groups: [], total: 0, page: 1, page_size: 20 };
      if (path.endsWith("/auth/me")) data = { id: 1, username: "operatore", role: "admin", is_active: true, enabled_modules: ["ruolo"] };
      if (path.endsWith("/auth/my-permissions")) data = { sections: [], granted_keys: ["ruolo.tributi.view", "ruolo.tributi.manage_status"] };
      if (path.endsWith("/batches")) data = { items: [batch], total: 1, page: 1, page_size: 50 };
      if (path.endsWith("/batch-1")) data = batch;
      if (path.endsWith("/solleciti/workspace")) data = { groups: [], items: [], total: 0, page: 1, page_size: 20 };
      if (path.endsWith("/candidates")) data = { items: [], total: 0, page: 1, page_size: 50 };
      if (path.endsWith("/poste-dispatch/accounts")) data = [{ id: 7, label: "Account sintetico", username: "synthetic-account", active: true }];
      if (path.endsWith("/poste-dispatch/lots")) {
        if (route.request().method() === "POST") created = route.request().postDataJSON();
        data = route.request().method() === "POST" ? lot : { items: created ? [lot] : [], total: created ? 1 : 0, page: 1, page_size: 50 };
      }
      if (path.endsWith("/lots/lot-1")) data = lot;
      if (path.endsWith("/batch-overview")) data = [{ batch_id: "batch-1", items: [{ item_id: "item-1", label: item.display_name, status: "generated", sendable: true, pec_sent: true, notice_number: "020210000743640", years: [2021], amount: 221.55, poste_dispatches: [{ id: "attempt-1", notice_number: "020210000743640", status: "sent", poste_draft_id: "POSTE-SYNTHETIC-123", poste_status: "Accettato", draft_created_at: "2026-11-02T10:00:00Z", sent_at: "2026-11-03T10:00:00Z", tracking_number: "TRACK-SYNTHETIC-123", upload_requested_by_username: "synthetic-operator", poste_username: "synthetic-account", updated_at: "2026-11-05T10:00:00Z" }] }] }];
      if (path.endsWith("/years/2021/status")) data = { year: 2021, total: 2, ready: 1, failed: [], missing: generatedYear ? [] : [{ label: "Rossi Mario", avviso_ids: ["avviso-2"] }] };
      if (path.endsWith("/years/2021/generate")) { generatedYear = route.request().postDataJSON(); data = { batch_id: "batch-2", generated: 1, problems: [] }; }
      if (path.endsWith("/items/item-1/download")) {
        await route.fulfill({ status: 200, contentType: "application/pdf", body: noticePdf });
        return;
      }
      await route.fulfill({ status: 200, json: data });
    });
    await page.goto("/ruolo/tributi/solleciti?embedded=1");
    await page.getByText("Strumenti avanzati", { exact: true }).click();
    await page.getByRole("button", { name: "Storico lotti di generazione" }).click();
    await expect(page.getByText("Inviato via PEC", { exact: true })).toBeVisible();
    await expect(page.getByText("020210000743640")).toBeVisible();
    await expect(page.getByText("221,55 €")).toBeVisible();
    const year = page.getByRole("region", { name: "Avvisi da sollecitare" });
    await year.getByRole("button", { name: "Crea il PDF mancante" }).click();
    await expect(year.getByText("Finito: 1 di 1.")).toBeVisible();
    await expect(year.getByText("Tutti i PDF del 2021 sono pronti.")).toHaveCount(0);
    expect(generatedYear).toEqual({ avviso_ids: ["avviso-2"] });
    await page.getByRole("checkbox", { name: /Seleziona per Posta Online: Sollecito tributi 00048250955/ }).check();
    await page.getByRole("button", { name: /Sollecito tributi 00048250955/ }).click();
    await expect(page.getByTitle("Anteprima avviso generato")).toHaveAttribute("src", /^blob:/);
    await expect(page.getByText("Avviso già inviato via PEC")).toBeVisible();
    const history = page.getByRole("region", { name: "Storico Posta Online" });
    await expect(history.getByText("POSTE-SYNTHETIC-123")).toBeVisible();
    await expect(history.getByText("TRACK-SYNTHETIC-123")).toBeVisible();
    await expect(history.getByText("Spedito", { exact: true })).toBeVisible();
    await expect(history.getByText("synthetic-account")).toBeVisible();
    await expect(page.getByRole("checkbox", { name: "Seleziona per Posta Online", exact: true })).toBeChecked();
    await page.getByRole("textbox", { name: "Titolo lotto Poste" }).fill("Solleciti 2021");
    await page.getByRole("combobox", { name: "Account Poste per la selezione" }).selectOption("7");
    await page.screenshot({ path: `/tmp/gaia-invio-solleciti-${width}.png`, fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
    await page.getByRole("button", { name: "Carica su Poste (1)" }).click();
    await expect(page.getByRole("region", { name: "Dettaglio lotto Poste" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Posta Online" })).toHaveAttribute("aria-selected", "true");
    expect(created).toEqual({ title: "Solleciti 2021", batch_item_ids: ["item-1"], credential_id: 7 });
    await page.screenshot({ path: `/tmp/gaia-invio-solleciti-poste-${width}.png`, fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
    await page.goto("/ruolo/tributi/solleciti/poste?embedded=1");
    await expect(page.getByRole("tab", { name: "Posta Online" })).toHaveAttribute("aria-selected", "true");
    expect(errors).toEqual([]);
  });
}

test("salva un indirizzo ordinario e mostra il vincolo del PDF approvato per un erede", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("gaia.access_token", "recipient-correction-test"));
  const recipient = {
    name: "ROSSI MARIO", name_extra: "", address: "VIA ROMA 1", cap: "09170", city: "ORISTANO", province: "OR",
  };
  const heir = { ...recipient, name: "VERDI ANNA", name_extra: "IN QUALITÀ DI EREDE DI MARIO ROSSI" };
  const item = { status: "address_review", address_review: { reason: "Indirizzo da rivedere" }, price_amount: null };
  const ordinary = { ...item, id: "ordinary", shipment_name: "GAIA 1", recipient };
  const approved = {
    ...item, id: "approved", shipment_name: "GAIA 2 E123", recipient: {
      ...heir,
      cumulative_subject_id: "subject-1",
      heir_reference: "GAIA 2 E123",
      heir_source_item_id: "source-1",
      heir_pdf_sha256: "a".repeat(64),
    },
  };
  const lot = {
    id: "lot-1", title: "Lotto di verifica", status: "open", created_at: "2026-12-02T10:00:00Z",
    counts: { address_review: 2 }, priced_total: 0, events: [], items: [ordinary, approved],
  };
  await page.route("**/api/**", async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    let data: unknown = [];
    if (path.endsWith("/auth/me")) {
      data = { id: 1, username: "operatore", role: "operator", is_active: true, enabled_modules: ["ruolo"] };
    } else if (path.endsWith("/auth/my-permissions")) {
      data = { sections: [], granted_keys: ["ruolo.tributi.view", "ruolo.tributi.manage_status"] };
    } else if (path.endsWith("/solleciti/workspace")) {
      data = { items: [], groups: [], total: 0, page: 1, page_size: 20 };
    } else if (path.endsWith("/poste-dispatch/candidates") || path.endsWith("/batches")) {
      data = { items: [], total: 0, page: 1, page_size: 50 };
    } else if (path.endsWith("/poste-dispatch/lots")) {
      data = { items: [lot], total: 1, page: 1, page_size: 50 };
    } else if (path.endsWith("/lots/lot-1")) {
      data = lot;
    } else if (path.endsWith("/items/ordinary/recipient")) {
      expect(request.method()).toBe("PUT");
      expect(request.postDataJSON()).toEqual({ ...recipient, address: "VIA VERDI 21" });
      ordinary.recipient = { ...recipient, address: "VIA VERDI 21" };
      data = ordinary;
    } else if (path.endsWith("/items/approved/recipient")) {
      expect(request.method()).toBe("PUT");
      expect(request.postDataJSON()).toEqual({ ...heir, address: "VIA VERDI 21" });
      await route.fulfill({ status: 409, json: { detail: "Copia erede approvata: aggiornare prima il PDF e il destinatario" } });
      return;
    }
    await route.fulfill({ status: 200, json: data });
  });

  await page.goto("/ruolo/tributi/solleciti/poste?embedded=1");
  await page.getByRole("button", { name: /Lotto di verifica/ }).click();
  const detail = page.getByRole("region", { name: "Dettaglio lotto Poste" });
  const rows = detail.getByRole("listitem").filter({ has: page.getByRole("button", { name: "Correggi destinatario" }) });
  const ordinaryRow = rows.filter({ hasText: "GAIA 1" });
  const approvedRow = rows.filter({ hasText: "GAIA 2 E123" });
  for (const row of [ordinaryRow, approvedRow]) {
    await row.getByRole("button", { name: "Correggi destinatario" }).click();
    await row.getByLabel("Indirizzo", { exact: true }).fill("VIA VERDI 21");
    await row.getByRole("button", { name: "Salva e riverifica" }).click();
  }
  await expect(ordinaryRow.getByText("VIA VERDI 21, 09170 ORISTANO OR")).toBeVisible();
  await expect(ordinaryRow.getByLabel("Indirizzo", { exact: true })).toHaveCount(0);
  await expect(approvedRow.getByRole("alert")).toHaveText("Copia erede approvata: aggiornare prima il PDF e il destinatario");
  await expect(approvedRow.getByText("VIA ROMA 1, 09170 ORISTANO OR")).toBeVisible();
});
