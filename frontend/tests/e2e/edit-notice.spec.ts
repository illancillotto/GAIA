import { expect, test } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const pdf = readFileSync(join(__dirname, "../fixtures/communications-multipage.pdf"));
const sha256 = createHash("sha256").update(pdf).digest("hex");

test("reissues an already sent notice for a recipient in Utenze without sending from the editor", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("gaia.access_token", "recipient-copy-test"));
  const request = { subject_id: "heir-1", role: "heir" };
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
      data = { items: [{ id: "heir-1", display_name: "Bianchi Anna", codice_fiscale: "BNCHER80A41G113P" }], total: 1 };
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
  await page.getByRole("button", { name: /Bianchi Anna/ }).click();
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
