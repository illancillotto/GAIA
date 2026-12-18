import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { ModuleSidebar } from "@/components/layout/module-sidebar";
import { isNavigationItemActive } from "@/components/layout/nav-item";
import { type CurrentModuleKey, getModuleSections } from "@/components/layout/navigation";

const state = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => state.pathname }));

const ALL_SECTIONS = [
  "accessi.users", "organigramma.read", "organigramma.manage", "riordino.indagini", "riordino.raccomandate", "riordino.config",
  "ruolo.dashboard", "ruolo.avvisi", "ruolo.import", "ruolo.stats", "ruolo.tributi.view", "ruolo.scarichi.view", "utenze.subjects",
];

/** Pagine raggiungibili dai menu precedenti. Tolta solo /nas-control/reports, che non ha ancora contenuto. */
const PREVIOUS_ROUTES: Partial<Record<CurrentModuleKey, string[]>> = {
  nas_control: [
    "/nas-control", "/nas-control/sync", "/nas-control/users", "/nas-control/groups", "/nas-control/shares",
    "/nas-control/effective-permissions", "/nas-control/reviews",
  ],
  me: ["/me", "/me/presenze", "/me/operativita", "/me/dotazioni", "/me/anomalie", "/me/straordinari"],
  catasto: [
    "/catasto/gis", "/catasto/statistiche", "/catasto/particelle", "/catasto/domande-irrigue", "/catasto/letture-contatori",
    "/catasto/anomalie", "/catasto/elaborazioni-massive", "/catasto/import", "/catasto/punti-consegna-configurazione", "/catasto/archive",
  ],
  gis: ["/gis/catalogo", "/gis/strumenti", "/gis/amministrazione", "/catasto/gis"],
  elaborazioni: [
    "/elaborazioni", "/elaborazioni/bonifica", "/elaborazioni/anpr", "/elaborazioni/presenze-sync", "/elaborazioni/sister",
    "/elaborazioni/capacitas", "/elaborazioni/ade-alignment", "/elaborazioni/autodoc", "/elaborazioni/posta-online",
    "/elaborazioni/step", "/elaborazioni/gaia-mobile-sync", "/elaborazioni/settings",
  ],
  network: [
    "/network", "/network/devices", "/network/firewalls", "/network/vpn-access", "/network/vpn-bypass", "/network/statistics",
    "/network/floor-plan", "/network/alerts", "/network/scans", "/network/sophos",
  ],
  gaia: ["/gaia/users", "/gaia/users/operatori-cruscotto"],
  utenze: ["/utenze", "/utenze/import", "/utenze/visure-routing-anomalies", "/anagrafica/anpr-config"],
  operazioni: [
    "/operazioni", "/operazioni/analisi", "/operazioni/operatori", "/operazioni/carte-carburante", "/operazioni/mezzi",
    "/operazioni/attivita", "/operazioni/attivita-contatori", "/operazioni/segnalazioni/cruscotto", "/operazioni/segnalazioni",
    "/operazioni/pratiche",
  ],
  riordino: ["/riordino", "/riordino/pratiche", "/riordino/raccomandate", "/riordino/configurazione"],
  presenze: [
    "/presenze", "/presenze/giornaliera-individuale", "/presenze/giornaliere", "/presenze/squadre", "/presenze/collaboratori",
    "/presenze/organigramma", "/presenze/assegnazione-territoriale", "/presenze/anomalie", "/presenze/regole", "/presenze/export",
    "/presenze/festivita", "/presenze/recuperi", "/presenze/banca-ore", "/presenze/configurazione", "/presenze/whatsapp",
    "/elaborazioni/settings#credenziali-inaz",
  ],
  organigramma: ["/organigramma", "/organigramma#chi-vede-chi", "/organigramma#override"],
  wiki: [
    "/wiki", "/wiki/mcp", "/wiki/support", "/wiki/conversations", "/wiki/conversations/analytics", "/wiki/conversations/settings",
    "/wiki/support/inbox", "/wiki/support/analytics", "/wiki/requests", "/wiki/audit", "/wiki/telemetry",
  ],
  dotazioni: ["/dotazioni"],
  inventory: ["/inventory"],
};
const MODULES = Object.keys(PREVIOUS_ROUTES) as CurrentModuleKey[];

const sectionsFor = (currentModuleKey: CurrentModuleKey, currentUserRole?: string, grantedSectionKeys = ALL_SECTIONS) =>
  getModuleSections({ currentModuleKey, currentUserRole, grantedSectionKeys });
const pagesFor = (...args: Parameters<typeof sectionsFor>) =>
  sectionsFor(...args).flatMap((section) => section.items).flatMap((item) => item.subItems ?? [item]);
const hrefsFor = (...args: Parameters<typeof sectionsFor>) => pagesFor(...args).map((item) => item.href);
const linkNames = () => screen.getAllByRole("link").map((link) => link.textContent);

describe("menu dei moduli", () => {
  beforeEach(() => window.history.replaceState(null, "", "/"));

  test.each(MODULES)("%s keeps every previous page reachable for administrators", (key) => {
    expect(hrefsFor(key, "super_admin")).toEqual(expect.arrayContaining(PREVIOUS_ROUTES[key]!));
  });

  test.each([...MODULES, "ruolo"] as CurrentModuleKey[])("%s shows at most seven daily entries with distinct names", (key) => {
    const [daily, ...others] = sectionsFor(key, "super_admin");
    expect(daily.items.length).toBeLessThanOrEqual(7);
    expect(others.every((section) => section.collapsible && section.label === "Amministrazione")).toBe(true);
    const labels = [daily, ...others].flatMap((section) => section.items).flatMap((item) => [item, ...(item.subItems ?? [])]).map((item) => item.label);
    expect(new Set(labels).size).toBe(labels.length);
  });

  test.each(MODULES)("%s highlights one page for each of its routes", (key) => {
    const pages = pagesFor(key, "super_admin").filter((item) => !item.href.includes("#"));
    for (const { href } of pages) {
      expect(pages.filter((item) => isNavigationItemActive(href, item)).map((item) => item.href)).toEqual([href]);
    }
  });

  test.each([
    ["presenze", ["/presenze/recuperi", "/presenze/banca-ore", "/presenze/festivita", "/presenze/configurazione", "/presenze/whatsapp"]],
    ["catasto", ["/catasto/anomalie", "/catasto/import", "/catasto/punti-consegna-configurazione"]],
    ["network", ["/network/vpn-access"]],
    ["gis", ["/gis/strumenti", "/gis/amministrazione"]],
    ["utenze", ["/utenze/visure-routing-anomalies", "/anagrafica/anpr-config"]],
    ["gaia", ["/gaia/users/operatori-cruscotto"]],
    ["riordino", ["/riordino/configurazione"]],
    ["wiki", [
      "/wiki/support/inbox", "/wiki/requests", "/wiki/support/analytics", "/wiki/conversations/analytics",
      "/wiki/conversations/settings", "/wiki/audit", "/wiki/telemetry",
    ]],
    ["ruolo", ["/ruolo/import"]],
  ] as [CurrentModuleKey, string[]][])("%s hides only the pages a viewer cannot open", (key, hidden) => {
    const visible = new Set(hrefsFor(key, "viewer"));
    expect(hrefsFor(key, "admin").filter((href) => !visible.has(href)).sort()).toEqual([...hidden].sort());
    expect(hrefsFor(key)).toEqual([...visible]);
  });

  test("gives HR the recovery and bank hours pages but not the administrators' ones", () => {
    const hrefs = hrefsFor("presenze", "hr_manager");
    expect(hrefs).toEqual(expect.arrayContaining(["/presenze/recuperi", "/presenze/banca-ore"]));
    expect(hrefs).not.toContain("/presenze/festivita");
  });

  test("follows the section permissions, opening a group on its first visible page", () => {
    expect(hrefsFor("nas_control", "admin", [])).not.toContain("/nas-control/users");
    expect(sectionsFor("organigramma", "viewer", [])).toEqual([]);
    expect(hrefsFor("riordino", "viewer", [])).toEqual(["/riordino", "/riordino/pratiche"]);
    const ruolo = sectionsFor("ruolo", "viewer", ["ruolo.tributi.view"])[0].items;
    expect(ruolo.find((item) => item.label === "Avvisi e pagamenti")).toMatchObject({ href: "/ruolo/tributi" });
    expect(ruolo.map((item) => item.label)).not.toContain("Scarichi");
  });

  test("shows a section head six entries in Presenze and the people pages only once opened", () => {
    state.pathname = "/presenze/anomalie";
    const { unmount } = render(<ModuleSidebar currentModuleKey="presenze" currentUserRole="reviewer" />);
    const daily = ["Dashboard", "Giornaliera individuale", "Giornaliere", "Anomalie", "Collaboratori e squadre", "Export"];
    expect(linkNames()).toEqual(daily);
    unmount();

    state.pathname = "/presenze/squadre";
    render(<ModuleSidebar currentModuleKey="presenze" currentUserRole="reviewer" />);
    const group = screen.getByRole("group", { name: "Collaboratori e squadre" });
    expect(within(group).getAllByRole("link").map((link) => link.textContent))
      .toEqual(["Collaboratori", "Squadre", "Organigramma", "Assegnazione territoriale"]);
    expect(within(group).getByRole("link", { name: "Squadre" })).toHaveClass("bg-[#EAF3E8]");
  });
});
