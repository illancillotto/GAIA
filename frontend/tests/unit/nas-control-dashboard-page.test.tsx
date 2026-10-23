import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import AccessiPage from "@/app/nas-control/page";

const replaceMock = vi.fn();
const pushMock = vi.fn();
const routerMock = { replace: replaceMock, push: pushMock };
const mockGetStoredAccessToken = vi.fn();
const mockClearStoredAccessToken = vi.fn();
const mockGetCurrentUser = vi.fn();
const mockGetDashboardSummary = vi.fn();
const mockGetMyPermissions = vi.fn();
const mockGetShares = vi.fn();
const mockGetEffectivePermissions = vi.fn();
const mockGetNasUsersForUsersSection = vi.fn();
const mockIsAuthError = vi.fn();

vi.mock("next/link", () => ({
  default: ({ href, children, className }: { href: string; children: ReactNode; className?: string }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => routerMock,
}));

vi.mock("@/components/layout/app-shell", () => ({
  AppShell: ({
    children,
    onLogout,
    reviewBadge,
    userBadge,
    grantedSectionKeys,
  }: {
    children: ReactNode;
    onLogout: () => void;
    reviewBadge: number;
    userBadge: number;
    grantedSectionKeys: string[];
  }) => (
    <div data-testid="app-shell" data-review-badge={reviewBadge} data-user-badge={userBadge} data-keys={grantedSectionKeys.join(",")}>
      <button type="button" onClick={onLogout}>
        Esci
      </button>
      {children}
    </div>
  ),
}));

vi.mock("@/components/layout/topbar", () => ({
  Topbar: ({ pageTitle, actions }: { pageTitle: string; actions?: ReactNode }) => (
    <div>
      <span>{pageTitle}</span>
      {actions}
    </div>
  ),
}));

vi.mock("@/components/layout/module-workspace-hero", () => ({
  ModuleWorkspaceHero: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  ModuleWorkspaceKpiRow: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  ModuleWorkspaceKpiTile: ({ label, value, variant }: { label: string; value: ReactNode; variant?: string }) => (
    <div data-testid={`kpi-${label}`} data-variant={variant ?? "none"}>
      {label}: {value}
    </div>
  ),
  ModuleWorkspaceNoticeCard: ({ title }: { title: string }) => <div>{title}</div>,
}));

vi.mock("@/components/ui/alert-banner", () => ({
  AlertBanner: ({ children, title, action }: { children: ReactNode; title: string; action?: ReactNode }) => (
    <div>
      <span>{title}</span>
      {action}
      {children}
    </div>
  ),
}));

vi.mock("@/components/ui/sync-button", () => ({
  SyncButton: ({ label, onClick }: { label: string; onClick: () => void }) => (
    <button type="button" onClick={onClick}>
      {label}
    </button>
  ),
}));

vi.mock("@/components/ui/icons", () => ({
  AlertTriangleIcon: () => null,
  ChevronRightIcon: () => null,
  FolderIcon: () => null,
  SearchIcon: () => null,
  UserIcon: () => null,
}));

vi.mock("@/lib/auth", () => ({
  clearStoredAccessToken: () => mockClearStoredAccessToken(),
  getStoredAccessToken: () => mockGetStoredAccessToken(),
}));

vi.mock("@/lib/api", () => ({
  SESSION_BOOTSTRAP_TIMEOUT_MS: 8_000,
  getCurrentUser: (...args: unknown[]) => mockGetCurrentUser(...args),
  getDashboardSummary: (...args: unknown[]) => mockGetDashboardSummary(...args),
  getEffectivePermissions: (...args: unknown[]) => mockGetEffectivePermissions(...args),
  getMyPermissions: (...args: unknown[]) => mockGetMyPermissions(...args),
  getNasUsersForUsersSection: (...args: unknown[]) => mockGetNasUsersForUsersSection(...args),
  getShares: (...args: unknown[]) => mockGetShares(...args),
  isAuthError: (error: unknown) => mockIsAuthError(error),
}));

const summary = { nas_users: 7, nas_groups: 2, shares: 4, reviews: 0, snapshots: 1, sync_runs: 3 };

function share(id: number, name: string, path: string, parentId: number | null = null) {
  return { id, name, path, parent_id: parentId };
}

function nasUser(id: number, username: string, fullName: string | null = `Full ${username}`) {
  return { id, username, full_name: fullName };
}

function permission(nasUserId: number, shareId: number, overrides: Record<string, unknown> = {}) {
  return { nas_user_id: nasUserId, share_id: shareId, can_read: true, can_write: false, is_denied: false, ...overrides };
}

function mockSession({
  modules = ["accessi"],
  grantedKeys = ["accessi.users"],
  dashboard = summary,
  shares = [] as unknown[],
  permissions = [] as unknown[],
  users = [] as unknown[],
} = {}) {
  mockGetStoredAccessToken.mockReturnValue("token");
  mockGetCurrentUser.mockResolvedValue({ enabled_modules: modules, role: "admin", full_name: "Admin" });
  mockGetDashboardSummary.mockResolvedValue(dashboard);
  mockGetMyPermissions.mockResolvedValue({ granted_keys: grantedKeys });
  mockGetShares.mockResolvedValue(shares);
  mockGetEffectivePermissions.mockResolvedValue(permissions);
  mockGetNasUsersForUsersSection.mockResolvedValue(users);
}

async function renderLoadedDashboard() {
  render(<AccessiPage />);
  await screen.findByText("Utenti recenti con accesso");
}

async function renderLoadedFallback() {
  render(<AccessiPage />);
  await screen.findByText("NAS Control");
}

describe("NAS Control dashboard page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsAuthError.mockReturnValue(false);
  });

  test("shows the session check card until every request resolves", async () => {
    let resolveUser: (value: unknown) => void = () => undefined;
    mockSession();
    mockGetCurrentUser.mockReturnValue(
      new Promise((resolve) => {
        resolveUser = resolve;
      }),
    );

    render(<AccessiPage />);

    expect(screen.getByText("Reindirizzamento")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Verifica sessione" })).toBeInTheDocument();
    expect(screen.getByText("Controllo credenziali locali e connessione al backend.")).toBeInTheDocument();
    const fallback = screen.getByText("Accedi per caricare i dati reali dal backend.");
    expect(fallback).toHaveClass("mt-4", "text-sm", "text-gray-500");
    expect(screen.getByRole("link", { name: "Vai al login" })).toHaveAttribute("href", "/login");

    resolveUser({ enabled_modules: ["accessi"], role: "admin", full_name: "Admin" });
    await screen.findByText("Utenti recenti con accesso");
    expect(screen.queryByText("Verifica sessione")).not.toBeInTheDocument();
  });

  test("redirects anonymous users without calling the backend", async () => {
    mockGetStoredAccessToken.mockReturnValue(null);

    await renderLoadedFallback();

    expect(replaceMock).toHaveBeenCalledWith("/login");
    expect(mockGetCurrentUser).not.toHaveBeenCalled();
    expect(screen.getByText("Accesso richiesto")).toBeInTheDocument();
    expect(screen.getByText("Effettua il login per consultare utenti, share e permessi effettivi.")).toBeInTheDocument();
    expect(screen.getByText("Accesso richiesto. Effettua il login.")).toHaveClass("mt-4", "text-sm", "text-red-600");
    expect(screen.getByRole("link", { name: "Vai al login" })).toHaveAttribute("href", "/login");
  });

  test("shows the backend error message without redirecting on non-auth failures", async () => {
    mockSession();
    mockGetShares.mockRejectedValue(new Error("Backend offline"));

    await renderLoadedFallback();

    expect(screen.getByText("Backend offline")).toHaveClass("text-red-600");
    expect(replaceMock).not.toHaveBeenCalled();
    expect(mockClearStoredAccessToken).not.toHaveBeenCalled();
  });

  test("uses the generic message for non-Error failures", async () => {
    mockSession();
    mockGetDashboardSummary.mockRejectedValue("boom");

    await renderLoadedFallback();

    expect(screen.getByText("Errore imprevisto")).toBeInTheDocument();
  });

  test("clears the token and redirects on auth failures", async () => {
    mockSession();
    mockGetCurrentUser.mockRejectedValue(new Error("Sessione scaduta"));
    mockIsAuthError.mockReturnValue(true);

    await renderLoadedFallback();

    expect(screen.getByText("Sessione scaduta")).toBeInTheDocument();
    expect(mockClearStoredAccessToken).toHaveBeenCalledTimes(1);
    expect(replaceMock).toHaveBeenCalledWith("/login");
  });

  test("blocks users without the accessi module", async () => {
    mockSession({ modules: ["catasto"] });

    render(<AccessiPage />);

    await screen.findByText("Accesso non autorizzato");
    expect(screen.getByText("Il tuo account non ha il modulo NAS Control abilitato.")).toBeInTheDocument();
    expect(screen.queryByText("Utenti recenti con accesso")).not.toBeInTheDocument();
  });

  test("hides the users section without the accessi.users grant", async () => {
    mockSession({ grantedKeys: [] });

    await renderLoadedDashboard();

    expect(mockGetNasUsersForUsersSection).not.toHaveBeenCalled();
    expect(screen.getByText("Accesso riservato")).toBeInTheDocument();
    expect(screen.getByText("La sezione utenti e visibile solo per admin, super admin o utenti abilitati.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Tutti gli utenti" })).not.toBeInTheDocument();
    expect(screen.getByText("Nessuna cartella disponibile")).toBeInTheDocument();
    expect(screen.queryByText(/review in attesa/)).not.toBeInTheDocument();
    expect(screen.getByTestId("kpi-Deny")).toHaveAttribute("data-variant", "default");
  });

  test("renders recent users, shares, root branches and KPI data", async () => {
    const shares = [
      share(1, "Zeta", "/zeta"),
      share(2, "Alfa", "/alfa"),
      share(3, "Alfa sub", "/alfa/sub", 2),
      share(4, "Beta", "/beta"),
      share(5, "Alfabeto", "/alfabeto"),
      share(6, "Gamma", "/gamma"),
      share(7, "Delta", "/delta"),
      share(8, "Epsilon", "/epsilon"),
    ];
    const users = Array.from({ length: 10 }, (_, index) => nasUser(index + 1, `user${String(index + 1).padStart(2, "0")}`));
    users[9] = nasUser(10, "user10", null);
    const permissions = [
      ...users.map((user) => permission(user.id, 4)),
      permission(1, 2),
      permission(2, 3, { can_read: false, can_write: true }),
      permission(3, 3, { can_read: false, can_write: false, is_denied: true }),
      permission(4, 5),
      permission(99, 2),
      permission(1, 404),
    ];
    mockSession({ dashboard: { ...summary, reviews: 3 }, shares, permissions, users });

    await renderLoadedDashboard();

    expect(screen.getByText("3 review in attesa")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Vai alle review" })).toHaveAttribute("href", "/nas-control/reviews");
    expect(screen.getByTestId("kpi-Utenti NAS")).toHaveTextContent("Utenti NAS: 7");
    expect(screen.getByTestId("kpi-Cartelle")).toHaveTextContent("Cartelle: 4");
    expect(screen.getByTestId("kpi-Permessi")).toHaveTextContent(`Permessi: ${permissions.length}`);
    expect(screen.getByTestId("kpi-Deny")).toHaveTextContent("Deny: 1");
    expect(screen.getByTestId("kpi-Deny")).toHaveAttribute("data-variant", "amber");
    expect(screen.getByTestId("app-shell")).toHaveAttribute("data-review-badge", "3");
    expect(screen.getByTestId("app-shell")).toHaveAttribute("data-user-badge", "7");
    expect(screen.getByTestId("app-shell")).toHaveAttribute("data-keys", "accessi.users");
    expect(mockGetNasUsersForUsersSection).toHaveBeenCalledWith("token");

    expect(screen.getByRole("link", { name: "Tutti gli utenti" })).toHaveAttribute("href", "/nas-control/users");
    const userLinks = screen.getAllByRole("link").filter((link) => /^\/nas-control\/users\/\d+$/.test(link.getAttribute("href") ?? ""));
    expect(userLinks.map((link) => link.getAttribute("href"))).toEqual([10, 9, 8, 7, 6].map((id) => `/nas-control/users/${id}`));
    expect(userLinks[0]).toHaveTextContent("user10Nome non disponibile");
    expect(userLinks[1]).toHaveTextContent("user09Full user09");

    const shareLinks = screen.getAllByRole("link").filter((link) => /^\/nas-control\/shares\/\d+$/.test(link.getAttribute("href") ?? ""));
    expect(shareLinks.slice(0, 5).map((link) => link.textContent)).toEqual([
      "Alfa/alfa",
      "Alfa sub/alfa/sub",
      "Alfabeto/alfabeto",
      "Beta/beta",
      "Delta/delta",
    ]);
    expect(shareLinks.slice(5).map((link) => link.getAttribute("href"))).toEqual(
      [2, 5, 4, 7, 8, 6].map((id) => `/nas-control/shares/${id}`),
    );
    expect(screen.queryByText("Zeta")).not.toBeInTheDocument();

    const branchCards = shareLinks.slice(5).map((link) => link.closest(".rounded-xl") as HTMLElement);
    expect(branchCards[0]).toHaveTextContent("user01user02");
    expect(branchCards[0]).not.toHaveTextContent("user03");
    expect(branchCards[1]).toHaveTextContent("user04");
    expect(branchCards[1]).not.toHaveTextContent("user01");
    expect(branchCards[2]).toHaveTextContent("user01user02user03user04user05user06user07user08+2 altri");
    expect(branchCards[2]).not.toHaveTextContent("user09");
    expect(branchCards[3]).toHaveTextContent("Nessun accesso rilevato");
    expect(branchCards[0]).not.toHaveTextContent("altri");
    expect(screen.getByRole("link", { name: "Apri vista completa" })).toHaveAttribute("href", "/nas-control/effective-permissions");
  });

  test("wires the sync action and logout handler", async () => {
    mockSession();

    await renderLoadedDashboard();

    fireEvent.click(screen.getByRole("button", { name: "Apri Sync" }));
    expect(pushMock).toHaveBeenCalledWith("/nas-control/sync");

    fireEvent.click(screen.getByRole("button", { name: "Esci" }));
    await waitFor(() => expect(replaceMock).toHaveBeenCalledWith("/login"));
    expect(screen.getByText("NAS Control")).toBeInTheDocument();
    expect(screen.getByText("Accedi per caricare i dati reali dal backend.")).toHaveClass("text-gray-500");
  });
});
