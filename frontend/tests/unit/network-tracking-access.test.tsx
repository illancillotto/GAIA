import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { AppShellProvider } from "@/components/layout/app-shell-context";
import { NetworkTrackToggle } from "@/components/network/network-track-toggle";
import { NetworkTrackingModulePage } from "@/components/network/network-tracking-module-page";
import { useNetworkTrackedSubjects } from "@/components/network/use-network-tracked-subjects";
import { canAccessNetworkTracking } from "@/lib/network-tracking-access";
import type { CurrentUser, NetworkTrackedSubject } from "@/types/api";

const mocks = vi.hoisted(() => ({
  listSubjects: vi.fn(),
  createSubject: vi.fn(),
  moduleUser: null as CurrentUser | null,
}));

vi.mock("@/lib/api", () => ({
  listNetworkTrackedSubjects: (...args: unknown[]) => mocks.listSubjects(...args),
  createNetworkTrackedSubject: (...args: unknown[]) => mocks.createSubject(...args),
}));

vi.mock("@/components/network/network-module-page", () => ({
  NetworkModulePage: ({
    children,
    title,
  }: {
    children: (context: { token: string; currentUser: CurrentUser; grantedSectionKeys: string[] }) => ReactNode;
    title: string;
  }) => (
    <main>
      <h1>{title}</h1>
      {children({ token: "token", currentUser: mocks.moduleUser as CurrentUser, grantedSectionKeys: [] })}
    </main>
  ),
}));

function buildUser(role: string): CurrentUser {
  return {
    id: 1,
    username: "rete",
    email: "rete@example.local",
    role,
    is_active: true,
    module_ruolo: false,
    module_presenze: false,
    enabled_modules: ["rete"],
  } as CurrentUser;
}

function makeSubject(overrides: Partial<NetworkTrackedSubject> = {}): NetworkTrackedSubject {
  return {
    id: 1,
    entity_type: "domain",
    normalized_value: "example.org",
    value: "example.org",
    label: null,
    resolved_label: "example.org",
    notes: null,
    is_active: true,
    device_id: null,
    device_label: null,
    created_by_user_id: null,
    created_by_username: "admin",
    created_at: "2026-10-01T08:00:00Z",
    updated_at: "2026-10-01T09:00:00Z",
    activity_summary: null,
    scan_history: [],
    ...overrides,
  };
}

function shellWrapper(role: string | null) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <AppShellProvider currentUser={role ? buildUser(role) : null} grantedSectionKeys={[]}>
        {children}
      </AppShellProvider>
    );
  };
}

beforeEach(() => {
  mocks.listSubjects.mockReset();
  mocks.createSubject.mockReset();
  mocks.listSubjects.mockResolvedValue([]);
  mocks.moduleUser = null;
});

describe("canAccessNetworkTracking", () => {
  test.each([
    ["admin", true],
    ["super_admin", true],
    ["viewer", false],
    ["operator", false],
    ["reviewer", false],
    ["hr_manager", false],
    ["ced", false],
  ])("role %s -> %s", (role, expected) => {
    expect(canAccessNetworkTracking({ role })).toBe(expected);
  });

  test("denies a missing user", () => {
    expect(canAccessNetworkTracking(null)).toBe(false);
  });
});

describe("NetworkTrackToggle", () => {
  test.each(["admin", "super_admin"])("renders the toggle for %s", (role) => {
    const onClick = vi.fn();
    render(<NetworkTrackToggle tracked={false} label="Traccia src" onClick={onClick} />, { wrapper: shellWrapper(role) });

    fireEvent.click(screen.getByRole("button", { name: "Traccia src" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  test("keeps the button props: tracked, compact, busy and disabled", () => {
    const { rerender } = render(<NetworkTrackToggle tracked compact onClick={vi.fn()} />, { wrapper: shellWrapper("admin") });
    const button = screen.getByRole("button", { name: "Tracciato" });
    expect(button).toHaveAttribute("title", "Elemento gia tracciato");
    expect(button.className).toContain("px-2.5 py-1 text-[11px]");
    expect(button).not.toBeDisabled();

    rerender(<NetworkTrackToggle tracked={false} busy onClick={vi.fn()} />);
    expect(screen.getByRole("button", { name: "..." })).toBeDisabled();

    rerender(<NetworkTrackToggle tracked={false} disabled onClick={vi.fn()} />);
    const disabledButton = screen.getByRole("button", { name: "Traccia" });
    expect(disabledButton).toBeDisabled();
    expect(disabledButton).toHaveAttribute("title", "Traccia questo elemento");
    expect(disabledButton.className).toContain("cursor-not-allowed");
  });

  test.each(["viewer", "operator", "hr_manager", null])("renders nothing for role %s", (role) => {
    const { container } = render(<NetworkTrackToggle tracked={false} onClick={vi.fn()} />, { wrapper: shellWrapper(role) });

    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  test("renders nothing outside the app shell", () => {
    const { container } = render(<NetworkTrackToggle tracked={false} onClick={vi.fn()} />);

    expect(container).toBeEmptyDOMElement();
  });
});

describe("NetworkTrackingModulePage", () => {
  test.each(["admin", "super_admin"])("renders the tracking view for %s", (role) => {
    mocks.moduleUser = buildUser(role);
    const renderContent = vi.fn(({ token }: { token: string }) => <p>Contenuto {token}</p>);
    render(
      <NetworkTrackingModulePage title="Tracking" description="Descrizione">
        {renderContent}
      </NetworkTrackingModulePage>,
    );

    expect(screen.getByRole("heading", { name: "Tracking" })).toBeInTheDocument();
    expect(screen.getByText("Contenuto token")).toBeInTheDocument();
    expect(screen.queryByText("Admin richiesto")).not.toBeInTheDocument();
    expect(renderContent).toHaveBeenCalledWith(expect.objectContaining({ token: "token", currentUser: mocks.moduleUser }));
  });

  test("shows the admin notice to other roles without rendering the tracking view", () => {
    mocks.moduleUser = buildUser("viewer");
    const renderContent = vi.fn(() => <p>Contenuto</p>);
    render(
      <NetworkTrackingModulePage title="VPN / Proxy Bypass" description="Descrizione">
        {renderContent}
      </NetworkTrackingModulePage>,
    );

    expect(screen.getByText("Admin richiesto")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Tracking rete riservato agli amministratori" })).toBeInTheDocument();
    expect(
      screen.getByText("Soggetti tracciati, watchlist e segnali VPN / proxy sono visibili solo ad admin e super admin."),
    ).toBeInTheDocument();
    expect(renderContent).not.toHaveBeenCalled();
  });

  test("uses the custom fallback for other roles", () => {
    mocks.moduleUser = buildUser("operator");
    render(
      <NetworkTrackingModulePage title="Tracking" description="Descrizione" fallback={<p>Bloccato</p>}>
        {() => <p>Contenuto</p>}
      </NetworkTrackingModulePage>,
    );

    expect(screen.getByText("Bloccato")).toBeInTheDocument();
    expect(screen.queryByText("Admin richiesto")).not.toBeInTheDocument();
    expect(screen.queryByText("Contenuto")).not.toBeInTheDocument();
  });
});

describe("useNetworkTrackedSubjects", () => {
  test("loads tracked subjects for admins and maps only the active ones", async () => {
    mocks.listSubjects.mockResolvedValue([
      makeSubject({ id: 1, entity_type: "ip", normalized_value: "8.8.8.8" }),
      makeSubject({ id: 2, entity_type: "domain", normalized_value: "old.test", is_active: false }),
    ]);
    const { result } = renderHook(() => useNetworkTrackedSubjects("token", 72), { wrapper: shellWrapper("admin") });

    await waitFor(() => expect(result.current.trackedSubjectMap.size).toBe(1));
    expect(mocks.listSubjects).toHaveBeenCalledWith("token", { windowHours: 72 });
    expect(result.current.trackedSubjectMap.get("ip:8.8.8.8")?.id).toBe(1);
    expect(result.current.trackingError).toBeNull();
    expect(result.current.trackingBusyKey).toBeNull();
  });

  test("does not call the tracking API for non-admin users", async () => {
    const { result } = renderHook(() => useNetworkTrackedSubjects("token", 168), { wrapper: shellWrapper("viewer") });

    await act(async () => {
      await Promise.resolve();
    });
    expect(mocks.listSubjects).not.toHaveBeenCalled();
    expect(result.current.trackedSubjectMap.size).toBe(0);
    expect(result.current.trackingError).toBeNull();
  });

  test("clears the subjects and skips the API while inactive", async () => {
    mocks.listSubjects.mockResolvedValue([makeSubject({ id: 3 })]);
    const { result, rerender } = renderHook(({ active }) => useNetworkTrackedSubjects("token", 168, active), {
      wrapper: shellWrapper("super_admin"),
      initialProps: { active: true },
    });
    await waitFor(() => expect(result.current.trackedSubjectMap.size).toBe(1));

    mocks.listSubjects.mockClear();
    rerender({ active: false });
    await waitFor(() => expect(result.current.trackedSubjectMap.size).toBe(0));
    expect(mocks.listSubjects).not.toHaveBeenCalled();
  });

  test.each([
    [new Error("Lista non disponibile"), "Lista non disponibile"],
    ["boom", "Errore caricamento tracking"],
  ])("reports load failures (%s)", async (failure, message) => {
    mocks.listSubjects.mockRejectedValue(failure);
    const { result } = renderHook(() => useNetworkTrackedSubjects("token", 168), { wrapper: shellWrapper("admin") });

    await waitFor(() => expect(result.current.trackingError).toBe(message));
  });

  test("creates a subject, dedups it by id and clears the busy key", async () => {
    mocks.listSubjects.mockResolvedValue([makeSubject({ id: 5, entity_type: "domain", normalized_value: "a.test" })]);
    const created = makeSubject({ id: 5, entity_type: "domain", normalized_value: "b.test" });
    let resolveCreate!: (value: NetworkTrackedSubject) => void;
    mocks.createSubject.mockReturnValue(new Promise((resolve) => (resolveCreate = resolve)));
    const { result } = renderHook(() => useNetworkTrackedSubjects("token", 168), { wrapper: shellWrapper("admin") });
    await waitFor(() => expect(result.current.trackedSubjectMap.size).toBe(1));

    let pending!: Promise<void>;
    act(() => {
      pending = result.current.handleTrack("domain:b.test", { entity_type: "domain", value: "b.test" });
    });
    expect(result.current.trackingBusyKey).toBe("domain:b.test");
    await act(async () => {
      resolveCreate(created);
      await pending;
    });

    expect(mocks.createSubject).toHaveBeenCalledWith("token", { entity_type: "domain", value: "b.test" });
    expect(result.current.trackingBusyKey).toBeNull();
    expect([...result.current.trackedSubjectMap.keys()]).toEqual(["domain:b.test"]);
  });

  test.each([
    [new Error("Creazione rifiutata"), "Creazione rifiutata"],
    [{}, "Errore durante l'attivazione del tracking"],
  ])("reports create failures (%s)", async (failure, message) => {
    mocks.createSubject.mockRejectedValue(failure);
    const { result } = renderHook(() => useNetworkTrackedSubjects("token", 168), { wrapper: shellWrapper("admin") });
    await waitFor(() => expect(mocks.listSubjects).toHaveBeenCalled());

    await act(async () => {
      await result.current.handleTrack("ip:1.1.1.1", { entity_type: "ip", value: "1.1.1.1" });
    });

    expect(result.current.trackingError).toBe(message);
    expect(result.current.trackingBusyKey).toBeNull();
  });
});
