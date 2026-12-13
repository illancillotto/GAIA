import { expect, test } from "@playwright/test";

const parcelId = "51cbeb77-118b-4118-8c0d-7eabe0479d51";
const detailPath = `/catasto/particelle/${parcelId}`;
const parcel = {
  id: parcelId,
  codice_catastale: "E972",
  nome_comune: "Marrubiu",
  foglio: "12",
  particella: "494",
  num_distretto: "31",
  superficie_grafica_mq: "600",
  indice_irriguo_anno_riferimento: 2025,
  valid_from: "2026-04-28",
  source_type: "ade_wfs",
  is_current: true,
};
const unit = {
  id: "unit-1",
  foglio: parcel.foglio,
  particella: parcel.particella,
  comune_label: parcel.nome_comune,
  source_comune_label: parcel.nome_comune,
  comune_resolution_mode: "source_match",
  is_active: true,
  occupancies: [],
  intestatari_proprietari: [{ id: "owner-1", denominazione: "Esempio intestatario" }],
};
const sectionLinks = [
  { name: "Catasto consortile", hash: "#catasto-consortile", heading: "Catasto consortile" },
  { name: "Utenze", hash: "#utenze", heading: "Utenze irrigue" },
  { name: "Anomalie", hash: "#anomalie", heading: "Anomalie" },
  { name: "Storico", hash: "#storico", heading: "Storico catastale" },
];

for (const { width, withDocuments } of [
  { width: 1920, withDocuments: true },
  { width: 390, withDocuments: false },
]) {
  test(`scheda particella, navigazione e documenti a ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 960 });
    await page.addInitScript(() => localStorage.setItem("gaia.access_token", "test-particella"));
    await page.route("**/api/**", async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/gis/scheda-territoriale/territoriale-1/pdf") {
        return route.fulfill({ contentType: "application/pdf", body: "%PDF-1.4" });
      }
      const responses: Record<string, unknown> = {
        "/api/auth/me": {
          id: 1, username: "operatore", role: "viewer", is_active: true,
          enabled_modules: withDocuments ? ["catasto", "gis"] : ["catasto"],
        },
        "/api/auth/my-permissions": { sections: [], granted_keys: [] },
        "/api/dashboard/summary": {},
        [`/api${detailPath}`]: parcel,
        [`/api${detailPath}/consorzio`]: { particella_id: parcelId, units: [unit] },
        [`/api${detailPath}/visura-sister`]: withDocuments
          ? { id: "sister-1", created_at: "2026-11-24T12:00:00Z" }
          : null,
        "/api/gis/scheda-territoriale": { id: "territoriale-1", status: "queued" },
        "/api/gis/scheda-territoriale/territoriale-1": { id: "territoriale-1", status: "completed" },
      };
      return route.fulfill({ json: Object.hasOwn(responses, path) ? responses[path] : [] });
    });

    await page.goto(detailPath);
    const heading = page.getByRole("heading", { level: 1, name: "Fg.12 Part.494", exact: true });
    await expect(heading).toHaveCount(1);
    const breadcrumb = page.getByRole("navigation", { name: "Percorso pagina" });
    await expect(breadcrumb.getByRole("link", { name: "Catasto", exact: true })).toHaveAttribute("href", "/catasto");
    await expect(breadcrumb.getByRole("link", { name: "Particelle", exact: true })).toHaveAttribute("href", "/catasto/particelle");
    const summary = page.getByRole("article").filter({ has: heading });
    await expect(summary.getByRole("button", { name: "Sincronizza con Capacitas" })).toBeVisible();
    const sisterLink = summary.getByRole("link", { name: "Apri visura PDF" });
    const generate = summary.getByRole("button", { name: "Genera scheda territoriale" });

    if (withDocuments) {
      await expect(sisterLink).toHaveAttribute("href", "/catasto/documents/sister-1");
      await expect(summary.getByText(/Sister · /)).toBeVisible();
      await expect(page.getByRole("button", { name: "Genera scheda territoriale" })).toHaveCount(1);
      const created = page.waitForRequest((request) => request.method() === "POST" && request.url().endsWith("/api/gis/scheda-territoriale"));
      await generate.click();
      expect((await created).postDataJSON()).toEqual({ particella_id: parcelId });
      await expect(summary.getByRole("link", { name: "Scarica scheda territoriale PDF" })).toHaveAttribute("href", /^blob:/);
    } else {
      await expect(sisterLink).toHaveCount(0);
      await expect(generate).toHaveCount(0);
    }

    const navigation = page.getByRole("navigation", { name: "Sezioni della particella" });
    for (const section of sectionLinks) {
      const link = navigation.getByRole("link", { name: section.name, exact: true });
      await link.focus();
      await link.press("Enter");
      await expect(page).toHaveURL(new RegExp(section.hash + "$"));
      await expect(page.getByRole("heading", { name: section.heading, exact: true })).toBeInViewport();
    }
    await expect(page.getByRole("combobox", { name: "Anno campagna" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
