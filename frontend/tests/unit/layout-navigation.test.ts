import { describe, expect, test } from "vitest";

import {
  canAccessOperatorDashboard,
  canManageGaiaUsers,
  getActivePlatformModule,
  getAdminNavigationItems,
  getCurrentModuleKey,
  getCurrentModuleLabel,
  getModuleSections,
  getSidebarState,
  getVisiblePlatformModules,
} from "@/components/layout/navigation";
import type { CurrentUser } from "@/types/api";

function buildUser(overrides: Partial<CurrentUser> = {}): CurrentUser {
  return {
    id: 1,
    username: "nav-user",
    email: "nav-user@example.local",
    role: "viewer",
    is_active: true,
    module_accessi: false,
    module_rete: false,
    module_inventario: false,
    module_catasto: false,
    module_utenze: false,
    module_operazioni: false,
    module_riordino: false,
    module_ruolo: false,
    module_presenze: false,
    enabled_modules: [],
    ...overrides,
  };
}

describe("layout navigation helpers", () => {
  test("CED can manage GAIA users without NAS or network access", () => {
    const ced = buildUser({ role: "ced" });
    expect(canManageGaiaUsers(ced)).toBe(true);
    expect(getAdminNavigationItems(ced)[0].href).toBe("/gaia/users");
    expect(getAdminNavigationItems(ced)[1].disabled).toBe(true);
    expect(getVisiblePlatformModules(ced).map((module) => module.href)).not.toContain("/network");
    expect(getVisiblePlatformModules(ced).map((module) => module.href)).not.toContain("/nas-control");
  });
  test("shows Dotazioni only when the module is enabled", () => {
    const user = buildUser({ enabled_modules: ["dotazioni"] });
    expect(getVisiblePlatformModules(user).map((module) => module.label)).toContain("Dotazioni");
    expect(getVisiblePlatformModules(buildUser()).map((module) => module.label)).not.toContain("Dotazioni");
    expect(getActivePlatformModule("/dotazioni/assets/1", user)?.label).toBe("Dotazioni");
    expect(getModuleSections({ currentModuleKey: "dotazioni" })[0].items[0].href).toBe("/dotazioni");
    expect(getModuleSections({ currentModuleKey: "unknown" as "inventory" })[0].items[0].href).toBe("/inventory");
  });
  test("shows Posta only when enabled, and its mailboxes only to super admins", () => {
    expect(getVisiblePlatformModules(buildUser({ enabled_modules: ["posta"] })).map((module) => module.label)).toContain("Posta");
    expect(getVisiblePlatformModules(buildUser()).map((module) => module.label)).not.toContain("Posta");
    const links = (currentUserRole: string) => getModuleSections({ currentModuleKey: "posta", currentUserRole })[0].items.map((entry) => entry.href);
    expect(links("viewer")).toEqual(["/posta"]);
    expect(links("super_admin")).toEqual(["/posta", "/posta/caselle"]);
  });

  test("maps every supported route to the expected current module key", () => {
    const cases = [
      ["/gaia/users", "gaia"],
      ["/gaia/communications", "ruolo"],
      ["/gaia/communications/", "ruolo"],
      ["/me", "me"],
      ["/nas-control", "nas_control"],
      ["/elaborazioni", "elaborazioni"],
      ["/gis/catalogo", "gis"],
      ["/catasto", "catasto"],
      ["/utenze", "utenze"],
      ["/anagrafica/anpr-config", "utenze"],
      ["/network", "network"],
      ["/inventory", "inventory"],
      ["/dotazioni/assets/1", "dotazioni"],
      ["/operazioni", "operazioni"],
      ["/riordino", "riordino"],
      ["/ruolo", "ruolo"],
      ["/posta/caselle", "posta"],
      ["/presenze", "presenze"],
      ["/organigramma", "organigramma"],
      ["/wiki", "wiki"],
      ["/unknown", "nas_control"],
    ] as const;

    cases.forEach(([pathname, expected]) => {
      expect(getCurrentModuleKey(pathname)).toBe(expected);
    });
  });

  test("returns the display label for each supported module key", () => {
    const cases = [
      ["gaia", "Utenti GAIA"],
      ["me", "La mia attività"],
      ["nas_control", "NAS Control"],
      ["elaborazioni", "Elaborazioni"],
      ["gis", "GIS Platform"],
      ["catasto", "Catasto"],
      ["utenze", "Utenze"],
      ["network", "Rete"],
      ["inventory", "Inventario"],
      ["dotazioni", "Dotazioni"],
      ["operazioni", "Operazioni"],
      ["riordino", "Riordino"],
      ["ruolo", "Ruolo"],
      ["posta", "Posta"],
      ["presenze", "Presenze"],
      ["organigramma", "Organigramma"],
      ["wiki", "Wiki"],
    ] as const;

    cases.forEach(([key, expected]) => {
      expect(getCurrentModuleLabel(key)).toBe(expected);
    });
  });

  test("filters visible platform modules by access and keeps wiki always visible", () => {
    const viewer = buildUser({ enabled_modules: ["catasto"] });
    const superAdmin = buildUser({
      role: "super_admin",
      enabled_modules: ["accessi", "rete", "inventario", "gis", "catasto", "utenze", "operazioni", "riordino", "ruolo", "presenze", "organigramma"],
    });

    expect(getVisiblePlatformModules(viewer).map((module) => module.label)).toEqual([
      "La mia attività",
      "Catasto",
      "Wiki",
    ]);
    expect(getVisiblePlatformModules(superAdmin).map((module) => module.label)).toContain("Elaborazioni");
    expect(getVisiblePlatformModules(superAdmin).map((module) => module.label)).not.toContain("Organigramma");
  });

  test("detects active platform modules for aliases and nested routes", () => {
    const gisUser = buildUser({ enabled_modules: ["gis"] });

    expect(getActivePlatformModule("/gis", gisUser)?.label).toBe("GIS Platform");
    expect(getActivePlatformModule("/gis/catalogo/layers", gisUser)?.label).toBe("GIS Platform");
    expect(getActivePlatformModule("/unknown", gisUser)).toBeUndefined();
  });

  test("keeps communications administration in Ruolo without granting module access", () => {
    const admin = buildUser({ role: "admin", enabled_modules: ["accessi", "ruolo"] });
    for (const pathname of ["/gaia/communications", "/gaia/communications/"]) {
      const state = getSidebarState(admin, pathname);
      expect(state.currentModuleKey).toBe("ruolo");
      expect(state.currentModuleLabel).toBe("Ruolo");
      expect(getActivePlatformModule(pathname, admin)?.href).toBe("/ruolo");
      expect(getModuleSections({ ...state, grantedSectionKeys: ["ruolo.tributi.view"] }).flatMap((section) => section.items)).toContainEqual(
        expect.objectContaining({ href: "/ruolo/tributi/solleciti", label: "Solleciti e notifiche" }),
      );
      expect(getActivePlatformModule(pathname, buildUser({ enabled_modules: ["accessi"] }))).toBeUndefined();
    }
  });

  test("derives admin quick links and admin capability flags", () => {
    const admin = buildUser({ role: "admin", enabled_modules: ["accessi"] });
    const viewer = buildUser({ enabled_modules: ["operazioni"] });

    expect(canManageGaiaUsers(admin)).toBe(true);
    expect(canAccessOperatorDashboard(admin)).toBe(true);
    expect(canManageGaiaUsers(viewer)).toBe(false);
    expect(canAccessOperatorDashboard(viewer)).toBe(true);
    expect(getAdminNavigationItems(admin).map((item) => item.label)).toEqual([
      "Utenti GAIA",
      "Cruscotto operatori (Dati WhiteCompany)",
    ]);
    expect(getAdminNavigationItems(buildUser()).length).toBe(0);
    expect(canAccessOperatorDashboard(buildUser())).toBe(false);
  });

  test("builds sidebar state from the current path and user access", () => {
    const currentUser = buildUser({ role: "super_admin", enabled_modules: ["accessi", "operazioni"] });
    const sidebarState = getSidebarState(currentUser, "/gaia/users/operatori-cruscotto");

    expect(sidebarState.currentModuleKey).toBe("gaia");
    expect(sidebarState.currentModuleLabel).toBe("Utenti GAIA");
    expect(sidebarState.canManageGaiaUsers).toBe(true);
    expect(sidebarState.canAccessOperatorDashboard).toBe(true);
  });

  test("marks only one administration entry as current", () => {
    const [users, operators] = getModuleSections({ currentModuleKey: "gaia", currentUserRole: "admin" })[0].items;
    expect(users).toMatchObject({ href: "/gaia/users", aliases: ["/gaia/users/attivita"] });
    expect(users.match).not.toBe("prefix");
    expect(operators.href).toBe("/gaia/users/operatori-cruscotto");
  });

  test("keeps the administrative Presenze export link in the module sidebar", () => {
    const items = getModuleSections({ currentModuleKey: "presenze", currentUserRole: "admin" }).flatMap((section) => section.items);

    expect(items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          href: "/presenze/export",
          label: "Export",
          match: "prefix",
        }),
      ]),
    );
    expect(items).toContainEqual(expect.objectContaining({
      href: "/presenze/whatsapp",
      label: "Promemoria WhatsApp",
      match: "prefix",
    }));
  });

  test("groups Invio solleciti under Solleciti e notifiche in the Ruolo sidebar", () => {
    const items = getModuleSections({ currentModuleKey: "ruolo", grantedSectionKeys: ["ruolo.tributi.view"] }).flatMap((section) => section.items);
    const group = items.find((entry) => entry.label === "Solleciti e notifiche");

    expect(group?.subItems?.[0]).toEqual(expect.objectContaining({ href: "/ruolo/tributi/solleciti", label: "Invio solleciti" }));
  });

  test("exposes the operator straordinari request link from the self-service sidebar", () => {
    const items = getModuleSections({ currentModuleKey: "me" }).flatMap((section) => section.items);

    expect(items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          href: "/me/straordinari",
          label: "Richiesta straordinari",
          match: "prefix",
        }),
      ]),
    );
  });

  test("exposes official VPN access management in the network sidebar", () => {
    const items = getModuleSections({ currentModuleKey: "network", currentUserRole: "admin" })
      .flatMap((section) => section.items).flatMap((entry) => entry.subItems ?? [entry]);

    expect(items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          href: "/network/vpn-access",
          label: "Accessi VPN",
          match: "prefix",
        }),
      ]),
    );
  });

  test("builds every module section and exposes the unified SISTER workspace", () => {
    const moduleKeys = [
      "nas_control",
      "catasto",
      "gis",
      "elaborazioni",
      "gaia",
      "utenze",
      "operazioni",
      "riordino",
      "ruolo",
      "organigramma",
      "wiki",
      "inventory",
    ] as const;

    for (const currentModuleKey of moduleKeys) {
      const sections = getModuleSections({
        currentModuleKey,
        currentUserRole: "super_admin",
        grantedSectionKeys: ["accessi.users", "organigramma.read", "organigramma.manage", "ruolo.tributi.view"],
        reviewBadge: 3,
        userBadge: 2,
      });
      expect(sections.length).toBeGreaterThan(0);
    }

    const elaborazioniItems = getModuleSections({ currentModuleKey: "elaborazioni" })
      .flatMap((section) => section.items).flatMap((entry) => entry.subItems ?? [entry]);
    expect(elaborazioniItems).toContainEqual(expect.objectContaining({
      href: "/elaborazioni/sister",
      label: "SISTER / Visure",
      match: "prefix",
    }));
    expect(elaborazioniItems).toContainEqual(expect.objectContaining({ href: "/elaborazioni/step", label: "STEP riscossione" }));
    expect(elaborazioniItems).not.toContainEqual(expect.objectContaining({ href: "/elaborazioni/portal-health" }));
    expect(elaborazioniItems).not.toContainEqual(expect.objectContaining({ href: "/elaborazioni/visure" }));
    expect(getModuleSections({ currentModuleKey: "gis", currentUserRole: "admin" }).flatMap((section) => section.items)).toContainEqual(
      expect.objectContaining({ href: "/gis/amministrazione" }),
    );
    expect(getModuleSections({ currentModuleKey: "gis", currentUserRole: "super_admin" }).flatMap((section) => section.items)).toContainEqual(
      expect.objectContaining({ href: "/gis/amministrazione" }),
    );
    expect(getModuleSections({ currentModuleKey: "gis", currentUserRole: "viewer" }).flatMap((section) => section.items)).not.toContainEqual(
      expect.objectContaining({ href: "/gis/amministrazione" }),
    );
  });

  test("applies conditional module permissions and badge fallbacks", () => {
    const restrictedNas = getModuleSections({ currentModuleKey: "nas_control" });
    const allowedNasWithoutCount = getModuleSections({
      currentModuleKey: "nas_control",
      grantedSectionKeys: ["accessi.users"],
    });
    expect(restrictedNas.flatMap((section) => section.items).find((entry) => entry.label === "Utenti"))
      .toBeUndefined();
    expect(allowedNasWithoutCount.flatMap((section) => section.items).find((entry) => entry.label === "Utenti"))
      .toMatchObject({ href: "/nas-control/users", badge: undefined });

    const catastoViewer = getModuleSections({ currentModuleKey: "catasto", currentUserRole: "viewer" });
    const utenzeViewer = getModuleSections({ currentModuleKey: "utenze", currentUserRole: "viewer" });
    expect(catastoViewer.flatMap((section) => section.items).some((entry) => entry.href.includes("configurazione")))
      .toBe(false);
    expect(utenzeViewer.flatMap((section) => section.items).some((entry) => entry.href.includes("anomalies")))
      .toBe(false);

    for (const role of ["viewer", "super_admin"]) {
      const hrefs = (currentModuleKey: "catasto" | "utenze") =>
        getModuleSections({ currentModuleKey, currentUserRole: role }).flatMap((section) => section.items.map((entry) => entry.href));
      expect(hrefs("catasto").filter((href) => href.startsWith("/utenze"))).toEqual([]);
      expect(hrefs("utenze").filter((href) => href.startsWith("/catasto"))).toEqual([]);
    }

    expect(getModuleSections({ currentModuleKey: "organigramma" })).toEqual([]);
  });
});
