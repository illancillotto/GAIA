import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import NetworkVpnBypassPage from "@/app/network/vpn-bypass/page";
import { AppShellProvider } from "@/components/layout/app-shell-context";
import type {
  CurrentUser,
  NetworkAlert,
  NetworkArpTimelineItem,
  NetworkDetectionWatchlistRule,
  NetworkTrackedSubject,
  NetworkTrackedSubjectActivityEvent,
  NetworkTrackedSubjectActivitySummary,
  NetworkVpnBypassSummary,
} from "@/types/api";

// F06a: la console VPN / Proxy Bypass e riservata ad admin e super_admin.
// Per gli altri ruoli non deve partire alcuna chiamata alle API di tracking.

const mocks = vi.hoisted(() => ({
  role: "admin" as string,
  getSummary: vi.fn(),
  listSubjects: vi.fn(),
  getAlerts: vi.fn(),
  getWatchlist: vi.fn(),
  getArpTimeline: vi.fn(),
  createRule: vi.fn(),
  updateRule: vi.fn(),
}));

vi.mock("@/components/network/network-module-page", () => ({
  NetworkModulePage: ({
    children,
    title,
  }: {
    children: (context: { token: string; currentUser: CurrentUser; grantedSectionKeys: string[] }) => ReactNode;
    title: string;
  }) => {
    const currentUser = {
      id: 1,
      username: "operatore",
      email: "operatore@example.local",
      role: mocks.role,
      is_active: true,
      module_ruolo: false,
      module_presenze: false,
      enabled_modules: ["rete"],
    } as unknown as CurrentUser;
    return (
      <AppShellProvider currentUser={currentUser} grantedSectionKeys={[]}>
        <main>
          <h1>{title}</h1>
          {children({ token: "token", currentUser, grantedSectionKeys: [] })}
        </main>
      </AppShellProvider>
    );
  },
}));

// Il filtro rischio espone anche un valore fuori catalogo per caratterizzare il fallback dell'etichetta.
vi.mock("@/components/network/filter-pill-group", () => ({
  FilterPillGroup: ({
    options,
    onChange,
  }: {
    options: readonly { value: string; label: string }[];
    onChange: (value: string) => void;
  }) => (
    <div>
      {options.map((option) => (
        <button key={option.value} type="button" onClick={() => onChange(option.value)}>
          pill:{option.label}
        </button>
      ))}
      <button type="button" onClick={() => onChange(`unknown-${options.length}`)}>
        pill:unknown-{options.length}
      </button>
    </div>
  ),
}));

vi.mock("@/lib/api", () => ({
  getNetworkVpnBypassSummary: (...args: unknown[]) => mocks.getSummary(...args),
  listNetworkTrackedSubjects: (...args: unknown[]) => mocks.listSubjects(...args),
  getNetworkAlerts: (...args: unknown[]) => mocks.getAlerts(...args),
  getNetworkDetectionWatchlist: (...args: unknown[]) => mocks.getWatchlist(...args),
  getNetworkVpnBypassArpTimeline: (...args: unknown[]) => mocks.getArpTimeline(...args),
  createNetworkDetectionWatchlistRule: (...args: unknown[]) => mocks.createRule(...args),
  updateNetworkDetectionWatchlistRule: (...args: unknown[]) => mocks.updateRule(...args),
}));

function makeEvent(overrides: Partial<NetworkTrackedSubjectActivityEvent> = {}): NetworkTrackedSubjectActivityEvent {
  return {
    id: 1,
    firewall_id: 1,
    device_id: null,
    event_type: "firewall.web.blocked",
    severity: "info",
    protocol: "TCP",
    src_ip: "10.0.0.5",
    src_device_label: "PC Mario",
    dst_ip: "8.8.8.8",
    dst_device_label: null,
    domain: null,
    url: null,
    bytes_in: 0,
    bytes_out: 0,
    matched_on: "src_ip",
    matched_value: "10.0.0.5",
    detection_tags: [],
    observed_at: "2026-10-01T10:00:00Z",
    ...overrides,
  };
}

function makeSummary(overrides: Partial<NetworkTrackedSubjectActivitySummary> = {}): NetworkTrackedSubjectActivitySummary {
  return {
    window_hours: 168,
    total_events: 0,
    allowed_events: 0,
    blocked_events: 0,
    suspicious_events: 0,
    vpn_suspected_events: 0,
    proxy_suspected_events: 0,
    tor_suspected_events: 0,
    encrypted_dns_events: 0,
    bytes_in: 0,
    bytes_out: 0,
    last_observed_at: null,
    top_detection_tags: [],
    recent_events: [],
    ...overrides,
  };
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
    created_by_username: null,
    created_at: "2026-10-01T00:00:00Z",
    updated_at: "2026-10-01T00:00:00Z",
    activity_summary: makeSummary(),
    scan_history: [],
    ...overrides,
  };
}

function makeScan(ip: string, mac: string | null, scanId: number) {
  return {
    scan_id: scanId,
    observed_at: `2026-10-0${scanId}T08:00:00Z`,
    status: "online",
    hostname: null,
    ip_address: ip,
    mac_address: mac,
    open_ports: null,
  };
}

function makeAlert(overrides: Partial<NetworkAlert> = {}): NetworkAlert {
  return {
    id: 1,
    device_id: null,
    scan_id: null,
    assigned_to_user_id: null,
    assigned_to_username: null,
    assigned_to_full_name: null,
    alert_type: "VPN_BYPASS_SUSPECTED",
    severity: "high",
    status: "open",
    verification_status: "pending",
    title: "Alert",
    message: "Dettaglio alert",
    verification_notes: null,
    created_at: "2026-10-01T00:00:00Z",
    reviewed_at: null,
    acknowledged_at: null,
    ...overrides,
  };
}

function makeRule(overrides: Partial<NetworkDetectionWatchlistRule> = {}): NetworkDetectionWatchlistRule {
  return {
    id: 1,
    category: "vpn",
    rule_mode: "detect",
    match_type: "keyword",
    pattern: "nordvpn",
    label: null,
    notes: null,
    is_active: true,
    created_at: "2026-10-01T00:00:00Z",
    updated_at: "2026-10-01T00:00:00Z",
    ...overrides,
  };
}

function makeArp(overrides: Partial<NetworkArpTimelineItem> = {}): NetworkArpTimelineItem {
  return {
    scope_key: "device:10",
    scope_type: "device",
    device_id: 10,
    resolved_label: "Laptop ARP",
    primary_ip_address: "10.0.0.5",
    primary_mac_address: "aa:aa",
    first_observed_at: "2026-10-01T00:00:00Z",
    last_observed_at: "2026-10-02T00:00:00Z",
    observations_count: 3,
    online_appearances: 2,
    offline_appearances: 1,
    distinct_ip_addresses: ["10.0.0.5", "10.0.0.6"],
    distinct_mac_addresses: ["aa:aa"],
    rapid_reappearances: 0,
    suspicious_reasons: [],
    observations: [],
    ...overrides,
  };
}

const SUMMARY: NetworkVpnBypassSummary = {
  total_subjects: 4,
  vpn_subjects: 2,
  proxy_subjects: 1,
  tor_subjects: 1,
  encrypted_dns_subjects: 1,
  total_suspicious_events: 12,
  open_alerts: 3,
  transient_device_alerts: 0,
  arp_ephemeral_alerts: 1,
  arp_identity_alerts: 0,
  arp_spoofing_alerts: 1,
  watchlist_rules: 2,
};

const S1_EVENTS = [
  makeEvent({
    id: 101,
    event_type: "firewall.web_filter.blocked",
    url: "https://vpn.example/login",
    domain: "vpn.example",
    detection_tags: ["vpn_suspected", "custom_tag"],
  }),
  makeEvent({ id: 102, event_type: "firewall.dns", url: "https://raw.example/x", domain: null, protocol: null, detection_tags: ["encrypted_dns"] }),
  makeEvent({ id: 103, event_type: "", domain: "proxy.example", dst_ip: "1.1.1.1", src_device_label: null, detection_tags: ["proxy_suspected"] }),
  makeEvent({ id: 104, domain: "only-domain.example", dst_ip: null, src_device_label: null, src_ip: null }),
  makeEvent({ id: 105, dst_device_label: "Server interno", dst_ip: "10.0.0.9", detection_tags: ["wireguard_port"] }),
  makeEvent({ id: 106, dst_device_label: "Host noto", dst_ip: null, detection_tags: ["tor_suspected"] }),
  makeEvent({ id: 107, dst_ip: "9.9.9.9", detection_tags: ["vpn_port"] }),
  makeEvent({ id: 108, dst_ip: null }),
];

const S1 = makeSubject({
  id: 1,
  entity_type: "ip",
  value: "10.0.0.5",
  normalized_value: "10.0.0.5",
  resolved_label: 'Laptop "A"',
  device_id: 10,
  activity_summary: makeSummary({
    suspicious_events: 5,
    vpn_suspected_events: 3,
    proxy_suspected_events: 0,
    tor_suspected_events: 1,
    encrypted_dns_events: 2,
    top_detection_tags: ["vpn_suspected", "encrypted_dns", "custom_tag"],
    recent_events: S1_EVENTS,
  }),
  scan_history: [
    makeScan("10.0.0.5", "aa:aa", 1),
    makeScan("10.0.0.5", "bb:bb", 2),
    makeScan("10.0.0.5", null, 3),
    makeScan("10.0.0.7", "cc:cc", 4),
  ],
});

const S2 = makeSubject({
  id: 2,
  entity_type: "device",
  value: "10.0.0.6",
  resolved_label: "Desktop B",
  device_id: 11,
  activity_summary: makeSummary({ suspicious_events: 2, vpn_suspected_events: 1 }),
  scan_history: [makeScan("10.0.0.6", "dd:dd", 1)],
});

const S3 = makeSubject({
  id: 3,
  entity_type: "device",
  value: "10.0.0.8",
  resolved_label: "Tablet C",
  device_id: 12,
  activity_summary: makeSummary({ suspicious_events: 2 }),
  scan_history: undefined as unknown as NetworkTrackedSubject["scan_history"],
});

const S4 = makeSubject({
  id: 4,
  entity_type: "domain",
  value: "proxy.example",
  resolved_label: "proxy.example",
  activity_summary: makeSummary({ suspicious_events: 4, proxy_suspected_events: 2 }),
});

const S5 = makeSubject({
  id: 5,
  entity_type: "device",
  value: "10.0.0.20",
  resolved_label: "Device senza attivita",
  device_id: 13,
  activity_summary: null,
  scan_history: [makeScan("10.0.0.20", null, 5)],
});

const S6 = makeSubject({
  id: 6,
  entity_type: "url",
  value: "https://hidden.example",
  resolved_label: "",
  activity_summary: {
    vpn_suspected_events: 2,
  } as unknown as NetworkTrackedSubjectActivitySummary,
});

const S7 = makeSubject({
  id: 7,
  entity_type: "domain",
  value: "",
  resolved_label: "dns.example",
  activity_summary: makeSummary({
    suspicious_events: 4,
    encrypted_dns_events: 1,
    vpn_suspected_events: undefined as unknown as number,
  }),
});

const ALERTS = [
  makeAlert({ id: 1, alert_type: "VPN_BYPASS_TRANSIENT_DEVICE", device_id: 10, title: "Transient S1", message: null }),
  makeAlert({ id: 2, alert_type: "VPN_BYPASS_TRANSIENT_DEVICE", device_id: 999, title: "Transient orfano" }),
  makeAlert({ id: 3, alert_type: "VPN_BYPASS_TRANSIENT_DEVICE", device_id: null, title: "Transient senza device" }),
  makeAlert({ id: 4, alert_type: "ARP_IP_ROTATION_SUSPECTED", title: "Rotazione IP" }),
  makeAlert({ id: 5, alert_type: "VPN_BYPASS_SUSPECTED", status: "closed", title: "Chiuso" }),
  makeAlert({ id: 6, alert_type: "DEVICE_OFFLINE", title: "Offline generico" }),
  makeAlert({ id: 7, alert_type: "VPN_BYPASS_TRANSIENT_DEVICE", device_id: 12, title: "Transient S3" }),
  makeAlert({ id: 8, alert_type: "VPN_BYPASS_TRANSIENT_DEVICE", device_id: 13, title: "Transient S5" }),
  makeAlert({ id: 9, alert_type: "ARP_EPHEMERAL_DEVICE", title: "ARP effimero" }),
  makeAlert({ id: 10, alert_type: "ARP_MAC_CHANGE_SUSPECTED", title: "MAC cambiato" }),
];

const ARP = [
  makeArp({
    scope_key: "device:10",
    suspicious_reasons: ["same_mac_multiple_ips", "same_ip_multiple_macs", "rapid_reappearances", "weird_reason"],
    observations: [
      {
        observed_at: "2026-10-01T00:00:00Z",
        scan_id: 1,
        device_id: 10,
        ip_address: "10.0.0.5",
        mac_address: "aa:aa",
        status: "online",
        resolved_label: null,
        hostname: "laptop-a",
      },
      {
        observed_at: "2026-10-01T01:00:00Z",
        scan_id: 2,
        device_id: 10,
        ip_address: "10.0.0.6",
        mac_address: null,
        status: "offline",
        resolved_label: null,
        hostname: null,
      },
    ],
  }),
  makeArp({
    scope_key: "ip:10.0.0.77",
    scope_type: "ip",
    device_id: null,
    resolved_label: null,
    primary_ip_address: null,
    primary_mac_address: null,
    distinct_ip_addresses: [],
    distinct_mac_addresses: [],
    rapid_reappearances: 2,
  }),
  makeArp({
    scope_key: "ip:10.0.0.78",
    device_id: null,
    resolved_label: null,
    primary_ip_address: "10.0.0.78",
    suspicious_reasons: ["same_ip_multiple_macs"],
  }),
  makeArp({ scope_key: "ip:quiet", rapid_reappearances: 0, suspicious_reasons: [] }),
];

const RULES = [
  makeRule({ id: 1, rule_mode: "detect", label: null, pattern: "nordvpn", is_active: true }),
  makeRule({ id: 2, rule_mode: "allow", label: "Whitelist corp", pattern: "corp.example", is_active: false }),
];

function primeAdminData() {
  mocks.getSummary.mockResolvedValue(SUMMARY);
  mocks.listSubjects.mockResolvedValue([S1, S2, S3, S4, S5, S6, S7]);
  mocks.getAlerts.mockResolvedValue(ALERTS);
  mocks.getWatchlist.mockResolvedValue(RULES);
  mocks.getArpTimeline.mockResolvedValue(ARP);
}

function allApiMocks() {
  return [
    mocks.getSummary,
    mocks.listSubjects,
    mocks.getAlerts,
    mocks.getWatchlist,
    mocks.getArpTimeline,
    mocks.createRule,
    mocks.updateRule,
  ];
}

function subjectCard(label: string) {
  const card = screen
    .getAllByText(label)
    .map((element) => element.closest("article"))
    .find((article) => article !== null && within(article).queryByRole("button", { name: "Apri tracking" }) !== null);
  return card as HTMLElement;
}

function riskCounterTiles(container: HTMLElement) {
  const grid = container.querySelector("div.md\\:grid-cols-4") as HTMLElement;
  return Array.from(grid.children).map((tile) => {
    const [label, value] = Array.from(tile.children);
    return {
      childCount: tile.children.length,
      tileClass: tile.className,
      label: label.textContent,
      labelClass: label.className,
      value: value.textContent,
      valueClass: value.className,
    };
  });
}

function expectedRiskCounterTiles(values: [string, string, string, string], tileClass: string, valueClass: string) {
  return ["VPN", "Proxy", "Tor", "Encrypted DNS"].map((label, index) => ({
    childCount: 2,
    tileClass,
    label,
    labelClass: "text-[11px] uppercase tracking-[0.14em] text-gray-400",
    value: values[index],
    valueClass,
  }));
}

const CARD_COUNTER_TILE = "rounded-2xl border border-[#E6F0EA] bg-[#FAFCFA] px-3 py-3 text-sm";
const CARD_COUNTER_VALUE = "mt-2 font-semibold text-gray-950";
const MODAL_COUNTER_TILE = "rounded-2xl border border-[#E6F0EA] bg-[#FAFCFA] px-4 py-4";
const MODAL_COUNTER_VALUE = "mt-2 text-xl font-semibold text-gray-950";

async function renderLoaded() {
  render(<NetworkVpnBypassPage />);
  await screen.findByText("Transient S1");
}

beforeEach(() => {
  mocks.role = "admin";
  for (const mock of allApiMocks()) {
    mock.mockReset();
  }
  primeAdminData();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("NetworkVpnBypassPage access", () => {
  test.each(["viewer", "operator", "hr_manager"])("%s sees the admin-only notice and no API call is made", async (role) => {
    mocks.role = role;
    render(<NetworkVpnBypassPage />);

    expect(screen.getByText("Tracking rete riservato agli amministratori")).toBeInTheDocument();
    expect(screen.queryByText("Segnali operativi di tentativi di aggiramento dei blocchi.")).not.toBeInTheDocument();
    await Promise.resolve();
    for (const mock of allApiMocks()) {
      expect(mock).not.toHaveBeenCalled();
    }
  });

  test.each(["admin", "super_admin"])("%s loads the console through the tracking APIs", async (role) => {
    mocks.role = role;
    await renderLoaded();

    expect(screen.queryByText("Tracking rete riservato agli amministratori")).not.toBeInTheDocument();
    expect(mocks.getSummary).toHaveBeenCalledWith("token", { windowHours: 168 });
    expect(mocks.listSubjects).toHaveBeenCalledWith("token", { windowHours: 168, includeInactive: false, includeInferred: true });
    expect(mocks.getAlerts).toHaveBeenCalledWith("token");
    expect(mocks.getWatchlist).toHaveBeenCalledWith("token");
    expect(mocks.getArpTimeline).toHaveBeenCalledWith("token", { windowHours: 168, limit: 10 });
  });
});

describe("NetworkVpnBypassPage console", () => {
  test("renders KPIs, subjects, alerts, ARP timeline and watchlist", async () => {
    await renderLoaded();

    // Alert filtrati: solo tipi bypass/ARP, solo aperti.
    expect(screen.queryByText("Offline generico")).not.toBeInTheDocument();
    expect(screen.queryByText("Chiuso")).not.toBeInTheDocument();
    expect(screen.getByText("8 alert aperti")).toBeInTheDocument();
    expect(screen.getByText("Nessun dettaglio.")).toBeInTheDocument();
    expect(screen.getByText("Transient orfano")).toBeInTheDocument();
    expect(screen.getAllByText("Timeline caso")).toHaveLength(3);
    expect(screen.getAllByText(/Ultimo seen in rete:/, { selector: "span" })).toHaveLength(2);

    // ARP: 3 voci sospette su 4.
    expect(screen.getByText("3 anomalie ARP")).toBeInTheDocument();
    expect(screen.getByText("Stesso MAC su IP multipli")).toBeInTheDocument();
    expect(screen.getAllByText("Stesso IP con MAC multipli").length).toBeGreaterThan(0);
    expect(screen.getByText("Ricomparse rapide", { selector: "span" })).toBeInTheDocument();
    expect(screen.getByText("weird_reason")).toBeInTheDocument();
    expect(screen.getByText("priorita alta")).toBeInTheDocument();
    expect(screen.getByText("ip:10.0.0.77")).toBeInTheDocument();
    expect(screen.getByText("laptop-a")).toBeInTheDocument();
    expect(screen.getAllByText("richiede correlazione manuale").length).toBe(2);

    // Watchlist.
    expect(screen.getByText("1 regole detect")).toBeInTheDocument();
    expect(screen.getByText("1 whitelist")).toBeInTheDocument();
    expect(screen.getByText("Whitelist corp")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Riattiva" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Disattiva" })).toBeInTheDocument();

    // Target: tracked prima degli untracked, ordinati per segnali.
    expect(screen.getByText("Tracked Device")).toBeInTheDocument();
    expect(screen.getByText("Target Esterni / Untracked")).toBeInTheDocument();
    expect(screen.getAllByText('Laptop "A"').length).toBeGreaterThan(0);
    expect(screen.getByText("10.0.0.5 · aa:aa (ex bb:bb)")).toBeInTheDocument();
    expect(screen.getByText("MAC aa:aa (ex bb:bb)")).toBeInTheDocument();
    expect(screen.getByText("10.0.0.6 · dd:dd")).toBeInTheDocument();
    expect(screen.getByText("MAC dd:dd")).toBeInTheDocument();
    expect(screen.getByText("10.0.0.8")).toBeInTheDocument();
    expect(screen.getByText("custom_tag")).toBeInTheDocument();
    expect(screen.getByText("Tutti i segnali")).toBeInTheDocument();
    expect(screen.getByText("Tracked + untracked")).toBeInTheDocument();
    expect(screen.getByText("5 segnali nella finestra corrente")).toBeInTheDocument();
    expect(screen.getAllByText("attivo").length).toBeGreaterThan(0);
  });

  test("filters by risk and scope, including empty states and fallback label", async () => {
    await renderLoaded();

    fireEvent.click(screen.getByRole("button", { name: "pill:Proxy" }));
    expect(screen.getByText("Filtro Proxy")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "pill:Solo tracked" }));
    expect(screen.getByText("Solo tracked")).toBeInTheDocument();
    expect(screen.getByText("Nessun tracked sospetto")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "pill:Tor" }));
    fireEvent.click(screen.getByRole("button", { name: "pill:Solo untracked" }));
    expect(screen.getByText("Solo untracked")).toBeInTheDocument();
    expect(screen.getByText("Nessun untracked sospetto")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "pill:Encrypted DNS" }));
    expect(screen.getByText("Filtro Encrypted DNS")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "pill:VPN" }));
    expect(screen.getByText("Filtro VPN")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "pill:unknown-5" }));
    expect(screen.getByText("Filtro unknown-5")).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("button", { name: "pill:Tutti" })[0]);
    expect(screen.getByText("Tutti i segnali")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "pill:Tutti" })[1]);
    expect(screen.getByText("Tracked + untracked")).toBeInTheDocument();
  });

  test("exports the suspicious subjects as CSV", async () => {
    const createObjectURL = vi.fn(() => "blob:csv");
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: createObjectURL });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: revokeObjectURL });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);

    await renderLoaded();
    fireEvent.click(screen.getByRole("button", { name: "pill:VPN" }));
    fireEvent.click(screen.getByRole("button", { name: "Esporta CSV" }));

    expect(createObjectURL).toHaveBeenCalledTimes(1);
    const blob = (createObjectURL.mock.calls[0] as unknown as [Blob])[0];
    const text = await blob.text();
    expect(text.split("\n")[0]).toBe(
      "subject_id,entity_type,label,value,suspicious_events,vpn_events,proxy_events,tor_events,encrypted_dns_events,top_tags",
    );
    expect(text).toContain('1,ip,"Laptop ""A""","10.0.0.5",5,3,0,1,2,"vpn_suspected | encrypted_dns | custom_tag"');
    expect(text).toContain('6,url,"","https://hidden.example",0,2,0,0,0,""');
    expect(click).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:csv");

    fireEvent.click(screen.getAllByRole("button", { name: "pill:Tutti" })[0]);
    fireEvent.click(screen.getByRole("button", { name: "Esporta CSV" }));
    const allText = await ((createObjectURL.mock.calls[1] as unknown as [Blob])[0]).text();
    expect(allText).toContain('7,domain,"dns.example","",4,0,0,0,1,""');
  });

  test("toggles watchlist rules and reports failures", async () => {
    await renderLoaded();

    mocks.updateRule.mockResolvedValueOnce(makeRule({ id: 1, is_active: false }));
    fireEvent.click(screen.getByRole("button", { name: "Disattiva" }));
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Riattiva" })).toHaveLength(2));
    expect(mocks.updateRule).toHaveBeenCalledWith("token", 1, { is_active: false });

    mocks.updateRule.mockRejectedValueOnce(new Error("Toggle KO"));
    fireEvent.click(screen.getAllByRole("button", { name: "Riattiva" })[0]);
    expect(await screen.findByText("Toggle KO")).toBeInTheDocument();

    mocks.updateRule.mockRejectedValueOnce("boom");
    fireEvent.click(screen.getAllByRole("button", { name: "Riattiva" })[1]);
    expect(await screen.findByText("Errore aggiornamento watchlist")).toBeInTheDocument();
  });

  test("creates watchlist rules with validation and failures", async () => {
    await renderLoaded();

    fireEvent.click(screen.getByRole("button", { name: "Aggiungi regola" }));
    expect(screen.getByText("Inserisci un pattern watchlist.")).toBeInTheDocument();

    const [categorySelect, modeSelect, matchSelect] = screen.getAllByRole("combobox");
    fireEvent.change(categorySelect, { target: { value: "tor" } });
    fireEvent.change(modeSelect, { target: { value: "allow" } });
    fireEvent.change(matchSelect, { target: { value: "domain" } });
    fireEvent.change(screen.getByPlaceholderText("Pattern da monitorare"), { target: { value: "  tor.example  " } });
    fireEvent.change(screen.getByPlaceholderText("Label operativa opzionale"), { target: { value: "  Tor exit  " } });

    let resolveCreate: (rule: NetworkDetectionWatchlistRule) => void = () => undefined;
    mocks.createRule.mockReturnValueOnce(
      new Promise<NetworkDetectionWatchlistRule>((resolve) => {
        resolveCreate = resolve;
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Aggiungi regola" }));
    expect(await screen.findByRole("button", { name: "Salvataggio..." })).toBeDisabled();
    resolveCreate(makeRule({ id: 3, category: "tor", rule_mode: "allow", match_type: "domain", pattern: "tor.example", label: "Tor exit" }));
    expect(await screen.findByText("Tor exit")).toBeInTheDocument();
    expect(mocks.createRule).toHaveBeenCalledWith("token", {
      category: "tor",
      rule_mode: "allow",
      match_type: "domain",
      pattern: "tor.example",
      label: "Tor exit",
      is_active: true,
    });
    expect(screen.queryByText("Inserisci un pattern watchlist.")).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText("Pattern da monitorare")).toHaveValue("");

    fireEvent.change(screen.getByPlaceholderText("Pattern da monitorare"), { target: { value: "x" } });
    mocks.createRule.mockRejectedValueOnce(new Error("Create KO"));
    fireEvent.click(screen.getByRole("button", { name: "Aggiungi regola" }));
    expect(await screen.findByText("Create KO")).toBeInTheDocument();
    expect(mocks.createRule).toHaveBeenLastCalledWith("token", expect.objectContaining({ label: null, rule_mode: "detect" }));

    mocks.createRule.mockRejectedValueOnce("boom");
    fireEvent.click(screen.getByRole("button", { name: "Aggiungi regola" }));
    expect(await screen.findByText("Errore creazione regola watchlist")).toBeInTheDocument();
  });

  test("opens and closes the tracking modal for a tracked device", async () => {
    await renderLoaded();

    fireEvent.click(screen.getAllByRole("button", { name: "Apri tracking" })[0]);
    const dialogTitle = screen.getByText("Tracking rapido");
    const modal = dialogTitle.closest("div.max-h-\\[92vh\\]") as HTMLElement;
    const scoped = within(modal);
    expect(scoped.getByText("MAC: aa:aa (ex bb:bb)")).toBeInTheDocument();
    expect(scoped.getByText("Tracked")).toBeInTheDocument();
    expect(scoped.getByText("5 segnali")).toBeInTheDocument();
    expect(scoped.getByText("URL completa: https://vpn.example/login")).toBeInTheDocument();
    expect(scoped.getByText("https://raw.example/x")).toBeInTheDocument();
    expect(scoped.getByText("Dominio risolto verso 1.1.1.1")).toBeInTheDocument();
    expect(scoped.getByText("Dominio osservato nel traffico web")).toBeInTheDocument();
    expect(scoped.getByText("Host interno o noto: 10.0.0.9")).toBeInTheDocument();
    expect(scoped.getByText("Host interno noto")).toBeInTheDocument();
    expect(scoped.getByText("Destinazione IP osservata nel traffico")).toBeInTheDocument();
    expect(scoped.getByText("Destinazione non presente nell'evento")).toBeInTheDocument();
    expect(scoped.getByText("Web filter")).toBeInTheDocument();
    expect(scoped.getAllByText("Evento").length).toBeGreaterThan(1);
    expect(scoped.getAllByText("n/d").length).toBeGreaterThan(0);
    expect(scoped.getByText("10.0.0.7 · cc:cc")).toBeInTheDocument();

    fireEvent.click(dialogTitle);
    expect(screen.getByText("Tracking rapido")).toBeInTheDocument();
    fireEvent.click(scoped.getByRole("button", { name: "Chiudi" }));
    expect(screen.queryByText("Tracking rapido")).not.toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("button", { name: "Apri tracking" })[1]);
    expect(screen.getByText("MAC: dd:dd")).toBeInTheDocument();
    const overlay = screen.getByText("Tracking rapido").closest("div.fixed") as HTMLElement;
    fireEvent.click(overlay);
    expect(screen.queryByText("Tracking rapido")).not.toBeInTheDocument();
  });

  test("shows subject address and MAC labels in cards and modal for tracked without MAC history and untracked", async () => {
    mocks.listSubjects.mockResolvedValueOnce([S4, { ...S5, activity_summary: makeSummary({ suspicious_events: 1 }) }]);
    await renderLoaded();

    const trackedCard = subjectCard("Device senza attivita");
    expect(within(trackedCard).getByText("Tracked device")).toBeInTheDocument();
    expect(within(trackedCard).getByText("10.0.0.20")).toBeInTheDocument();
    expect(within(trackedCard).queryByText(/^MAC /)).not.toBeInTheDocument();
    const proxyCard = subjectCard("proxy.example");
    expect(within(proxyCard).getByText("Untracked")).toBeInTheDocument();
    expect(within(proxyCard).getAllByText("proxy.example")).toHaveLength(2);
    expect(within(proxyCard).queryByText(/^MAC /)).not.toBeInTheDocument();

    fireEvent.click(within(trackedCard).getByRole("button", { name: "Apri tracking" }));
    const trackedModal = within(screen.getByText("Tracking rapido").closest("div.max-h-\\[92vh\\]") as HTMLElement);
    expect(trackedModal.getByRole("heading", { level: 2, name: "Device senza attivita" })).toBeInTheDocument();
    expect(trackedModal.getByText("Tracked")).toBeInTheDocument();
    // Indirizzo nell'header e nello storico rete, senza riga MAC.
    expect(trackedModal.getAllByText("10.0.0.20")).toHaveLength(2);
    expect(trackedModal.queryByText(/^MAC:/)).not.toBeInTheDocument();
    fireEvent.click(trackedModal.getByRole("button", { name: "Chiudi" }));

    fireEvent.click(within(proxyCard).getByRole("button", { name: "Apri tracking" }));
    const proxyModal = within(screen.getByText("Tracking rapido").closest("div.max-h-\\[92vh\\]") as HTMLElement);
    expect(proxyModal.getAllByText("proxy.example")).toHaveLength(2);
    expect(proxyModal.getByText("Untracked")).toBeInTheDocument();
    expect(proxyModal.queryByText(/^MAC:/)).not.toBeInTheDocument();
  });

  test("shows the VPN, Proxy, Tor and Encrypted DNS counters in cards and modal, defaulting missing values to 0", async () => {
    await renderLoaded();

    const cases: Array<[string, [string, string, string, string]]> = [
      ['Laptop "A"', ["3", "0", "1", "2"]],
      ["dns.example", ["0", "0", "0", "1"]],
    ];
    for (const [label, values] of cases) {
      const card = subjectCard(label);
      expect(riskCounterTiles(card)).toEqual(expectedRiskCounterTiles(values, CARD_COUNTER_TILE, CARD_COUNTER_VALUE));
      fireEvent.click(within(card).getByRole("button", { name: "Apri tracking" }));
      const modal = screen.getByText("Tracking rapido").closest("div.max-h-\\[92vh\\]") as HTMLElement;
      expect(riskCounterTiles(modal)).toEqual(expectedRiskCounterTiles(values, MODAL_COUNTER_TILE, MODAL_COUNTER_VALUE));
      fireEvent.click(within(modal).getByRole("button", { name: "Chiudi" }));
    }

    fireEvent.click(screen.getByRole("button", { name: "pill:VPN" }));
    const hiddenCard = subjectCard("https://hidden.example");
    expect(riskCounterTiles(hiddenCard)).toEqual(expectedRiskCounterTiles(["2", "0", "0", "0"], CARD_COUNTER_TILE, CARD_COUNTER_VALUE));
    fireEvent.click(within(hiddenCard).getByRole("button", { name: "Apri tracking" }));
    const hiddenModal = screen.getByText("Tracking rapido").closest("div.max-h-\\[92vh\\]") as HTMLElement;
    expect(riskCounterTiles(hiddenModal)).toEqual(expectedRiskCounterTiles(["2", "0", "0", "0"], MODAL_COUNTER_TILE, MODAL_COUNTER_VALUE));
  });

  test("opens the tracking modal for an untracked subject with partial counters", async () => {
    await renderLoaded();
    fireEvent.click(screen.getAllByRole("button", { name: "Apri tracking" })[4]);

    const modal = screen.getByText("Tracking rapido").closest("div.max-h-\\[92vh\\]") as HTMLElement;
    const scoped = within(modal);
    expect(scoped.getByText("dns.example")).toBeInTheDocument();
    expect(scoped.getByText("4 segnali")).toBeInTheDocument();
  });

  test("opens the tracking modal for an untracked subject without data", async () => {
    await renderLoaded();
    fireEvent.click(screen.getByRole("button", { name: "pill:VPN" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Apri tracking" })[2]);

    const modal = screen.getByText("Tracking rapido").closest("div.max-h-\\[92vh\\]") as HTMLElement;
    const scoped = within(modal);
    expect(scoped.getByText("Untracked")).toBeInTheDocument();
    expect(scoped.getByText("https://hidden.example")).toBeInTheDocument();
    expect(scoped.getByText("0 segnali")).toBeInTheDocument();
    expect(scoped.getByText("Nessun evento recente")).toBeInTheDocument();
    expect(scoped.getByText("Nessun tag disponibile.")).toBeInTheDocument();
    expect(scoped.getByText("Nessuno snapshot rete disponibile.")).toBeInTheDocument();
    expect(scoped.queryByText(/^MAC:/)).not.toBeInTheDocument();
  });
});

describe("NetworkVpnBypassPage load failures", () => {
  test("shows the loader error and empty fallbacks", async () => {
    mocks.getSummary.mockRejectedValueOnce(new Error("Summary KO"));
    render(<NetworkVpnBypassPage />);

    expect(await screen.findByText("Summary KO")).toBeInTheDocument();
    expect(screen.getByText("Console bypass non disponibile")).toBeInTheDocument();
    expect(screen.getByText("Nessun target sospetto")).toBeInTheDocument();
    expect(screen.getByText("Nessuna anomalia ARP")).toBeInTheDocument();
    expect(screen.getByText("Nessun alert aperto")).toBeInTheDocument();
    expect(screen.getAllByText("Nessuno").length).toBe(2);
    expect(screen.getByText("Nessun soggetto sopra soglia")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Esporta CSV" })).toBeDisabled();
  });

  test("uses the generic message for non-Error failures", async () => {
    mocks.getAlerts.mockRejectedValueOnce("boom");
    render(<NetworkVpnBypassPage />);
    expect(await screen.findByText("Errore caricamento console bypass")).toBeInTheDocument();
  });
});
