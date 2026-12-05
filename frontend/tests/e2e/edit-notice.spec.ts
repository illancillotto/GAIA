import { expect, test } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const pdf = readFileSync(join(__dirname, "../fixtures/communications-multipage.pdf"));
const sha256 = createHash("sha256").update(pdf).digest("hex");

test("reissues an already sent notice for a recipient in Utenze without sending from the editor", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("gaia.access_token", "recipient-copy-test"));
  const request = { subject_id: "holder-1", role: "new_holder" };
  let saved = 0;
  let dispatched = 0;
  await page.route("**/api/**", async route => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    let data: unknown = [];
    if (path.endsWith("/auth/me")) {
      data = { id: 1, username: "synthetic", role: "admin", is_active: true, enabled_modules: ["ruolo", "utenze"] };
    } else if (path.endsWith("/auth/my-permissions")) {
      data = { sections: [], granted_keys: ["ruolo.tributi.view", "ruolo.tributi.manage_status"] };
    } else if (path.endsWith("/communications/register")) {
      data = { items: [{
        id: "original", message_id: "message", editable_notice_id: "source", notice_number: "1/2021",
        recipient: "old@example.org", created_at: "2026-12-01T10:00:00Z", sender: "office@example.org",
        channel: "pec", state: "submitted", smtp_attempts: 1,
      }], total: 1 };
    } else if (path.endsWith("/modifica") && req.method() === "GET") {
      data = { number: "1/2021", name: "Mario Rossi" };
    } else if (path.endsWith("/utenze/subjects")) {
      expect(url.searchParams.get("search")).toBe("Bianchi");
      expect(url.searchParams.has("status")).toBe(false);
      data = { items: [
        { id: "old", status: "inactive", display_name: "Bianchi Luca", codice_fiscale: null },
        { id: "holder-1", status: "active", display_name: "Bianchi Anna", codice_fiscale: "BNCHER80A41G113P" },
      ], total: 2 };
    } else if (path.endsWith("/modifica/anteprima")) {
      expect(req.postDataJSON()).toEqual(request);
      await route.fulfill({ contentType: "application/pdf", body: pdf, headers: { "X-Notice-SHA256": sha256 } });
      return;
    } else if (path.endsWith("/modifica") && req.method() === "POST") {
      expect(req.postDataJSON()).toEqual({ ...request, sha256 });
      saved++;
      data = { item_id: "copy", original_poste_pending: true };
    } else if (path.endsWith("/dispatch")) {
      dispatched++;
    }
    await route.fulfill({ status: 200, json: data });
  });
  await page.goto("/ruolo/tributi/solleciti/registro");
  await expect(page.getByText("Trasmesso al provider")).toBeVisible();
  await page.getByRole("link", { name: "Modifica avviso" }).click();
  await expect(page.getByText("Intestatario originale · Mario Rossi")).toBeVisible();
  await page.getByLabel("Cerca il destinatario in Utenze").fill("Bianchi");
  await page.getByRole("button", { name: "Cerca", exact: true }).click();
  await expect(page.getByRole("button", { name: /Bianchi Luca.*Inattivo/ })).toBeDisabled();
  await page.getByRole("button", { name: /Bianchi Anna/ }).click();
  await page.getByLabel("Qualifica").selectOption({ label: "Nuovo intestatario" });
  await page.getByRole("button", { name: "Genera anteprima" }).click();
  await expect(page.getByTitle("Anteprima PDF della copia")).toHaveAttribute("src", /^blob:/);
  expect(saved).toBe(0);
  await page.getByRole("button", { name: "Salva copia e ritira originale" }).click();
  await expect(page.getByRole("status")).toContainText("rimozione della bozza originale su Poste");
  await expect(page.getByRole("link", { name: "PEC", exact: true })).toHaveAttribute(
    "href", "/ruolo/tributi/solleciti/pec?q=1%2F2021",
  );
  expect(saved).toBe(1);
  expect(dispatched).toBe(0);
});

for (const width of [1440, 390]) {
  test(`reviews a cumulative notice at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.addInitScript(() => localStorage.setItem("gaia.access_token", "cumulative-notice-test"));
    const first = {
      id: "original", number: "020210002318870", name: "Rossi Mario", subject_id: "mario",
      years: [2021], tax_code: "CF-M", positions: [{ anno_tributario: 2021, codice_utenza: "UT-14", saldo_amount: "48.98" }],
    };
    const second = {
      ...first, id: "additional", number: "01.02022001441458", years: [2022],
      positions: [{ anno_tributario: 2022, codice_utenza: "bedd0e21-ea7d-4557-a27b-24b699", saldo_amount: "53.00" }],
    };
    const recipients = [
      { id: "anna", status: "active", display_name: "Verdi Anna Maria", codice_fiscale: "CF-A" },
      { id: "luca", status: "active", display_name: "Verdi Luca", codice_fiscale: "CF-L" },
    ];
    const manualNumber = width === 1440 ? "00212201" : null;
    await page.route("**/api/**", async route => {
      const req = route.request();
      const path = new URL(req.url()).pathname;
      let data: unknown = [];
      if (path.endsWith("/auth/me")) {
        data = { id: 1, username: "synthetic", role: "admin", is_active: true, enabled_modules: ["ruolo", "utenze"] };
      } else if (path.endsWith("/auth/my-permissions")) {
        data = { sections: [], granted_keys: ["ruolo.tributi.view", "ruolo.tributi.manage_status"] };
      } else if (path.endsWith("/modifica") || path.endsWith("/avvisi/original")) {
        data = first;
      } else if (path.endsWith("/avvisi/additional")) {
        data = second;
      } else if (path.endsWith("/cumulativi/avvisi")) {
        data = [first, second];
      } else if (path.endsWith("/utenze/subjects")) {
        data = { items: recipients, total: 2 };
      } else if (path.endsWith("/cumulativi")) {
        expect(req.postDataJSON()).toEqual({
          sources: ["original", "additional"], recipients: [
            { subject_id: "anna", roles: { mario: "heir" } }, { subject_id: "luca", roles: { mario: "coobligor" } },
          ], notice_number: manualNumber,
        });
        data = { id: "draft", number: manualNumber ?? "212201", total: "112.11", recipients: [
          { item_id: "anna", name: "Verdi Anna Maria", qualification: "In qualità di erede di Rossi Mario" },
          { item_id: "luca", name: "Verdi Luca", qualification: "In qualità di coobbligato di Rossi Mario" },
        ] };
      } else if (path.includes("/draft/anteprima/")) {
        await route.fulfill({ contentType: "application/pdf", body: pdf, headers: { "X-Notice-SHA256": sha256 } });
        return;
      }
      await route.fulfill({ status: 200, json: data });
    });

    await page.goto("/ruolo/tributi/solleciti/modifica/original");
    const mode = page.getByRole("button", { name: "Avviso cumulativo", exact: true });
    await mode.click();
    await expect(mode).toHaveAttribute("aria-pressed", "true");
    await page.getByLabel("Cerca altri avvisi").fill("Rossi");
    await page.getByRole("button", { name: "Cerca avvisi" }).click();
    const additional = page.getByRole("list", { name: "Risultati avvisi" }).getByRole("button", { name: /01\.02022001441458/ });
    await additional.click();
    await expect(additional).toBeDisabled();
    const included = page.getByRole("list", { name: "Avvisi inclusi" });
    await expect(included).toContainText("2021 · Utenza UT-14");
    await expect(included).not.toContainText(second.positions[0].codice_utenza);
    await expect(page.getByRole("complementary", { name: "Riepilogo cumulativo" })).toContainText("101,98");
    await page.getByLabel("Cerca il destinatario in Utenze").fill("Verdi");
    await page.getByRole("button", { name: "Cerca", exact: true }).click();
    for (const [name, role] of [["Verdi Anna Maria", "heir"], ["Verdi Luca", "coobligor"]]) {
      const result = page.getByRole("list", { name: "Risultati Utenze" }).getByRole("button", { name: new RegExp(name) });
      await result.click();
      await expect(result).toBeDisabled();
      await page.getByRole("group", { name, exact: true }).getByLabel(/Qualifica per/).selectOption(role);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    const noticeNumber = page.getByLabel("Numero del nuovo avviso");
    if (manualNumber) {
      await noticeNumber.fill("000");
      expect(await noticeNumber.evaluate(input => (input as HTMLInputElement).checkValidity())).toBe(false);
      await noticeNumber.fill(manualNumber);
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: testInfo.outputPath("selezione.png"), fullPage: true });
    await page.getByRole("button", { name: "Prepara anteprime del cumulativo" }).click();
    await expect(page.getByRole("region", { name: "Anteprime del cumulativo" })).toBeFocused();
    await expect(page.getByText(`Cumulativo ${manualNumber ?? "212201"}`, { exact: true })).toBeVisible();
    const save = page.getByRole("button", { name: "Salva cumulativo e ritira originali" });
    await expect(save).toBeDisabled();
    await page.getByRole("button", { name: "Anteprima per Verdi Anna Maria" }).click();
    await expect(page.getByText("Anteprime aperte · 1 di 2")).toBeVisible();
    await expect(save).toBeDisabled();
    await page.getByRole("button", { name: "Anteprima per Verdi Luca" }).click();
    await expect(save).toBeEnabled();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: testInfo.outputPath("anteprime.png"), fullPage: true });
    await page.getByRole("button", { name: "Torna alla selezione" }).click();
    await expect(page.getByRole("group", { name: "Verdi Luca" }).getByLabel(/Qualifica per/)).toHaveValue("coobligor");
  });
}
