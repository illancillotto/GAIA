import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { AppShellProvider } from "@/components/layout/app-shell-context";
import NetworkStatisticsPage from "@/app/network/statistics/page";
import type {
  CurrentUser,
  NetworkStatisticsSummary,
  NetworkStatisticsTrafficItem,
  NetworkTrackedSubject,
} from "@/types/api";

const mocks = vi.hoisted(() => ({
  role: "admin" as string,
  search: "" as string,
  pathname: "/network/statistics",
  replace: vi.fn(),
  getStatistics: vi.fn(),
  listSubjects: vi.fn(),
  createSubject: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace }),
  usePathname: () => mocks.pathname,
  useSearchParams: () => new URLSearchParams(mocks.search),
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

vi.mock("@/lib/api", () => ({
  getNetworkStatistics: (...args: unknown[]) => mocks.getStatistics(...args),
  listNetworkTrackedSubjects: (...args: unknown[]) => mocks.listSubjects(...args),
  createNetworkTrackedSubject: (...args: unknown[]) => mocks.createSubject(...args),
}));

function traffic(overrides: Partial<NetworkStatisticsTrafficItem>): NetworkStatisticsTrafficItem {
  return {
    label: "item",
    ip_address: null,
    device_id: null,
    events_count: 1,
    bytes_in: 0,
    bytes_out: 0,
    bytes_total: 0,
    tracked_subject_id: null,
    ...overrides,
  };
}

function buildStats(overrides: Partial<NetworkStatisticsSummary> = {}): NetworkStatisticsSummary {
  return {
    window_hours: 24,
    generated_at: "2026-10-21T10:00:00Z",
    total_devices: 11,
    active_devices: 9,
    retired_devices: 2,
    online_devices: 7,
    offline_devices: 2,
    known_devices: 6,
    unknown_devices: 3,
    monitored_devices: 5,
    assigned_devices: 4,
    unassigned_devices: 5,
    placeholder_profiles: 1,
    devices_with_traffic: 3,
    firewall_count: 1,
    open_alerts: 2,
    total_events: 120,
    allowed_events: 100,
    blocked_events: 20,
    bytes_in: 2048,
    bytes_out: 500 * 1024 * 1024,
    unique_external_peers: 8,
    unique_domains: 14,
    top_device_types: [
      { key: "pc", label: "PC", count: 4 },
      { key: "printer", label: "Stampante", count: 1 },
    ],
    top_vendors: [],
    top_offices: [],
    top_assignees: [],
    severity_breakdown: [],
    protocol_breakdown: [],
    top_event_types: [],
    top_firewall_rules: [],
    top_domains: [
      traffic({ label: "example.com", events_count: 5, bytes_in: Number.NaN, bytes_out: 150, bytes_total: 150 * 1024 }),
      traffic({ label: "tracked.example", tracked_subject_id: 99 }),
    ],
    top_destinations: [
      traffic({ label: "8.8.8.8", ip_address: "8.8.8.8", events_count: 3 }),
      traffic({ label: "dns.cloud", ip_address: "1.1.1.1", events_count: 2 }),
      traffic({ label: "", ip_address: "9.9.9.9", events_count: 1 }),
      traffic({ label: "no-ip", ip_address: null }),
    ],
    top_source_devices: [
      traffic({ label: "pc-01", ip_address: "10.0.0.5", device_id: 7, events_count: 4 }),
      traffic({ label: "unknown-source", device_id: null }),
    ],
    hourly_timeline: [{ bucket: "10:00", events_count: 6, bytes_in: 10, bytes_out: 5 * 1024 * 1024 * 1024 * 1024 * 1024 }],
    ...overrides,
  };
}

function trackedSubject(overrides: Partial<NetworkTrackedSubject>): NetworkTrackedSubject {
  return {
    id: 1,
    entity_type: "ip",
    value: "8.8.8.8",
    normalized_value: "8.8.8.8",
    label: null,
    notes: null,
    is_active: true,
    device_id: null,
    created_by_user_id: 1,
    created_at: "2026-10-21T10:00:00Z",
    updated_at: "2026-10-21T10:00:00Z",
    ...overrides,
  } as NetworkTrackedSubject;
}

function getCard(title: string): HTMLElement {
  return screen.getByText(title).closest("article") as HTMLElement;
}

beforeEach(() => {
  mocks.role = "admin";
  mocks.search = "";
  mocks.replace.mockReset();
  mocks.getStatistics.mockReset().mockResolvedValue(buildStats());
  mocks.listSubjects.mockReset().mockResolvedValue([
    trackedSubject({ id: 1, entity_type: "ip", normalized_value: "8.8.8.8" }),
    trackedSubject({ id: 2, entity_type: "domain", normalized_value: "inactive.example", is_active: false }),
  ]);
  mocks.createSubject.mockReset();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("NetworkStatisticsPage — admin", () => {
  test.each(["admin", "super_admin"])("%s loads tracked subjects with the current window and shows toggles", async (role) => {
    mocks.role = role;
    render(<NetworkStatisticsPage />);

    await screen.findByText("Stato rete e anagrafica dispositivi");
    expect(mocks.getStatistics).toHaveBeenCalledWith("token", { windowHours: 24 });
    await waitFor(() => expect(mocks.listSubjects).toHaveBeenCalledWith("token", { windowHours: 24 }));

    const domains = getCard("Top domini navigati");
    expect(within(domains).getAllByRole("button", { name: /Traccia/ })).toHaveLength(2);
    const destinations = getCard("Top destinazioni esterne");
    expect(within(destinations).getAllByRole("button", { name: /Traccia/ })).toHaveLength(3);
    const sources = getCard("Top sorgenti interne");
    expect(within(sources).getAllByRole("button", { name: /Traccia/ })).toHaveLength(1);

    // tracked subject from map (8.8.8.8) and from tracked_subject_id (tracked.example)
    expect(within(destinations).getAllByTitle("Elemento gia tracciato")).toHaveLength(1);
    expect(within(domains).getAllByTitle("Elemento gia tracciato")).toHaveLength(1);
  });

  test("tracking toggles send the expected payloads", async () => {
    mocks.createSubject.mockImplementation(async (_token: string, payload: { entity_type: string }) =>
      trackedSubject({ id: 50, entity_type: payload.entity_type as NetworkTrackedSubject["entity_type"], normalized_value: "x" }),
    );
    render(<NetworkStatisticsPage />);
    await screen.findByText("Stato rete e anagrafica dispositivi");
    await waitFor(() => expect(mocks.listSubjects).toHaveBeenCalled());

    const domains = getCard("Top domini navigati");
    fireEvent.click(within(domains).getAllByRole("button", { name: /Traccia/ })[0]);
    await waitFor(() =>
      expect(mocks.createSubject).toHaveBeenLastCalledWith("token", { entity_type: "domain", value: "example.com" }),
    );

    const destinations = getCard("Top destinazioni esterne");
    const ipButtons = within(destinations).getAllByRole("button", { name: /Traccia/ });
    fireEvent.click(ipButtons[1]);
    await waitFor(() =>
      expect(mocks.createSubject).toHaveBeenLastCalledWith("token", { entity_type: "ip", value: "1.1.1.1", label: "dns.cloud" }),
    );
    fireEvent.click(within(destinations).getAllByRole("button", { name: /Traccia/ })[0]);
    await waitFor(() =>
      expect(mocks.createSubject).toHaveBeenLastCalledWith("token", { entity_type: "ip", value: "8.8.8.8", label: null }),
    );

    const sources = getCard("Top sorgenti interne");
    fireEvent.click(within(sources).getByRole("button", { name: /Traccia/ }));
    await waitFor(() =>
      expect(mocks.createSubject).toHaveBeenLastCalledWith("token", { entity_type: "device", device_id: 7, label: "pc-01" }),
    );
    expect(mocks.createSubject).toHaveBeenCalledTimes(4);
  });

  test("marks only the clicked toggle as busy for each traffic list", async () => {
    render(<NetworkStatisticsPage />);
    await screen.findByText("Stato rete e anagrafica dispositivi");
    await waitFor(() => expect(mocks.listSubjects).toHaveBeenCalled());

    const cases: Array<[string, number, number]> = [
      ["Top domini navigati", 0, 2],
      ["Top destinazioni esterne", 1, 3],
      ["Top sorgenti interne", 0, 1],
    ];
    for (const [title, index, total] of cases) {
      let resolve: (subject: NetworkTrackedSubject) => void = () => undefined;
      mocks.createSubject.mockReturnValueOnce(new Promise<NetworkTrackedSubject>((done) => (resolve = done)));
      fireEvent.click(within(getCard(title)).getAllByRole("button", { name: /Traccia/ })[index]);

      const busyButton = await within(getCard(title)).findByRole("button", { name: "..." });
      expect(busyButton).toBeDisabled();
      expect(within(getCard(title)).queryAllByRole("button", { name: /Traccia/ })).toHaveLength(total - 1);
      expect(screen.getAllByRole("button", { name: "..." })).toHaveLength(1);

      resolve(trackedSubject({ id: 70 + index, entity_type: "domain", normalized_value: "busy.example" }));
      await waitFor(() => expect(screen.queryByRole("button", { name: "..." })).not.toBeInTheDocument());
    }
  });

  test("marks a device as tracked from the tracked subject map", async () => {
    mocks.listSubjects.mockResolvedValue([trackedSubject({ id: 3, entity_type: "device", normalized_value: "7", device_id: 7 })]);
    render(<NetworkStatisticsPage />);
    await screen.findByText("Stato rete e anagrafica dispositivi");

    const sources = getCard("Top sorgenti interne");
    await waitFor(() => expect(within(sources).getByTitle("Elemento gia tracciato")).toBeInTheDocument());
    expect(within(getCard("Top destinazioni esterne")).queryByTitle("Elemento gia tracciato")).not.toBeInTheDocument();
  });

  test("shows tracking load and create errors", async () => {
    mocks.listSubjects.mockRejectedValueOnce(new Error("Tracking non disponibile"));
    mocks.createSubject.mockRejectedValueOnce(new Error("Creazione negata"));
    render(<NetworkStatisticsPage />);

    expect(await screen.findByText("Tracking non disponibile")).toBeInTheDocument();
    const sources = getCard("Top sorgenti interne");
    fireEvent.click(within(sources).getByRole("button", { name: /Traccia/ }));
    expect(await screen.findByText("Creazione negata")).toBeInTheDocument();
  });

  test("uses fallback tracking error messages for non-Error rejections", async () => {
    mocks.listSubjects.mockRejectedValueOnce("boom");
    mocks.createSubject.mockRejectedValueOnce("boom");
    render(<NetworkStatisticsPage />);

    expect(await screen.findByText("Errore caricamento tracking")).toBeInTheDocument();
    const sources = getCard("Top sorgenti interne");
    fireEvent.click(within(sources).getByRole("button", { name: /Traccia/ }));
    expect(await screen.findByText("Errore durante l'attivazione del tracking")).toBeInTheDocument();
  });
});

describe("NetworkStatisticsPage — non admin", () => {
  test.each(["viewer", "hr_manager"])("%s gets statistics without tracking calls or toggles", async (role) => {
    mocks.role = role;
    render(<NetworkStatisticsPage />);

    await screen.findByText("Stato rete e anagrafica dispositivi");
    expect(screen.getByText("Top domini navigati")).toBeInTheDocument();
    expect(screen.getByText("example.com")).toBeInTheDocument();
    expect(screen.getByText("pc-01")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Traccia/ })).not.toBeInTheDocument();
    expect(mocks.listSubjects).not.toHaveBeenCalled();
    expect(mocks.createSubject).not.toHaveBeenCalled();
  });
});

describe("NetworkStatisticsPage — statistics rendering", () => {
  test("renders KPIs, formatted bytes, count lists, timeline and overview notice", async () => {
    render(<NetworkStatisticsPage />);
    await screen.findByText("Stato rete e anagrafica dispositivi");

    expect(screen.getByText("120 eventi Sophos, 14 domini e 8 peer esterni nella finestra selezionata.")).toBeInTheDocument();
    expect(screen.getByText("2.0 KB")).toBeInTheDocument();
    expect(screen.getByText("500 MB")).toBeInTheDocument();
    expect(screen.getAllByText("Nessun dato disponibile nel perimetro selezionato.").length).toBeGreaterThan(0);
    expect(screen.getByText("PC")).toBeInTheDocument();
    expect(screen.getByText("10:00")).toBeInTheDocument();
    expect(screen.getByText("Out 5120 TB")).toBeInTheDocument();
    expect(screen.getByText("Tot 150 KB")).toBeInTheDocument();
    expect(screen.getByText("Out 150 B")).toBeInTheDocument();
    expect(screen.getAllByText("In 0 B").length).toBeGreaterThan(0);
    expect(screen.getByText("1.1.1.1 · dns.cloud")).toBeInTheDocument();
    expect(screen.getByText("10.0.0.5 · pc-01")).toBeInTheDocument();
    expect(screen.getByText("9.9.9.9")).toBeInTheDocument();
  });

  test("renders empty traffic, empty timeline and success tone without blocked events", async () => {
    mocks.getStatistics.mockResolvedValue(
      buildStats({
        blocked_events: 0,
        unassigned_devices: 0,
        top_domains: [],
        top_destinations: [],
        top_source_devices: [],
        hourly_timeline: [],
        top_device_types: [],
      }),
    );
    render(<NetworkStatisticsPage />);
    await screen.findByText("Stato rete e anagrafica dispositivi");

    expect(screen.getAllByText("Nessun traffico osservato nel periodo selezionato.")).toHaveLength(3);
    expect(screen.getByText("Nessuna timeline disponibile")).toBeInTheDocument();
  });

  test("shows load error and empty state when statistics fail", async () => {
    mocks.getStatistics.mockRejectedValueOnce(new Error("Statistiche KO"));
    render(<NetworkStatisticsPage />);

    expect(await screen.findByText("Statistiche KO")).toBeInTheDocument();
    expect(screen.getByText("Statistiche non disponibili")).toBeInTheDocument();
    expect(screen.getByText("Nessun dato caricato.")).toBeInTheDocument();
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
  });

  test("uses fallback load error for non-Error rejections", async () => {
    mocks.getStatistics.mockRejectedValueOnce("boom");
    render(<NetworkStatisticsPage />);
    expect(await screen.findByText("Errore nel caricamento statistiche rete")).toBeInTheDocument();
  });

  test("shows loading state while statistics are pending", async () => {
    mocks.getStatistics.mockReturnValue(new Promise(() => undefined));
    render(<NetworkStatisticsPage />);
    expect(screen.getByText("Caricamento statistiche rete.")).toBeInTheDocument();
  });
});

describe("NetworkStatisticsPage — blocked events tone and traffic list order", () => {
  function noticeCard(title: string): HTMLElement {
    return screen.getByText(title).parentElement as HTMLElement;
  }

  function kpiTile(label: string): HTMLElement {
    return screen.getByText(label).parentElement as HTMLElement;
  }

  test.each([
    { name: "blocked and unassigned devices", blocked: 20, unassigned: 5, tone: "bg-amber-50", blockedBorder: "border-amber-200/80", unassignedBorder: "border-amber-200/80" },
    { name: "no blocked events, unassigned devices", blocked: 0, unassigned: 3, tone: "bg-emerald-50", blockedBorder: "border-white/70", unassignedBorder: "border-amber-200/80" },
    { name: "blocked events, no unassigned devices", blocked: 1, unassigned: 0, tone: "bg-amber-50", blockedBorder: "border-amber-200/80", unassignedBorder: "border-white/70" },
  ])("uses the expected tone and KPI variants with $name", async ({ blocked, unassigned, tone, blockedBorder, unassignedBorder }) => {
    mocks.getStatistics.mockResolvedValue(buildStats({ blocked_events: blocked, unassigned_devices: unassigned }));
    render(<NetworkStatisticsPage />);
    await screen.findByText("Stato rete e anagrafica dispositivi");

    expect(noticeCard("Sintesi traffico")).toHaveClass(tone);
    expect(kpiTile("Blocchi")).toHaveClass(blockedBorder);
    expect(kpiTile("Senza utente")).toHaveClass(unassignedBorder);
    expect(within(kpiTile("Blocchi")).getByText(String(blocked))).toBeInTheDocument();
  });

  test("uses success tone and default KPI variants when statistics are missing", async () => {
    mocks.getStatistics.mockRejectedValueOnce(new Error("Statistiche KO"));
    render(<NetworkStatisticsPage />);
    await screen.findByText("Statistiche KO");

    expect(noticeCard("Sintesi traffico")).toHaveClass("bg-emerald-50");
    expect(kpiTile("Blocchi")).toHaveClass("border-white/70");
    expect(kpiTile("Senza utente")).toHaveClass("border-white/70");
    expect(within(kpiTile("Blocchi")).getByText("—")).toBeInTheDocument();
  });

  test("renders the traffic lists in order with their own items", async () => {
    render(<NetworkStatisticsPage />);
    await screen.findByText("Stato rete e anagrafica dispositivi");

    const titles = ["Top domini navigati", "Top destinazioni esterne", "Top sorgenti interne"];
    const cards = titles.map((title) => getCard(title));
    const section = cards[0].parentElement as HTMLElement;
    expect(Array.from(section.children)).toEqual(cards);
    expect(within(cards[0]).getByText("example.com")).toBeInTheDocument();
    expect(within(cards[1]).getByText("dns.cloud")).toBeInTheDocument();
    expect(within(cards[2]).getByText("pc-01")).toBeInTheDocument();
  });
});

describe("NetworkStatisticsPage — window selection and URL sync", () => {
  test("reads a valid window from the query string and keeps it in the URL", async () => {
    mocks.search = "window=72&foo=bar";
    render(<NetworkStatisticsPage />);
    await screen.findByText("Stato rete e anagrafica dispositivi");

    expect(mocks.getStatistics).toHaveBeenCalledWith("token", { windowHours: 72 });
    expect(mocks.replace).toHaveBeenCalledWith("/network/statistics?window=72&foo=bar", { scroll: false });
  });

  test("falls back to 24h for an invalid window and removes it from the URL", async () => {
    mocks.search = "window=999";
    render(<NetworkStatisticsPage />);
    await screen.findByText("Stato rete e anagrafica dispositivi");

    expect(mocks.getStatistics).toHaveBeenCalledWith("token", { windowHours: 24 });
    expect(mocks.replace).toHaveBeenCalledWith("/network/statistics", { scroll: false });
  });

  test.each(["", "window=", "window=0", "window=abc", "foo=bar"])("defaults to 24h when the query string is %j", async (search) => {
    mocks.search = search;
    render(<NetworkStatisticsPage />);
    await screen.findByText("Stato rete e anagrafica dispositivi");

    expect(mocks.getStatistics).toHaveBeenCalledWith("token", { windowHours: 24 });
    expect(screen.getByRole("combobox")).toHaveValue("24");
  });

  test("select and pills change the window and reload data", async () => {
    render(<NetworkStatisticsPage />);
    await screen.findByText("Stato rete e anagrafica dispositivi");

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "168" } });
    await waitFor(() => expect(mocks.getStatistics).toHaveBeenCalledWith("token", { windowHours: 168 }));
    await waitFor(() => expect(mocks.listSubjects).toHaveBeenCalledWith("token", { windowHours: 168 }));
    expect(mocks.replace).toHaveBeenCalledWith("/network/statistics?window=168", { scroll: false });

    fireEvent.click(screen.getByRole("button", { name: "Ultime 72h" }));
    await waitFor(() => expect(mocks.getStatistics).toHaveBeenCalledWith("token", { windowHours: 72 }));
  });
});
