import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { NetworkModulePage } from "@/components/network/network-module-page";

const replaceMock = vi.fn();
const routerMock = { replace: replaceMock };
const mockGetStoredAccessToken = vi.fn();
const mockClearStoredAccessToken = vi.fn();
const mockGetCurrentUser = vi.fn();
const mockGetMyPermissions = vi.fn();
const mockIsAuthError = vi.fn();
const callOrder: string[] = [];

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
    grantedSectionKeys,
  }: {
    children: ReactNode;
    onLogout: () => void;
    grantedSectionKeys: string[];
  }) => (
    <div data-testid="app-shell" data-granted={grantedSectionKeys.join(",")}>
      <button type="button" onClick={onLogout}>
        Esci
      </button>
      {children}
    </div>
  ),
}));

vi.mock("@/components/layout/topbar", () => ({
  Topbar: ({ pageTitle, breadcrumb, actions }: { pageTitle: string; breadcrumb?: string; actions?: ReactNode }) => (
    <div data-testid="topbar">
      <span>{pageTitle}</span>
      <span>{breadcrumb}</span>
      {actions}
    </div>
  ),
}));

vi.mock("@/lib/auth", () => ({
  clearStoredAccessToken: () => mockClearStoredAccessToken(),
  getStoredAccessToken: () => mockGetStoredAccessToken(),
}));

vi.mock("@/lib/api", () => ({
  SESSION_BOOTSTRAP_TIMEOUT_MS: 8_000,
  getCurrentUser: (...args: unknown[]) => {
    callOrder.push("getCurrentUser");
    return mockGetCurrentUser(...args);
  },
  getMyPermissions: (...args: unknown[]) => {
    callOrder.push("getMyPermissions");
    return mockGetMyPermissions(...args);
  },
  isAuthError: (error: unknown) => mockIsAuthError(error),
}));

const childrenSpy = vi.fn((context: { token: string; grantedSectionKeys: string[] }) => (
  <div>contenuto {context.token} {context.grantedSectionKeys.join("|")}</div>
));

function renderPage() {
  return render(
    <NetworkModulePage
      title="Rete"
      description="Descrizione modulo"
      breadcrumb="Rete / Dispositivi"
      actions={<button type="button">Azione</button>}
    >
      {childrenSpy}
    </NetworkModulePage>,
  );
}

function mockSession(enabledModules: string[]) {
  mockGetStoredAccessToken.mockReturnValue("tok");
  mockGetCurrentUser.mockResolvedValue({ enabled_modules: enabledModules, role: "admin" });
  mockGetMyPermissions.mockResolvedValue({ granted_keys: ["a", "b"] });
}

describe("NetworkModulePage characterization (R796)", () => {
  beforeEach(() => {
    callOrder.length = 0;
    replaceMock.mockReset();
    mockGetStoredAccessToken.mockReset();
    mockClearStoredAccessToken.mockReset();
    mockGetCurrentUser.mockReset();
    mockGetMyPermissions.mockReset();
    mockIsAuthError.mockReset();
    mockIsAuthError.mockReturnValue(false);
    childrenSpy.mockClear();
  });

  test("redirects to login without a stored token and shows the access card", async () => {
    mockGetStoredAccessToken.mockReturnValue(null);
    const { container } = renderPage();

    await waitFor(() => expect(replaceMock).toHaveBeenCalledWith("/login"));
    expect(container.querySelector("main.auth-shell > section.auth-card")).not.toBeNull();
    expect(screen.getByText("Accesso richiesto")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Rete" })).toHaveClass("page-heading");
    expect(screen.getByText("Descrizione modulo")).toHaveClass("mt-2", "text-sm", "text-gray-500");
    const status = screen.getByText("Controllo credenziali locali e modulo GAIA Rete.");
    expect(status).toHaveClass("mt-4", "text-sm", "text-gray-500");
    const link = screen.getByRole("link", { name: "Vai al login" });
    expect(link).toHaveAttribute("href", "/login");
    expect(link).toHaveClass("btn-primary", "mt-6");
    expect(screen.queryByTestId("app-shell")).not.toBeInTheDocument();
    expect(mockGetCurrentUser).not.toHaveBeenCalled();
    expect(mockGetMyPermissions).not.toHaveBeenCalled();
    expect(childrenSpy).not.toHaveBeenCalled();
  });

  test("renders the shell with children when the rete module is enabled", async () => {
    mockSession(["rete"]);
    renderPage();

    expect(await screen.findByText("contenuto tok a|b")).toBeInTheDocument();
    expect(callOrder).toEqual(["getCurrentUser", "getMyPermissions"]);
    expect(mockGetCurrentUser).toHaveBeenCalledWith("tok", { timeoutMs: 8_000 });
    expect(mockGetMyPermissions).toHaveBeenCalledWith("tok", { timeoutMs: 8_000 });
    const shell = screen.getByTestId("app-shell");
    expect(shell).toHaveAttribute("data-granted", "a,b");
    expect(screen.getByTestId("topbar")).toHaveTextContent("ReteRete / DispositiviAzione");
    expect(screen.getByRole("heading", { level: 2, name: "Rete" })).toHaveClass("page-heading");
    expect(screen.getAllByText("Descrizione modulo")[0]).toHaveClass("mt-1", "text-sm", "text-gray-500");
    expect(screen.getByText("contenuto tok a|b").parentElement).toHaveClass("page-stack");
    expect(shell.querySelector("section.page-body > div.mb-6 + div.page-stack")).not.toBeNull();
    expect(shell.querySelector("section.page-body")?.children).toHaveLength(2);
    expect(childrenSpy).toHaveBeenCalledWith(
      expect.objectContaining({ token: "tok", grantedSectionKeys: ["a", "b"] }),
    );
    expect(screen.queryByText("Accesso non autorizzato")).not.toBeInTheDocument();
    expect(replaceMock).not.toHaveBeenCalled();
  });

  test("shows the unauthorized panel inside the shell when rete is disabled", async () => {
    mockSession(["utenze"]);
    renderPage();

    const denied = await screen.findByText("Accesso non autorizzato");
    expect(denied).toHaveClass("text-sm", "font-medium", "text-red-700");
    const detail = screen.getByText("Il tuo account non ha il modulo GAIA Rete abilitato.");
    expect(detail).toHaveClass("mt-2", "text-sm", "text-gray-600");
    const shell = screen.getByTestId("app-shell");
    expect(shell).toHaveAttribute("data-granted", "a,b");
    expect(shell.querySelector("section.page-body > div.mb-6 + article.panel-card")).not.toBeNull();
    expect(shell.querySelector("section.page-body")?.children).toHaveLength(2);
    expect(shell.querySelector(".page-stack")).toBeNull();
    expect(screen.getByRole("heading", { level: 2, name: "Rete" })).toHaveClass("page-heading");
    expect(screen.getByTestId("topbar")).toHaveTextContent("ReteRete / DispositiviAzione");
    expect(childrenSpy).not.toHaveBeenCalled();
    expect(replaceMock).not.toHaveBeenCalled();
  });

  test("shows the error message on non-auth failures without redirecting", async () => {
    mockGetStoredAccessToken.mockReturnValue("tok");
    mockGetCurrentUser.mockRejectedValue(new Error("Servizio non raggiungibile"));
    mockGetMyPermissions.mockResolvedValue({ granted_keys: [] });
    renderPage();

    const status = await screen.findByText("Servizio non raggiungibile");
    expect(status).toHaveClass("text-red-600");
    expect(mockClearStoredAccessToken).not.toHaveBeenCalled();
    expect(replaceMock).not.toHaveBeenCalled();
  });

  test("falls back to a generic message for non-Error rejections", async () => {
    mockGetStoredAccessToken.mockReturnValue("tok");
    mockGetCurrentUser.mockResolvedValue({ enabled_modules: ["rete"] });
    mockGetMyPermissions.mockRejectedValue("boom");
    renderPage();

    expect(await screen.findByText("Errore imprevisto")).toHaveClass("text-red-600");
    expect(mockIsAuthError).toHaveBeenCalledWith("boom");
    expect(replaceMock).not.toHaveBeenCalled();
  });

  test("clears the token and redirects on auth errors", async () => {
    const authError = new Error("Sessione scaduta");
    mockGetStoredAccessToken.mockReturnValue("tok");
    mockGetCurrentUser.mockRejectedValue(authError);
    mockGetMyPermissions.mockResolvedValue({ granted_keys: [] });
    mockIsAuthError.mockReturnValue(true);
    renderPage();

    await waitFor(() => expect(replaceMock).toHaveBeenCalledWith("/login"));
    expect(mockClearStoredAccessToken).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Sessione scaduta")).toHaveClass("text-red-600");
  });

  test("logs out from the shell and returns to the access card", async () => {
    mockSession(["rete"]);
    renderPage();

    await screen.findByText("contenuto tok a|b");
    fireEvent.click(screen.getByRole("button", { name: "Esci" }));

    expect(mockClearStoredAccessToken).toHaveBeenCalledTimes(1);
    expect(replaceMock).toHaveBeenCalledWith("/login");
    expect(await screen.findByText("Accesso richiesto")).toBeInTheDocument();
    expect(screen.queryByTestId("app-shell")).not.toBeInTheDocument();
  });

  test("logs out from the unauthorized shell", async () => {
    mockSession([]);
    renderPage();

    await screen.findByText("Accesso non autorizzato");
    fireEvent.click(screen.getByRole("button", { name: "Esci" }));

    expect(mockClearStoredAccessToken).toHaveBeenCalledTimes(1);
    expect(replaceMock).toHaveBeenCalledWith("/login");
    expect(await screen.findByText("Accesso richiesto")).toBeInTheDocument();
  });
});
