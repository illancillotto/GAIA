import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { AppShellProvider } from "@/components/layout/app-shell-context";
import { NetworkDeviceModal } from "@/components/network/network-device-modal";
import type { CurrentUser, NetworkAssignedUserSummary, NetworkDevice, NetworkTrackedSubject } from "@/types/api";

// F06a: il modal dispositivo carica e attiva il tracking solo per admin/super_admin;
// per gli altri ruoli nessuna chiamata alle API di tracking e nessun toggle.

const mocks = vi.hoisted(() => ({
  getDevice: vi.fn(),
  listAssignees: vi.fn(),
  updateDevice: vi.fn(),
  listSubjects: vi.fn(),
  createSubject: vi.fn(),
}));

vi.mock("next/link", () => ({
  default: ({ children, href, onClick, className }: { children: ReactNode; href: string; onClick?: () => void; className?: string }) => (
    <a href={href} onClick={onClick} className={className}>
      {children}
    </a>
  ),
}));

vi.mock("@/lib/api", () => ({
  getNetworkDevice: (...args: unknown[]) => mocks.getDevice(...args),
  listNetworkDeviceAssignees: (...args: unknown[]) => mocks.listAssignees(...args),
  updateNetworkDevice: (...args: unknown[]) => mocks.updateDevice(...args),
  listNetworkTrackedSubjects: (...args: unknown[]) => mocks.listSubjects(...args),
  createNetworkTrackedSubject: (...args: unknown[]) => mocks.createSubject(...args),
}));

function makeUser(role: string): CurrentUser {
  return {
    id: 1,
    username: "utente",
    email: "utente@example.local",
    role,
    is_active: true,
    module_ruolo: false,
    module_presenze: false,
    enabled_modules: ["rete"],
  } as CurrentUser;
}

function makeAssignee(overrides: Partial<NetworkAssignedUserSummary> = {}): NetworkAssignedUserSummary {
  return {
    id: 7,
    username: "mrossi",
    email: "mrossi@example.local",
    is_active: true,
    full_name: "Mario Rossi",
    office_location: null,
    phone_extension: "204",
    is_placeholder_profile: false,
    ...overrides,
  };
}

type TrafficSummary = NonNullable<NetworkDevice["traffic_summary"]>;

function makeTrafficSummary(overrides: Partial<TrafficSummary> = {}): TrafficSummary {
  return {
    window_hours: 48,
    total_events: 9,
    allowed_events: 5,
    blocked_events: 4,
    bytes_in: 2048,
    bytes_out: 150 * 1024,
    last_observed_at: "2026-10-20T10:00:00Z",
    top_peers: [
      { ip_address: "8.8.8.8", label: "dns.google", events_count: 3, bytes_in: 0, bytes_out: 512, tracked_subject_id: null },
      { ip_address: "1.1.1.1", label: "1.1.1.1", events_count: 2, bytes_in: Number.NaN, bytes_out: 10, tracked_subject_id: 4 },
      { ip_address: "9.9.9.9", label: null, events_count: 1, bytes_in: 1, bytes_out: 1, tracked_subject_id: null },
    ],
    recent_events: [
      {
        id: 101,
        event_type: "web.filter.allowed",
        severity: "info",
        protocol: "TCP",
        src_ip: "192.168.1.10",
        dst_ip: "8.8.8.8",
        peer_ip: "8.8.8.8",
        peer_label: "dns.google",
        bytes_in: 10,
        bytes_out: 20,
        observed_at: "2026-10-20T09:00:00Z",
        tracked_peer_ip_subject_id: null,
        tracked_peer_label_subject_id: 5,
        tracked_url_subject_id: null,
      },
      {
        id: 102,
        event_type: "firewall.denied",
        severity: "warning",
        protocol: null,
        src_ip: "8.8.4.4",
        dst_ip: null,
        peer_ip: "8.8.4.4",
        peer_label: "8.8.4.4",
        bytes_in: 0,
        bytes_out: 0,
        observed_at: "2026-10-20T08:00:00Z",
        tracked_peer_ip_subject_id: 6,
        tracked_peer_label_subject_id: null,
        tracked_url_subject_id: null,
      },
      {
        id: 103,
        event_type: "blocked",
        severity: "warning",
        protocol: "UDP",
        src_ip: null,
        dst_ip: "10.0.0.1",
        peer_ip: null,
        peer_label: "example.org",
        bytes_in: 0,
        bytes_out: 0,
        observed_at: "2026-10-20T07:00:00Z",
        tracked_peer_ip_subject_id: null,
        tracked_peer_label_subject_id: null,
        tracked_url_subject_id: null,
      },
      {
        id: 104,
        event_type: "fw.dropped",
        severity: "warning",
        protocol: "UDP",
        src_ip: "10.0.0.2",
        dst_ip: "10.0.0.3",
        peer_ip: "10.0.0.3",
        peer_label: null,
        bytes_in: 0,
        bytes_out: 0,
        observed_at: "2026-10-20T06:00:00Z",
        tracked_peer_ip_subject_id: null,
        tracked_peer_label_subject_id: null,
        tracked_url_subject_id: null,
      },
      {
        id: 105,
        event_type: "",
        severity: "info",
        protocol: "ICMP",
        src_ip: "10.0.0.4",
        dst_ip: "10.0.0.5",
        peer_ip: "10.0.0.6",
        peer_label: null,
        bytes_in: 0,
        bytes_out: 0,
        observed_at: "2026-10-20T05:00:00Z",
        tracked_peer_ip_subject_id: null,
        tracked_peer_label_subject_id: null,
        tracked_url_subject_id: null,
      },
      {
        id: 106,
        event_type: "vpn.session.other",
        severity: "info",
        protocol: "TCP",
        src_ip: "10.0.0.7",
        dst_ip: "10.0.0.7",
        peer_ip: "10.0.0.7",
        peer_label: "10.0.0.7",
        bytes_in: 0,
        bytes_out: 0,
        observed_at: "2026-10-20T04:00:00Z",
        tracked_peer_ip_subject_id: null,
        tracked_peer_label_subject_id: null,
        tracked_url_subject_id: null,
      },
    ],
    ...overrides,
  };
}

function makeDevice(overrides: Partial<NetworkDevice> = {}): NetworkDevice {
  return {
    id: 42,
    last_scan_id: 11,
    assigned_user_id: 7,
    ip_address: "203.0.113.10",
    mac_address: "AA:BB:CC:DD:EE:FF",
    hostname: "pc-prot-01",
    hostname_source: "dns",
    display_name: "PC Protocollo",
    resolved_label: "PC Protocollo",
    label_source: "application_user",
    lifecycle_state: "active",
    asset_label: "PRN-PROT-01",
    vendor: "Dell",
    model_name: "Optiplex",
    device_type: "desktop",
    operating_system: "Windows",
    dns_name: "pc-prot-01.local",
    location_hint: "Piano 1",
    notes: "Nota",
    is_known_device: true,
    metadata_sources: { http_refresh_target: "https://admin.example.local/" },
    status: "online",
    is_monitored: true,
    open_ports: "80,443",
    retired_at: "2026-10-01T10:00:00Z",
    assigned_user: makeAssignee({ is_placeholder_profile: true }),
    first_seen_at: "2026-01-01T10:00:00Z",
    last_seen_at: "2026-10-20T10:00:00Z",
    created_at: "2026-01-01T10:00:00Z",
    updated_at: "2026-10-20T10:00:00Z",
    positions: [
      { id: 1, device_id: 42, floor_plan_id: 3, x: 10, y: 20, label: "Scrivania", created_at: "", updated_at: "" },
      { id: 2, device_id: 42, floor_plan_id: 3, x: 11, y: 21, label: null, created_at: "", updated_at: "" },
    ],
    scan_history: [
      { scan_id: 1, observed_at: "2026-10-19T10:00:00Z", status: "online", hostname: "h1", ip_address: "203.0.113.10", mac_address: null, resolved_label: "Label scan", label_source: null, assigned_user_label: null, open_ports: "22" },
      { scan_id: 2, observed_at: "2026-10-18T10:00:00Z", status: "offline", hostname: "h2", ip_address: "203.0.113.11", mac_address: null, resolved_label: null, label_source: null, assigned_user_label: "Utente scan", open_ports: null },
      { scan_id: 3, observed_at: "2026-10-17T10:00:00Z", status: "online", hostname: "host-scan", ip_address: "203.0.113.12", mac_address: null, resolved_label: null, label_source: null, assigned_user_label: null, open_ports: null },
      { scan_id: 4, observed_at: "2026-10-16T10:00:00Z", status: "online", hostname: null, ip_address: "203.0.113.13", mac_address: null, resolved_label: null, label_source: null, assigned_user_label: null, open_ports: null },
    ],
    traffic_summary: makeTrafficSummary(),
    ...overrides,
  };
}

function makeSubject(overrides: Partial<NetworkTrackedSubject> = {}): NetworkTrackedSubject {
  return {
    id: 1,
    entity_type: "device",
    value: "203.0.113.10",
    normalized_value: "42",
    label: null,
    notes: null,
    is_active: true,
    device_id: 42,
    created_by_user_id: 1,
    created_at: "",
    updated_at: "",
    ...overrides,
  } as NetworkTrackedSubject;
}

function renderModal(
  role: string,
  props: Partial<{ deviceId: number | null; open: boolean; onClose: () => void; onUpdated?: (device: NetworkDevice) => void }> = {},
) {
  const onClose = props.onClose ?? vi.fn();
  const view = render(
    <AppShellProvider currentUser={makeUser(role)} grantedSectionKeys={[]}>
      <NetworkDeviceModal
        token="token"
        deviceId={"deviceId" in props ? (props.deviceId as number | null) : 42}
        open={props.open ?? true}
        onClose={onClose}
        onUpdated={props.onUpdated}
      />
    </AppShellProvider>,
  );
  return { ...view, onClose };
}

async function waitForDetail() {
  await screen.findByText("Identità dispositivo");
}

describe("NetworkDeviceModal", () => {
  beforeEach(() => {
    for (const mock of Object.values(mocks)) {
      mock.mockReset();
    }
    mocks.getDevice.mockResolvedValue(makeDevice());
    mocks.listAssignees.mockResolvedValue([
      makeAssignee(),
      makeAssignee({ id: 8, username: "bverdi", full_name: null, is_active: false }),
      makeAssignee({ id: 9, username: "azeta", full_name: "Anna Zeta" }),
    ]);
    mocks.listSubjects.mockResolvedValue([]);
  });

  test("returns nothing when closed or without a device and performs no tracking call", async () => {
    const closed = renderModal("admin", { open: false });
    expect(closed.container).toBeEmptyDOMElement();
    closed.unmount();

    const noDevice = renderModal("admin", { deviceId: null });
    expect(noDevice.container).toBeEmptyDOMElement();
    await waitFor(() => expect(mocks.listAssignees).toHaveBeenCalled());
    expect(mocks.getDevice).not.toHaveBeenCalled();
    expect(mocks.listSubjects).toHaveBeenCalledTimes(1);
  });

  test.each(["admin", "super_admin"])("%s loads tracking and activates device, peer and event toggles", async (role) => {
    mocks.listSubjects.mockResolvedValue([
      makeSubject({ id: 1, entity_type: "device", normalized_value: "42" }),
      makeSubject({ id: 2, entity_type: "ip", normalized_value: "9.9.9.9", is_active: false }),
    ]);
    mocks.createSubject.mockImplementation(async (_token: string, payload: { entity_type: string }) =>
      makeSubject({ id: 50, entity_type: payload.entity_type as NetworkTrackedSubject["entity_type"], normalized_value: "x" }),
    );
    renderModal(role);
    await waitForDetail();

    await waitFor(() => expect(mocks.listSubjects).toHaveBeenCalledWith("token", { windowHours: 168 }));
    const deviceToggle = await screen.findByRole("button", { name: /Device tracciato/ });
    fireEvent.click(deviceToggle);
    await waitFor(() =>
      expect(mocks.createSubject).toHaveBeenCalledWith("token", { entity_type: "device", device_id: 42, label: "PC Protocollo" }),
    );

    const ipToggles = screen.getAllByRole("button", { name: /Traccia IP/ });
    fireEvent.click(ipToggles[0]);
    await waitFor(() =>
      expect(mocks.createSubject).toHaveBeenCalledWith("token", { entity_type: "ip", value: "8.8.8.8", label: "dns.google" }),
    );
    fireEvent.click(ipToggles[1]);
    await waitFor(() =>
      expect(mocks.createSubject).toHaveBeenCalledWith("token", { entity_type: "ip", value: "1.1.1.1", label: null }),
    );
    fireEvent.click(ipToggles[2]);
    await waitFor(() =>
      expect(mocks.createSubject).toHaveBeenCalledWith("token", { entity_type: "ip", value: "9.9.9.9", label: null }),
    );
    // event peer ip toggles: 8.8.8.8 (label differs), 8.8.4.4 (label equals ip), 10.0.0.3 (no label)
    fireEvent.click(ipToggles[3]);
    await waitFor(() =>
      expect(mocks.createSubject).toHaveBeenCalledWith("token", { entity_type: "ip", value: "8.8.8.8", label: "dns.google" }),
    );
    fireEvent.click(ipToggles[4]);
    await waitFor(() =>
      expect(mocks.createSubject).toHaveBeenCalledWith("token", { entity_type: "ip", value: "8.8.4.4", label: null }),
    );
    fireEvent.click(ipToggles[5]);
    await waitFor(() =>
      expect(mocks.createSubject).toHaveBeenCalledWith("token", { entity_type: "ip", value: "10.0.0.3", label: null }),
    );

    const domainToggles = screen.getAllByRole("button", { name: /Traccia dominio/ });
    fireEvent.click(domainToggles[0]);
    await waitFor(() =>
      expect(mocks.createSubject).toHaveBeenCalledWith("token", { entity_type: "domain", value: "dns.google" }),
    );
  });

  test("admin sees tracking errors and busy state on the device toggle", async () => {
    mocks.listSubjects.mockRejectedValueOnce(new Error("Tracking non disponibile"));
    let rejectCreate: (reason: unknown) => void = () => undefined;
    mocks.createSubject.mockImplementation(
      () =>
        new Promise((_resolve, reject) => {
          rejectCreate = reject;
        }),
    );
    renderModal("admin");
    await waitForDetail();
    expect(await screen.findByText("Tracking non disponibile")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Traccia device/ }));
    await waitFor(() => expect(screen.getByRole("button", { name: "..." })).toBeDisabled());
    await act(async () => {
      rejectCreate(new Error("Attivazione fallita"));
    });
    expect(await screen.findByText("Attivazione fallita")).toBeInTheDocument();
  });

  test("event toggles take tracked and busy state from the event peer ip and domain keys", async () => {
    mocks.listSubjects.mockResolvedValue([
      makeSubject({ id: 3, entity_type: "ip", normalized_value: "10.0.0.3" }),
      makeSubject({ id: 4, entity_type: "domain", normalized_value: "example.org" }),
    ]);
    const pendingCreates: Array<(value: NetworkTrackedSubject) => void> = [];
    mocks.createSubject.mockImplementation(
      () =>
        new Promise((resolve) => {
          pendingCreates.push(resolve);
        }),
    );
    renderModal("admin");
    await waitForDetail();
    await waitFor(() => expect(mocks.listSubjects).toHaveBeenCalled());

    // Traccia IP: 3 peer + eventi 101, 102, 104 (10.0.0.3), 105 (10.0.0.6), 106.
    const ipToggles = screen.getAllByRole("button", { name: /Traccia IP/ });
    await waitFor(() => expect(ipToggles[5]).toHaveAttribute("title", "Elemento gia tracciato"));
    expect(ipToggles[6]).toHaveAttribute("title", "Traccia questo elemento");
    // Traccia dominio: eventi 101, 102, 103 (example.org), 106.
    const domainToggles = screen.getAllByRole("button", { name: /Traccia dominio/ });
    expect(domainToggles[2]).toHaveAttribute("title", "Elemento gia tracciato");
    expect(domainToggles[3]).toHaveAttribute("title", "Traccia questo elemento");

    fireEvent.click(domainToggles[2]);
    await waitFor(() => expect(screen.getAllByRole("button", { name: "..." })).toHaveLength(1));
    expect(domainToggles[2]).toBeDisabled();
    expect(mocks.createSubject).toHaveBeenLastCalledWith("token", { entity_type: "domain", value: "example.org" });
    await act(async () => {
      pendingCreates[0](makeSubject({ id: 4, entity_type: "domain", normalized_value: "example.org" }));
    });
    await waitFor(() => expect(screen.queryByRole("button", { name: "..." })).not.toBeInTheDocument());

    fireEvent.click(ipToggles[6]);
    await waitFor(() => expect(screen.getAllByRole("button", { name: "..." })).toHaveLength(1));
    expect(ipToggles[6]).toBeDisabled();
    expect(ipToggles[5]).not.toBeDisabled();
    expect(mocks.createSubject).toHaveBeenLastCalledWith("token", { entity_type: "ip", value: "10.0.0.6", label: null });
    await act(async () => {
      pendingCreates[1](makeSubject({ id: 5, entity_type: "ip", normalized_value: "10.0.0.6" }));
    });
    await waitFor(() => expect(ipToggles[6]).toHaveAttribute("title", "Elemento gia tracciato"));
  });

  test.each(["viewer", "hr_manager"])("%s never calls tracking APIs and sees no toggle, while the rest of the modal works", async (role) => {
    const onUpdated = vi.fn();
    mocks.updateDevice.mockResolvedValue(makeDevice({ display_name: "Nuovo nome" }));
    renderModal(role, { onUpdated });
    await waitForDetail();

    expect(screen.queryByRole("button", { name: /Traccia/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Device tracciato/ })).not.toBeInTheDocument();
    expect(screen.getAllByText("Info IP").length).toBeGreaterThan(0);
    expect(screen.getByText("Selezione corrente")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Salva" }));
    await waitFor(() => expect(onUpdated).toHaveBeenCalled());
    expect(await screen.findByText("Scheda dispositivo aggiornata.")).toBeInTheDocument();
    expect(mocks.listSubjects).not.toHaveBeenCalled();
    expect(mocks.createSubject).not.toHaveBeenCalled();
  });

  test("renders full device detail, history and traffic summary", async () => {
    const { onClose } = renderModal("admin");
    await waitForDetail();

    expect(screen.getAllByText("PC Protocollo").length).toBeGreaterThan(0);
    expect(screen.getByText("PRN-PROT-01")).toBeInTheDocument();
    expect(screen.getByText("Fonte label: utente applicativo")).toBeInTheDocument();
    expect(screen.getByText("Apri pagina admin")).toHaveAttribute("href", "https://admin.example.local/");
    expect(screen.getByText("Profilo placeholder")).toBeInTheDocument();
    expect(screen.getByText("Snapshot #11")).toBeInTheDocument();
    expect(screen.getByText(/ultime 48 ore/)).toBeInTheDocument();
    expect(screen.getByText("2.0 KB")).toBeInTheDocument();
    expect(screen.getByText("150 KB")).toBeInTheDocument();
    expect(screen.getByText("8.8.8.8 · dns.google")).toBeInTheDocument();
    expect(screen.getByText("Etichetta non impostata")).toBeInTheDocument();
    expect(screen.getByText(/Label scan · 203.0.113.10 · 22/)).toBeInTheDocument();
    expect(screen.getByText(/Utente scan · 203.0.113.11 · porte n\/d/)).toBeInTheDocument();
    expect(screen.getByText(/host-scan · 203.0.113.12/)).toBeInTheDocument();
    expect(screen.getByText(/203.0.113.13 · 203.0.113.13/)).toBeInTheDocument();
    expect(screen.getByText("Allowed")).toBeInTheDocument();
    expect(screen.getByText("Denied")).toBeInTheDocument();
    expect(screen.getByText("Blocked")).toBeInTheDocument();
    expect(screen.getByText("Dropped")).toBeInTheDocument();
    expect(screen.getByText("Other")).toBeInTheDocument();
    expect(screen.getAllByText("Evento Sophos").length).toBe(2);
    expect(screen.getByText("Vpn / Session")).toBeInTheDocument();
    expect(screen.getByText(/^10\.0\.0\.7 → 10\.0\.0\.7 ·/)).toBeInTheDocument();
    expect(screen.getByText(/192\.168\.1\.10 → 8\.8\.8\.8 · dns\.google/)).toBeInTheDocument();
    expect(screen.getByText(/n\/d → 10.0.0.1/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("link", { name: "Apri pagina completa" }));
    fireEvent.click(screen.getByRole("button", { name: "Chiudi" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  test("renders fallbacks for sparse devices", async () => {
    mocks.getDevice.mockResolvedValue(
      makeDevice({
        assigned_user_id: null,
        ip_address: "192.168.1.20",
        mac_address: null,
        hostname: null,
        hostname_source: null,
        display_name: null,
        resolved_label: "",
        label_source: "hostname",
        lifecycle_state: "retired",
        asset_label: null,
        vendor: null,
        model_name: null,
        device_type: null,
        operating_system: null,
        dns_name: null,
        location_hint: null,
        notes: null,
        is_known_device: false,
        metadata_sources: null,
        is_monitored: false,
        open_ports: null,
        retired_at: null,
        assigned_user: null,
        last_scan_id: null,
        positions: [],
        scan_history: [],
        traffic_summary: null,
      }),
    );
    mocks.listAssignees.mockRejectedValue(new Error("boom"));
    renderModal("viewer");
    await waitForDetail();

    expect(screen.getAllByText("192.168.1.20").length).toBeGreaterThan(0);
    expect(screen.getByText("Nessuna label assegnata")).toBeInTheDocument();
    expect(screen.getByText("Fonte label: hostname")).toBeInTheDocument();
    expect(screen.queryByText("Apri pagina admin")).not.toBeInTheDocument();
    expect(screen.queryByText("Info IP")).not.toBeInTheDocument();
    expect(screen.getAllByText("Rotamato").length).toBeGreaterThan(0);
    expect(screen.getByText(/ultime 24 ore/)).toBeInTheDocument();
    expect(screen.getAllByText("0 B").length).toBe(2);
    expect(screen.getByText("Nessun peer osservato per il dispositivo nel periodo selezionato.")).toBeInTheDocument();
    expect(screen.getByText("Nessun evento Sophos correlato al dispositivo.")).toBeInTheDocument();
    expect(screen.getByText("Nessuna posizione registrata.")).toBeInTheDocument();
    expect(screen.getByText("Nessuno snapshot disponibile.")).toBeInTheDocument();
    expect(screen.getByText("Nessun utente assegnato")).toBeInTheDocument();
    expect(screen.getByText("Il device viene sganciato dall'utente e rimosso dal monitoraggio attivo.")).toBeInTheDocument();
  });

  test("covers header fallbacks, inactive user profile and empty traffic lists", async () => {
    mocks.getDevice.mockResolvedValue(
      makeDevice({
        resolved_label: "",
        display_name: null,
        hostname: "host-only",
        assigned_user: makeAssignee({ full_name: null, is_active: false, phone_extension: null }),
        traffic_summary: makeTrafficSummary({ top_peers: [], recent_events: [], last_observed_at: null }),
      }),
    );
    renderModal("admin");
    await waitForDetail();
    expect(screen.getAllByText("host-only").length).toBeGreaterThan(0);
    expect(screen.getByText("Inattivo")).toBeInTheDocument();
    expect(screen.getAllByText("mrossi").length).toBeGreaterThan(0);
  });

  test.each([
    ["resolved label", {}, "PC Protocollo"],
    ["display name", { resolved_label: "", display_name: "Nome display" }, "Nome display"],
    ["hostname", { resolved_label: "", display_name: null, hostname: "host-label" }, "host-label"],
    ["ip address", { resolved_label: "", display_name: null, hostname: null, ip_address: "10.0.0.9" }, "10.0.0.9"],
  ] as const)("uses the same %s label in the header and in the identity card", async (_case, overrides, expected) => {
    mocks.getDevice.mockResolvedValue(makeDevice(overrides));
    renderModal("viewer");
    await waitForDetail();
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(expected);
    expect(screen.getByText("Identità dispositivo").nextElementSibling?.textContent).toBe(expected);
  });

  test("shows header with display name fallback and device id while loading", async () => {
    let resolveDevice: (value: NetworkDevice) => void = () => undefined;
    mocks.getDevice.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveDevice = resolve;
        }),
    );
    renderModal("admin");
    expect(await screen.findByText("Caricamento dettaglio dispositivo.")).toBeInTheDocument();
    expect(screen.getByText("Dispositivo #42")).toBeInTheDocument();
    await act(async () => {
      resolveDevice(makeDevice({ resolved_label: "", display_name: "Solo display" }));
    });
    expect(screen.getAllByText("Solo display").length).toBeGreaterThan(0);
  });

  test("shows detail errors for Error and non-Error rejections", async () => {
    mocks.getDevice.mockRejectedValueOnce(new Error("Dettaglio KO"));
    const first = renderModal("admin");
    expect(await screen.findByText("Dettaglio KO")).toBeInTheDocument();
    first.unmount();

    mocks.getDevice.mockRejectedValueOnce("x");
    renderModal("admin");
    expect(await screen.findByText("Errore nel caricamento dettaglio dispositivo")).toBeInTheDocument();
  });

  test("searches, selects and removes the assignee and edits the form", async () => {
    mocks.updateDevice.mockResolvedValue(
      makeDevice({ display_name: null, assigned_user_id: null, asset_label: null, notes: null }),
    );
    renderModal("viewer");
    await waitForDetail();

    expect(screen.getAllByText("Mario Rossi").length).toBeGreaterThan(0);
    const search = screen.getByPlaceholderText("Cerca detentore per nome o username");
    fireEvent.change(search, { target: { value: "ma" } });
    expect(screen.getByText("Digita almeno 3 caratteri per filtrare l’elenco.")).toBeInTheDocument();
    expect(screen.getByText("Digita almeno 3 caratteri per vedere i risultati.")).toBeInTheDocument();

    fireEvent.change(search, { target: { value: "zzz" } });
    expect(screen.getByText("Nessun detentore corrisponde alla ricerca.")).toBeInTheDocument();

    fireEvent.change(search, { target: { value: "ver" } });
    const option = screen.getByRole("button", { name: /bverdi/ });
    expect(within(option).getByText(/inattivo/)).toBeInTheDocument();
    fireEvent.click(option);
    expect(screen.getAllByText("Selezionato").length).toBe(1);
    const currentSelection = () => within(screen.getByText("Selezione corrente").parentElement!);
    expect(currentSelection().getByText("bverdi")).toBeInTheDocument();

    fireEvent.change(search, { target: { value: "ross" } });
    expect(screen.getByRole("button", { name: /Mario Rossi/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Mario Rossi/ }));
    expect(screen.getAllByText("Mario Rossi").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "Rimuovi" }));
    expect(screen.getByRole("button", { name: "Rimuovi" })).toBeDisabled();
    // Senza id selezionato la selezione corrente ricade sull'assegnatario del dispositivo caricato.
    expect(currentSelection().getByText("Mario Rossi")).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText("Fallback se non esiste un utente associato"), { target: { value: "" } });
    fireEvent.change(screen.getByPlaceholderText("es. PRN-PROT-01"), { target: { value: "" } });
    fireEvent.change(screen.getByPlaceholderText("Annotazioni utili per riconoscere o gestire il dispositivo."), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "retired" } });
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "active" } });

    fireEvent.click(screen.getByRole("button", { name: "Salva" }));
    await waitFor(() =>
      expect(mocks.updateDevice).toHaveBeenCalledWith("token", 42, {
        display_name: null,
        lifecycle_state: "active",
        assigned_user_id: null,
        asset_label: null,
        notes: null,
        is_known_device: false,
      }),
    );
    expect(await screen.findByText("Scheda dispositivo aggiornata.")).toBeInTheDocument();
  });

  test("falls back to the device assignee when the selected id is not among assignees", async () => {
    mocks.getDevice.mockResolvedValue(makeDevice({ assigned_user_id: 99 }));
    mocks.listAssignees.mockResolvedValue([makeAssignee({ id: 10, username: "", full_name: "Zeta Senza Username" })]);
    renderModal("viewer");
    await waitForDetail();
    expect(screen.getAllByText("Mario Rossi").length).toBeGreaterThan(0);

    fireEvent.change(screen.getByPlaceholderText("Cerca detentore per nome o username"), { target: { value: "senza" } });
    expect(screen.getByRole("button", { name: /Zeta Senza Username/ })).toBeInTheDocument();
  });

  test("syncs the form from the loaded and the saved device, resetting the assignee search only on load", async () => {
    const onUpdated = vi.fn();
    const savedDevice = makeDevice({
      display_name: "Nome aggiornato",
      lifecycle_state: "retired",
      assigned_user_id: null,
      assigned_user: null,
      asset_label: null,
      notes: "Nota aggiornata",
      is_known_device: false,
    });
    mocks.updateDevice.mockResolvedValue(savedDevice);
    const view = render(
      <AppShellProvider currentUser={makeUser("viewer")} grantedSectionKeys={[]}>
        <NetworkDeviceModal token="token" deviceId={42} open onClose={vi.fn()} onUpdated={onUpdated} />
      </AppShellProvider>,
    );
    await waitForDetail();

    const displayInput = screen.getByPlaceholderText("Fallback se non esiste un utente associato");
    const assetInput = screen.getByPlaceholderText("es. PRN-PROT-01");
    const notesInput = screen.getByPlaceholderText("Annotazioni utili per riconoscere o gestire il dispositivo.");
    const searchInput = screen.getByPlaceholderText("Cerca detentore per nome o username");
    expect(displayInput).toHaveValue("PC Protocollo");
    expect(assetInput).toHaveValue("PRN-PROT-01");
    expect(notesInput).toHaveValue("Nota");
    expect(screen.getByRole("checkbox")).toBeChecked();
    expect(screen.getByRole("combobox")).toHaveValue("active");
    expect(searchInput).toHaveValue("");
    expect(within(screen.getByText("Selezione corrente").parentElement!).getByText("Mario Rossi")).toBeInTheDocument();

    fireEvent.change(searchInput, { target: { value: "ross" } });
    fireEvent.click(screen.getByRole("button", { name: "Salva" }));
    expect(await screen.findByText("Scheda dispositivo aggiornata.")).toBeInTheDocument();
    expect(onUpdated).toHaveBeenCalledWith(savedDevice);
    expect(displayInput).toHaveValue("Nome aggiornato");
    expect(assetInput).toHaveValue("");
    expect(notesInput).toHaveValue("Nota aggiornata");
    expect(screen.getByRole("checkbox")).not.toBeChecked();
    expect(screen.getByRole("combobox")).toHaveValue("retired");
    expect(searchInput).toHaveValue("ross");
    expect(searchInput).toBeDisabled();
    expect(screen.getByText("Nessun utente assegnato")).toBeInTheDocument();
    expect(screen.getByText("Il device viene sganciato dall'utente e rimosso dal monitoraggio attivo.")).toBeInTheDocument();

    mocks.getDevice.mockResolvedValue(
      makeDevice({ id: 43, display_name: null, asset_label: "LBL-43", notes: null, assigned_user_id: 9, is_known_device: true }),
    );
    view.rerender(
      <AppShellProvider currentUser={makeUser("viewer")} grantedSectionKeys={[]}>
        <NetworkDeviceModal token="token" deviceId={43} open onClose={vi.fn()} onUpdated={onUpdated} />
      </AppShellProvider>,
    );
    await waitFor(() => expect(screen.getByPlaceholderText("es. PRN-PROT-01")).toHaveValue("LBL-43"));
    expect(mocks.getDevice).toHaveBeenLastCalledWith("token", 43);
    expect(screen.getByPlaceholderText("Fallback se non esiste un utente associato")).toHaveValue("");
    expect(screen.getByPlaceholderText("Annotazioni utili per riconoscere o gestire il dispositivo.")).toHaveValue("");
    expect(screen.getByPlaceholderText("Cerca detentore per nome o username")).toHaveValue("");
    expect(screen.getByRole("checkbox")).toBeChecked();
    expect(screen.getByRole("combobox")).toHaveValue("active");
    expect(within(screen.getByText("Selezione corrente").parentElement!).getByText("Anna Zeta")).toBeInTheDocument();
  });

  test("saves with assignee, retired state and handles save errors", async () => {
    let resolveUpdate: (value: NetworkDevice) => void = () => undefined;
    mocks.updateDevice.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveUpdate = resolve;
        }),
    );
    renderModal("viewer");
    await waitForDetail();

    fireEvent.click(screen.getByRole("button", { name: "Salva" }));
    expect(await screen.findByRole("button", { name: "Salvataggio..." })).toBeDisabled();
    await act(async () => {
      resolveUpdate(makeDevice({ assigned_user_id: 7 }));
    });
    expect(mocks.updateDevice).toHaveBeenLastCalledWith("token", 42, expect.objectContaining({ assigned_user_id: 7 }));
    expect(await screen.findByText("Scheda dispositivo aggiornata.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Sgancia utente" }));
    fireEvent.click(screen.getByRole("button", { name: "Segna come rotamato" }));
    mocks.updateDevice.mockRejectedValueOnce(new Error("Salvataggio KO"));
    fireEvent.click(screen.getByRole("button", { name: "Salva" }));
    await waitFor(() =>
      expect(mocks.updateDevice).toHaveBeenLastCalledWith(
        "token",
        42,
        expect.objectContaining({ lifecycle_state: "retired", assigned_user_id: null }),
      ),
    );
    expect(await screen.findByText("Salvataggio KO")).toBeInTheDocument();

    mocks.updateDevice.mockRejectedValueOnce("x");
    fireEvent.click(screen.getByRole("button", { name: "Salva" }));
    expect(await screen.findByText("Errore salvataggio dispositivo")).toBeInTheDocument();
  });
});
