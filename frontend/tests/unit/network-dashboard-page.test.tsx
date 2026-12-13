import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import NetworkPage from "@/app/network/page";
import type {
  NetworkAlert,
  NetworkDashboardSummary,
  NetworkDevice,
  NetworkFirewallLogCoverageSummary,
} from "@/types/api";

const mocks = vi.hoisted(() => ({
  params: new URLSearchParams(),
  pathname: "/network",
  replace: vi.fn(),
  getDashboard: vi.fn(),
  getDevices: vi.fn(),
  getAlerts: vi.fn(),
  getFirewalls: vi.fn(),
  getCoverage: vi.fn(),
  triggerScan: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace }),
  usePathname: () => mocks.pathname,
  useSearchParams: () => mocks.params,
}));

vi.mock("@/components/network/network-module-page", () => ({
  NetworkModulePage: ({
    children,
    title,
  }: {
    children: (context: { token: string }) => ReactNode;
    title: string;
  }) => (
    <main>
      <h1>{title}</h1>
      {children({ token: "token" })}
    </main>
  ),
}));

vi.mock("@/components/network/network-device-modal", () => ({
  NetworkDeviceModal: ({
    deviceId,
    open,
    onClose,
    onUpdated,
  }: {
    deviceId: number | null;
    open: boolean;
    onClose: () => void;
    onUpdated: (device: NetworkDevice) => void;
  }) =>
    open ? (
      <div data-testid="device-modal">
        <span>Modal device {deviceId}</span>
        <button type="button" onClick={onClose}>
          Chiudi modal
        </button>
        <button
          type="button"
          onClick={() => onUpdated({ id: deviceId, resolved_label: `Aggiornato ${deviceId}` } as unknown as NetworkDevice)}
        >
          Aggiorna device
        </button>
      </div>
    ) : null,
}));

vi.mock("@/lib/api", () => ({
  getNetworkDashboard: (...args: unknown[]) => mocks.getDashboard(...args),
  getNetworkDevices: (...args: unknown[]) => mocks.getDevices(...args),
  getNetworkAlerts: (...args: unknown[]) => mocks.getAlerts(...args),
  getNetworkFirewalls: (...args: unknown[]) => mocks.getFirewalls(...args),
  getNetworkFirewallLogCoverage: (...args: unknown[]) => mocks.getCoverage(...args),
  triggerNetworkScan: (...args: unknown[]) => mocks.triggerScan(...args),
}));

function device(overrides: Partial<NetworkDevice>): NetworkDevice {
  return {
    id: 1,
    ip_address: "192.168.1.10",
    mac_address: null,
    hostname: null,
    display_name: null,
    resolved_label: null,
    device_type: null,
    status: "online",
    lifecycle_state: "active",
    assigned_user_id: null,
    assigned_user: null,
    asset_label: null,
    notes: null,
    is_known_device: false,
    metadata_sources: null,
    open_ports: null,
    ...overrides,
  } as unknown as NetworkDevice;
}

function alert(overrides: Partial<NetworkAlert>): NetworkAlert {
  return {
    id: 1,
    title: "Alert",
    message: null,
    alert_type: "unknown_device",
    severity: "warning",
    ...overrides,
  } as unknown as NetworkAlert;
}

function summary(overrides: Partial<NetworkDashboardSummary> = {}): NetworkDashboardSummary {
  return {
    total_devices: 10,
    online_devices: 7,
    offline_devices: 3,
    open_alerts: 2,
    firewalls_online: 1,
    scans_last_24h: 4,
    floor_plans: 1,
    latest_scan_at: null,
    ...overrides,
  };
}

function coverage(missing: string[]): NetworkFirewallLogCoverageSummary {
  return { missing_expected_families: missing } as unknown as NetworkFirewallLogCoverageSummary;
}

const recentItems = [
  device({
    id: 1,
    resolved_label: "PC Ufficio",
    mac_address: "AA:BB",
    device_type: "pc",
    assigned_user_id: 5,
    assigned_user: { full_name: "Mario Rossi", username: "mrossi", is_placeholder_profile: true } as NetworkDevice["assigned_user"],
    asset_label: "INV-1",
    notes: "scrivania",
    metadata_sources: { http_refresh_target: "https://pc.local/admin" } as NetworkDevice["metadata_sources"],
  }),
  device({ id: 2, display_name: "Stampante", lifecycle_state: "retired", notes: "solo nota", status: "offline" }),
  device({ id: 3, hostname: "nas-host", is_known_device: true }),
  device({ id: 4, ip_address: "10.0.0.4", asset_label: "Solo label" }),
];

const onlineItems = [
  device({
    id: 11,
    resolved_label: "Switch",
    mac_address: "CC:DD",
    assigned_user_id: 6,
    assigned_user: { full_name: "", username: "bianchi", is_placeholder_profile: true } as NetworkDevice["assigned_user"],
    asset_label: "INV-11",
    notes: "rack",
  }),
  device({ id: 12, display_name: "AP Retired", lifecycle_state: "retired", notes: "nota online" }),
  device({ id: 13, hostname: "online-host", asset_label: "Label online" }),
  device({ id: 14, ip_address: "10.0.0.14" }),
];

function setupApi({
  firewalls = [{ id: 7 }],
  coverageResult = coverage(["dns"]),
  alerts = [
    alert({ id: 1, title: "Device sconosciuto", message: "Nuovo host", severity: "critical" }),
    alert({ id: 2, title: "Host assente" }),
    alert({ id: 3, title: "A3" }),
    alert({ id: 4, title: "A4" }),
    alert({ id: 5, title: "A5" }),
    alert({ id: 6, title: "A6 tagliato" }),
  ],
}: {
  firewalls?: { id: number }[];
  coverageResult?: NetworkFirewallLogCoverageSummary;
  alerts?: NetworkAlert[];
} = {}) {
  mocks.getDashboard.mockResolvedValue(summary());
  mocks.getDevices.mockImplementation((_token: string, options: { status?: string }) =>
    Promise.resolve({ items: options.status === "online" ? onlineItems : recentItems }),
  );
  mocks.getAlerts.mockResolvedValue(alerts);
  mocks.getFirewalls.mockResolvedValue(firewalls);
  mocks.getCoverage.mockResolvedValue(coverageResult);
}

function panel(title: string): HTMLElement {
  return screen.getByText(title).closest("article") as HTMLElement;
}

function lastReplaceUrl(): string {
  return mocks.replace.mock.calls.at(-1)?.[0] as string;
}

beforeEach(() => {
  mocks.params = new URLSearchParams();
  mocks.replace.mockReset();
  mocks.getDashboard.mockReset();
  mocks.getDevices.mockReset();
  mocks.getAlerts.mockReset();
  mocks.getFirewalls.mockReset();
  mocks.getCoverage.mockReset();
  mocks.triggerScan.mockReset();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("Network dashboard page", () => {
  test("renders loading placeholders, KPI tiles and coverage gap notice", async () => {
    setupApi();
    render(<NetworkPage />);

    expect(screen.getByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    expect(screen.getAllByText("Caricamento dispositivi in corso.")).toHaveLength(3);
    expect(screen.getByText("Caricamento alert in corso.")).toBeInTheDocument();
    expect(screen.getByText("coverage n/d")).toBeInTheDocument();
    expect(screen.getByText("—")).toBeInTheDocument();
    expect(screen.getByText("Scansione manuale")).toBeInTheDocument();

    expect(await screen.findByText("Coverage log Sophos incompleta")).toBeInTheDocument();
    expect(
      screen.getByText("Mancano nella finestra 168h: dns. Apri Firewall per il dettaglio completo."),
    ).toBeInTheDocument();
    expect(screen.getByText("1 famiglie mancanti")).toBeInTheDocument();
    expect(mocks.getCoverage).toHaveBeenCalledWith("token", 7, { windowHours: 168 });
    expect(mocks.getDevices).toHaveBeenCalledWith("token", { pageSize: 12 });
    expect(mocks.getDevices).toHaveBeenCalledWith("token", { status: "online", pageSize: 100 });
    expect(screen.getByText("host in anagrafica")).toBeInTheDocument();
    expect(mocks.replace).toHaveBeenCalledWith("/network", { scroll: false });

    expect(screen.getByRole("option", { name: "Attivi (3)" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Rotamati (1)" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Con utente (1)" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Senza utente (2)" })).toBeInTheDocument();
  });

  test("renders device and alert panels with fallbacks and badges", async () => {
    setupApi({ coverageResult: coverage([]) });
    render(<NetworkPage />);

    const online = panel("Dispositivi online");
    expect(await within(online).findByText("Switch")).toBeInTheDocument();
    expect(within(online).getByText("4")).toBeInTheDocument();
    expect(within(online).getByText("192.168.1.10 · bianchi · CC:DD")).toBeInTheDocument();
    expect(within(online).getByText("INV-11 · rack")).toBeInTheDocument();
    expect(within(online).getByText("Profilo placeholder")).toBeInTheDocument();
    expect(within(online).getByText("AP Retired")).toBeInTheDocument();
    expect(within(online).getByText("Rotamato")).toBeInTheDocument();
    expect(within(online).getByText("Nessuna label · nota online")).toBeInTheDocument();
    expect(within(online).getByText("online-host")).toBeInTheDocument();
    expect(within(online).getByText("Label online")).toBeInTheDocument();
    expect(within(online).getByText("10.0.0.14 · MAC n/d")).toBeInTheDocument();

    const unassigned = panel("Device non assegnati");
    expect(within(unassigned).getByText("2")).toBeInTheDocument();
    expect(within(unassigned).getByText("nas-host")).toBeInTheDocument();
    expect(within(unassigned).getByText("Conosciuto")).toBeInTheDocument();
    expect(within(unassigned).getByText("10.0.0.4 · tipo n/d")).toBeInTheDocument();
    expect(within(unassigned).getAllByText("Senza utente")).toHaveLength(2);

    const recent = panel("Dispositivi recenti");
    expect(within(recent).getByText("PC Ufficio")).toBeInTheDocument();
    expect(within(recent).getByText("192.168.1.10 · Mario Rossi · AA:BB · pc")).toBeInTheDocument();
    expect(within(recent).getByText("INV-1 · scrivania")).toBeInTheDocument();
    expect(within(recent).getByText("Pagina admin disponibile")).toBeInTheDocument();
    expect(within(recent).getByText("Profilo placeholder")).toBeInTheDocument();
    expect(within(recent).getByText("Rotamato")).toBeInTheDocument();
    expect(within(recent).getByText("Nessuna label · solo nota")).toBeInTheDocument();
    expect(within(recent).getByText("Solo label")).toBeInTheDocument();
    expect(within(recent).getAllByText("Senza utente")).toHaveLength(2);
    expect(within(recent).getByRole("link", { name: "Apri lista completa" })).toHaveAttribute("href", "/network/devices");

    const alertsPanel = panel("Alert attivi");
    expect(within(alertsPanel).getByText("Device sconosciuto")).toBeInTheDocument();
    expect(within(alertsPanel).getByText("Nuovo host")).toBeInTheDocument();
    expect(within(alertsPanel).getAllByText("Nessun dettaglio aggiuntivo.")).toHaveLength(4);
    expect(within(alertsPanel).queryByText("A6 tagliato")).not.toBeInTheDocument();
    expect(within(alertsPanel).getByRole("link", { name: "Apri alert" })).toHaveAttribute("href", "/network/alerts");

    expect(screen.getByText("Scansione manuale")).toBeInTheDocument();
    expect(screen.getByText("0 famiglie mancanti")).toBeInTheDocument();
    expect(screen.getByText("5")).toBeInTheDocument();
  });

  test("filters panels by text and syncs the query string", async () => {
    setupApi({ firewalls: [] });
    render(<NetworkPage />);
    const online = panel("Dispositivi online");
    await within(online).findByText("Switch");
    expect(mocks.getCoverage).not.toHaveBeenCalled();
    expect(screen.getByText("coverage n/d")).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText("Filtra online per IP, host o MAC"), { target: { value: " switch " } });
    expect(within(online).getByText("Switch")).toBeInTheDocument();
    expect(within(online).queryByText("AP Retired")).not.toBeInTheDocument();
    expect(lastReplaceUrl()).toBe("/network?online=switch");

    fireEvent.change(screen.getByPlaceholderText("Filtra online per IP, host o MAC"), { target: { value: "zzz" } });
    expect(within(online).getByText("Nessun dispositivo online")).toBeInTheDocument();
    expect(within(online).getByText("Non risultano host raggiungibili con i filtri correnti.")).toBeInTheDocument();

    const recent = panel("Dispositivi recenti");
    fireEvent.change(screen.getByPlaceholderText("Filtra recenti per IP, host o MAC"), { target: { value: "nas" } });
    expect(within(recent).getByText("nas-host")).toBeInTheDocument();
    expect(within(recent).queryByText("PC Ufficio")).not.toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Filtra recenti per IP, host o MAC"), { target: { value: "zzz" } });
    expect(within(recent).getByText("Nessun dispositivo rilevato")).toBeInTheDocument();

    const alertsPanel = panel("Alert attivi");
    fireEvent.change(screen.getByPlaceholderText("Filtra alert per titolo, messaggio o severità"), {
      target: { value: "CRITICAL" },
    });
    expect(within(alertsPanel).getByText("Device sconosciuto")).toBeInTheDocument();
    expect(within(alertsPanel).queryByText("Host assente")).not.toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Filtra alert per titolo, messaggio o severità"), {
      target: { value: "zzz" },
    });
    expect(within(alertsPanel).getByText("Nessun alert visibile")).toBeInTheDocument();
    expect(lastReplaceUrl()).toBe("/network?online=zzz&recent=zzz&alerts=zzz");

    fireEvent.change(screen.getByPlaceholderText("Filtra online per IP, host o MAC"), { target: { value: "   " } });
    fireEvent.change(screen.getByPlaceholderText("Filtra recenti per IP, host o MAC"), { target: { value: "" } });
    fireEvent.change(screen.getByPlaceholderText("Filtra alert per titolo, messaggio o severità"), { target: { value: "" } });
    expect(lastReplaceUrl()).toBe("/network");
  });

  test("applies lifecycle and assignment filters", async () => {
    setupApi();
    render(<NetworkPage />);
    const online = panel("Dispositivi online");
    const unassigned = panel("Device non assegnati");
    await within(online).findByText("Switch");
    const [lifecycleSelect, assignmentSelect] = screen.getAllByRole("combobox");

    fireEvent.change(lifecycleSelect, { target: { value: "active" } });
    expect(within(online).queryByText("AP Retired")).not.toBeInTheDocument();
    expect(within(online).getByText("Switch")).toBeInTheDocument();
    expect(within(unassigned).getByText("nas-host")).toBeInTheDocument();
    expect(lastReplaceUrl()).toBe("/network?lifecycle=active");

    fireEvent.change(lifecycleSelect, { target: { value: "retired" } });
    expect(within(online).getByText("AP Retired")).toBeInTheDocument();
    expect(within(online).queryByText("Switch")).not.toBeInTheDocument();
    expect(within(unassigned).getByText("Nessun device non assegnato")).toBeInTheDocument();
    expect(lastReplaceUrl()).toBe("/network?lifecycle=retired");

    fireEvent.change(lifecycleSelect, { target: { value: "all" } });
    fireEvent.change(assignmentSelect, { target: { value: "assigned" } });
    expect(within(online).getByText("Switch")).toBeInTheDocument();
    expect(within(online).queryByText("online-host")).not.toBeInTheDocument();
    expect(within(unassigned).getByText("Tutti i dispositivi recenti hanno gia un utente o un profilo collegato.")).toBeInTheDocument();
    expect(lastReplaceUrl()).toBe("/network?assignment=assigned");

    fireEvent.change(assignmentSelect, { target: { value: "unassigned" } });
    expect(within(online).queryByText("Switch")).not.toBeInTheDocument();
    expect(within(online).queryByText("AP Retired")).not.toBeInTheDocument();
    expect(within(online).getByText("online-host")).toBeInTheDocument();
    expect(within(unassigned).getByText("nas-host")).toBeInTheDocument();
    expect(lastReplaceUrl()).toBe("/network?assignment=unassigned");

    fireEvent.change(assignmentSelect, { target: { value: "all" } });
    expect(lastReplaceUrl()).toBe("/network");
  });

  test("reads initial filters from the query string", async () => {
    mocks.params = new URLSearchParams("online=host&recent=nas&alerts=assente&lifecycle=active&assignment=unassigned&keep=1");
    setupApi();
    render(<NetworkPage />);
    const online = panel("Dispositivi online");
    expect(await within(online).findByText("online-host")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Filtra online per IP, host o MAC")).toHaveValue("host");
    expect(screen.getByPlaceholderText("Filtra recenti per IP, host o MAC")).toHaveValue("nas");
    expect(screen.getByPlaceholderText("Filtra alert per titolo, messaggio o severità")).toHaveValue("assente");
    const [lifecycleSelect, assignmentSelect] = screen.getAllByRole("combobox");
    expect(lifecycleSelect).toHaveValue("active");
    expect(assignmentSelect).toHaveValue("unassigned");
    expect(lastReplaceUrl()).toBe("/network?online=host&recent=nas&alerts=assente&lifecycle=active&assignment=unassigned&keep=1");
  });

  test("falls back to defaults for unknown query filters", async () => {
    mocks.params = new URLSearchParams("lifecycle=other&assignment=other");
    setupApi();
    render(<NetworkPage />);
    await within(panel("Dispositivi online")).findByText("Switch");
    const [lifecycleSelect, assignmentSelect] = screen.getAllByRole("combobox");
    expect(lifecycleSelect).toHaveValue("all");
    expect(assignmentSelect).toHaveValue("all");
    expect(lastReplaceUrl()).toBe("/network");
  });

  test("retired lifecycle query hides unassigned devices and assigned query keeps them hidden", async () => {
    mocks.params = new URLSearchParams("lifecycle=retired&assignment=assigned");
    setupApi();
    render(<NetworkPage />);
    const unassigned = panel("Device non assegnati");
    expect(await within(unassigned).findByText("Nessun device non assegnato")).toBeInTheDocument();
    const [lifecycleSelect, assignmentSelect] = screen.getAllByRole("combobox");
    expect(lifecycleSelect).toHaveValue("retired");
    expect(assignmentSelect).toHaveValue("assigned");
  });

  test("ignores firewall coverage failures", async () => {
    setupApi();
    mocks.getFirewalls.mockRejectedValue(new Error("firewall down"));
    render(<NetworkPage />);
    await within(panel("Dispositivi online")).findByText("Switch");
    expect(screen.getByText("Scansione manuale")).toBeInTheDocument();
    expect(screen.getByText("coverage n/d")).toBeInTheDocument();
  });

  test("shows load errors from Error and non-Error rejections", async () => {
    mocks.getDashboard.mockRejectedValue(new Error("Dashboard non disponibile"));
    mocks.getDevices.mockResolvedValue({ items: [] });
    mocks.getAlerts.mockResolvedValue([]);
    const { unmount } = render(<NetworkPage />);
    expect(await screen.findByText("Caricamento non riuscito")).toBeInTheDocument();
    expect(screen.getByText("Dashboard non disponibile")).toBeInTheDocument();
    expect(screen.getByText("Nessun dispositivo online")).toBeInTheDocument();
    expect(screen.getByText("Nessun device non assegnato")).toBeInTheDocument();
    expect(screen.getByText("Nessun dispositivo rilevato")).toBeInTheDocument();
    expect(screen.getByText("Nessun alert visibile")).toBeInTheDocument();
    unmount();

    mocks.getDashboard.mockRejectedValue("boom");
    render(<NetworkPage />);
    expect(await screen.findByText("Errore nel caricamento dati")).toBeInTheDocument();
  });

  test("KPI variants follow the summary values", async () => {
    setupApi({ coverageResult: coverage([]) });
    mocks.getDashboard.mockResolvedValue(summary({ offline_devices: 0, open_alerts: 0, firewalls_online: 0 }));
    render(<NetworkPage />);
    await within(panel("Dispositivi online")).findByText("Switch");
    expect(screen.getByText("non rilevati")).toBeInTheDocument();
    expect(screen.getByText("sorgenti attive")).toBeInTheDocument();
  });

  test("triggers scans, reloads data and reports scan errors", async () => {
    setupApi();
    let resolveScan: () => void = () => undefined;
    mocks.triggerScan.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveScan = resolve;
        }),
    );
    render(<NetworkPage />);
    await within(panel("Dispositivi online")).findByText("Switch");
    expect(mocks.getDashboard).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Discovery ARP" }));
    expect(mocks.triggerScan).toHaveBeenCalledWith("token", { scan_type: "arp" });
    expect(screen.getByRole("button", { name: "Discovery in corso" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Scansione in corso" })).toBeDisabled();
    await act(async () => {
      resolveScan();
    });
    await waitFor(() => expect(mocks.getDashboard).toHaveBeenCalledTimes(2));
    expect(screen.getByRole("button", { name: "Scansione completa" })).toBeEnabled();

    mocks.triggerScan.mockRejectedValueOnce(new Error("Scanner occupato"));
    fireEvent.click(screen.getByRole("button", { name: "Scansione completa" }));
    expect(mocks.triggerScan).toHaveBeenLastCalledWith("token", { scan_type: "incremental" });
    expect(await screen.findByText("Scanner occupato")).toBeInTheDocument();

    mocks.triggerScan.mockRejectedValueOnce("boom");
    fireEvent.click(screen.getByRole("button", { name: "Scansione completa" }));
    expect(await screen.findByText("Errore durante la scansione")).toBeInTheDocument();
  });

  test("opens the device modal from every device panel and merges updates", async () => {
    setupApi();
    render(<NetworkPage />);
    const online = panel("Dispositivi online");
    await within(online).findByText("Switch");
    expect(screen.queryByTestId("device-modal")).not.toBeInTheDocument();

    fireEvent.click(within(online).getByText("Switch"));
    expect(screen.getByText("Modal device 11")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Aggiorna device" }));
    expect(within(online).getByText("Aggiornato 11")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Chiudi modal" }));
    expect(screen.queryByTestId("device-modal")).not.toBeInTheDocument();

    fireEvent.click(within(panel("Device non assegnati")).getByText("nas-host"));
    expect(screen.getByText("Modal device 3")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Aggiorna device" }));
    expect(within(panel("Dispositivi recenti")).getByText("Aggiornato 3")).toBeInTheDocument();

    fireEvent.click(within(panel("Dispositivi recenti")).getByText("PC Ufficio"));
    expect(screen.getByText("Modal device 1")).toBeInTheDocument();
  });
});
