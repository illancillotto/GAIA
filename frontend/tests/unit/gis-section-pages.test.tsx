import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, test, vi } from "vitest";

import GisPlatformPage from "@/app/gis/page";
import GisAdministrationPage from "@/app/gis/amministrazione/page";
import GisToolsPage from "@/app/gis/strumenti/page";

const { redirectMock, replaceMock, session } = vi.hoisted(() => ({
  redirectMock: vi.fn(),
  replaceMock: vi.fn(),
  session: { currentUser: null as { role: string } | null },
}));

vi.mock("next/navigation", () => ({ redirect: redirectMock, useRouter: () => ({ replace: replaceMock }) }));
vi.mock("@/lib/use-session-bootstrap", () => ({ useSessionBootstrap: () => session }));
vi.mock("@/components/app/protected-page", () => ({
  ProtectedPage: ({ title, requiredModule, requiredRoles, children }: { title: string; requiredModule: string; requiredRoles?: string[]; children: ReactNode }) => (
    <section data-testid={title} data-module={requiredModule} data-roles={requiredRoles?.join(",") ?? ""}>{children}</section>
  ),
}));
vi.mock("@/lib/auth", () => ({ getStoredAccessToken: () => "token" }));
vi.mock("@/app/gis/amministrazione/administration-workspace", () => ({
  GisAdministrationWorkspace: ({ token }: { token: string }) => <div>Admin workspace {token}</div>,
}));
vi.mock("@/app/gis/amministrazione/people-maps", () => ({
  PeopleMaps: ({ token }: { token: string }) => <div>People maps {token}</div>,
}));
vi.mock("@/app/gis/strumenti/tools-workspace", () => ({
  GisToolsWorkspace: ({ token }: { token: string }) => <div>Tools workspace {token}</div>,
}));

describe("GIS section pages", () => {
  test("redirects the GIS module root to the catalog", () => {
    GisPlatformPage();
    expect(redirectMock).toHaveBeenCalledWith("/gis/catalogo");
  });

  test("reserves tools to administrators", () => {
    session.currentUser = { role: "admin" };
    render(<GisToolsPage />);
    expect(replaceMock).not.toHaveBeenCalled();
    expect(screen.getByTestId("Strumenti GIS")).toHaveAttribute("data-roles", "admin,super_admin");
    expect(screen.getByTestId("Strumenti GIS")).toHaveAttribute("data-module", "gis");
    expect(screen.getByText("Tools workspace token").parentElement).toHaveClass("gis-touch-targets");
  });

  test("sends operators from tools to the catalog", () => {
    session.currentUser = { role: "operator" };
    const { container } = render(<GisToolsPage />);
    expect(container).toBeEmptyDOMElement();
    expect(replaceMock).toHaveBeenCalledWith("/gis/catalogo");
  });

  test("leaves the missing session to the protected page", () => {
    replaceMock.mockReset();
    session.currentUser = null;
    render(<GisToolsPage />);
    expect(screen.getByTestId("Strumenti GIS")).toBeInTheDocument();
    expect(replaceMock).not.toHaveBeenCalled();
  });

  test("reserves administration to administrators", () => {
    render(<GisAdministrationPage />);
    expect(screen.getByTestId("Chi vede le mappe")).toHaveAttribute("data-module", "gis");
    expect(screen.getByTestId("Chi vede le mappe")).toHaveAttribute("data-roles", "admin,super_admin");
    expect(screen.getByText("People maps token").parentElement).toHaveClass("gis-touch-targets");
  });

  test("keeps the technical tools closed until requested", () => {
    render(<GisAdministrationPage />);
    expect(screen.queryByText("Admin workspace token")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Strumenti tecnici (solo CED)" }));
    expect(screen.getByText("Admin workspace token")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Nascondi gli strumenti tecnici" }));
    expect(screen.queryByText("Admin workspace token")).not.toBeInTheDocument();
  });
});
