import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { describe, expect, test, vi } from "vitest";

import { GaiaTopBar } from "@/components/layout/gaia-top-bar";
import { getVisiblePlatformModuleGroups, isPlatformModuleActive } from "@/components/layout/platform-module-groups";
import { GridIcon } from "@/components/ui/icons";
import type { CurrentUser } from "@/types/api";

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: ComponentProps<"a">) => (
    <a href={href} {...props}>{children}</a>
  ),
}));

function buildUser(overrides: Partial<CurrentUser> = {}): CurrentUser {
  return {
    id: 1,
    username: "porcu.test",
    email: "porcu.test@example.local",
    role: "admin",
    is_active: true,
    module_accessi: true,
    module_rete: true,
    module_inventario: true,
    module_catasto: true,
    module_utenze: true,
    module_operazioni: true,
    module_riordino: true,
    module_ruolo: true,
    module_presenze: true,
    enabled_modules: ["accessi", "rete", "inventario", "catasto", "utenze", "operazioni", "riordino", "ruolo", "presenze", "gis", "dotazioni"],
    ...overrides,
  };
}

function renderBar(pathname: string, user = buildUser(), onLogout = vi.fn()) {
  const view = render(<GaiaTopBar currentUser={user} pathname={pathname} onLogout={onLogout} />);
  return { ...view, onLogout };
}

describe("platform module groups", () => {
  test("groups only the visible modules and drops empty groups", () => {
    const groups = getVisiblePlatformModuleGroups(buildUser({ enabled_modules: ["catasto"], module_accessi: false }));
    expect(groups.map((group) => group.key)).toEqual(["territorio", "wiki"]);
    expect(groups[0].modules.map((module) => module.label)).toEqual(["Catasto"]);
    expect(groups[0].modules[0].description).toBe("Particelle, visure e distretti");
  });

  test("puts elaborazioni in Informatica only for super admins", () => {
    const admin = getVisiblePlatformModuleGroups(buildUser());
    const superAdmin = getVisiblePlatformModuleGroups(buildUser({ role: "super_admin" }));
    const labels = (groups: typeof admin) => groups.find((group) => group.key === "informatica")!.modules.map((m) => m.label);
    expect(labels(admin)).toEqual(["NAS Control", "Rete", "Inventario"]);
    expect(labels(superAdmin)).toEqual(["NAS Control", "Rete", "Inventario", "Elaborazioni"]);
  });

  test("matches module routes on exact path, sub paths and aliases only", () => {
    const ruolo = { href: "/ruolo", aliases: ["/gaia/communications"], label: "Ruolo", icon: GridIcon };
    expect(isPlatformModuleActive(ruolo, "/ruolo")).toBe(true);
    expect(isPlatformModuleActive(ruolo, "/ruolo/avvisi/1")).toBe(true);
    expect(isPlatformModuleActive(ruolo, "/gaia/communications/x")).toBe(true);
    expect(isPlatformModuleActive(ruolo, "/ruolone")).toBe(false);
    expect(isPlatformModuleActive({ href: "/wiki", label: "Wiki", icon: GridIcon }, "/")).toBe(false);
  });
});

describe("GaiaTopBar", () => {
  test("shows the active group with its module and opens the group panel with descriptions", () => {
    renderBar("/gis/mappa");
    const nav = screen.getByRole("navigation", { name: "Moduli GAIA" });
    const territorio = within(nav).getByRole("button", { name: /Territorio/ });
    expect(territorio).toHaveTextContent("· GIS Platform");
    expect(within(nav).getByRole("button", { name: /Contribuenza/ })).toHaveAttribute("data-active", "false");
    expect(within(nav).getByRole("link", { name: "Wiki" })).not.toHaveAttribute("aria-current");

    fireEvent.click(territorio);
    expect(territorio).toHaveAttribute("aria-expanded", "true");
    const gis = screen.getByRole("link", { name: /GIS Platform/ });
    expect(gis).toHaveAttribute("href", "/gis/catalogo");
    expect(gis).toHaveAttribute("aria-current", "location");
    expect(screen.getByRole("link", { name: /Catasto/ })).not.toHaveAttribute("aria-current");
    expect(screen.getByText("Pratiche di riordino fondiario")).toBeInTheDocument();

    fireEvent.click(territorio);
    expect(territorio).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Pratiche di riordino fondiario")).not.toBeInTheDocument();
  });

  test("switches between groups and closes on navigation, Escape and outside clicks", () => {
    renderBar("/");
    const contribuenza = screen.getByRole("button", { name: /Contribuenza/ });
    const persone = screen.getByRole("button", { name: /Persone e mezzi/ });

    fireEvent.click(contribuenza);
    fireEvent.click(persone);
    expect(contribuenza).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("link", { name: /Presenze/ })).toBeInTheDocument();

    fireEvent.pointerDown(screen.getByRole("link", { name: /Presenze/ }));
    expect(persone).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(screen.getByRole("link", { name: /Presenze/ }));
    expect(persone).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(persone);
    fireEvent.keyDown(document, { key: "Tab" });
    expect(persone).toHaveAttribute("aria-expanded", "true");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(persone).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(persone);
    fireEvent.pointerDown(document.body);
    expect(persone).toHaveAttribute("aria-expanded", "false");
  });

  test("closes an open group when the route changes", () => {
    const { rerender, onLogout } = renderBar("/");
    fireEvent.click(screen.getByRole("button", { name: /Contribuenza/ }));
    rerender(<GaiaTopBar currentUser={buildUser()} pathname="/utenze" onLogout={onLogout} />);
    expect(screen.getByRole("button", { name: /Contribuenza/ })).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("button", { name: /Contribuenza/ })).toHaveTextContent("· Utenze");
  });

  test("marks the wiki link as current on wiki pages", () => {
    renderBar("/wiki/procedure");
    expect(screen.getByRole("link", { name: "Wiki" })).toHaveAttribute("aria-current", "location");
  });

  test("shows Posta as a direct link only to users with the module", () => {
    const { unmount } = renderBar("/posta/caselle", buildUser({ enabled_modules: ["ruolo", "utenze", "posta"] }));
    const posta = screen.getByRole("link", { name: "Posta" });
    expect(posta).toHaveAttribute("href", "/posta");
    expect(posta).toHaveAttribute("aria-current", "location");
    expect(screen.getByRole("button", { name: /Contribuenza/ })).toHaveAttribute("data-active", "false");
    unmount();
    renderBar("/");
    expect(screen.queryByRole("link", { name: "Posta" })).not.toBeInTheDocument();
  });

  test("user menu offers personal area, user management for managers and logout", () => {
    const { onLogout } = renderBar("/me/presenze");
    const trigger = screen.getByRole("button", { name: "Menu utente porcu.test" });

    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("admin")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "La mia attività" })).toHaveAttribute("aria-current", "location");
    expect(screen.getByRole("link", { name: "Utenti GAIA" })).toHaveAttribute("href", "/gaia/users");

    fireEvent.click(screen.getByRole("link", { name: "Utenti GAIA" }));
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("link", { name: "La mia attività" }));
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("button", { name: "Esci" }));
    expect(onLogout).toHaveBeenCalledTimes(1);
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });

  test("user menu hides user management for operators and has no hamburger without a drawer", () => {
    renderBar("/", buildUser({ role: "operator", enabled_modules: ["operazioni"] }));
    expect(screen.queryByRole("button", { name: "Apri navigazione" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Menu utente porcu.test" }));
    expect(screen.getByRole("link", { name: "La mia attività" })).not.toHaveAttribute("aria-current");
    expect(screen.queryByRole("link", { name: "Utenti GAIA" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Menu utente porcu.test" }));
    expect(screen.queryByRole("link", { name: "La mia attività" })).not.toBeInTheDocument();
  });
});
