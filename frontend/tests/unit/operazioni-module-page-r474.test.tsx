import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { OperazioniModulePage } from "@/components/operazioni/operazioni-module-page";

const replaceMock = vi.fn();
const routerMock = { replace: replaceMock };
const mockGetStoredAccessToken = vi.fn();
const mockClearStoredAccessToken = vi.fn();
const mockGetCurrentUser = vi.fn();
const mockGetMyPermissions = vi.fn();
const mockIsAuthError = vi.fn();
const appShellSpy = vi.fn();
const topbarSpy = vi.fn();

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
    currentUser,
    onLogout,
    grantedSectionKeys,
  }: {
    children: ReactNode;
    currentUser: unknown;
    onLogout: () => void;
    grantedSectionKeys: string[];
  }) => {
    appShellSpy({ currentUser, grantedSectionKeys });
    return (
      <div data-testid="app-shell">
        <button type="button" onClick={onLogout}>
          Esci
        </button>
        {children}
      </div>
    );
  },
}));

vi.mock("@/components/layout/topbar", () => ({
  Topbar: ({ pageTitle, breadcrumb, actions }: { pageTitle: string; breadcrumb?: string; actions?: ReactNode }) => {
    topbarSpy({ pageTitle, breadcrumb });
    return (
      <div data-testid="topbar">
        {pageTitle}
        {actions}
      </div>
    );
  },
}));

vi.mock("@/lib/auth", () => ({
  clearStoredAccessToken: () => mockClearStoredAccessToken(),
  getStoredAccessToken: () => mockGetStoredAccessToken(),
}));

vi.mock("@/lib/api", () => ({
  SESSION_BOOTSTRAP_TIMEOUT_MS: 8_000,
  getCurrentUser: (...args: unknown[]) => mockGetCurrentUser(...args),
  getMyPermissions: (...args: unknown[]) => mockGetMyPermissions(...args),
  isAuthError: (error: unknown) => mockIsAuthError(error),
}));

const UNAUTHORIZED_TEXT = "Il tuo account non ha il modulo GAIA Operazioni abilitato.";

function renderPage(childrenSpy = vi.fn(() => <div>contenuto operazioni</div>)) {
  const view = render(
    <OperazioniModulePage
      title="Operazioni"
      description="Descrizione modulo"
      breadcrumb="GAIA / Operazioni"
      actions={<button type="button">Azione</button>}
    >
      {childrenSpy}
    </OperazioniModulePage>,
  );
  return { ...view, childrenSpy };
}

function mockSession(enabledModules: string[]) {
  const user = { id: 7, enabled_modules: enabledModules, role: "admin" };
  mockGetStoredAccessToken.mockReturnValue("tok-1");
  mockGetCurrentUser.mockResolvedValue(user);
  mockGetMyPermissions.mockResolvedValue({ granted_keys: ["operazioni.dashboard"] });
  return user;
}

describe("OperazioniModulePage", () => {
  beforeEach(() => {
    replaceMock.mockReset();
    mockGetStoredAccessToken.mockReset();
    mockClearStoredAccessToken.mockReset();
    mockGetCurrentUser.mockReset();
    mockGetMyPermissions.mockReset();
    mockIsAuthError.mockReset();
    mockIsAuthError.mockReturnValue(false);
    appShellSpy.mockReset();
    topbarSpy.mockReset();
    window.history.replaceState({}, "", "/operazioni");
  });

  afterEach(() => {
    window.history.replaceState({}, "", "/");
  });

  test("shows the access card and redirects to login without a stored token", async () => {
    mockGetStoredAccessToken.mockReturnValue(null);
    const { container, childrenSpy } = renderPage();

    await waitFor(() => expect(replaceMock).toHaveBeenCalledWith("/login"));

    expect(mockGetCurrentUser).not.toHaveBeenCalled();
    expect(mockGetMyPermissions).not.toHaveBeenCalled();
    expect(childrenSpy).not.toHaveBeenCalled();
    const main = container.querySelector("main.auth-shell");
    expect(main).not.toBeNull();
    expect(main?.querySelector("section.auth-card")).not.toBeNull();
    expect(screen.getByText("Accesso richiesto")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Operazioni" })).toHaveClass("page-heading");
    expect(screen.getByText("Descrizione modulo")).toHaveClass("mt-2", "text-sm", "text-gray-500");
    expect(screen.getByText("Controllo credenziali locali e modulo GAIA Operazioni.")).toHaveClass(
      "mt-4",
      "text-sm",
      "text-gray-500",
    );
    expect(screen.getByRole("link", { name: "Vai al login" })).toHaveAttribute("href", "/login");
    expect(screen.getByRole("link", { name: "Vai al login" })).toHaveClass("btn-primary", "mt-6");
  });

  test("loads user and permissions in parallel and renders the full shell", async () => {
    const user = mockSession(["operazioni"]);
    const { container, childrenSpy } = renderPage();

    expect(screen.getByText("Controllo credenziali locali e modulo GAIA Operazioni.")).toBeInTheDocument();

    await screen.findByText("contenuto operazioni");

    expect(mockGetCurrentUser).toHaveBeenCalledWith("tok-1", { timeoutMs: 8_000 });
    expect(mockGetMyPermissions).toHaveBeenCalledWith("tok-1", { timeoutMs: 8_000 });
    expect(mockGetCurrentUser.mock.invocationCallOrder[0]).toBeLessThan(
      mockGetMyPermissions.mock.invocationCallOrder[0],
    );
    expect(childrenSpy).toHaveBeenLastCalledWith({
      token: "tok-1",
      currentUser: user,
      grantedSectionKeys: ["operazioni.dashboard"],
    });
    expect(appShellSpy).toHaveBeenLastCalledWith({ currentUser: user, grantedSectionKeys: ["operazioni.dashboard"] });
    expect(topbarSpy).toHaveBeenLastCalledWith({ pageTitle: "Operazioni", breadcrumb: "GAIA / Operazioni" });
    expect(screen.getByRole("button", { name: "Azione" })).toBeInTheDocument();
    const body = container.querySelector("section.page-body");
    expect(body?.children).toHaveLength(2);
    expect(body?.children[0]).toHaveClass("mb-6");
    expect(screen.getByRole("heading", { level: 2, name: "Operazioni" })).toHaveClass("page-heading");
    expect(screen.getByText("Descrizione modulo")).toHaveClass("mt-1", "text-sm", "text-gray-500");
    expect(body?.children[1]).toHaveClass("page-stack");
    expect(screen.getByText("contenuto operazioni").parentElement).toBe(body?.children[1]);
    expect(screen.queryByText("Accesso non autorizzato")).not.toBeInTheDocument();
    expect(replaceMock).not.toHaveBeenCalled();
  });

  test("renders children in the embedded layout without the app shell", async () => {
    window.history.replaceState({}, "", "/operazioni?embedded=1");
    mockSession(["operazioni"]);
    const { container } = renderPage();

    await screen.findByText("contenuto operazioni");

    expect(screen.queryByTestId("app-shell")).not.toBeInTheDocument();
    expect(screen.queryByTestId("topbar")).not.toBeInTheDocument();
    const main = container.querySelector("main");
    expect(main).toHaveClass("min-h-full", "bg-white", "p-4");
    expect(main?.children).toHaveLength(1);
    expect(main?.children[0]).toHaveClass("page-stack");
    expect(screen.getByText("contenuto operazioni").parentElement).toBe(main?.children[0]);
  });

  test("treats embedded values other than 1 as the standard layout", async () => {
    window.history.replaceState({}, "", "/operazioni?embedded=true");
    mockSession(["operazioni"]);
    renderPage();

    await screen.findByText("contenuto operazioni");
    expect(screen.getByTestId("app-shell")).toBeInTheDocument();
  });

  test("denies access inside the shell when the module is not enabled", async () => {
    const user = mockSession(["catasto"]);
    const { container, childrenSpy } = renderPage();

    await screen.findByText("Accesso non autorizzato");

    expect(childrenSpy).not.toHaveBeenCalled();
    expect(appShellSpy).toHaveBeenLastCalledWith({ currentUser: user, grantedSectionKeys: ["operazioni.dashboard"] });
    expect(topbarSpy).toHaveBeenLastCalledWith({ pageTitle: "Operazioni", breadcrumb: "GAIA / Operazioni" });
    const body = container.querySelector("section.page-body");
    expect(body?.children).toHaveLength(2);
    expect(body?.children[0]).toHaveClass("mb-6");
    expect(screen.getByRole("heading", { level: 2, name: "Operazioni" })).toBeInTheDocument();
    const article = body?.children[1];
    expect(article?.tagName).toBe("ARTICLE");
    expect(article).toHaveClass("panel-card");
    expect(screen.getByText("Accesso non autorizzato")).toHaveClass("text-sm", "font-medium", "text-red-700");
    expect(screen.getByText(UNAUTHORIZED_TEXT)).toHaveClass("mt-2", "text-sm", "text-gray-600");
    expect(screen.getByText(UNAUTHORIZED_TEXT).textContent).toBe(UNAUTHORIZED_TEXT);
    expect(screen.getByText(UNAUTHORIZED_TEXT).parentElement).toBe(article);
  });

  test("denies access in the embedded layout when the module is not enabled", async () => {
    window.history.replaceState({}, "", "/operazioni?embedded=1");
    mockSession([]);
    const { container, childrenSpy } = renderPage();

    await screen.findByText("Accesso non autorizzato");

    expect(childrenSpy).not.toHaveBeenCalled();
    expect(screen.queryByTestId("app-shell")).not.toBeInTheDocument();
    expect(container.querySelector("main")).toBeNull();
    const section = container.firstElementChild;
    expect(section?.tagName).toBe("SECTION");
    expect(section).toHaveClass("min-h-full", "bg-white", "p-6");
    const article = section?.children[0];
    expect(article?.tagName).toBe("ARTICLE");
    expect(article).toHaveClass("rounded-xl", "border", "border-red-100", "bg-red-50", "p-5");
    expect(screen.getByText(UNAUTHORIZED_TEXT).textContent).toBe(UNAUTHORIZED_TEXT);
    expect(screen.getByText(UNAUTHORIZED_TEXT).parentElement).toBe(article);
  });

  test("shows the load error message without redirecting on non-auth errors", async () => {
    mockGetStoredAccessToken.mockReturnValue("tok-1");
    mockGetCurrentUser.mockRejectedValue(new Error("Backend non raggiungibile"));
    mockGetMyPermissions.mockResolvedValue({ granted_keys: [] });
    renderPage();

    const message = await screen.findByText("Backend non raggiungibile");

    expect(message).toHaveClass("mt-4", "text-sm", "text-red-600");
    expect(mockIsAuthError).toHaveBeenCalled();
    expect(mockClearStoredAccessToken).not.toHaveBeenCalled();
    expect(replaceMock).not.toHaveBeenCalled();
  });

  test("falls back to a generic message for non-Error rejections", async () => {
    mockGetStoredAccessToken.mockReturnValue("tok-1");
    mockGetCurrentUser.mockResolvedValue({ enabled_modules: ["operazioni"] });
    mockGetMyPermissions.mockRejectedValue("boom");
    renderPage();

    expect(await screen.findByText("Errore imprevisto")).toHaveClass("text-red-600");
  });

  test("clears the session and redirects on auth errors", async () => {
    mockGetStoredAccessToken.mockReturnValue("tok-1");
    mockGetCurrentUser.mockRejectedValue(new Error("Sessione scaduta"));
    mockGetMyPermissions.mockResolvedValue({ granted_keys: [] });
    mockIsAuthError.mockReturnValue(true);
    renderPage();

    await waitFor(() => expect(replaceMock).toHaveBeenCalledWith("/login"));
    expect(mockClearStoredAccessToken).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("Sessione scaduta")).toHaveClass("text-red-600");
  });

  test.each([
    ["enabled", ["operazioni"], "contenuto operazioni"],
    ["disabled", ["catasto"], "Accesso non autorizzato"],
  ])("logs out from the shell when the module is %s", async (_label, modules, marker) => {
    mockSession(modules);
    const { childrenSpy } = renderPage();

    await screen.findByText(marker);
    const callsBeforeLogout = childrenSpy.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Esci" }));

    expect(mockClearStoredAccessToken).toHaveBeenCalledTimes(1);
    expect(replaceMock).toHaveBeenCalledWith("/login");
    expect(await screen.findByText("Accesso richiesto")).toBeInTheDocument();
    expect(screen.queryByTestId("app-shell")).not.toBeInTheDocument();
    expect(childrenSpy.mock.calls.length).toBe(callsBeforeLogout);
  });
});
