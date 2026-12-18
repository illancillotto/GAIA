import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { AnagraficaModulePage } from "@/components/utenze/anagrafica-module-page";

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
    <AnagraficaModulePage
      title="Anagrafica"
      description="Descrizione modulo"
      breadcrumb="Utenze / Anagrafica"
      actions={<button type="button">Azione</button>}
    >
      {childrenSpy}
    </AnagraficaModulePage>,
  );
}

function setEmbedded(embedded: boolean) {
  window.history.replaceState({}, "", embedded ? "/anagrafica?embedded=1" : "/anagrafica?embedded=0");
}

function mockSession(enabledModules: string[]) {
  mockGetStoredAccessToken.mockReturnValue("tok");
  mockGetCurrentUser.mockResolvedValue({ enabled_modules: enabledModules, role: "admin" });
  mockGetMyPermissions.mockResolvedValue({ granted_keys: ["a", "b"] });
}

describe("AnagraficaModulePage characterization (R476)", () => {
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
    setEmbedded(false);
  });

  afterEach(() => {
    window.history.replaceState({}, "", "/");
  });

  test("redirects to login without a stored token and shows the access card", async () => {
    mockGetStoredAccessToken.mockReturnValue(null);
    renderPage();

    await waitFor(() => expect(replaceMock).toHaveBeenCalledWith("/login"));
    expect(screen.getByText("Accesso richiesto")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Anagrafica" })).toBeInTheDocument();
    expect(screen.getByText("Descrizione modulo")).toBeInTheDocument();
    const status = screen.getByText("Controllo credenziali locali e modulo GAIA Utenze.");
    expect(status).toHaveClass("text-gray-500");
    expect(screen.getByRole("link", { name: "Vai al login" })).toHaveAttribute("href", "/login");
    expect(mockGetCurrentUser).not.toHaveBeenCalled();
    expect(mockGetMyPermissions).not.toHaveBeenCalled();
  });

  test("renders the full shell with children when the module is enabled", async () => {
    mockSession(["utenze"]);
    renderPage();

    expect(await screen.findByText("contenuto tok a|b")).toBeInTheDocument();
    expect(callOrder).toEqual(["getCurrentUser", "getMyPermissions"]);
    expect(mockGetCurrentUser).toHaveBeenCalledWith("tok", { timeoutMs: 8_000 });
    expect(mockGetMyPermissions).toHaveBeenCalledWith("tok", { timeoutMs: 8_000 });
    const shell = screen.getByTestId("app-shell");
    expect(shell).toHaveAttribute("data-granted", "a,b");
    expect(screen.getByTestId("topbar")).toHaveTextContent(/^Anagrafica$/);
    expect(screen.getByRole("heading", { level: 1, name: "Anagrafica" })).toHaveClass("page-heading");
    expect(screen.getByRole("button", { name: "Azione" }).closest("header")).not.toBeNull();
    expect(screen.getByText("contenuto tok a|b").parentElement).toHaveClass("page-stack");
    expect(shell.querySelector("section.page-body > header.mb-6 + div.page-stack")).not.toBeNull();
    expect(screen.queryByText("Accesso non autorizzato")).not.toBeInTheDocument();
    expect(replaceMock).not.toHaveBeenCalled();
  });

  test("renders the embedded layout without the app shell", async () => {
    setEmbedded(true);
    mockSession(["utenze"]);
    const { container } = renderPage();

    expect(await screen.findByText("contenuto tok a|b")).toBeInTheDocument();
    expect(screen.queryByTestId("app-shell")).not.toBeInTheDocument();
    expect(screen.queryByTestId("topbar")).not.toBeInTheDocument();
    const main = container.querySelector("main.min-h-full.bg-white.p-4 > div.page-stack");
    expect(main).not.toBeNull();
    expect(screen.queryByRole("heading", { name: "Anagrafica" })).not.toBeInTheDocument();
  });

  test("shows the unauthorized panel inside the shell when utenze is disabled", async () => {
    mockSession(["rete"]);
    renderPage();

    expect(await screen.findByText("Accesso non autorizzato")).toBeInTheDocument();
    expect(screen.getByText("Il tuo account non ha il modulo GAIA Utenze abilitato.")).toBeInTheDocument();
    const shell = screen.getByTestId("app-shell");
    expect(shell.querySelector("section.page-body > header.mb-6 + article.panel-card")).not.toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "Anagrafica" })).toBeInTheDocument();
    expect(screen.getByTestId("topbar")).toHaveTextContent("Anagrafica");
    expect(childrenSpy).not.toHaveBeenCalled();
  });

  test("shows the embedded unauthorized panel when utenze is disabled", async () => {
    setEmbedded(true);
    mockSession([]);
    const { container } = renderPage();

    expect(await screen.findByText("Accesso non autorizzato")).toHaveClass("text-red-700");
    expect(
      container.querySelector("section.min-h-full.bg-white.p-6 > article.rounded-xl.border-red-100.bg-red-50.p-5"),
    ).not.toBeNull();
    expect(screen.queryByTestId("app-shell")).not.toBeInTheDocument();
    expect(childrenSpy).not.toHaveBeenCalled();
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
    mockGetCurrentUser.mockResolvedValue({ enabled_modules: ["utenze"] });
    mockGetMyPermissions.mockRejectedValue("boom");
    renderPage();

    expect(await screen.findByText("Errore imprevisto")).toBeInTheDocument();
    expect(mockIsAuthError).toHaveBeenCalledWith("boom");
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
    mockSession(["utenze"]);
    renderPage();

    await screen.findByText("contenuto tok a|b");
    fireEvent.click(screen.getByRole("button", { name: "Esci" }));

    expect(mockClearStoredAccessToken).toHaveBeenCalledTimes(1);
    expect(replaceMock).toHaveBeenCalledWith("/login");
    expect(await screen.findByText("Accesso richiesto")).toBeInTheDocument();
  });

  test("logs out from the unauthorized shell", async () => {
    mockSession(["rete"]);
    renderPage();

    await screen.findByText("Accesso non autorizzato");
    fireEvent.click(screen.getByRole("button", { name: "Esci" }));

    expect(mockClearStoredAccessToken).toHaveBeenCalledTimes(1);
    expect(replaceMock).toHaveBeenCalledWith("/login");
  });
});
