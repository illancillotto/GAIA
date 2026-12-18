import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { ModuleSidebar } from "@/components/layout/module-sidebar";
import { getModuleSections } from "@/components/layout/navigation";

const state = vi.hoisted(() => ({ pathname: "/ruolo" }));
vi.mock("next/navigation", () => ({ usePathname: () => state.pathname }));

const DAILY = ["Contribuenti", "Avvisi e pagamenti", "Solleciti e notifiche", "Rateizzazioni", "Crea avviso", "Scarichi"];
const ADMINISTRATION = [
  "Dashboard", "Cambi di distretto", "Storico e recupero particelle", "Calcolo e scostamenti", "Statistiche", "Storico workflow",
];
const RUOLO_SECTIONS = ["ruolo.dashboard", "ruolo.avvisi", "ruolo.import", "ruolo.stats", "ruolo.tributi.view", "ruolo.scarichi.view"];
/** Tutte le pagine raggiungibili dal menu a 15 voci precedente. */
const PREVIOUS_ROUTES = [
  "/ruolo", "/ruolo/avvisi", "/ruolo/crea-avviso", "/ruolo/crea-avviso/distretti", "/ruolo/tributi",
  "/ruolo/tributi/solleciti", "/ruolo/tributi/registro-avvisi", "/ruolo/pratiche", "/ruolo/morosi",
  "/ruolo/raccomandate", "/ruolo/scarichi", "/ruolo/particelle", "/ruolo/calcolo-gaia", "/ruolo/stats", "/ruolo/import",
];

const linkNames = () => screen.getAllByRole("link").map((link) => link.textContent);
const renderOn = (pathname: string, grantedSectionKeys: string[] = []) => {
  state.pathname = pathname;
  return render(<ModuleSidebar currentModuleKey="ruolo" currentUserRole="admin" grantedSectionKeys={[...RUOLO_SECTIONS, ...grantedSectionKeys]} />);
};

describe("menu Ruolo", () => {
  beforeEach(() => window.history.replaceState(null, "", "/"));

  test("shows six daily entries and keeps administration closed", () => {
    renderOn("/ruolo/pratiche");
    expect(linkNames()).toEqual(DAILY);
    expect(screen.getByRole("link", { name: "Rateizzazioni" })).toHaveClass("bg-[#EAF3E8]");
    expect(screen.getByRole("button", { name: "Amministrazione" })).toHaveAttribute("aria-expanded", "false");
  });

  test("opens and closes administration on request", () => {
    renderOn("/ruolo/pratiche");
    const toggle = screen.getByRole("button", { name: "Amministrazione" });
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(linkNames()).toEqual([...DAILY, ...ADMINISTRATION]);
    fireEvent.click(toggle);
    expect(linkNames()).toEqual(DAILY);
  });

  test.each(["/ruolo", "/ruolo/crea-avviso/distretti", "/ruolo/controlli-capacitas", "/ruolo/import"])(
    "opens administration by itself on %s", (pathname) => {
      renderOn(pathname);
      expect(screen.getByRole("button", { name: "Amministrazione" })).toHaveAttribute("aria-expanded", "true");
      expect(screen.getAllByRole("link").filter((link) => link.classList.contains("bg-[#EAF3E8]"))).toHaveLength(1);
      expect(screen.getByRole("link", { name: "Crea avviso" })).not.toHaveClass("bg-[#EAF3E8]");
    },
  );

  test.each([
    ["/ruolo/avvisi/abc", "Avvisi e pagamenti", ["Avvisi", "Tributi"], "Avvisi"],
    ["/ruolo/tributi/import-pagamenti", "Avvisi e pagamenti", ["Avvisi", "Tributi"], "Tributi"],
    ["/gaia/communications", "Solleciti e notifiche", ["Invio solleciti", "Notifiche e recupero (STEP)", "Raccomandate"], "Invio solleciti"],
    ["/ruolo/raccomandate", "Solleciti e notifiche", ["Invio solleciti", "Notifiche e recupero (STEP)", "Raccomandate"], "Raccomandate"],
    ["/ruolo/morosi/abc", "Contribuenti", ["Avvisi morosi"], "Avvisi morosi"],
  ])("on %s opens only %s", (pathname, group, pages, activePage) => {
    renderOn(pathname);
    const subMenu = screen.getByRole("group");
    expect(subMenu).toHaveAccessibleName(group);
    expect(within(subMenu).getAllByRole("link").map((link) => link.textContent)).toEqual(pages);
    expect(within(subMenu).getByRole("link", { name: activePage })).toHaveClass("bg-[#EAF3E8]");
    expect(screen.getByRole("link", { name: group })).toHaveClass("font-medium");
  });

  test("shows the contributor list only to who can open it", () => {
    renderOn("/ruolo/morosi", ["utenze.subjects"]);
    expect(screen.getByRole("link", { name: "Elenco contribuenti" })).toHaveAttribute("href", "/utenze/subjects");
  });

  test("keeps every previous page reachable", () => {
    const items = getModuleSections({ currentModuleKey: "ruolo", currentUserRole: "admin", grantedSectionKeys: RUOLO_SECTIONS }).flatMap((section) => section.items);
    const hrefs = items.flatMap((item) => item.subItems ?? [item]).map((item) => item.href);
    expect([...hrefs].sort()).toEqual([...PREVIOUS_ROUTES].sort());
  });
});
