import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { StrictMode, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import NetworkFirewallsPage from "@/app/network/firewalls/page";
import type {
  NetworkFirewall,
  NetworkFirewallEvent,
  NetworkFirewallLogCoverageSummary,
  NetworkFirewallMetric,
  NetworkTrackedSubject,
} from "@/types/api";

// F06a: la pagina Firewall resta disponibile a tutti gli utenti del modulo rete,
// ma lettura e attivazione del tracking sono riservate ad admin e super_admin.

const mocks = vi.hoisted(() => ({
  role: "admin" as string,
  getFirewalls: vi.fn(),
  getEvents: vi.fn(),
  getMetrics: vi.fn(),
  getCoverage: vi.fn(),
  poll: vi.fn(),
  listSubjects: vi.fn(),
  createSubject: vi.fn(),
}));

vi.mock("@/components/network/network-module-page", async () => {
  const { AppShellProvider } = await import("@/components/layout/app-shell-context");
  return {
    NetworkModulePage: ({
      children,
      title,
    }: {
      children: (context: { token: string; currentUser: unknown; grantedSectionKeys: string[] }) => ReactNode;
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
      };
      return (
        <AppShellProvider currentUser={currentUser as never} grantedSectionKeys={[]}>
          <main>
            <h1>{title}</h1>
            {children({ token: "token", currentUser, grantedSectionKeys: [] })}
          </main>
        </AppShellProvider>
      );
    },
  };
});

vi.mock("@/lib/api", () => ({
  getNetworkFirewalls: (...args: unknown[]) => mocks.getFirewalls(...args),
  getNetworkFirewallEvents: (...args: unknown[]) => mocks.getEvents(...args),
  getNetworkFirewallMetrics: (...args: unknown[]) => mocks.getMetrics(...args),
  getNetworkFirewallLogCoverage: (...args: unknown[]) => mocks.getCoverage(...args),
  pollNetworkFirewallMetrics: (...args: unknown[]) => mocks.poll(...args),
  listNetworkTrackedSubjects: (...args: unknown[]) => mocks.listSubjects(...args),
  createNetworkTrackedSubject: (...args: unknown[]) => mocks.createSubject(...args),
}));

function makeFirewall(overrides: Partial<NetworkFirewall> = {}): NetworkFirewall {
  return {
    id: 1,
    vendor: "Sophos",
    name: "XGS87",
    model_name: "XGS 87",
    serial_number: null,
    management_ip: "10.0.0.254",
    status: "online",
    metadata_sources: null,
    last_seen_at: null,
    created_at: "2026-10-01T08:00:00Z",
    updated_at: "2026-10-01T08:00:00Z",
    ...overrides,
  };
}

function makeEvent(overrides: Partial<NetworkFirewallEvent> = {}): NetworkFirewallEvent {
  return {
    id: 1,
    firewall_id: 1,
    device_id: null,
    source: "syslog",
    event_type: "firewall.rule.allowed",
    severity: "info",
    log_id: null,
    message: "raw message",
    src_ip: "10.0.0.5",
    src_device_label: "PC Mario",
    dst_ip: "8.8.8.8",
    dst_device_label: null,
    protocol: "TCP",
    raw_payload: {
      parsed: {
        bytes_sent: "2048",
        bytes_received: 500,
        fw_rule_name: "LAN to WAN",
        url: "https://example.org/path",
        domain: "example.org",
        src_zone: "LAN",
        dst_zone: "WAN",
      },
    },
    observed_at: "2026-10-01T10:00:00Z",
    tracked_src_ip_subject_id: null,
    tracked_dst_ip_subject_id: null,
    tracked_domain_subject_id: null,
    tracked_url_subject_id: null,
    ...overrides,
  };
}

function makeMetric(overrides: Partial<NetworkFirewallMetric> = {}): NetworkFirewallMetric {
  return {
    id: 1,
    firewall_id: 1,
    metric_key: "sys_name",
    metric_value: null,
    metric_text: "xgs-main",
    unit: null,
    severity: "info",
    raw_payload: null,
    observed_at: "2026-10-01T10:00:00Z",
    ...overrides,
  };
}

function makeCoverage(overrides: Partial<NetworkFirewallLogCoverageSummary> = {}): NetworkFirewallLogCoverageSummary {
  return {
    firewall_id: 1,
    window_hours: 72,
    generated_at: "2026-10-01T11:00:00Z",
    total_events: 42,
    expected_families: [
      {
        family_key: "firewall",
        label: "Firewall",
        expected: true,
        observed_count: 30,
        last_observed_at: "2026-10-01T10:30:00Z",
        status: "ok",
        examples: ["firewall.rule.allowed", "firewall.rule.denied"],
      },
      {
        family_key: "ips",
        label: "IPS",
        expected: true,
        observed_count: 0,
        last_observed_at: null,
        status: "missing",
        examples: [],
      },
      {
        family_key: "web",
        label: "Web",
        expected: true,
        observed_count: 2,
        last_observed_at: null,
        status: "observed",
        examples: [],
      },
    ],
    additional_families: [
      {
        family_key: "vpn",
        label: "VPN",
        expected: false,
        observed_count: 3,
        last_observed_at: null,
        status: "observed",
        examples: [],
      },
    ],
    missing_expected_families: ["IPS"],
    top_event_types: [{ key: "firewall.rule.allowed", label: "Allowed", count: 30 }],
    ...overrides,
  };
}

function makeSubject(overrides: Partial<NetworkTrackedSubject> = {}): NetworkTrackedSubject {
  return {
    id: 10,
    entity_type: "domain",
    normalized_value: "tracked.example",
    value: "tracked.example",
    label: null,
    resolved_label: "tracked.example",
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

function setupDefaultApi() {
  mocks.getFirewalls.mockResolvedValue([makeFirewall()]);
  mocks.getEvents.mockResolvedValue([makeEvent()]);
  mocks.getMetrics.mockResolvedValue([makeMetric()]);
  mocks.getCoverage.mockResolvedValue(makeCoverage());
  mocks.poll.mockResolvedValue(undefined);
  mocks.listSubjects.mockResolvedValue([]);
  mocks.createSubject.mockImplementation(async (_token: string, payload: { entity_type: string; value: string }) =>
    makeSubject({ id: 99, entity_type: payload.entity_type as NetworkTrackedSubject["entity_type"], normalized_value: payload.value }),
  );
}

// La guardia `selectedFirewallId === null` di handlePoll e difensiva: il bottone "Poll SNMP" e
// disabilitato quando non c'e un firewall selezionato, quindi dalla UI non si puo raggiungere.
// Per caratterizzarla senza toccare il runtime invochiamo l'onClick registrato da React sul
// bottone disabilitato (internals `__reactProps$`): se React cambia la chiave il test fallisce
// con un TypeError evidente, non con un falso positivo.
function invokeReactOnClick(element: HTMLElement) {
  const propsKey = Object.keys(element).find((key) => key.startsWith("__reactProps$"));
  const props = (element as unknown as Record<string, { onClick?: () => unknown }>)[propsKey!];
  return props.onClick!();
}

// Il caricamento dei soggetti tracciati e indipendente da quello firewall/dettaglio: prima di
// verificare il messaggio d'errore attendiamo che anche quella promise sia risolta.
async function settleTrackedSubjectsLoad() {
  await waitFor(() => expect(mocks.listSubjects).toHaveBeenCalledWith("token", { windowHours: 168 }));
  await act(async () => {
    await Promise.all(mocks.listSubjects.mock.results.map((result) => result.value));
  });
}

beforeEach(() => {
  mocks.role = "admin";
  setupDefaultApi();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("NetworkFirewallsPage tracking access", () => {
  test.each(["admin", "super_admin"])("%s loads tracked subjects and can activate tracking", async (role) => {
    mocks.role = role;
    render(<NetworkFirewallsPage />);

    await screen.findByText("Traccia src");
    expect(mocks.listSubjects).toHaveBeenCalledWith("token", { windowHours: 168 });
    expect(screen.getByText("Traccia dst")).toBeInTheDocument();
    expect(screen.getAllByText("Traccia")).toHaveLength(2);

    fireEvent.click(screen.getByText("Traccia src"));
    await waitFor(() =>
      expect(mocks.createSubject).toHaveBeenCalledWith("token", { entity_type: "ip", value: "10.0.0.5", label: "PC Mario" }),
    );
    fireEvent.click(screen.getByText("Traccia dst"));
    await waitFor(() =>
      expect(mocks.createSubject).toHaveBeenCalledWith("token", { entity_type: "ip", value: "8.8.8.8", label: null }),
    );
    const [domainToggle, urlToggle] = screen.getAllByText("Traccia");
    fireEvent.click(domainToggle);
    await waitFor(() =>
      expect(mocks.createSubject).toHaveBeenCalledWith("token", { entity_type: "domain", value: "example.org" }),
    );
    fireEvent.click(urlToggle);
    await waitFor(() =>
      expect(mocks.createSubject).toHaveBeenCalledWith("token", { entity_type: "url", value: "https://example.org/path" }),
    );
  });

  test.each(["viewer", "hr_manager"])("%s never calls tracking APIs and sees no toggles, rest of the page unchanged", async (role) => {
    mocks.role = role;
    render(<NetworkFirewallsPage />);

    await screen.findByText("raw message");
    expect(screen.getByText("LAN to WAN")).toBeInTheDocument();
    expect(screen.getByText("xgs-main")).toBeInTheDocument();
    expect(screen.queryByText("Traccia src")).not.toBeInTheDocument();
    expect(screen.queryByText("Traccia dst")).not.toBeInTheDocument();
    expect(screen.queryByText("Traccia")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Poll SNMP/ }));
    await waitFor(() => expect(mocks.poll).toHaveBeenCalledWith("token", 1));

    expect(mocks.listSubjects).not.toHaveBeenCalled();
    expect(mocks.createSubject).not.toHaveBeenCalled();
  });

  test("sends endpoint labels only when they differ from the IP", async () => {
    mocks.getEvents.mockResolvedValue([
      makeEvent({ id: 1, message: "same-label", src_device_label: "10.0.0.5", dst_device_label: "Google DNS" }),
      makeEvent({ id: 2, message: "no-label", src_ip: "10.0.0.7", src_device_label: null, dst_ip: "1.1.1.1", dst_device_label: "1.1.1.1" }),
    ]);
    render(<NetworkFirewallsPage />);
    await screen.findByText("same-label");
    const cards = ["same-label", "no-label"].map((text) => within(screen.getByText(text).closest("div.rounded-2xl") as HTMLElement));

    fireEvent.click(cards[0].getByText("Traccia src"));
    await waitFor(() =>
      expect(mocks.createSubject).toHaveBeenCalledWith("token", { entity_type: "ip", value: "10.0.0.5", label: null }),
    );
    fireEvent.click(cards[0].getByText("Traccia dst"));
    await waitFor(() =>
      expect(mocks.createSubject).toHaveBeenCalledWith("token", { entity_type: "ip", value: "8.8.8.8", label: "Google DNS" }),
    );
    fireEvent.click(cards[1].getByText("Traccia src"));
    await waitFor(() =>
      expect(mocks.createSubject).toHaveBeenCalledWith("token", { entity_type: "ip", value: "10.0.0.7", label: null }),
    );
    fireEvent.click(cards[1].getByText("Traccia dst"));
    await waitFor(() =>
      expect(mocks.createSubject).toHaveBeenCalledWith("token", { entity_type: "ip", value: "1.1.1.1", label: null }),
    );
  });

  test("shows tracking load and activation errors", async () => {
    mocks.listSubjects.mockRejectedValueOnce(new Error("tracking down"));
    render(<NetworkFirewallsPage />);
    expect(await screen.findByText("tracking down")).toBeInTheDocument();

    mocks.createSubject.mockRejectedValueOnce(new Error("create failed"));
    fireEvent.click(await screen.findByText("Traccia src"));
    expect(await screen.findByText("create failed")).toBeInTheDocument();
  });

  test("marks toggles as tracked from event ids or from active tracked subjects", async () => {
    mocks.listSubjects.mockResolvedValue([
      makeSubject({ id: 2, entity_type: "domain", normalized_value: "example.org" }),
      makeSubject({ id: 3, entity_type: "url", normalized_value: "https://example.org/path", is_active: false }),
    ]);
    mocks.getEvents.mockResolvedValue([
      makeEvent({ tracked_src_ip_subject_id: 5, tracked_dst_ip_subject_id: null }),
      makeEvent({
        id: 2,
        src_ip: "10.0.0.6",
        dst_ip: "1.1.1.1",
        tracked_dst_ip_subject_id: 7,
        tracked_url_subject_id: 8,
        tracked_domain_subject_id: 9,
      }),
    ]);
    render(<NetworkFirewallsPage />);

    await waitFor(() => expect(screen.getAllByTitle("Elemento gia tracciato").length).toBeGreaterThan(0));
    const cards = screen.getAllByText("raw message").map((node) => node.closest("div.rounded-2xl") as HTMLElement);
    const first = within(cards[0]);
    expect(first.getByText("Traccia src").closest("button")).toHaveAttribute("title", "Elemento gia tracciato");
    expect(first.getByText("Traccia dst").closest("button")).toHaveAttribute("title", "Traccia questo elemento");
    const [firstDomain, firstUrl] = first.getAllByText("Traccia");
    expect(firstDomain.closest("button")).toHaveAttribute("title", "Elemento gia tracciato");
    expect(firstUrl.closest("button")).toHaveAttribute("title", "Traccia questo elemento");
    const second = within(cards[1]);
    expect(second.getByText("Traccia dst").closest("button")).toHaveAttribute("title", "Elemento gia tracciato");
    const [secondDomain, secondUrl] = second.getAllByText("Traccia");
    expect(secondDomain.closest("button")).toHaveAttribute("title", "Elemento gia tracciato");
    expect(secondUrl.closest("button")).toHaveAttribute("title", "Elemento gia tracciato");
  });
});

describe("NetworkFirewallsPage rendering", () => {
  test("renders empty state without firewalls and keeps polling disabled", async () => {
    mocks.getFirewalls.mockResolvedValue([]);
    render(<NetworkFirewallsPage />);

    expect(await screen.findByText("Nessun firewall disponibile")).toBeInTheDocument();
    expect(screen.getByText("Dettaglio firewall")).toBeInTheDocument();
    expect(screen.getByText("Seleziona un firewall per visualizzare metriche ed eventi.")).toBeInTheDocument();
    expect(screen.getByText("Coverage non disponibile.")).toBeInTheDocument();
    expect(screen.getByText(/ultime 168 ore/)).toBeInTheDocument();
    expect(screen.getByText("0 eventi osservati")).toBeInTheDocument();
    expect(screen.getByText("—")).toBeInTheDocument();
    expect(screen.getByText("Nessun evento disponibile")).toBeInTheDocument();
    const pollButton = screen.getByRole("button", { name: /Poll SNMP/ });
    expect(pollButton).toBeDisabled();
    expect(mocks.getEvents).not.toHaveBeenCalled();

    await act(async () => {
      await invokeReactOnClick(pollButton);
    });
    expect(mocks.poll).not.toHaveBeenCalled();
  });

  test("renders firewall list, details, metrics and log coverage", async () => {
    mocks.getFirewalls.mockResolvedValue([
      makeFirewall(),
      makeFirewall({ id: 2, name: "Branch", management_ip: null, model_name: null, vendor: "Fortinet", status: "offline" }),
    ]);
    mocks.getMetrics.mockResolvedValue([
      makeMetric(),
      makeMetric({ id: 2, metric_key: "sys_name", metric_text: "older" }),
      makeMetric({ id: 3, metric_key: "if_number", metric_text: null, metric_value: 12, unit: "if" }),
      makeMetric({ id: 4, metric_key: "custom_metric", metric_text: null, metric_value: null }),
    ]);
    render(<NetworkFirewallsPage />);

    expect(await screen.findByText("xgs-main")).toBeInTheDocument();
    expect(screen.queryByText("older")).not.toBeInTheDocument();
    expect(screen.getByText("Nome sistema")).toBeInTheDocument();
    expect(screen.getByText("Interfacce")).toBeInTheDocument();
    expect(screen.getByText("12 if")).toBeInTheDocument();
    expect(screen.getByText("custom_metric")).toBeInTheDocument();
    expect(screen.getByText("n/d")).toBeInTheDocument();
    expect(screen.getByText("10.0.0.254 · XGS 87")).toBeInTheDocument();
    expect(screen.getByText("IP gestione n/d")).toBeInTheDocument();

    expect(screen.getByText(/ultime 72 ore/)).toBeInTheDocument();
    expect(screen.getByText("42 eventi osservati")).toBeInTheDocument();
    expect(screen.getByText("Ok")).toBeInTheDocument();
    expect(screen.getAllByText("Missing")).toHaveLength(2);
    expect(screen.getByText("firewall.rule.allowed · firewall.rule.denied")).toBeInTheDocument();
    expect(screen.getAllByText("Nessun evento nella finestra")).toHaveLength(2);
    expect(screen.getByText("Mancano: IPS.")).toBeInTheDocument();
    expect(screen.getByText(/Altre famiglie osservate:/)).toHaveTextContent("VPN (3)");
    expect(screen.getByText("Allowed", { selector: "span.truncate" })).toBeInTheDocument();

    fireEvent.click(screen.getByText("Branch"));
    await waitFor(() => expect(screen.getByText("IP n/d · Fortinet")).toBeInTheDocument());
    expect(mocks.getEvents).toHaveBeenLastCalledWith("token", 2, { severity: undefined, limit: 50 });
    expect(mocks.getMetrics).toHaveBeenLastCalledWith("token", 2, { limit: 25 });
    expect(mocks.getCoverage).toHaveBeenLastCalledWith("token", 2, { windowHours: 168 });
  });

  test("renders complete coverage without missing or additional families", async () => {
    mocks.getCoverage.mockResolvedValue(
      makeCoverage({ missing_expected_families: [], additional_families: [], top_event_types: [] }),
    );
    render(<NetworkFirewallsPage />);

    expect(await screen.findByText("Tutte le famiglie attese stanno arrivando dal Sophos.")).toBeInTheDocument();
    expect(screen.queryByText(/Altre famiglie osservate:/)).not.toBeInTheDocument();
    expect(screen.getByText("Nessun evento nella finestra.")).toBeInTheDocument();
  });

  test("formats event types, endpoints, zones, bytes and raw payload variants", async () => {
    mocks.role = "viewer";
    mocks.getEvents.mockResolvedValue([
      makeEvent({ id: 1, event_type: "firewall.rule.denied", message: "evt-1" }),
      makeEvent({
        id: 2,
        event_type: "blocked",
        message: null,
        src_ip: null,
        dst_ip: "9.9.9.9",
        dst_device_label: "9.9.9.9",
        protocol: null,
        raw_payload: { parsed: { src_zone: "LAN", bytes_sent: 150 * 1024, bytes_received: "abc", fw_rule_name: "  " } },
      }),
      makeEvent({
        id: 3,
        event_type: "web.dropped",
        message: "evt-3",
        src_device_label: "10.0.0.5",
        dst_ip: null,
        raw_payload: { parsed: { dst_zone: "DMZ", bytes_sent: 2 * 1024 ** 5, bytes_received: { nested: true } } },
      }),
      makeEvent({ id: 4, event_type: "", message: "evt-4", src_device_label: null, raw_payload: null }),
      makeEvent({ id: 5, event_type: "ips.alert", message: "evt-5", raw_payload: { parsed: null } }),
      makeEvent({ id: 6, event_type: "ips.alert", message: "evt-6", raw_payload: { parsed: "text" } }),
      makeEvent({ id: 7, event_type: "ips.alert", message: "evt-7", raw_payload: { other: true } }),
    ]);
    render(<NetworkFirewallsPage />);

    await screen.findByText("evt-1");
    expect(screen.getByText("Denied")).toBeInTheDocument();
    expect(screen.getByText("Blocked")).toBeInTheDocument();
    expect(screen.getByText("Dropped")).toBeInTheDocument();
    expect(screen.getAllByText("Allowed").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Alert")).toHaveLength(3);
    expect(screen.getAllByText("Evento Sophos")).toHaveLength(2);
    expect(screen.getByText("Firewall / Rule")).toBeInTheDocument();

    expect(screen.getByText("Nessun dettaglio aggiuntivo.")).toBeInTheDocument();
    expect(screen.getByText(/src n\/d → 9\.9\.9\.9 · LAN → \?/)).toBeInTheDocument();
    expect(screen.getByText(/10\.0\.0\.5 → dst n\/d · TCP · \? → DMZ/)).toBeInTheDocument();
    expect(screen.getByText("150 KB")).toBeInTheDocument();
    expect(screen.getByText("2048 TB")).toBeInTheDocument();
    expect(screen.getAllByText("2.0 KB").length).toBeGreaterThan(0);
    expect(screen.getAllByText("500 B").length).toBeGreaterThan(0);
    expect(screen.getAllByText("0 B").length).toBeGreaterThan(0);
    expect(screen.getAllByText("n/d").length).toBeGreaterThan(0);
    expect(screen.getByText("10.0.0.5 · PC Mario → 8.8.8.8 · TCP · LAN → WAN", { exact: false })).toBeInTheDocument();
  });

  test("filters events by search text and severity", async () => {
    mocks.getEvents.mockResolvedValue([
      makeEvent({ id: 1, message: "alpha event" }),
      makeEvent({ id: 2, message: "beta event", src_ip: "10.9.9.9", raw_payload: null }),
    ]);
    render(<NetworkFirewallsPage />);

    await screen.findByText("alpha event");
    expect(screen.getByText("2 eventi mostrati")).toBeInTheDocument();
    const search = screen.getByPlaceholderText("Cerca per IP, utente, dominio, regola");
    fireEvent.change(search, { target: { value: "  10.9.9.9 " } });
    expect(screen.getByText("1 eventi mostrati")).toBeInTheDocument();
    expect(screen.queryByText("alpha event")).not.toBeInTheDocument();
    fireEvent.change(search, { target: { value: "nothing-matches" } });
    expect(screen.getByText("Nessun evento disponibile")).toBeInTheDocument();
    fireEvent.change(search, { target: { value: "" } });
    expect(screen.getByText("2 eventi mostrati")).toBeInTheDocument();

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "warning" } });
    await waitFor(() => expect(mocks.getEvents).toHaveBeenLastCalledWith("token", 1, { severity: "warning", limit: 50 }));
    fireEvent.click(screen.getByRole("button", { name: "Critical" }));
    await waitFor(() => expect(mocks.getEvents).toHaveBeenLastCalledWith("token", 1, { severity: "critical", limit: 50 }));
  });

  test("polls SNMP metrics and reloads details, showing polling state", async () => {
    let releasePoll!: () => void;
    mocks.poll.mockImplementationOnce(() => new Promise<void>((resolve) => (releasePoll = resolve)));
    render(<NetworkFirewallsPage />);
    await screen.findByText("xgs-main");
    const callsBefore = mocks.getEvents.mock.calls.length;

    fireEvent.click(screen.getByRole("button", { name: /Poll SNMP/ }));
    expect(await screen.findByText("Polling in corso")).toBeInTheDocument();
    await act(async () => releasePoll());
    await waitFor(() => expect(screen.getByText("Poll SNMP")).toBeInTheDocument());
    expect(mocks.getEvents.mock.calls.length).toBe(callsBefore + 1);
  });

  test.each([
    [new Error("snmp failed"), "snmp failed"],
    ["boom", "Errore durante il polling SNMP"],
  ])("shows polling errors (%s)", async (rejection, message) => {
    mocks.poll.mockRejectedValueOnce(rejection);
    render(<NetworkFirewallsPage />);
    await screen.findByText("xgs-main");

    fireEvent.click(screen.getByRole("button", { name: /Poll SNMP/ }));
    expect(await screen.findByText(message)).toBeInTheDocument();
    await settleTrackedSubjectsLoad();
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(screen.getByText("Telemetria firewall non disponibile")).toBeInTheDocument();
  });

  test.each([
    [new Error("firewalls down"), "firewalls down"],
    ["boom", "Errore nel caricamento firewall"],
  ])("shows firewall loading errors (%s)", async (rejection, message) => {
    mocks.getFirewalls.mockRejectedValueOnce(rejection);
    render(<NetworkFirewallsPage />);
    expect(await screen.findByText(message)).toBeInTheDocument();
    await settleTrackedSubjectsLoad();
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(screen.getByText("Telemetria firewall non disponibile")).toBeInTheDocument();
    expect(mocks.getEvents).not.toHaveBeenCalled();
  });

  test.each([
    [new Error("details down"), "details down"],
    ["boom", "Errore nel caricamento dettaglio firewall"],
  ])("shows detail loading errors (%s)", async (rejection, message) => {
    mocks.getCoverage.mockRejectedValueOnce(rejection);
    render(<NetworkFirewallsPage />);
    expect(await screen.findByText(message)).toBeInTheDocument();
    await settleTrackedSubjectsLoad();
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(screen.getByText("Telemetria firewall non disponibile")).toBeInTheDocument();
    expect(mocks.getEvents).toHaveBeenCalledWith("token", 1, { severity: undefined, limit: 50 });
    expect(mocks.getMetrics).toHaveBeenCalledWith("token", 1, { limit: 25 });
    expect(mocks.getCoverage).toHaveBeenCalledWith("token", 1, { windowHours: 168 });
  });

  test("keeps the current selection when firewalls are loaded again (strict mode)", async () => {
    mocks.getFirewalls
      .mockResolvedValueOnce([makeFirewall({ id: 1, name: "First" })])
      .mockResolvedValueOnce([makeFirewall({ id: 2, name: "Second" }), makeFirewall({ id: 1, name: "First" })]);
    render(
      <StrictMode>
        <NetworkFirewallsPage />
      </StrictMode>,
    );

    await waitFor(() => expect(mocks.getFirewalls).toHaveBeenCalledTimes(2));
    await screen.findByText("Second");
    await waitFor(() => expect(mocks.getEvents).toHaveBeenCalledWith("token", 1, { severity: undefined, limit: 50 }));
    expect(mocks.getEvents).not.toHaveBeenCalledWith("token", 2, expect.anything());
  });
});
