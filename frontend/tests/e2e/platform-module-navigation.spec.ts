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

for (const width of [320, 390, 768]) {
  test.describe(`Navigazione touch a ${width} px`, () => {
    test.use({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true });

    test("apre i moduli dalla home senza allargare la pagina", async ({ page }) => {
      await mockOperator(page);
      await page.goto("/");
      const menu = page.getByRole("navigation", { name: "Moduli GAIA" });
      const inventory = menu.getByRole("link", { name: "Inventario" });
      await expect(menu.getByRole("link", { name: "Dotazioni" })).toBeVisible();
      await expect(inventory).toHaveAttribute("href", "/inventory");
      await expect(menu.getByRole("link", { name: "Catasto" })).toHaveCount(0);
      const links = await menu.getByRole("link").allTextContents();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      if (width < 768) {
        expect(await menu.evaluate((el) => el.scrollWidth)).toBeGreaterThan(width);
        expect((await inventory.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }

      await menu.getByRole("link", { name: "Operazioni" }).tap();
      await expect(page).toHaveURL(/\/operazioni$/);
      await expect(menu.locator('[aria-current="location"]')).toHaveText("Operazioni");
      await expect(menu.locator('[aria-current="location"]')).toBeInViewport({ ratio: 0.99 });
      await expect(menu.getByRole("link")).toHaveText(links);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);

      if (width < 768) {
        await page.getByRole("button", { name: "Apri navigazione" }).tap();
        const drawer = page.locator("aside:visible");
        await expect(drawer.getByRole("link", { name: "Home GAIA" })).toBeVisible();
        await drawer.getByRole("button", { name: "Chiudi navigazione" }).tap();
        await expect(drawer).toHaveCount(0);
        await page.getByRole("button", { name: "Apri navigazione" }).tap();
        await drawer.getByRole("link", { name: "Home GAIA" }).tap();
        await expect(page.getByRole("heading", { name: "Seleziona il dominio operativo" })).toBeVisible();
      }
    });
  });
}
