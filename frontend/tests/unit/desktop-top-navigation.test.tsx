import { fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { ShellTopBar } from "@/components/layout/desktop-top-navigation";
import { AppShellProvider } from "@/components/layout/app-shell-context";
import { Topbar } from "@/components/layout/topbar";
import type { CurrentUser } from "@/types/api";

const mocks = vi.hoisted(() => ({
  pathname: "/nas-control/reviews",
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: ComponentProps<"a">) => (
    <a href={href} {...props}>{children}</a>
  ),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => mocks.pathname,
}));

function buildUser(overrides: Partial<CurrentUser> = {}): CurrentUser {
  return {
    id: 1,
    username: "desktop-admin",
    email: "desktop-admin@example.local",
    role: "admin",
    is_active: true,
    module_accessi: true,
    module_rete: false,
    module_inventario: false,
    module_catasto: true,
    module_utenze: false,
    module_operazioni: true,
    module_riordino: false,
    module_ruolo: false,
    module_presenze: false,
    enabled_modules: ["accessi", "catasto", "operazioni"],
    ...overrides,
  };
}

function renderNavigation(user: CurrentUser, options?: { grantedSectionKeys?: string[]; onLogout?: () => void; openMobileSidebar?: () => void }) {
  return render(
    <AppShellProvider
      currentUser={user}
      grantedSectionKeys={options?.grantedSectionKeys ?? []}
      onLogout={options?.onLogout}
      openMobileSidebar={options?.openMobileSidebar}
    >
      <ShellTopBar search={<input aria-label="Cerca" />} />
    </AppShellProvider>,
  );
}

describe("ShellTopBar", () => {
  beforeEach(() => {
    mocks.pathname = "/nas-control/reviews";
  });

  test("renders the single top bar with grouped modules, search slot and user menu", () => {
    const onLogout = vi.fn();
    const openMobileSidebar = vi.fn();
    renderNavigation(buildUser(), { onLogout, openMobileSidebar });

    expect(screen.getByRole("link", { name: "Home GAIA" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: "NAS Control" })).toHaveAttribute("aria-current", "location");
    expect(screen.getByRole("link", { name: "Catasto" })).toHaveAttribute("href", "/catasto");
    expect(screen.getByRole("link", { name: "Operazioni" })).not.toHaveAttribute("aria-current");
    expect(screen.getByRole("link", { name: "Wiki" })).toHaveAttribute("href", "/wiki");
    expect(screen.getByLabelText("Cerca")).toBeInTheDocument();
    expect(screen.queryByText("Backend connesso")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Review NAS" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Apri navigazione" }));
    expect(openMobileSidebar).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Menu utente desktop-admin" }));
    fireEvent.click(screen.getByRole("button", { name: "Esci" }));
    expect(onLogout).toHaveBeenCalled();
  });

  test("does not present organigramma as a top-level module", () => {
    mocks.pathname = "/organigramma";

    renderNavigation(buildUser({ role: "viewer", enabled_modules: ["organigramma"] }));

    expect(screen.queryByRole("link", { name: "Organigramma" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Organigramma/ })).not.toBeInTheDocument();
  });

  test("returns nothing when no current user is available in the shell context", () => {
    render(
      <AppShellProvider currentUser={null} grantedSectionKeys={[]}>
        <ShellTopBar />
      </AppShellProvider>,
    );

    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });

  test("topbar keeps page path and actions below the bar even before the user is loaded", () => {
    render(
      <AppShellProvider currentUser={null} grantedSectionKeys={[]}>
        <Topbar pageTitle="Avvisi" breadcrumb="Ruolo" actions={<button type="button">Esporta</button>} />
      </AppShellProvider>,
    );

    expect(screen.getByText("Avvisi")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Esporta" })).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Moduli GAIA" })).not.toBeInTheDocument();
  });
});
