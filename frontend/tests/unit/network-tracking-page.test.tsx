import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import NetworkTrackingPage from "@/app/network/tracking/page";
import { AppShellProvider } from "@/components/layout/app-shell-context";
import type {
  CurrentUser,
  NetworkDevice,
  NetworkIpWhois,
  NetworkTrackedSubject,
  NetworkTrackedSubjectActivityEvent,
  NetworkTrackedSubjectActivitySummary,
} from "@/types/api";

// Characterization of the current behaviour of app/network/tracking/page.tsx
// (R156, test-only). Texts, payloads and fallbacks are asserted as they are
// today, without judging them. F06: the client-side unlock code was removed and
// the page is gated on the admin/super_admin role.

const mocks = vi.hoisted(() => ({
  role: "admin" as string,
  listSubjects: vi.fn(),
  createSubject: vi.fn(),
  updateSubject: vi.fn(),
  getActivities: vi.fn(),
  getWhois: vi.fn(),
  getDevices: vi.fn(),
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
    } as CurrentUser;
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

vi.mock("@/lib/api", () => ({
  listNetworkTrackedSubjects: (...args: unknown[]) => mocks.listSubjects(...args),
  createNetworkTrackedSubject: (...args: unknown[]) => mocks.createSubject(...args),
  updateNetworkTrackedSubject: (...args: unknown[]) => mocks.updateSubject(...args),
  getNetworkTrackedSubjectActivities: (...args: unknown[]) => mocks.getActivities(...args),
  getNetworkIpWhois: (...args: unknown[]) => mocks.getWhois(...args),
  getNetworkDevices: (...args: unknown[]) => mocks.getDevices(...args),
}));

const LEGACY_UNLOCK_STORAGE_KEY = "gaia.network.tracking.unlocked";
const LEGACY_UNLOCK_CODE = "rete-lab-2026";
const TRACKING_WIKI_HREF =
  "/wiki?q=La%20pagina%20Tracking%20Rete%20e%20temporaneamente%20in%20costruzione.%20Aiutami%20a%20capire%20quale%20workflow%20operativo%20devo%20seguire%20nel%20frattempo%20per%20analizzare%20dispositivi%2C%20IP%2C%20domini%20o%20segnali%20VPN%2Fproxy%20nel%20modulo%20network%20di%20GAIA.";

function makeEvent(overrides: Partial<NetworkTrackedSubjectActivityEvent> = {}): NetworkTrackedSubjectActivityEvent {
  return {
    id: 1,
    firewall_id: 1,
    device_id: null,
    event_type: "firewall.rule.allowed",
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
    created_by_username: "admin",
    created_at: "2026-10-01T08:00:00Z",
    updated_at: "2026-10-01T09:00:00Z",
    activity_summary: null,
    scan_history: [],
    ...overrides,
  };
}

function makeDevice(overrides: Partial<NetworkDevice> = {}): NetworkDevice {
  return {
    id: 1,
    last_scan_id: null,
    assigned_user_id: null,
    ip_address: "10.0.0.1",
    mac_address: null,
    hostname: null,
    hostname_source: null,
    display_name: null,
    resolved_label: "",
    label_source: "ip",
    lifecycle_state: "active",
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
    status: "online",
    is_monitored: false,
    open_ports: null,
    retired_at: null,
    assigned_user: null,
    first_seen_at: "2026-10-01T08:00:00Z",
    last_seen_at: "2026-10-01T08:00:00Z",
    created_at: "2026-10-01T08:00:00Z",
    updated_at: "2026-10-01T08:00:00Z",
    positions: [],
    scan_history: [],
    traffic_summary: null,
    ...overrides,
  } as NetworkDevice;
}

function makeWhois(overrides: Partial<NetworkIpWhois> = {}): NetworkIpWhois {
  return {
    ip_address: "8.8.8.8",
    scope: "public",
    is_private: false,
    is_loopback: false,
    is_link_local: false,
    rdap_status: "ok",
    label: null,
    network_name: null,
    handle: null,
    country: null,
    start_address: null,
    end_address: null,
    cidr: [],
    entities: [],
    external_url: null,
    raw: null,
    ...overrides,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function localeDate(value: string) {
  return new Date(value).toLocaleString("it-IT");
}

function metricValue(scope: HTMLElement, label: string) {
  const labelElement = within(scope)
    .getAllByText(label, { selector: "p" })
    .find((element) => element.nextElementSibling?.tagName === "P" && element.className.includes("tracking-[0.14em]"));
  if (!labelElement) {
    throw new Error(`metric ${label} not found`);
  }
  return labelElement.nextElementSibling?.textContent;
}

function heroArticle() {
  return screen.getByText("Centro di tracciamento").closest("article") as HTMLElement;
}

function filterGroup(title: string) {
  return within(screen.getByText(title, { selector: "p.mb-2" }).parentElement as HTMLElement);
}

function subjectCard(resolvedLabel: string) {
  const card = screen
    .getAllByText(resolvedLabel, { selector: "p.text-2xl" })
    .map((element) => element.closest("article"))
    .find((article) => article && within(article).queryByRole("button", { name: "Visualizza scheda completa" }));
  if (!card) {
    throw new Error(`card ${resolvedLabel} not found`);
  }
  return card as HTMLElement;
}

function expandedModal() {
  return screen.getByText("Scheda completa tracking").closest("div.relative") as HTMLElement;
}

function ipModal() {
  return screen.getByText("Dettaglio IP", { selector: "p" }).closest("div.relative") as HTMLElement;
}

function wikiQuery(href: string | null) {
  return decodeURIComponent((href ?? "").replace("/wiki?q=", ""));
}

async function renderUnlocked(subjects: NetworkTrackedSubject[]) {
  mocks.listSubjects.mockResolvedValue(subjects);
  render(<NetworkTrackingPage />);
  await waitFor(() => expect(screen.queryByText("Caricamento tracking.")).not.toBeInTheDocument());
}

beforeEach(() => {
  mocks.role = "admin";
  mocks.listSubjects.mockReset();
  mocks.createSubject.mockReset();
  mocks.updateSubject.mockReset();
  mocks.getActivities.mockReset();
  mocks.getWhois.mockReset();
  mocks.getDevices.mockReset();
  mocks.listSubjects.mockResolvedValue([]);
  mocks.getDevices.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 6 });
  window.localStorage.clear();
  window.history.replaceState({}, "", "/");
});

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
  window.history.replaceState({}, "", "/");
});

describe("Tracking role gate", () => {
  test.each(["operator", "viewer", "reviewer", "hr_manager"])("keeps the page locked for %s, ignoring the legacy unlock code and flag", async (role) => {
    mocks.role = role;
    window.localStorage.setItem(LEGACY_UNLOCK_STORAGE_KEY, "true");
    window.history.replaceState({}, "", `/network/tracking?unlock_tracking=${LEGACY_UNLOCK_CODE}`);
    const replaceSpy = vi.spyOn(window.history, "replaceState");
    render(<NetworkTrackingPage />);

    expect(await screen.findByRole("heading", { name: "Pagina temporaneamente in costruzione." })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Tracking" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Apri assistente Wiki" })).toHaveAttribute("href", TRACKING_WIKI_HREF);
    expect(screen.queryByRole("link", { name: "Vai a VPN / Proxy Bypass" })).not.toBeInTheDocument();
    expect(screen.queryByText(/codice operativo/)).not.toBeInTheDocument();
    expect(screen.getByText("Route attiva, accesso limitato")).toBeInTheDocument();
    expect(screen.getByText("La pagina non compare nel menu operativo ed e riservata ad admin e super admin.")).toBeInTheDocument();
    expect(screen.queryByText("Centro di tracciamento")).not.toBeInTheDocument();
    expect(replaceSpy).not.toHaveBeenCalled();
    expect(mocks.listSubjects).not.toHaveBeenCalled();
    expect(mocks.getDevices).not.toHaveBeenCalled();
  });

  test.each(["admin", "super_admin"])("opens the tracking view to %s without any unlock code or stored flag", async (role) => {
    mocks.role = role;
    const getItemSpy = vi.spyOn(Storage.prototype, "getItem");
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem");
    render(<NetworkTrackingPage />);

    expect(await screen.findByText("Centro di tracciamento")).toBeInTheDocument();
    expect(screen.queryByText("Pagina temporaneamente in costruzione.")).not.toBeInTheDocument();
    expect(mocks.listSubjects).toHaveBeenCalledWith("token", {
      includeInactive: false,
      includeInferred: true,
      windowHours: 168,
      search: undefined,
    });
    expect(getItemSpy).not.toHaveBeenCalledWith(LEGACY_UNLOCK_STORAGE_KEY);
    expect(setItemSpy).not.toHaveBeenCalledWith(LEGACY_UNLOCK_STORAGE_KEY, expect.anything());
  });
});

describe("TrackingContent loading and summary", () => {
  test("shows the loading state and then the empty state", async () => {
    const pending = deferred<NetworkTrackedSubject[]>();
    mocks.listSubjects.mockReturnValue(pending.promise);
    render(<NetworkTrackingPage />);

    expect(await screen.findByText("Caricamento tracking.")).toBeInTheDocument();
    await act(async () => {
      pending.resolve([]);
    });
    expect(screen.getByText("Nessun target tracciato")).toBeInTheDocument();
    expect(screen.getByText("Usa i flag nelle viste operative oppure registra qui un IP, dominio o URL.")).toBeInTheDocument();
    expect(screen.getByText("Recupera un target gia noto e usalo come base senza ricompilare tutto il form.")).toBeInTheDocument();
    expect(metricValue(heroArticle(), "Totale")).toBe("0");
  });

  test.each([
    [new Error("Backend non raggiungibile"), "Backend non raggiungibile"],
    ["boom", "Errore caricamento tracking"],
  ])("shows the load error %#", async (error, message) => {
    mocks.listSubjects.mockRejectedValue(error);
    render(<NetworkTrackingPage />);

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByText("Nessun target tracciato")).toBeInTheDocument();
  });

  test("computes the summary with the device-like classification rules", async () => {
    await renderUnlocked([
      makeSubject({ id: 1, entity_type: "device", value: "10.0.0.10", resolved_label: "Device esplicito" }),
      makeSubject({
        id: 2,
        entity_type: "ip",
        value: "10.0.0.11",
        resolved_label: "Note device",
        notes: "Device interno: pc-11",
        is_active: false,
      }),
      makeSubject({ id: 3, entity_type: "ip", value: "192.168.1.12", resolved_label: "Note associato", notes: "IP associato a Mario" }),
      makeSubject({ id: 4, entity_type: "ip", value: "172.16.0.13", resolved_label: "Label device", label: "Device interno 13" }),
      makeSubject({ id: 5, entity_type: "ip", value: "10.0.0.14", resolved_label: "Privato senza indizi" }),
      makeSubject({
        id: 6,
        entity_type: "ip",
        value: "8.8.4.4",
        resolved_label: "Pubblico con nota",
        notes: "Device interno fittizio",
        activity_summary: makeSummary({ suspicious_events: 2 }),
      }),
      makeSubject({ id: 7, entity_type: "url", value: "https://x.test", resolved_label: "Url target", is_active: false }),
    ]);

    const hero = heroArticle();
    expect(metricValue(hero, "Totale")).toBe("7");
    expect(metricValue(hero, "Attivi")).toBe("5");
    expect(metricValue(hero, "Device")).toBe("4");
    expect(metricValue(hero, "IP / URL / domini")).toBe("3");
    expect(metricValue(hero, "Target sospetti")).toBe("1");

    expect(within(subjectCard("Device esplicito")).getByText("Device", { selector: "span" })).toBeInTheDocument();
    expect(within(subjectCard("Label device")).getByText("Device", { selector: "span" })).toBeInTheDocument();
    expect(within(subjectCard("Privato senza indizi")).getByText("ip", { selector: "span" })).toBeInTheDocument();
    expect(within(subjectCard("Pubblico con nota")).getByText("ip", { selector: "span" })).toBeInTheDocument();
    expect(within(subjectCard("Url target")).getByText("Disattivo")).toBeInTheDocument();
    expect(within(subjectCard("Url target")).getByText("url", { selector: "span" })).toBeInTheDocument();
  });

  test("reloads with search, inactive flag and entity filter changes", async () => {
    await renderUnlocked([makeSubject()]);
    expect(mocks.listSubjects).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByPlaceholderText("Cerca per valore, label o note"), { target: { value: "dns" } });
    await waitFor(() =>
      expect(mocks.listSubjects).toHaveBeenLastCalledWith("token", {
        includeInactive: false,
        includeInferred: true,
        windowHours: 168,
        search: "dns",
      }),
    );

    fireEvent.click(screen.getByRole("checkbox", { name: "Mostra anche disattivati" }));
    await waitFor(() =>
      expect(mocks.listSubjects).toHaveBeenLastCalledWith("token", {
        includeInactive: true,
        includeInferred: true,
        windowHours: 168,
        search: "dns",
      }),
    );
    const callsBeforeEntity = mocks.listSubjects.mock.calls.length;

    fireEvent.click(filterGroup("Tipo target esterno").getByRole("button", { name: "Domini" }));
    await waitFor(() => expect(mocks.listSubjects.mock.calls.length).toBe(callsBeforeEntity + 1));
  });
});

describe("TrackingContent list filters", () => {
  const subjects = () => [
    makeSubject({ id: 1, entity_type: "device", value: "10.0.0.10", resolved_label: "Pc ufficio" }),
    makeSubject({
      id: 2,
      entity_type: "ip",
      value: "1.1.1.1",
      resolved_label: "Ip allowed vpn",
      activity_summary: makeSummary({ allowed_events: 3, vpn_suspected_events: 1 }),
    }),
    makeSubject({
      id: 3,
      entity_type: "domain",
      value: "proxy.test",
      resolved_label: "Dominio blocked proxy",
      activity_summary: makeSummary({ blocked_events: 2, proxy_suspected_events: 1 }),
    }),
    makeSubject({
      id: 4,
      entity_type: "url",
      value: "https://tor.test",
      resolved_label: "Url tor dns",
      activity_summary: makeSummary({ tor_suspected_events: 1, encrypted_dns_events: 1 }),
    }),
  ];

  function visibleLabels() {
    return screen.queryAllByText(/^(Pc ufficio|Ip allowed vpn|Dominio blocked proxy|Url tor dns)$/, { selector: "p.text-2xl" }).map(
      (element) => element.textContent,
    );
  }

  test("filters by tracking scope and resets the entity filter when switching to devices", async () => {
    await renderUnlocked(subjects());
    expect(visibleLabels()).toEqual(["Pc ufficio", "Ip allowed vpn", "Dominio blocked proxy", "Url tor dns"]);

    fireEvent.click(filterGroup("Tipo target esterno").getByRole("button", { name: "Domini" }));
    await waitFor(() => expect(visibleLabels()).toEqual(["Dominio blocked proxy"]));

    fireEvent.click(filterGroup("Ambito").getByRole("button", { name: "Dispositivi" }));
    expect(screen.queryByText("Tipo target esterno")).not.toBeInTheDocument();
    await waitFor(() => expect(visibleLabels()).toEqual(["Pc ufficio"]));
    expect(filterGroup("Ambito").getByRole("button", { name: "Dispositivi" }).className).toContain("bg-emerald-50");

    fireEvent.click(filterGroup("Ambito").getByRole("button", { name: "Traffico esterno" }));
    expect(screen.getByText("Tipo target esterno")).toBeInTheDocument();
    expect(filterGroup("Tipo target esterno").getByRole("button", { name: "Tutti" }).className).toContain("bg-emerald-50");
    expect(visibleLabels()).toEqual(["Ip allowed vpn", "Dominio blocked proxy", "Url tor dns"]);

    fireEvent.click(filterGroup("Tipo target esterno").getByRole("button", { name: "IP" }));
    await waitFor(() => expect(visibleLabels()).toEqual(["Ip allowed vpn"]));
    fireEvent.click(filterGroup("Ambito").getByRole("button", { name: "Tutti" }));
    expect(visibleLabels()).toEqual(["Ip allowed vpn"]);
  });

  test("filters by activity status with the active tone of each option", async () => {
    await renderUnlocked(subjects());
    const statusGroup = filterGroup("Stato eventi");
    expect(statusGroup.getByRole("button", { name: "Tutti" }).className).toContain("bg-[#f4faf6]");
    expect(statusGroup.getByRole("button", { name: "Allowed" }).className).toContain("bg-white");

    fireEvent.click(statusGroup.getByRole("button", { name: "Allowed" }));
    expect(visibleLabels()).toEqual(["Ip allowed vpn"]);
    expect(statusGroup.getByRole("button", { name: "Allowed" }).className).toContain("border-emerald-200 bg-emerald-50");

    fireEvent.click(statusGroup.getByRole("button", { name: "Blocked" }));
    expect(visibleLabels()).toEqual(["Dominio blocked proxy"]);
    expect(statusGroup.getByRole("button", { name: "Blocked" }).className).toContain("border-amber-200 bg-amber-50");
  });

  test.each([
    ["VPN sospette", ["Ip allowed vpn"]],
    ["Proxy sospetti", ["Dominio blocked proxy"]],
    ["Tor sospetto", ["Url tor dns"]],
    ["Encrypted DNS", ["Url tor dns"]],
    ["Tutti i segnali", ["Pc ufficio", "Ip allowed vpn", "Dominio blocked proxy", "Url tor dns"]],
  ])("filters by risk signal %s", async (label, expected) => {
    await renderUnlocked(subjects());
    fireEvent.click(filterGroup("Segnali bypass").getByRole("button", { name: label }));
    expect(visibleLabels()).toEqual(expected);
  });

  test("maps each risk signal to its own counter, requires a positive count and combines with the activity status", async () => {
    const riskSubjects = [
      makeSubject({ id: 11, entity_type: "ip", value: "2.2.2.1", resolved_label: "Solo vpn", activity_summary: makeSummary({ vpn_suspected_events: 2 }) }),
      makeSubject({ id: 12, entity_type: "ip", value: "2.2.2.2", resolved_label: "Solo proxy", activity_summary: makeSummary({ proxy_suspected_events: 1 }) }),
      makeSubject({ id: 13, entity_type: "ip", value: "2.2.2.3", resolved_label: "Solo tor", activity_summary: makeSummary({ tor_suspected_events: 1 }) }),
      makeSubject({
        id: 14,
        entity_type: "ip",
        value: "2.2.2.4",
        resolved_label: "Solo dns allowed",
        activity_summary: makeSummary({ encrypted_dns_events: 4, allowed_events: 1 }),
      }),
      makeSubject({
        id: 15,
        entity_type: "ip",
        value: "2.2.2.5",
        resolved_label: "Contatori negativi",
        activity_summary: makeSummary({ vpn_suspected_events: -1, proxy_suspected_events: -1, tor_suspected_events: -1, encrypted_dns_events: -1 }),
      }),
      makeSubject({ id: 16, entity_type: "ip", value: "2.2.2.6", resolved_label: "Senza riepilogo", activity_summary: null }),
    ];
    const allLabels = ["Solo vpn", "Solo proxy", "Solo tor", "Solo dns allowed", "Contatori negativi", "Senza riepilogo"];
    const riskLabels = () =>
      screen
        .queryAllByText(/^(Solo vpn|Solo proxy|Solo tor|Solo dns allowed|Contatori negativi|Senza riepilogo)$/, { selector: "p.text-2xl" })
        .map((element) => element.textContent);
    await renderUnlocked(riskSubjects);
    const riskGroup = filterGroup("Segnali bypass");
    const statusGroup = filterGroup("Stato eventi");
    expect(riskLabels()).toEqual(allLabels);

    fireEvent.click(riskGroup.getByRole("button", { name: "VPN sospette" }));
    expect(riskLabels()).toEqual(["Solo vpn"]);
    fireEvent.click(riskGroup.getByRole("button", { name: "Proxy sospetti" }));
    expect(riskLabels()).toEqual(["Solo proxy"]);
    fireEvent.click(riskGroup.getByRole("button", { name: "Tor sospetto" }));
    expect(riskLabels()).toEqual(["Solo tor"]);
    fireEvent.click(riskGroup.getByRole("button", { name: "Encrypted DNS" }));
    expect(riskLabels()).toEqual(["Solo dns allowed"]);

    fireEvent.click(statusGroup.getByRole("button", { name: "Blocked" }));
    expect(riskLabels()).toEqual([]);
    fireEvent.click(statusGroup.getByRole("button", { name: "Allowed" }));
    expect(riskLabels()).toEqual(["Solo dns allowed"]);
    fireEvent.click(riskGroup.getByRole("button", { name: "VPN sospette" }));
    expect(riskLabels()).toEqual([]);

    fireEvent.click(statusGroup.getByRole("button", { name: "Tutti" }));
    fireEvent.click(riskGroup.getByRole("button", { name: "Tutti i segnali" }));
    expect(riskLabels()).toEqual(allLabels);
  });

  test("matches the reference list predicate for every reachable combination of scope, target type, status and signal", async () => {
    // R618: differential oracle. `expectedVisible` is a verbatim transcription of the
    // visibleSubjects predicate at base 9276f550; device-likeness is declared per fixture.
    type Scope = "" | "device" | "web";
    type Entity = "" | "ip" | "domain" | "url";
    type Activity = "" | "allowed" | "blocked";
    type Risk = "" | "vpn" | "proxy" | "tor" | "dns";
    const riskCounters = {
      vpn: "vpn_suspected_events",
      proxy: "proxy_suspected_events",
      tor: "tor_suspected_events",
      dns: "encrypted_dns_events",
    } as const;
    const fixtures: Array<{ subject: NetworkTrackedSubject; deviceLike: boolean }> = [
      { deviceLike: true, subject: makeSubject({ id: 31, entity_type: "device", value: "10.0.0.31", resolved_label: "Diff device vuoto" }) },
      {
        deviceLike: true,
        subject: makeSubject({
          id: 32,
          entity_type: "device",
          value: "10.0.0.32",
          resolved_label: "Diff device allowed vpn",
          activity_summary: makeSummary({ allowed_events: 2, vpn_suspected_events: 1 }),
        }),
      },
      {
        deviceLike: true,
        subject: makeSubject({
          id: 33,
          entity_type: "ip",
          value: "192.168.1.33",
          notes: "Device interno ufficio",
          resolved_label: "Diff ip interno blocked dns",
          activity_summary: makeSummary({ blocked_events: 1, encrypted_dns_events: 3 }),
        }),
      },
      {
        deviceLike: false,
        subject: makeSubject({
          id: 34,
          entity_type: "ip",
          value: "8.8.4.34",
          resolved_label: "Diff ip esterno entrambi proxy",
          activity_summary: makeSummary({ allowed_events: 1, blocked_events: 5, proxy_suspected_events: 2 }),
        }),
      },
      {
        deviceLike: false,
        subject: makeSubject({
          id: 35,
          entity_type: "ip",
          value: "8.8.4.35",
          resolved_label: "Diff ip esterno negativi",
          activity_summary: makeSummary({ allowed_events: -1, blocked_events: -2, tor_suspected_events: -1 }),
        }),
      },
      {
        deviceLike: false,
        subject: makeSubject({
          id: 36,
          entity_type: "domain",
          value: "diff-36.test",
          resolved_label: "Diff dominio allowed tor",
          activity_summary: makeSummary({ allowed_events: 4, tor_suspected_events: 1 }),
        }),
      },
      { deviceLike: false, subject: makeSubject({ id: 37, entity_type: "domain", value: "diff-37.test", resolved_label: "Diff dominio senza riepilogo" }) },
      {
        deviceLike: false,
        subject: makeSubject({
          id: 38,
          entity_type: "url",
          value: "https://diff-38.test",
          resolved_label: "Diff url blocked tutti i segnali",
          activity_summary: makeSummary({
            blocked_events: 1,
            vpn_suspected_events: 1,
            proxy_suspected_events: 1,
            tor_suspected_events: 1,
            encrypted_dns_events: 1,
          }),
        }),
      },
      {
        deviceLike: false,
        subject: makeSubject({
          id: 39,
          entity_type: "url",
          value: "https://diff-39.test",
          resolved_label: "Diff url zero",
          activity_summary: makeSummary(),
        }),
      },
    ];
    function expectedVisible(scope: Scope, entity: Entity, activity: Activity, risk: Risk) {
      return fixtures
        .filter(({ subject, deviceLike }) => {
          const allowedEvents = subject.activity_summary?.allowed_events ?? 0;
          const blockedEvents = subject.activity_summary?.blocked_events ?? 0;
          if (scope === "device" && !deviceLike) {
            return false;
          }
          if (scope === "web" && deviceLike) {
            return false;
          }
          if (entity && subject.entity_type !== entity) {
            return false;
          }
          if (activity === "allowed" && allowedEvents <= 0) {
            return false;
          }
          if (activity === "blocked" && blockedEvents <= 0) {
            return false;
          }
          if (risk && (subject.activity_summary?.[riskCounters[risk]] ?? 0) <= 0) {
            return false;
          }
          return true;
        })
        .map(({ subject }) => subject.resolved_label);
    }
    const labelSet = new Set(fixtures.map(({ subject }) => subject.resolved_label));
    const diffLabels = () =>
      screen
        .queryAllByText((_, element) => element?.tagName === "P" && labelSet.has(element.textContent ?? ""), { selector: "p.text-2xl" })
        .map((element) => element.textContent);
    const scopes: Array<[Scope, string]> = [["", "Tutti"], ["device", "Dispositivi"], ["web", "Traffico esterno"]];
    const entities: Array<[Entity, string]> = [["", "Tutti"], ["ip", "IP"], ["domain", "Domini"], ["url", "URL"]];
    const activities: Array<[Activity, string]> = [["", "Tutti"], ["allowed", "Allowed"], ["blocked", "Blocked"]];
    const risks: Array<[Risk, string]> = [
      ["", "Tutti i segnali"],
      ["vpn", "VPN sospette"],
      ["proxy", "Proxy sospetti"],
      ["tor", "Tor sospetto"],
      ["dns", "Encrypted DNS"],
    ];

    await renderUnlocked(fixtures.map(({ subject }) => subject));
    expect(diffLabels()).toEqual(fixtures.map(({ subject }) => subject.resolved_label));
    let checked = 0;
    const nonEmpty = new Set<string>();
    for (const [scope, scopeLabel] of scopes) {
      // The target type group is hidden (and reset) on the device scope.
      for (const [entity, entityLabel] of scope === "device" ? entities.slice(0, 1) : entities) {
        for (const [activity, activityLabel] of activities) {
          for (const [risk, riskLabel] of risks) {
            fireEvent.click(filterGroup("Ambito").getByRole("button", { name: scopeLabel }));
            if (scope !== "device") {
              fireEvent.click(filterGroup("Tipo target esterno").getByRole("button", { name: entityLabel }));
            }
            fireEvent.click(filterGroup("Stato eventi").getByRole("button", { name: activityLabel }));
            fireEvent.click(filterGroup("Segnali bypass").getByRole("button", { name: riskLabel }));
            // Target type changes reload the list: wait for the reload before reading it.
            await waitFor(() => expect(screen.queryByText("Caricamento tracking.")).not.toBeInTheDocument());
            const expected = expectedVisible(scope, entity, activity, risk);
            expect([scope, entity, activity, risk, diffLabels()]).toEqual([scope, entity, activity, risk, expected]);
            expected.forEach((label) => nonEmpty.add(label));
            checked += 1;
          }
        }
      }
    }
    expect(checked).toBe(135);
    expect(nonEmpty.size).toBe(fixtures.length);
  }, 120000);

  test.each([
    ["Dispositivi", "Nessun dispositivo tracciato", "Attiva il tracking dai dettagli dispositivo o dalle viste operative di rete."],
    ["Traffico esterno", "Nessun target esterno tracciato", "Usa i flag nelle viste operative oppure registra qui un IP, dominio o URL."],
  ])("shows the empty state for scope %s", async (scope, title, description) => {
    await renderUnlocked([]);
    fireEvent.click(filterGroup("Ambito").getByRole("button", { name: scope }));
    expect(screen.getByText(title)).toBeInTheDocument();
    expect(screen.getByText(description)).toBeInTheDocument();
  });
});

describe("TrackingContent subject cards", () => {
  test("renders a device card with MAC history, snapshots, bypass tags, metrics and wiki analysis for admins", async () => {
    const events = Array.from({ length: 9 }, (_, index) =>
      makeEvent({
        id: index + 1,
        event_type: "web.server.allowed",
        url: index === 0 ? "https://a.test/path" : null,
        domain: index <= 1 ? "a.test" : null,
        dst_device_label: index <= 2 ? "Server C" : null,
        dst_ip: index <= 3 ? "8.8.8.8" : null,
      }),
    );
    await renderUnlocked([
      makeSubject({
        id: 10,
        entity_type: "device",
        value: "10.0.0.10",
        resolved_label: "Pc Mario",
        notes: "Postazione amministrazione",
        created_by_username: null,
        activity_summary: makeSummary({
          total_events: 9,
          allowed_events: 9,
          suspicious_events: 1,
          bytes_in: 1536,
          bytes_out: 150 * 1024,
          last_observed_at: "2026-10-02T10:00:00Z",
          top_detection_tags: ["vpn_suspected", "proxy_suspected", "tor_suspected", "encrypted_dns", "vpn_port", "wireguard_port", "custom_tag-x"],
          recent_events: events,
        }),
        scan_history: [
          { scan_id: 1, observed_at: "2026-10-01T01:00:00Z", status: "online", hostname: "pc-mario", ip_address: "10.0.0.10", mac_address: "aa:aa", open_ports: "22,80" },
          { scan_id: 2, observed_at: "2026-10-01T02:00:00Z", status: "offline", hostname: null, ip_address: "10.0.0.10", mac_address: "bb:bb", open_ports: null },
          { scan_id: 3, observed_at: "2026-10-01T03:00:00Z", status: "online", hostname: null, ip_address: "10.0.0.99", mac_address: null, open_ports: null },
          { scan_id: 4, observed_at: "2026-10-01T04:00:00Z", status: "online", hostname: null, ip_address: "10.0.0.10", mac_address: "aa:aa", open_ports: null },
          { scan_id: 5, observed_at: "2026-10-01T05:00:00Z", status: "online", hostname: null, ip_address: "10.0.0.10", mac_address: "cc:cc", open_ports: null },
        ],
      }),
    ]);

    const card = subjectCard("Pc Mario");
    const view = within(card);
    expect(view.getByText("Attivo")).toBeInTheDocument();
    expect(view.getByText("10.0.0.10 · aa:aa (ex bb:bb, cc:cc)", { selector: "p.font-mono" })).toBeInTheDocument();
    expect(view.getByText("Creato da n/d")).toBeInTheDocument();
    expect(view.getByText(`Aggiornato ${localeDate("2026-10-01T09:00:00Z")}`)).toBeInTheDocument();
    expect(view.getByText("Postazione amministrazione")).toBeInTheDocument();

    expect(metricValue(card, "Eventi")).toBe("9");
    expect(metricValue(card, "Allowed")).toBe("9");
    expect(metricValue(card, "Blocked")).toBe("0");
    expect(metricValue(card, "Segnali bypass")).toBe("1");
    expect(metricValue(card, "Ultimo visto")).toBe(localeDate("2026-10-02T10:00:00Z"));
    expect(view.getByText("Ultimo visto").parentElement?.className).toContain("bg-sky-50/80");
    expect(view.getByText("Eventi").parentElement?.className).toContain("px-3 py-3");

    expect(view.getByText("Segnali di bypass rilevati")).toBeInTheDocument();
    const bypass = within(view.getByText("Segnali di bypass rilevati").parentElement as HTMLElement);
    expect(bypass.getByText("VPN sospetta").className).toContain("bg-rose-50");
    expect(bypass.getByText("Proxy sospetto").className).toContain("bg-rose-50");
    expect(bypass.getByText("Tor sospetto").className).toContain("bg-rose-50");
    expect(bypass.getByText("Encrypted DNS").className).toContain("bg-amber-50");
    expect(bypass.getByText("Porta VPN").className).toContain("bg-amber-50");
    expect(bypass.getByText("WireGuard").className).toContain("bg-amber-50");
    expect(bypass.getByText("Custom Tag X").className).toContain("bg-gray-50");

    expect(view.getByText("1.5 KB")).toBeInTheDocument();
    expect(view.getByText("150 KB")).toBeInTheDocument();
    expect(view.getByText("9 voci")).toBeInTheDocument();

    expect(view.getByText("4 snapshot")).toBeInTheDocument();
    expect(view.getByText("Snapshot #1")).toBeInTheDocument();
    expect(view.getByText("Snapshot #4")).toBeInTheDocument();
    expect(view.queryByText("Snapshot #5")).not.toBeInTheDocument();
    expect(view.getByText("10.0.0.10 · aa:aa (ex bb:bb, cc:cc) · pc-mario")).toBeInTheDocument();
    expect(view.getByText("10.0.0.99")).toBeInTheDocument();
    expect(view.getByText("Porte 22,80")).toBeInTheDocument();
    expect(view.getAllByText("Porte n/d")).toHaveLength(3);
    expect(view.getByText("offline").className).not.toContain("emerald");

    const analysis = view.getByRole("link", { name: "Analizza navigazione con Gaia Wiki" });
    expect(wikiQuery(analysis.getAttribute("href"))).toBe(
      [
        "Analizza la navigazione del dispositivo Pc Mario in GAIA Rete e verifica se ci sono siti, domini o URL sospetti.",
        "Target: 10.0.0.10.",
        "Considera questi eventi recenti:",
        `- Traffico web Consentito: https://a.test/path (8.8.8.8) alle ${localeDate("2026-10-01T10:00:00Z")}`,
        `- Traffico web Consentito: a.test (8.8.8.8) alle ${localeDate("2026-10-01T10:00:00Z")}`,
        `- Traffico web Consentito: Server C (8.8.8.8) alle ${localeDate("2026-10-01T10:00:00Z")}`,
        `- Traffico web Consentito: 8.8.8.8 (8.8.8.8) alle ${localeDate("2026-10-01T10:00:00Z")}`,
        ...Array.from({ length: 4 }, () => `- Traffico web Consentito: destinazione n/d (ip n/d) alle ${localeDate("2026-10-01T10:00:00Z")}`),
        "Indicami eventuali indicatori di rischio, destinazioni anomale e priorità di verifica operativa.",
      ].join("\n"),
    );
  });

  test("renders a device card without history, events or summary and uses the value in the wiki analysis", async () => {
    await renderUnlocked([
      makeSubject({
        id: 11,
        entity_type: "device",
        value: "10.0.0.20",
        resolved_label: "",
        scan_history: undefined as unknown as NetworkTrackedSubject["scan_history"],
      }),
    ]);

    const card = screen.getByText("Snapshot dispositivo").closest("article") as HTMLElement;
    const view = within(card);
    expect(view.getByText("10.0.0.20", { selector: "p.font-mono" })).toBeInTheDocument();
    expect(view.getByText("Nessun dato")).toBeInTheDocument();
    expect(view.getByText("Nessuno snapshot storico disponibile per questo device.")).toBeInTheDocument();
    expect(view.getByText("Nessun match")).toBeInTheDocument();
    expect(view.getByText("Nessun evento correlato nel periodo osservato.")).toBeInTheDocument();
    expect(view.queryByText("Segnali di bypass rilevati")).not.toBeInTheDocument();
    expect(metricValue(card, "Eventi")).toBe("0");
    expect(metricValue(card, "Ultimo visto")).toBe("n/d");
    expect(view.getAllByText("0 B")).toHaveLength(2);
    expect(wikiQuery(view.getByRole("link", { name: "Analizza navigazione con Gaia Wiki" }).getAttribute("href"))).toContain(
      "Analizza la navigazione del dispositivo 10.0.0.20 in GAIA Rete",
    );

    mocks.getActivities.mockResolvedValueOnce(makeSummary());
    fireEvent.click(view.getByRole("button", { name: "Visualizza scheda completa" }));
    expect(await within(expandedModal()).findByText("Prime 0 voci")).toBeInTheDocument();
    expect(within(expandedModal()).getByText("10.0.0.20", { selector: "p.font-mono" })).toBeInTheDocument();
  });

  test("hides the browsing analysis for non-device subjects", async () => {
    await renderUnlocked([
      makeSubject({ id: 13, entity_type: "domain", value: "x.test", resolved_label: "Dominio x" }),
    ]);

    expect(screen.queryByRole("link", { name: "Analizza navigazione con Gaia Wiki" })).not.toBeInTheDocument();
    expect(within(subjectCard("Dominio x")).queryByText("Snapshot dispositivo")).not.toBeInTheDocument();
  });

  test("formats byte totals at exactly 100 KB without decimals and just below with one decimal", async () => {
    await renderUnlocked([
      makeSubject({
        id: 14,
        resolved_label: "Soglia byte",
        activity_summary: makeSummary({ bytes_in: 100 * 1024, bytes_out: 99.5 * 1024 }),
      }),
    ]);

    const view = within(subjectCard("Soglia byte"));
    expect(view.getByText("100 KB")).toBeInTheDocument();
    expect(view.queryByText("100.0 KB")).not.toBeInTheDocument();
    expect(view.getByText("99.5 KB")).toBeInTheDocument();
  });

  test("renders recent event cards with labels, tones, endpoints and wiki questions", async () => {
    const events = [
      makeEvent({
        id: 1,
        event_type: "content_filtering.https.blocked",
        protocol: null,
        src_ip: null,
        src_device_label: null,
        dst_ip: "169.254.1.1",
        dst_device_label: null,
        domain: "blocked.test",
        url: "https://blocked.test/a",
        matched_on: "domain",
        detection_tags: ["vpn_suspected", "odd_tag"],
        bytes_in: Number.NaN,
        bytes_out: 2 * 1024 ** 5,
      }),
      makeEvent({
        id: 2,
        event_type: "custom_area.sub-zone.denied",
        src_ip: "127.0.0.1",
        src_device_label: null,
        dst_ip: "192.168.1.1",
        dst_device_label: null,
        domain: null,
        url: "https://only-url.test",
        matched_on: "src_port",
        bytes_in: 512,
        bytes_out: Number.POSITIVE_INFINITY,
      }),
      makeEvent({ id: 3, event_type: "dns.request.dropped", matched_on: "dst_ip", dst_ip: "8.8.8.8", dst_device_label: "Google DNS" }),
      makeEvent({ id: 4, event_type: "content_filtering.http.SOMETHING_else", matched_on: "url" }),
      makeEvent({ id: 5, event_type: "", matched_on: "device" }),
      makeEvent({ id: 6, event_type: "firewall.rule.allowed", matched_on: "src_ip" }),
    ];
    await renderUnlocked([
      makeSubject({
        id: 20,
        entity_type: "domain",
        value: "",
        resolved_label: "Target senza valore",
        activity_summary: makeSummary({ allowed_events: 1, recent_events: events }),
      }),
    ]);

    const card = subjectCard("Target senza valore");
    const view = within(card);
    const eventCard = (label: string) => view.getByText(label, { selector: "p.font-medium" }).closest("div.relative") as HTMLElement;

    const first = within(eventCard("Filtro contenuti HTTPS"));
    expect(first.getByText("Bloccato").className).toContain("bg-rose-50");
    expect(first.getAllByText("n/d").length).toBeGreaterThanOrEqual(2);
    expect(first.getByText("Match su dominio")).toBeInTheDocument();
    expect(first.getByText("VPN sospetta").className).toContain("bg-rose-50");
    expect(first.getByText("Odd Tag").className).toContain("bg-gray-50");
    expect(first.getByText("IP non presente nell'evento.")).toBeInTheDocument();
    expect(first.getByText("blocked.test")).toBeInTheDocument();
    expect(first.getByText("Autoconfigurato in LAN, non instradato su Internet.")).toBeInTheDocument();
    expect(first.getByText("In 0 B")).toBeInTheDocument();
    expect(first.getByText("Out 2048 TB")).toBeInTheDocument();
    expect(first.getByText("Dominio blocked.test")).toBeInTheDocument();
    expect(first.getByText("URL https://blocked.test/a")).toBeInTheDocument();
    expect(first.queryByRole("button", { name: "Dettaglio IP" })).not.toBeInTheDocument();
    expect(wikiQuery(first.getByRole("link", { name: "Chiedi a Gaia Wiki" }).getAttribute("href"))).toBe(
      'Nel tracking rete di GAIA vedo l\'evento "Filtro contenuti HTTPS Bloccato" associato a Target senza valore. Mi spieghi cos\'è e cosa indicano gli IP n/d e 169.254.1.1, dominio blocked.test, URL https://blocked.test/a?',
    );
    expect((eventCard("Filtro contenuti HTTPS").querySelector("div.grid") as HTMLElement).className).not.toContain("md:grid-cols-2");

    const second = within(eventCard("Custom Area / Sub Zone"));
    expect(second.getByText("Negato").className).toContain("bg-rose-50");
    expect(second.getByText("TCP")).toBeInTheDocument();
    expect(second.getByText("Match su Src Port")).toBeInTheDocument();
    expect(second.getByText("Loopback locale")).toBeInTheDocument();
    expect(second.getByText("Indirizzo locale della macchina stessa.")).toBeInTheDocument();
    expect(second.getByText("https://only-url.test")).toBeInTheDocument();
    expect(second.getByText("Appartiene alla rete interna GAIA o a una LAN privata.")).toBeInTheDocument();
    expect(second.getByText("In 512 B")).toBeInTheDocument();
    expect(second.getByText("Out 0 B")).toBeInTheDocument();
    expect(second.queryByText(/^Dominio /)).not.toBeInTheDocument();
    expect(wikiQuery(second.getByRole("link", { name: "Chiedi a Gaia Wiki" }).getAttribute("href"))).toBe(
      'Nel tracking rete di GAIA vedo l\'evento "Custom Area / Sub Zone Negato" associato a Target senza valore. Mi spieghi cos\'è e cosa indicano gli IP 127.0.0.1 e 192.168.1.1, URL https://only-url.test?',
    );

    const third = within(eventCard("Richiesta DNS"));
    expect(third.getByText("Scartato").className).toContain("bg-amber-50");
    expect(third.getByText("Match su IP destinazione")).toBeInTheDocument();
    expect(third.getByText("Google DNS")).toBeInTheDocument();
    expect(third.getByText("Destinazione o sorgente raggiungibile su Internet.")).toBeInTheDocument();
    expect(third.getByText("PC Mario")).toBeInTheDocument();
    expect(third.getByRole("button", { name: "Dettaglio IP" })).toBeInTheDocument();
    expect(third.queryByText(/^URL /)).not.toBeInTheDocument();

    const fourth = within(eventCard("Filtro contenuti HTTP"));
    expect(fourth.getByText("Something Else").className).toContain("bg-gray-50");
    expect(fourth.getByText("Match su URL")).toBeInTheDocument();

    const fifth = within(eventCard("Evento rete"));
    expect(fifth.getByText("Match su dispositivo")).toBeInTheDocument();
    expect(wikiQuery(fifth.getByRole("link", { name: "Chiedi a Gaia Wiki" }).getAttribute("href"))).toContain('"Evento rete "');

    const sixth = within(eventCard("Regola firewall"));
    expect(sixth.getByText("Consentito").className).toContain("bg-emerald-50");
    expect(sixth.getByText("Match su IP sorgente")).toBeInTheDocument();
    expect(view.getByText("6 voci")).toBeInTheDocument();
  });

  test("filters recent events on the card by action and caps the list at 50", async () => {
    const events = [
      ...Array.from({ length: 51 }, (_, index) => makeEvent({ id: index + 1, event_type: "firewall.rule.allowed" })),
      makeEvent({ id: 100, event_type: "firewall.rule.blocked" }),
    ];
    await renderUnlocked([
      makeSubject({
        id: 30,
        resolved_label: "Molti eventi",
        activity_summary: makeSummary({ allowed_events: 51, blocked_events: 1, recent_events: events }),
      }),
    ]);

    const card = subjectCard("Molti eventi");
    expect(within(card).getByText("50 voci")).toBeInTheDocument();
    expect(within(card).getAllByRole("link", { name: "Chiedi a Gaia Wiki" })).toHaveLength(50);

    fireEvent.click(filterGroup("Stato eventi").getByRole("button", { name: "Blocked" }));
    expect(within(card).getByText("1 voci")).toBeInTheDocument();
    expect(within(card).getByText("Bloccato")).toBeInTheDocument();
  });

  test.each([
    [undefined, "Errore aggiornamento tracking", "boom"],
    [undefined, "Update rifiutato", new Error("Update rifiutato")],
  ])("toggles a subject and shows errors %#", async (_unused, message, error) => {
    await renderUnlocked([
      makeSubject({ id: 40, resolved_label: "Da disattivare", is_active: true }),
      makeSubject({ id: 41, resolved_label: "Disattivato", is_active: false }),
    ]);

    const pending = deferred<NetworkTrackedSubject>();
    mocks.updateSubject.mockReturnValueOnce(pending.promise);
    fireEvent.click(within(subjectCard("Da disattivare")).getByRole("button", { name: "Disattiva" }));
    expect(mocks.updateSubject).toHaveBeenCalledWith("token", 40, { is_active: false });
    expect(within(subjectCard("Da disattivare")).getByRole("button", { name: "..." })).toBeDisabled();
    await act(async () => {
      pending.resolve(makeSubject({ id: 40, resolved_label: "Da disattivare", is_active: false }));
    });
    expect(within(subjectCard("Da disattivare")).getByRole("button", { name: "Riattiva" })).toBeEnabled();
    expect(within(subjectCard("Disattivato")).getByRole("button", { name: "Riattiva" })).toBeInTheDocument();

    mocks.updateSubject.mockRejectedValueOnce(error);
    fireEvent.click(within(subjectCard("Disattivato")).getByRole("button", { name: "Riattiva" }));
    expect(mocks.updateSubject).toHaveBeenLastCalledWith("token", 41, { is_active: true });
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(within(subjectCard("Disattivato")).getByRole("button", { name: "Riattiva" })).toBeEnabled();
  });
});

describe("TrackingContent expanded subject modal", () => {
  test("loads the full activity, filters events and closes from button and backdrop", async () => {
    await renderUnlocked([
      makeSubject({
        id: 50,
        entity_type: "device",
        value: "10.0.0.50",
        resolved_label: "Device scheda",
        activity_summary: makeSummary({ total_events: 1 }),
        scan_history: [
          { scan_id: 1, observed_at: "2026-10-01T01:00:00Z", status: "online", hostname: null, ip_address: "10.0.0.50", mac_address: "aa:50", open_ports: null },
        ],
      }),
    ]);

    const pending = deferred<NetworkTrackedSubjectActivitySummary>();
    mocks.getActivities.mockReturnValueOnce(pending.promise);
    fireEvent.click(within(subjectCard("Device scheda")).getByRole("button", { name: "Visualizza scheda completa" }));
    expect(mocks.getActivities).toHaveBeenCalledWith("token", 50, { windowHours: 168, limit: 50 });
    expect(screen.getByText("Caricamento dettaglio completo.")).toBeInTheDocument();

    await act(async () => {
      pending.resolve(
        makeSummary({
          total_events: 7,
          allowed_events: 4,
          blocked_events: 3,
          suspicious_events: 2,
          last_observed_at: "2026-10-03T10:00:00Z",
          recent_events: [
            makeEvent({ id: 1, event_type: "firewall.rule.allowed" }),
            makeEvent({ id: 2, event_type: "firewall.rule.blocked" }),
          ],
        }),
      );
    });

    const modal = expandedModal();
    const view = within(modal);
    expect(view.getByText("10.0.0.50 · aa:50")).toBeInTheDocument();
    expect(metricValue(modal, "Eventi")).toBe("7");
    expect(metricValue(modal, "Allowed")).toBe("4");
    expect(metricValue(modal, "Blocked")).toBe("3");
    expect(metricValue(modal, "Segnali bypass")).toBe("2");
    expect(metricValue(modal, "Ultimo visto")).toBe(localeDate("2026-10-03T10:00:00Z"));
    expect(view.getByText("Eventi").parentElement?.className).toContain("px-4 py-4");
    expect(view.getByText("Prime 2 voci")).toBeInTheDocument();
    expect((view.getByText("Consentito").closest("div.relative")?.querySelector("div.grid") as HTMLElement).className).toContain(
      "md:grid-cols-2",
    );

    fireEvent.click(view.getByRole("button", { name: "Blocked" }));
    expect(view.getByText("Prime 1 voci")).toBeInTheDocument();
    expect(view.queryByText("Consentito")).not.toBeInTheDocument();
    expect(view.getByText("Bloccato")).toBeInTheDocument();
    expect(filterGroup("Stato eventi").getByRole("button", { name: "Blocked" }).className).toContain("bg-amber-50");

    fireEvent.click(view.getByRole("button", { name: "Tutti" }));
    fireEvent.click(view.getByRole("button", { name: "Allowed" }));
    expect(view.getByText("Prime 1 voci")).toBeInTheDocument();
    fireEvent.click(view.getByRole("button", { name: "Tutti" }));

    fireEvent.click(view.getByRole("button", { name: "Chiudi" }));
    expect(screen.queryByText("Scheda completa tracking")).not.toBeInTheDocument();

    mocks.getActivities.mockResolvedValueOnce(makeSummary());
    fireEvent.click(screen.getByRole("button", { name: "Visualizza scheda completa" }));
    expect(await screen.findByText("Nessun evento correlato nel periodo osservato.", { selector: "div" })).toBeInTheDocument();
    expect(within(expandedModal()).getByText("Prime 0 voci")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Chiudi scheda completa tracking" }));
    expect(screen.queryByText("Scheda completa tracking")).not.toBeInTheDocument();
  });

  test.each([
    [new Error("Attivita non disponibili"), "Attivita non disponibili"],
    ["boom", "Errore caricamento scheda completa"],
  ])("shows the activity loading error %#", async (error, message) => {
    await renderUnlocked([makeSubject({ id: 51, value: "err.test", resolved_label: "Scheda errore" })]);
    mocks.getActivities.mockRejectedValueOnce(error);

    fireEvent.click(screen.getByRole("button", { name: "Visualizza scheda completa" }));
    expect(await screen.findByText(message)).toBeInTheDocument();
    const view = within(expandedModal());
    expect(view.getByText("err.test", { selector: "p.font-mono" })).toBeInTheDocument();
    expect(view.queryByText(/^Prime /)).not.toBeInTheDocument();
  });

  test("falls back to the subject summary when the activity payload is null", async () => {
    await renderUnlocked([
      makeSubject({
        id: 52,
        resolved_label: "Fallback summary",
        activity_summary: makeSummary({
          total_events: 5,
          allowed_events: 1,
          blocked_events: 2,
          suspicious_events: 3,
          last_observed_at: "2026-10-04T10:00:00Z",
        }),
      }),
      makeSubject({ id: 53, resolved_label: "Fallback zero" }),
    ]);
    mocks.getActivities.mockResolvedValue(null);

    fireEvent.click(within(subjectCard("Fallback summary")).getByRole("button", { name: "Visualizza scheda completa" }));
    await waitFor(() => expect(screen.queryByText("Caricamento dettaglio completo.")).not.toBeInTheDocument());
    let modal = expandedModal();
    expect(metricValue(modal, "Eventi")).toBe("5");
    expect(metricValue(modal, "Allowed")).toBe("1");
    expect(metricValue(modal, "Blocked")).toBe("2");
    expect(metricValue(modal, "Segnali bypass")).toBe("3");
    expect(metricValue(modal, "Ultimo visto")).toBe(localeDate("2026-10-04T10:00:00Z"));
    expect(within(modal).getByText("Prime 0 voci")).toBeInTheDocument();
    expect(within(modal).getByText("Nessun evento correlato nel periodo osservato.")).toBeInTheDocument();
    fireEvent.click(within(modal).getByRole("button", { name: "Chiudi" }));

    fireEvent.click(within(subjectCard("Fallback zero")).getByRole("button", { name: "Visualizza scheda completa" }));
    await waitFor(() => expect(screen.queryByText("Caricamento dettaglio completo.")).not.toBeInTheDocument());
    modal = expandedModal();
    expect(metricValue(modal, "Eventi")).toBe("0");
    expect(metricValue(modal, "Allowed")).toBe("0");
    expect(metricValue(modal, "Blocked")).toBe("0");
    expect(metricValue(modal, "Segnali bypass")).toBe("0");
    expect(metricValue(modal, "Ultimo visto")).toBe("n/d");
  });

  test("applies the shared action filter to card, wiki analysis and modal events (case-insensitive key, other actions only in Tutti)", async () => {
    await renderUnlocked([
      makeSubject({
        id: 60,
        entity_type: "device",
        value: "10.0.0.60",
        resolved_label: "Filtro azioni",
        activity_summary: makeSummary({
          allowed_events: 1,
          blocked_events: 1,
          recent_events: [
            makeEvent({ id: 1, event_type: "Firewall.Rule.ALLOWED", domain: "a.example" }),
            makeEvent({ id: 2, event_type: "firewall.rule.blocked", domain: "b.example" }),
            makeEvent({ id: 3, event_type: "firewall.rule.denied", domain: "c.example" }),
          ],
        }),
      }),
    ]);

    let card = subjectCard("Filtro azioni");
    const analysisQuery = () =>
      wikiQuery(within(card).getByRole("link", { name: "Analizza navigazione con Gaia Wiki" }).getAttribute("href"));
    expect(within(card).getByText("3 voci")).toBeInTheDocument();
    expect(within(card).getByText("Consentito")).toBeInTheDocument();
    expect(within(card).getByText("Bloccato")).toBeInTheDocument();
    expect(within(card).getByText("Negato")).toBeInTheDocument();
    expect(analysisQuery()).toContain("a.example");
    expect(analysisQuery()).toContain("b.example");
    expect(analysisQuery()).toContain("c.example");

    fireEvent.click(filterGroup("Stato eventi").getByRole("button", { name: "Allowed" }));
    card = subjectCard("Filtro azioni");
    expect(within(card).getByText("1 voci")).toBeInTheDocument();
    expect(within(card).getByText("Consentito")).toBeInTheDocument();
    expect(within(card).queryByText("Bloccato")).not.toBeInTheDocument();
    expect(within(card).queryByText("Negato")).not.toBeInTheDocument();
    expect(analysisQuery()).toContain("a.example");
    expect(analysisQuery()).not.toContain("b.example");
    expect(analysisQuery()).not.toContain("c.example");

    fireEvent.click(filterGroup("Stato eventi").getByRole("button", { name: "Blocked" }));
    card = subjectCard("Filtro azioni");
    expect(within(card).getByText("1 voci")).toBeInTheDocument();
    expect(within(card).getByText("Bloccato")).toBeInTheDocument();
    expect(within(card).queryByText("Consentito")).not.toBeInTheDocument();
    expect(within(card).queryByText("Negato")).not.toBeInTheDocument();
    expect(analysisQuery()).toContain("b.example");
    expect(analysisQuery()).not.toContain("a.example");

    fireEvent.click(filterGroup("Stato eventi").getByRole("button", { name: "Tutti" }));
    card = subjectCard("Filtro azioni");
    mocks.getActivities.mockResolvedValueOnce(
      makeSummary({
        recent_events: [
          ...Array.from({ length: 51 }, (_, index) => makeEvent({ id: index + 1, event_type: "firewall.rule.allowed" })),
          makeEvent({ id: 99, event_type: "firewall.rule.denied" }),
        ],
      }),
    );
    fireEvent.click(within(card).getByRole("button", { name: "Visualizza scheda completa" }));
    expect(await screen.findByText("Prime 50 voci")).toBeInTheDocument();
    const modal = expandedModal();
    const view = within(modal);
    expect(view.getAllByRole("link", { name: "Chiedi a Gaia Wiki" })).toHaveLength(52);
    expect(view.getByText("Negato")).toBeInTheDocument();
    expect(view.queryByText("Nessun evento correlato nel periodo osservato.")).not.toBeInTheDocument();

    fireEvent.click(view.getByRole("button", { name: "Allowed" }));
    expect(view.getByText("Prime 50 voci")).toBeInTheDocument();
    expect(view.getAllByRole("link", { name: "Chiedi a Gaia Wiki" })).toHaveLength(51);
    expect(view.queryByText("Negato")).not.toBeInTheDocument();

    fireEvent.click(view.getByRole("button", { name: "Blocked" }));
    expect(view.getByText("Prime 0 voci")).toBeInTheDocument();
    expect(view.queryAllByRole("link", { name: "Chiedi a Gaia Wiki" })).toHaveLength(0);
    expect(view.getByText("Nessun evento correlato nel periodo osservato.")).toBeInTheDocument();
  });
});

describe("TrackingContent IP detail modal", () => {
  async function openIpDetails() {
    await renderUnlocked([
      makeSubject({
        id: 60,
        resolved_label: "Con IP pubblico",
        activity_summary: makeSummary({ recent_events: [makeEvent({ id: 1, dst_ip: "8.8.8.8" })] }),
      }),
    ]);
  }

  test("loads RDAP data with all fields and closes with the button", async () => {
    await openIpDetails();
    const pending = deferred<NetworkIpWhois>();
    mocks.getWhois.mockReturnValueOnce(pending.promise);

    fireEvent.click(screen.getByRole("button", { name: "Dettaglio IP" }));
    expect(mocks.getWhois).toHaveBeenCalledWith("token", "8.8.8.8");
    expect(screen.getByText("Caricamento dati RDAP/WHOIS.")).toBeInTheDocument();
    expect(within(ipModal()).getByText("8.8.8.8", { selector: "p.font-mono" })).toBeInTheDocument();

    await act(async () => {
      pending.resolve(
        makeWhois({
          label: "Google LLC",
          network_name: "GOOGLE",
          handle: "NET-8-8-8-0-1",
          country: "US",
          start_address: "8.8.8.0",
          end_address: "8.8.8.255",
          cidr: ["8.8.8.0/24", "8.8.4.0/24"],
          entities: ["GOGL", "ABUSE"],
          external_url: "https://rdap.example/ip/8.8.8.8",
        }),
      );
    });

    const modal = ipModal();
    const view = within(modal);
    expect(screen.queryByText("Caricamento dati RDAP/WHOIS.")).not.toBeInTheDocument();
    expect(metricValue(modal, "Scope")).toBe("public");
    expect(metricValue(modal, "Stato lookup")).toBe("ok");
    expect(view.getByText("Google LLC")).toBeInTheDocument();
    expect(view.getByText("GOOGLE")).toBeInTheDocument();
    expect(view.getByText("NET-8-8-8-0-1")).toBeInTheDocument();
    expect(view.getByText("US")).toBeInTheDocument();
    expect(view.getByText("8.8.8.0 - 8.8.8.255")).toBeInTheDocument();
    expect(view.getByText("8.8.8.0/24, 8.8.4.0/24")).toBeInTheDocument();
    expect(view.getByText("GOGL, ABUSE")).toBeInTheDocument();
    const rdapLink = view.getByRole("link", { name: "Apri RDAP sorgente" });
    expect(rdapLink).toHaveAttribute("href", "https://rdap.example/ip/8.8.8.8");
    expect(rdapLink).toHaveAttribute("target", "_blank");
    expect(rdapLink).toHaveAttribute("rel", "noreferrer");

    fireEvent.click(view.getByRole("button", { name: "Chiudi" }));
    expect(screen.queryByText("Dettaglio IP", { selector: "p" })).not.toBeInTheDocument();
  });

  test("shows n/d fallbacks when RDAP fields are empty and closes from the backdrop", async () => {
    await openIpDetails();
    mocks.getWhois.mockResolvedValueOnce(makeWhois({ start_address: "8.8.8.0", end_address: null, rdap_status: "unavailable" }));

    fireEvent.click(screen.getByRole("button", { name: "Dettaglio IP" }));
    expect(await within(ipModal()).findByText("Proprietario / ente")).toBeInTheDocument();
    const view = within(ipModal());
    expect(view.getAllByText("n/d")).toHaveLength(7);
    expect(view.queryByRole("link", { name: "Apri RDAP sorgente" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Chiudi dettaglio IP" }));
    expect(screen.queryByText("Dettaglio IP", { selector: "p" })).not.toBeInTheDocument();
  });

  test.each([
    ["IP interno gestito", "IP interno gestito"],
    [null, "IP interno o locale: nessun whois esterno necessario."],
  ])("renders the not-applicable lookup with label %s", async (label, text) => {
    await openIpDetails();
    mocks.getWhois.mockResolvedValueOnce(makeWhois({ rdap_status: "not_applicable", scope: "private", label }));

    fireEvent.click(screen.getByRole("button", { name: "Dettaglio IP" }));
    expect(await within(ipModal()).findByText(text)).toBeInTheDocument();
    expect(within(ipModal()).queryByText("Proprietario / ente")).not.toBeInTheDocument();
  });

  test.each([
    [new Error("RDAP fuori servizio"), "RDAP fuori servizio"],
    ["boom", "Errore caricamento dettaglio IP"],
  ])("shows the RDAP error %#", async (error, message) => {
    await openIpDetails();
    mocks.getWhois.mockRejectedValueOnce(error);

    fireEvent.click(screen.getByRole("button", { name: "Dettaglio IP" }));
    expect(await within(ipModal()).findByText(message)).toBeInTheDocument();
    expect(within(ipModal()).queryByText("Scope")).not.toBeInTheDocument();
  });
});

describe("TrackingContent create form and quick search", () => {
  test("validates the empty value and switches placeholders and examples", async () => {
    await renderUnlocked([]);

    fireEvent.click(screen.getByRole("button", { name: "Aggiungi tracking" }));
    expect(screen.getByText("Inserisci un valore da tracciare.")).toBeInTheDocument();
    expect(mocks.createSubject).not.toHaveBeenCalled();

    const typeSelect = screen.getByRole("combobox", { name: "Tipo target" });
    expect(screen.getByPlaceholderText("es. 8.8.8.8")).toBeInTheDocument();
    fireEvent.change(typeSelect, { target: { value: "domain" } });
    expect(screen.getByPlaceholderText("es. example.org")).toBeInTheDocument();
    fireEvent.change(typeSelect, { target: { value: "url" } });
    expect(screen.getByPlaceholderText("https://example.org/path")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "8.8.8.8" }));
    expect(typeSelect).toHaveValue("ip");
    expect(screen.getByRole("textbox", { name: "Valore da tracciare" })).toHaveValue("8.8.8.8");
    expect(screen.getByRole("textbox", { name: "Label operativa" })).toHaveValue("Resolver pubblico");
    fireEvent.click(screen.getByRole("button", { name: "dns.google" }));
    expect(typeSelect).toHaveValue("domain");
    expect(screen.getByRole("textbox", { name: "Label operativa" })).toHaveValue("Dominio applicativo");
    fireEvent.click(screen.getByRole("button", { name: "https://dns.google" }));
    expect(typeSelect).toHaveValue("url");
    expect(screen.getByRole("textbox", { name: "Valore da tracciare" })).toHaveValue("https://dns.google");
    expect(screen.getByRole("textbox", { name: "Label operativa" })).toHaveValue("URL completo");
  });

  test("creates a value subject, dedups by id and resets form and filters", async () => {
    await renderUnlocked([
      makeSubject({ id: 70, value: "old.test", resolved_label: "Vecchio" }),
      makeSubject({ id: 71, value: "other.test", resolved_label: "Altro" }),
    ]);

    fireEvent.click(screen.getByRole("checkbox", { name: "Mostra anche disattivati" }));
    fireEvent.change(screen.getByPlaceholderText("Cerca per valore, label o note"), { target: { value: "x" } });
    fireEvent.click(filterGroup("Ambito").getByRole("button", { name: "Traffico esterno" }));
    fireEvent.click(filterGroup("Tipo target esterno").getByRole("button", { name: "Domini" }));
    await waitFor(() => expect(screen.queryByText("Caricamento tracking.")).not.toBeInTheDocument());

    fireEvent.change(screen.getByRole("combobox", { name: "Tipo target" }), { target: { value: "domain" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Valore da tracciare" }), { target: { value: "  new.test  " } });
    fireEvent.change(screen.getByRole("textbox", { name: "Label operativa" }), { target: { value: "  Nuovo  " } });
    fireEvent.change(screen.getByRole("textbox", { name: "Note" }), { target: { value: "  Motivo  " } });

    const pending = deferred<NetworkTrackedSubject>();
    mocks.createSubject.mockReturnValueOnce(pending.promise);
    fireEvent.click(screen.getByRole("button", { name: "Aggiungi tracking" }));
    expect(mocks.createSubject).toHaveBeenCalledWith("token", {
      entity_type: "domain",
      value: "new.test",
      label: "Nuovo",
      notes: "Motivo",
    });
    expect(screen.getByRole("button", { name: "Salvataggio..." })).toBeDisabled();

    mocks.listSubjects.mockResolvedValue([
      makeSubject({ id: 70, value: "old.test", resolved_label: "Vecchio" }),
      makeSubject({ id: 71, value: "other.test", resolved_label: "Altro" }),
    ]);
    await act(async () => {
      pending.resolve(makeSubject({ id: 71, value: "new.test", resolved_label: "Nuovo" }));
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "Aggiungi tracking" })).toBeEnabled());

    expect(screen.getByRole("textbox", { name: "Valore da tracciare" })).toHaveValue("");
    expect(screen.getByRole("textbox", { name: "Label operativa" })).toHaveValue("");
    expect(screen.getByRole("textbox", { name: "Note" })).toHaveValue("");
    expect(screen.getByRole("checkbox", { name: "Mostra anche disattivati" })).not.toBeChecked();
    expect(screen.getByPlaceholderText("Cerca per valore, label o note")).toHaveValue("");
    expect(filterGroup("Ambito").getByRole("button", { name: "Tutti" }).className).toContain("bg-emerald-50");
    expect(filterGroup("Tipo target esterno").getByRole("button", { name: "Tutti" }).className).toContain("bg-emerald-50");
    expect(mocks.listSubjects).toHaveBeenLastCalledWith("token", {
      includeInactive: false,
      includeInferred: true,
      windowHours: 168,
      search: undefined,
    });
  });

  test("prepends the created subject before the reload and keeps the new state", async () => {
    await renderUnlocked([makeSubject({ id: 72, value: "a.test", resolved_label: "Esistente" })]);
    const reload = deferred<NetworkTrackedSubject[]>();
    mocks.listSubjects.mockReturnValue(reload.promise);
    mocks.createSubject.mockResolvedValueOnce(makeSubject({ id: 73, entity_type: "ip", value: "9.9.9.9", resolved_label: "Quad9" }));

    fireEvent.change(screen.getByRole("textbox", { name: "Valore da tracciare" }), { target: { value: "9.9.9.9" } });
    fireEvent.click(screen.getByRole("button", { name: "Aggiungi tracking" }));
    expect(mocks.createSubject).toHaveBeenCalledWith("token", { entity_type: "ip", value: "9.9.9.9", label: null, notes: null });
    await waitFor(() => expect(screen.getByText("Quad9", { selector: "p.text-2xl" })).toBeInTheDocument());
    expect(
      screen.getAllByText(/^(Quad9|Esistente)$/, { selector: "p.text-2xl" }).map((element) => element.textContent),
    ).toEqual(["Quad9", "Esistente"]);
  });

  test.each([
    [new Error("Valore non valido"), "Valore non valido"],
    ["boom", "Errore creazione tracking"],
  ])("shows the create error %#", async (error, message) => {
    await renderUnlocked([]);
    mocks.createSubject.mockRejectedValueOnce(error);

    fireEvent.change(screen.getByRole("textbox", { name: "Valore da tracciare" }), { target: { value: "bad" } });
    fireEvent.click(screen.getByRole("button", { name: "Aggiungi tracking" }));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Aggiungi tracking" })).toBeEnabled();
    expect(screen.getByRole("textbox", { name: "Valore da tracciare" })).toHaveValue("bad");
  });

  test("suggests tracked subjects from the quick search and applies them to the form", async () => {
    await renderUnlocked([
      makeSubject({ id: 80, entity_type: "ip", value: "1.2.3.4", label: "Resolver lab", resolved_label: "Resolver lab", notes: "nota lab" }),
      makeSubject({ id: 81, entity_type: "url", value: "https://lab.test", label: null, resolved_label: "", notes: null }),
      makeSubject({ id: 82, entity_type: "domain", value: "res.test", label: null, resolved_label: "Res lab domain" }),
      makeSubject({ id: 83, entity_type: "device", value: "10.0.0.83", resolved_label: "Device lab" }),
      makeSubject({ id: 84, entity_type: "domain", value: "lab4.test", resolved_label: "Lab 4" }),
      makeSubject({ id: 85, entity_type: "domain", value: "lab5.test", resolved_label: "Lab 5" }),
      makeSubject({ id: 86, entity_type: "domain", value: "lab6.test", resolved_label: "Lab 6" }),
      makeSubject({ id: 87, entity_type: "domain", value: "zzz.test", resolved_label: "Senza match" }),
    ]);

    const quickSearch = screen.getByRole("textbox", { name: "Ricerca rapida" });
    fireEvent.change(quickSearch, { target: { value: "  LAB " } });
    const suggestion = (value: string) => screen.getByText(value, { selector: "p.truncate.text-xs" }).closest("button") as HTMLElement;
    expect(screen.getAllByText(/^(1\.2\.3\.4|https:\/\/lab\.test|res\.test|10\.0\.0\.83|lab4\.test|lab5\.test|lab6\.test)$/, { selector: "p.truncate.text-xs" })).toHaveLength(6);
    expect(screen.queryByText("lab6.test", { selector: "p.truncate.text-xs" })).not.toBeInTheDocument();
    expect(within(suggestion("1.2.3.4")).getByText("IP")).toBeInTheDocument();
    expect(screen.queryByText("Recupera un target gia noto e usalo come base senza ricompilare tutto il form.")).not.toBeInTheDocument();
    await waitFor(() => expect(mocks.getDevices).toHaveBeenCalledWith("token", { search: "LAB", page: 1, pageSize: 6 }));

    fireEvent.click(suggestion("1.2.3.4"));
    expect(screen.getByRole("combobox", { name: "Tipo target" })).toHaveValue("ip");
    expect(screen.getByRole("textbox", { name: "Valore da tracciare" })).toHaveValue("1.2.3.4");
    expect(screen.getByRole("textbox", { name: "Label operativa" })).toHaveValue("Resolver lab");
    expect(screen.getByRole("textbox", { name: "Note" })).toHaveValue("nota lab");
    expect(quickSearch).toHaveValue("1.2.3.4");

    fireEvent.change(quickSearch, { target: { value: "lab" } });
    fireEvent.click(suggestion("https://lab.test"));
    expect(screen.getByRole("combobox", { name: "Tipo target" })).toHaveValue("url");
    expect(screen.getByRole("textbox", { name: "Label operativa" })).toHaveValue("");
    expect(screen.getByRole("textbox", { name: "Note" })).toHaveValue("");

    fireEvent.change(quickSearch, { target: { value: "lab" } });
    fireEvent.click(suggestion("res.test"));
    expect(screen.getByRole("combobox", { name: "Tipo target" })).toHaveValue("domain");
    expect(screen.getByRole("textbox", { name: "Label operativa" })).toHaveValue("Res lab domain");

    fireEvent.change(quickSearch, { target: { value: "lab" } });
    fireEvent.click(suggestion("10.0.0.83"));
    expect(screen.getByRole("textbox", { name: "Valore da tracciare" })).toHaveValue("res.test");
    expect(quickSearch).toHaveValue("lab");

    fireEvent.change(quickSearch, { target: { value: "nessuno" } });
    expect(await screen.findByText("Nessun target esistente corrisponde alla ricerca.")).toBeInTheDocument();
  });

  test("suggests devices, applies them with every label fallback and creates a device subject", async () => {
    await renderUnlocked([]);
    const devices = [
      makeDevice({
        id: 1,
        ip_address: "10.0.0.1",
        hostname: "pc-mario",
        resolved_label: "Pc Mario",
        assigned_user: {
          id: 5,
          username: "mrossi",
          email: "m@example.local",
          is_active: true,
          full_name: "Mario Rossi",
          office_location: null,
          phone_extension: null,
          is_placeholder_profile: false,
        },
      }),
      makeDevice({ id: 2, ip_address: "10.0.0.2", resolved_label: "", display_name: "", hostname: null }),
      makeDevice({ id: 3, ip_address: "10.0.0.3", resolved_label: "", display_name: "Display C", hostname: "host-c" }),
      makeDevice({ id: 4, ip_address: "10.0.0.4", resolved_label: "", display_name: "", hostname: "host-d" }),
      makeDevice({ id: 5, ip_address: "10.0.0.5", resolved_label: "Res E", display_name: null, hostname: null }),
      makeDevice({ id: 6, ip_address: "192.168.9.9", resolved_label: "Fuori ricerca" }),
    ];
    mocks.getDevices.mockResolvedValue({ items: devices, total: devices.length, page: 1, page_size: 6 });

    const quickSearch = screen.getByRole("textbox", { name: "Ricerca rapida" });
    const valueInput = screen.getByRole("textbox", { name: "Valore da tracciare" });
    const labelInput = screen.getByRole("textbox", { name: "Label operativa" });
    const notesInput = screen.getByRole("textbox", { name: "Note" });
    const deviceButton = async (ip: string) => {
      fireEvent.change(quickSearch, { target: { value: "10.0.0" } });
      const ipTexts = await screen.findAllByText(new RegExp(`^${ip.replace(/\./g, "\\.")}( ·|$)`), { selector: "p.truncate.text-xs" });
      return ipTexts.map((element) => element.closest("button") as HTMLElement).filter((button) => within(button).queryByText("DEVICE"))
        .at(-1) as HTMLElement;
    };

    const first = await deviceButton("10.0.0.1");
    expect(screen.getAllByText("DEVICE")).toHaveLength(5);
    expect(screen.queryByText("Fuori ricerca")).not.toBeInTheDocument();
    expect(within(first).getByText("Mario Rossi")).toBeInTheDocument();
    expect(within(first).getByText("10.0.0.1 · pc-mario")).toBeInTheDocument();
    fireEvent.click(first);
    expect(screen.getByRole("combobox", { name: "Tipo target" })).toHaveValue("ip");
    expect(valueInput).toHaveValue("10.0.0.1");
    expect(labelInput).toHaveValue("Mario Rossi");
    expect(notesInput).toHaveValue("Device interno associato a Mario Rossi");
    expect(quickSearch).toHaveValue("Pc Mario");
    expect(screen.getByText("Creazione come dispositivo")).toBeInTheDocument();
    expect(screen.getByText("Device #1 · 10.0.0.1")).toBeInTheDocument();

    const second = await deviceButton("10.0.0.2");
    expect(within(second).getByText("10.0.0.2")).toBeInTheDocument();
    fireEvent.click(second);
    expect(labelInput).toHaveValue("");
    expect(notesInput).toHaveValue("Device interno: 10.0.0.2");
    expect(quickSearch).toHaveValue("10.0.0.2");
    expect(screen.getByText("10.0.0.2", { selector: "p.mt-1.text-sm.font-medium" })).toBeInTheDocument();

    fireEvent.click(await deviceButton("10.0.0.3"));
    expect(labelInput).toHaveValue("Display C");
    expect(notesInput).toHaveValue("Device interno: host-c");
    expect(quickSearch).toHaveValue("Display C");
    expect(screen.getByText("Display C", { selector: "p.mt-1.text-sm.font-medium" })).toBeInTheDocument();

    fireEvent.click(await deviceButton("10.0.0.4"));
    expect(labelInput).toHaveValue("host-d");
    expect(quickSearch).toHaveValue("host-d");
    expect(screen.getByText("host-d", { selector: "p.mt-1.text-sm.font-medium" })).toBeInTheDocument();

    fireEvent.click(await deviceButton("10.0.0.5"));
    expect(labelInput).toHaveValue("Res E");
    expect(notesInput).toHaveValue("Device interno: Res E");
    expect(quickSearch).toHaveValue("Res E");
    expect(screen.getByText("Res E", { selector: "p.mt-1.text-sm.font-medium" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Usa come IP normale" }));
    expect(screen.queryByText("Creazione come dispositivo")).not.toBeInTheDocument();

    fireEvent.click(await deviceButton("10.0.0.1"));
    fireEvent.change(valueInput, { target: { value: "10.0.0.77" } });
    expect(screen.queryByText("Creazione come dispositivo")).not.toBeInTheDocument();

    fireEvent.click(await deviceButton("10.0.0.1"));
    fireEvent.change(labelInput, { target: { value: "   " } });
    fireEvent.change(notesInput, { target: { value: "" } });
    mocks.createSubject.mockResolvedValueOnce(makeSubject({ id: 90, entity_type: "device", value: "10.0.0.1", resolved_label: "Mario device" }));
    fireEvent.click(screen.getByRole("button", { name: "Aggiungi tracking" }));
    expect(mocks.createSubject).toHaveBeenCalledWith("token", { entity_type: "device", device_id: 1, label: null, notes: null });
    await waitFor(() => expect(screen.queryByText("Creazione come dispositivo")).not.toBeInTheDocument());

    await waitFor(() => expect(screen.getByRole("button", { name: "Aggiungi tracking" })).toBeEnabled());
    fireEvent.click(await deviceButton("10.0.0.1"));
    expect(screen.getByText("Creazione come dispositivo")).toBeInTheDocument();
    expect(labelInput).toHaveValue("Mario Rossi");
    mocks.createSubject.mockResolvedValueOnce(makeSubject({ id: 90, entity_type: "device", value: "10.0.0.1", resolved_label: "Mario device" }));
    fireEvent.click(screen.getByRole("button", { name: "Aggiungi tracking" }));
    expect(mocks.createSubject).toHaveBeenCalledTimes(2);
    expect(mocks.createSubject).toHaveBeenLastCalledWith("token", {
      entity_type: "device",
      device_id: 1,
      label: "Mario Rossi",
      notes: "Device interno associato a Mario Rossi",
    });
    await waitFor(() => expect(screen.queryByText("Creazione come dispositivo")).not.toBeInTheDocument());
  });

  test("ignores device responses that arrive after the quick search changed or was cleared", async () => {
    await renderUnlocked([]);
    const firstRequest = deferred<{ items: NetworkDevice[] }>();
    const secondRequest = deferred<{ items: NetworkDevice[] }>();
    const thirdRequest = deferred<{ items: NetworkDevice[] }>();
    mocks.getDevices
      .mockReturnValueOnce(firstRequest.promise)
      .mockReturnValueOnce(secondRequest.promise)
      .mockReturnValueOnce(thirdRequest.promise);

    const quickSearch = screen.getByRole("textbox", { name: "Ricerca rapida" });
    fireEvent.change(quickSearch, { target: { value: "10.0" } });
    await waitFor(() => expect(mocks.getDevices).toHaveBeenCalledTimes(1));
    fireEvent.change(quickSearch, { target: { value: "10.0." } });
    await act(async () => {
      firstRequest.resolve({ items: [makeDevice({ id: 1, ip_address: "10.0.0.1", resolved_label: "Stale" })] });
    });
    expect(screen.queryByText("DEVICE")).not.toBeInTheDocument();

    await waitFor(() => expect(mocks.getDevices).toHaveBeenCalledTimes(2));
    fireEvent.change(quickSearch, { target: { value: "10.0.0" } });
    await act(async () => {
      secondRequest.reject(new Error("stale failure"));
    });
    expect(screen.queryByText("DEVICE")).not.toBeInTheDocument();

    await waitFor(() => expect(mocks.getDevices).toHaveBeenCalledTimes(3));
    await act(async () => {
      thirdRequest.resolve({ items: [makeDevice({ id: 3, ip_address: "10.0.0.3", resolved_label: "Fresh" })] });
    });
    expect(await screen.findByText("Fresh")).toBeInTheDocument();

    fireEvent.change(quickSearch, { target: { value: "   " } });
    expect(screen.queryByText("DEVICE")).not.toBeInTheDocument();
    expect(screen.queryByText("Nessun target esistente corrisponde alla ricerca.")).not.toBeInTheDocument();
    expect(screen.getByText("Recupera un target gia noto e usalo come base senza ricompilare tutto il form.")).toBeInTheDocument();
    expect(mocks.getDevices).toHaveBeenCalledTimes(3);
  });

  test("clears device suggestions when the device lookup fails", async () => {
    await renderUnlocked([]);
    mocks.getDevices.mockResolvedValueOnce({ items: [makeDevice({ id: 1, ip_address: "10.0.0.1", resolved_label: "Primo" })] });
    const quickSearch = screen.getByRole("textbox", { name: "Ricerca rapida" });
    fireEvent.change(quickSearch, { target: { value: "10.0.0.1" } });
    expect(await screen.findByText("Primo")).toBeInTheDocument();

    mocks.getDevices.mockRejectedValueOnce(new Error("lookup failed"));
    fireEvent.change(quickSearch, { target: { value: "10.0.0" } });
    await waitFor(() => expect(mocks.getDevices).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByText("Primo")).not.toBeInTheDocument());
    expect(screen.getByText("Nessun target esistente corrisponde alla ricerca.")).toBeInTheDocument();
  });
});
