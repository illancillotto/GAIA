import { expect, test, type Page } from "@playwright/test";

async function mockOperator(page: Page) {
  await page.addInitScript(() => localStorage.setItem("gaia.access_token", "navigation-test"));
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const user = {
      id: 1, username: "operatore-test", role: "operator", is_active: true,
      enabled_modules: ["inventario", "dotazioni", "rete", "gis", "operazioni", "presenze"],
    };
    if (path === "/api/auth/me") return route.fulfill({ json: user });
    if (path === "/api/auth/my-permissions") return route.fulfill({ json: { sections: [], granted_keys: [] } });
    return route.fulfill({ json: { items: [], total: 0 } });
  });
}

for (const width of [320, 390, 768, 1280]) {
  test.describe(`Barra unica a ${width} px`, () => {
    const touch = width < 1024;
    test.use({ viewport: { width, height: 844 }, isMobile: touch, hasTouch: touch });

    test("apre i moduli dai gruppi senza allargare la pagina", async ({ page }) => {
      await mockOperator(page);
      await page.goto("/");
      const menu = page.getByRole("navigation", { name: "Moduli GAIA" });
      const persone = menu.getByRole("button", { name: /Persone e mezzi/ });
      await expect(menu.getByRole("link", { name: "GIS Platform" })).toHaveAttribute("href", "/gis/catalogo");
      await expect(menu.getByRole("button", { name: /Informatica/ })).toBeVisible();
      await expect(menu.getByRole("button", { name: /Territorio/ })).toHaveCount(0);
      await expect(page.getByRole("link", { name: /Catasto/ })).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      if (width < 768) expect((await persone.boundingBox())!.height).toBeGreaterThanOrEqual(44);

      await persone.click();
      const operazioni = page.getByRole("link", { name: /^Operazioni/ });
      await expect(operazioni).toBeInViewport({ ratio: 0.99 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      await operazioni.click();
      await expect(page).toHaveURL(/\/operazioni$/);
      await expect(persone).toContainText("· Operazioni");
      await expect(persone).toHaveAttribute("data-active", "true");
      await expect(persone).toBeInViewport({ ratio: 0.99 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);

      await page.getByRole("button", { name: "Menu utente operatore-test" }).click();
      await expect(page.getByRole("link", { name: "La mia attività" })).toHaveAttribute("href", "/me");
      await expect(page.getByRole("link", { name: "Utenti GAIA" })).toHaveCount(0);
      await page.keyboard.press("Escape");

      if (width < 768) {
        await page.getByRole("button", { name: "Apri navigazione" }).tap();
        const drawer = page.locator("aside:visible");
        await expect(drawer.getByRole("link", { name: "Home GAIA" })).toBeVisible();
        await drawer.getByRole("button", { name: "Chiudi navigazione" }).tap();
        await expect(drawer).toHaveCount(0);
        await page.getByRole("button", { name: "Apri navigazione" }).tap();
        await drawer.getByRole("link", { name: "Home GAIA" }).tap();
        await expect(page.getByRole("heading", { name: "Seleziona il dominio operativo" })).toBeVisible();
      } else {
        await expect(page.getByRole("button", { name: "Apri navigazione" })).toBeHidden();
      }
    });
  });
}
