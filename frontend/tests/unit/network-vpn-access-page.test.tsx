import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import NetworkVpnAccessPage from "@/app/network/vpn-access/page";

const mocks = vi.hoisted(() => ({
  listDevices: vi.fn(),
  listSessions: vi.fn(),
  updateStatus: vi.fn(),
  role: "admin",
}));

vi.mock("@/components/network/network-module-page", () => ({
  NetworkModulePage: ({ children, title }: { children: (context: { token: string; currentUser: unknown }) => ReactNode; title: string }) => (
    <main>
      <h1>{title}</h1>
      {children({
        token: "token",
        currentUser: {
          id: 1,
          username: "admin",
          email: "admin@example.local",
          role: mocks.role,
          is_active: true,
          enabled_modules: ["rete"],
        },
      })}
    </main>
  ),
}));

vi.mock("@/lib/api", () => ({
  listNetworkVpnAccessDevices: (...args: unknown[]) => mocks.listDevices(...args),
  listNetworkVpnAccessSessions: (...args: unknown[]) => mocks.listSessions(...args),
  updateNetworkVpnAccessDeviceStatus: (...args: unknown[]) => mocks.updateStatus(...args),
}));

function device(overrides: Record<string, unknown> = {}) {
  return {
    id: 7,
    user_id: 3,
    device_fingerprint: "fingerprint-abcdef",
    client_device_id: "browser-123456",
    display_name: "Windows · it-IT",
    status: "active",
    user_agent_hash: "hash",
    user_agent_sample: "Mozilla/5.0",
    first_client_ip: "10.250.10.20",
    last_client_ip: "10.250.10.21",
    first_seen_at: "2026-08-10T08:00:00Z",
    last_seen_at: "2026-08-10T09:00:00Z",
    created_at: "2026-08-10T08:00:00Z",
    updated_at: "2026-08-10T09:00:00Z",
    ...overrides,
  };
}

function session(overrides: Record<string, unknown> = {}) {
  return {
    id: 9,
    user_id: 3,
    device_id: 7,
    source: "gaia_login",
    event_type: "login_blocked",
    username: "admin",
    client_ip: "10.250.10.22",
    vpn_ip: null,
    public_ip: null,
    device_fingerprint: "fingerprint-new",
    user_agent_hash: "hash",
    user_agent_sample: "Mozilla/5.0",
    blocked_reason: "max_active_devices:4",
    observed_at: "2026-08-10T10:00:00Z",
    created_at: "2026-08-10T10:00:00Z",
    ...overrides,
  };
}

function page<T>(items: T[], total = items.length) {
  return { items, total, skip: 0, limit: 100 };
}

async function waitForIdle() {
  await waitFor(() => {
    expect(screen.getByRole("button", { name: "Aggiorna" })).toBeEnabled();
  });
}

function deviceRow(title: string): HTMLElement {
  return screen.getByRole("heading", { level: 4, name: title }).closest("div.grid") as HTMLElement;
}

function metricCard(label: string): HTMLElement {
  return screen.getByText(label, { selector: "p" }).closest("article") as HTMLElement;
}

describe("NetworkVpnAccessPage", () => {
  beforeEach(() => {
    mocks.role = "admin";
    mocks.listDevices.mockReset();
    mocks.listSessions.mockReset();
    mocks.updateStatus.mockReset();
    mocks.listDevices.mockResolvedValue(page([device()]));
    mocks.listSessions.mockResolvedValue(page([session()]));
    mocks.updateStatus.mockResolvedValue({ id: 7, status: "revoked" });
  });

  test("renders VPN devices, blocked sessions and can revoke a device", async () => {
    render(<NetworkVpnAccessPage />);

    expect(await screen.findByText("Windows · it-IT")).toBeInTheDocument();
    expect(screen.getByText("Login bloccato")).toBeInTheDocument();
    expect(screen.getByText("Motivo blocco: max_active_devices:4")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Revoca" }));

    await waitFor(() => {
      expect(mocks.updateStatus).toHaveBeenCalledWith("token", 7, "revoked");
    });
    expect(await screen.findByText("Dispositivo #7 aggiornato a revocato.")).toBeInTheDocument();
    await waitForIdle();
    expect(mocks.listDevices).toHaveBeenCalledTimes(2);
  });

  test("gates non-admin users without loading data", async () => {
    mocks.role = "viewer";
    render(<NetworkVpnAccessPage />);

    expect(screen.getByText("Admin richiesto")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Accesso VPN riservato agli amministratori" })).toBeInTheDocument();
    expect(screen.getByText("La gestione dei dispositivi VPN puo bloccare o revocare accessi applicativi GAIA.")).toBeInTheDocument();
    await Promise.resolve();
    expect(mocks.listDevices).not.toHaveBeenCalled();
    expect(mocks.listSessions).not.toHaveBeenCalled();
  });

  test("allows super admins and loads with default filters", async () => {
    mocks.role = "super_admin";
    render(<NetworkVpnAccessPage />);

    await waitForIdle();
    expect(mocks.listDevices).toHaveBeenCalledWith("token", { userId: undefined, status: "", limit: 100 });
    expect(mocks.listSessions).toHaveBeenCalledWith("token", { userId: undefined, eventType: "", limit: 100 });
  });

  test("renders device and session details with fallbacks and status variants", async () => {
    mocks.listDevices.mockResolvedValue(
      page(
        [
          device({ id: 1, display_name: "Attivo PC", client_device_id: "short", device_fingerprint: null }),
          device({ id: 2, display_name: null, status: "blocked", last_client_ip: null, user_agent_sample: null, first_seen_at: null, last_seen_at: null }),
          device({ id: 3, display_name: "Revocato PC", status: "revoked" }),
          device({ id: 4, display_name: "Pending PC", status: "pending" }),
        ],
        12,
      ),
    );
    mocks.listSessions.mockResolvedValue(
      page(
        [
          session({ id: 1, event_type: "login_allowed", blocked_reason: null }),
          session({ id: 2, username: null, user_id: null, client_ip: null, device_id: null, observed_at: null }),
          session({ id: 3, event_type: "logout", username: null, user_id: 5, blocked_reason: null }),
        ],
        30,
      ),
    );
    render(<NetworkVpnAccessPage />);
    await waitForIdle();

    const first = deviceRow("Attivo PC");
    expect(within(first).getByText("Attivo")).toHaveClass("bg-green-50");
    expect(within(first).getByText("short")).toBeInTheDocument();
    expect(within(first).getByText("n/d")).toBeInTheDocument();
    expect(within(first).getByText("Mozilla/5.0")).toBeInTheDocument();
    expect(within(first).getByRole("button", { name: "Attiva" })).toBeDisabled();
    expect(within(first).getByRole("button", { name: "Blocca" })).toBeEnabled();
    expect(within(first).getByRole("button", { name: "Revoca" })).toBeEnabled();

    const second = deviceRow("Dispositivo #2");
    expect(within(second).getByText("Bloccato")).toHaveClass("bg-amber-50");
    expect(within(second).getAllByText("n/d")).toHaveLength(3);
    expect(within(second).getByText("browser-1234…")).toBeInTheDocument();
    expect(within(second).getByText("fingerprint-…")).toBeInTheDocument();
    expect(within(second).queryByText("Mozilla/5.0")).not.toBeInTheDocument();
    expect(within(second).getByRole("button", { name: "Blocca" })).toBeDisabled();
    expect(within(second).getByRole("button", { name: "Attiva" })).toBeEnabled();

    const third = deviceRow("Revocato PC");
    expect(within(third).getByText("Revocato")).toHaveClass("bg-red-50");
    expect(within(third).getByRole("button", { name: "Revoca" })).toBeDisabled();
    expect(within(third).getByRole("button", { name: "Revoca" })).toHaveClass("bg-red-600");
    expect(within(third).getByRole("button", { name: "Blocca" })).toHaveClass("btn-secondary");

    const fourth = deviceRow("Pending PC");
    expect(within(fourth).getByText("pending")).toHaveClass("bg-gray-100");
    expect(within(fourth).getAllByRole("button").map((button) => button.textContent)).toEqual(["Attiva", "Blocca", "Revoca"]);
    expect(within(fourth).getAllByRole("button").map((button) => (button as HTMLButtonElement).disabled)).toEqual([false, false, false]);

    expect(screen.getByText("4 visibili")).toBeInTheDocument();
    expect(within(metricCard("Dispositivi caricati")).getByText("12")).toBeInTheDocument();
    expect(within(metricCard("Attivi")).getByText("1")).toBeInTheDocument();
    expect(metricCard("Attivi")).toHaveClass("bg-emerald-50");
    expect(within(metricCard("Bloccati / revocati")).getByText("2")).toBeInTheDocument();
    expect(metricCard("Bloccati / revocati")).toHaveClass("bg-amber-50");
    expect(within(metricCard("Login bloccati")).getByText("1")).toBeInTheDocument();
    expect(metricCard("Login bloccati")).toHaveClass("bg-red-50");
    expect(screen.getByText("30 sessioni caricate")).toBeInTheDocument();
    expect(screen.getByText("30 totali")).toHaveClass("bg-amber-50");

    expect(screen.getByText("Login consentito")).toHaveClass("bg-green-50");
    expect(screen.getByText("Login bloccato")).toHaveClass("bg-red-50");
    expect(screen.getByText("logout")).toHaveClass("bg-green-50");
    expect(screen.getByText("User #n/d")).toBeInTheDocument();
    expect(screen.getByText("User #5")).toBeInTheDocument();
    expect(screen.getByText("IP n/d · Device non registrato")).toBeInTheDocument();
    expect(screen.getAllByText("IP 10.250.10.22 · Device 7")).toHaveLength(2);
    expect(screen.getAllByText(/^Motivo blocco:/)).toHaveLength(1);
  });

  test("renders empty states and the default metric tone", async () => {
    mocks.listDevices.mockResolvedValue(page([]));
    mocks.listSessions.mockResolvedValue(page([]));
    render(<NetworkVpnAccessPage />);
    await waitForIdle();

    expect(screen.getByText("Nessun dispositivo VPN")).toBeInTheDocument();
    expect(screen.getByText("Non ci sono dispositivi nel filtro corrente.")).toBeInTheDocument();
    expect(screen.getByText("Nessuna sessione VPN")).toBeInTheDocument();
    expect(screen.getByText("Non ci sono sessioni nel filtro corrente.")).toBeInTheDocument();
    expect(metricCard("Login bloccati")).toHaveClass("bg-white");
    expect(screen.getByText("0 totali")).toHaveClass("bg-gray-100");
  });

  test("applies user, status and event filters and refreshes on demand", async () => {
    render(<NetworkVpnAccessPage />);
    await waitForIdle();
    const input = screen.getByLabelText("User ID GAIA");

    fireEvent.change(input, { target: { value: " 5 " } });
    await waitForIdle();
    expect(mocks.listDevices).toHaveBeenLastCalledWith("token", { userId: 5, status: "", limit: 100 });
    expect(mocks.listSessions).toHaveBeenLastCalledWith("token", { userId: 5, eventType: "", limit: 100 });

    for (const invalid of ["abc", "0", "1.5", "   "]) {
      fireEvent.change(input, { target: { value: invalid } });
      await waitForIdle();
      expect(mocks.listDevices).toHaveBeenLastCalledWith("token", { userId: undefined, status: "", limit: 100 });
    }

    fireEvent.click(screen.getByRole("button", { name: "Bloccati" }));
    await waitForIdle();
    expect(mocks.listDevices).toHaveBeenLastCalledWith("token", { userId: undefined, status: "blocked", limit: 100 });

    fireEvent.click(screen.getByRole("button", { name: "Consentite" }));
    await waitForIdle();
    expect(mocks.listSessions).toHaveBeenLastCalledWith("token", { userId: undefined, eventType: "login_allowed", limit: 100 });

    let resolveDevices: (value: unknown) => void = () => undefined;
    mocks.listDevices.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveDevices = resolve;
      }),
    );
    const callsBefore = mocks.listDevices.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Aggiorna" }));
    expect(await screen.findByRole("button", { name: "Aggiorno…" })).toBeDisabled();
    resolveDevices(page([device()]));
    await waitForIdle();
    expect(mocks.listDevices.mock.calls.length).toBe(callsBefore + 1);
  });

  test("shows load errors for Error and non-Error rejections", async () => {
    mocks.listDevices.mockRejectedValueOnce(new Error("Backend non raggiungibile"));
    render(<NetworkVpnAccessPage />);
    expect(await screen.findByText("Backend non raggiungibile")).toHaveClass("text-red-700");
    await waitForIdle();

    mocks.listSessions.mockRejectedValueOnce("boom");
    fireEvent.click(screen.getByRole("button", { name: "Aggiorna" }));
    expect(await screen.findByText("Errore nel caricamento accessi VPN")).toBeInTheDocument();
    await waitForIdle();

    fireEvent.click(screen.getByRole("button", { name: "Aggiorna" }));
    await waitForIdle();
    await waitFor(() => expect(screen.queryByText("Errore nel caricamento accessi VPN")).not.toBeInTheDocument());
  });

  test("shows update errors for Error and non-Error rejections", async () => {
    mocks.listDevices.mockResolvedValue(page([device({ status: "revoked" })]));
    render(<NetworkVpnAccessPage />);
    await waitForIdle();

    mocks.updateStatus.mockRejectedValueOnce(new Error("Aggiornamento rifiutato"));
    fireEvent.click(screen.getByRole("button", { name: "Attiva" }));
    expect(await screen.findByText("Aggiornamento rifiutato")).toBeInTheDocument();
    expect(mocks.updateStatus).toHaveBeenLastCalledWith("token", 7, "active");
    await waitFor(() => expect(screen.getByRole("button", { name: "Attiva" })).toBeEnabled());

    mocks.updateStatus.mockRejectedValueOnce(42);
    fireEvent.click(screen.getByRole("button", { name: "Blocca" }));
    expect(await screen.findByText("Errore aggiornamento dispositivo VPN")).toBeInTheDocument();
    expect(mocks.updateStatus).toHaveBeenLastCalledWith("token", 7, "blocked");
    await waitFor(() => expect(screen.getByRole("button", { name: "Blocca" })).toBeEnabled());
    expect(screen.queryByText(/aggiornato a/)).not.toBeInTheDocument();
    expect(mocks.listDevices).toHaveBeenCalledTimes(1);
    await waitForIdle();
  });

  test("disables all device actions while an update is in flight", async () => {
    let resolveUpdate: (value: unknown) => void = () => undefined;
    mocks.updateStatus.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveUpdate = resolve;
      }),
    );
    render(<NetworkVpnAccessPage />);
    await waitForIdle();

    fireEvent.click(screen.getByRole("button", { name: "Blocca" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Revoca" })).toBeDisabled());
    expect(screen.getByRole("button", { name: "Blocca" })).toBeDisabled();
    resolveUpdate({ id: 7, status: "blocked" });

    expect(await screen.findByText("Dispositivo #7 aggiornato a bloccato.")).toHaveClass("text-emerald-700");
    await waitFor(() => expect(screen.getByRole("button", { name: "Revoca" })).toBeEnabled());
    await waitForIdle();
  });
});
