import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { WikiTelemetryPage } from "@/features/wiki/WikiTelemetryPage";
import type { WikiTelemetrySeriesPoint, WikiTelemetrySummary } from "@/types/api";

const mocks = vi.hoisted(() => ({
  exportWikiTelemetrySeries: vi.fn(),
  getStoredAccessToken: vi.fn(),
  getWikiTelemetryRetention: vi.fn(),
  getWikiTelemetrySummary: vi.fn(),
  getWikiTelemetrySeries: vi.fn(),
  getWikiTelemetrySchedule: vi.fn(),
  pruneWikiTelemetry: vi.fn(),
  refreshWikiTelemetry: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getStoredAccessToken: mocks.getStoredAccessToken,
}));

vi.mock("@/lib/api", () => ({
  exportWikiTelemetrySeries: mocks.exportWikiTelemetrySeries,
  getWikiTelemetryRetention: mocks.getWikiTelemetryRetention,
  getWikiTelemetrySummary: mocks.getWikiTelemetrySummary,
  getWikiTelemetrySeries: mocks.getWikiTelemetrySeries,
  getWikiTelemetrySchedule: mocks.getWikiTelemetrySchedule,
  pruneWikiTelemetry: mocks.pruneWikiTelemetry,
  refreshWikiTelemetry: mocks.refreshWikiTelemetry,
}));

function makePoint(overrides: Partial<WikiTelemetrySeriesPoint> = {}): WikiTelemetrySeriesPoint {
  return {
    metric_date: "2026-05-28",
    period_label: "P-global",
    total: 16,
    denied_count: 2,
    no_match_count: 1,
    docs_only_count: 3,
    live_count: 7,
    logic_count: 3,
    hybrid_count: 4,
    avg_latency_ms: 82,
    ...overrides,
  };
}

function makeSummary(overrides: Partial<WikiTelemetrySummary> = {}): WikiTelemetrySummary {
  return {
    total: 24,
    success_count: 19,
    denied_count: 3,
    no_match_count: 2,
    docs_only_count: 4,
    live_count: 10,
    logic_count: 4,
    hybrid_count: 6,
    avg_latency_ms: 82.4,
    top_tools: [{ key: "find_share_by_name", count: 6 }],
    top_modules: [{ key: "accessi", count: 8 }],
    top_modes: [{ key: "live_data", count: 10 }],
    top_fallback_reasons: [{ key: "docs_enrichment", count: 5 }],
    ...overrides,
  } as WikiTelemetrySummary;
}

function section(label: string): HTMLElement {
  return screen.getByText(label).closest("article") as HTMLElement;
}

function signal(prefix: string): string | null {
  const matches = screen.getAllByText((_, element) => element?.tagName === "P" && (element.textContent ?? "").startsWith(prefix));
  return matches[0].textContent;
}

async function renderLoaded() {
  render(<WikiTelemetryPage />);
  // Summary/global/schedule/retention and the module series are independent loads: wait for both.
  await waitFor(() => expect(screen.getByText("Job attivo · 30 3 * * * · Europe/Rome")).toBeInTheDocument());
  await waitFor(() => expect(screen.getByText("P-module")).toBeInTheDocument());
}

const originalCreate = Object.getOwnPropertyDescriptor(URL, "createObjectURL");
const originalRevoke = Object.getOwnPropertyDescriptor(URL, "revokeObjectURL");

describe("WikiTelemetryPage characterization (R296)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getStoredAccessToken.mockReturnValue("token");
    mocks.getWikiTelemetrySummary.mockResolvedValue(makeSummary());
    mocks.getWikiTelemetrySchedule.mockResolvedValue({
      enabled: true,
      cron: "30 3 * * *",
      timezone: "Europe/Rome",
      lookback_days: 35,
    });
    mocks.getWikiTelemetryRetention.mockResolvedValue({
      audit_retention_days: 365,
      daily_retention_days: 366,
      period_retention_days: 730,
    });
    mocks.getWikiTelemetrySeries.mockImplementation(async (_token: string, params: { dimensionType: string }) => ({
      items: params.dimensionType === "global" ? [makePoint()] : [makePoint({ period_label: "P-module", total: 9 })],
    }));
    mocks.refreshWikiTelemetry.mockResolvedValue({ status: "ok", days: 30 });
    mocks.pruneWikiTelemetry.mockResolvedValue({ status: "ok" });
    mocks.exportWikiTelemetrySeries.mockResolvedValue(new Blob(["csv"]));
  });

  afterEach(() => {
    if (originalCreate) Object.defineProperty(URL, "createObjectURL", originalCreate);
    else delete (URL as { createObjectURL?: unknown }).createObjectURL;
    if (originalRevoke) Object.defineProperty(URL, "revokeObjectURL", originalRevoke);
    else delete (URL as { revokeObjectURL?: unknown }).revokeObjectURL;
  });

  test("renders zero placeholders while the first load is pending", () => {
    mocks.getWikiTelemetrySummary.mockReturnValue(new Promise(() => undefined));
    render(<WikiTelemetryPage />);

    expect(screen.getByText("Job disattivo")).toBeInTheDocument();
    expect(screen.getByText("Config non disponibile")).toBeInTheDocument();
    expect(screen.getByText("Nessun punto storico")).toBeInTheDocument();
    expect(screen.getByText("Nessuna mode dominante")).toBeInTheDocument();
    expect(screen.getAllByText("Modulo non dichiarato").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Nessun fallback").length).toBeGreaterThan(0);
    expect(screen.getByText("Nessun contesto")).toBeInTheDocument();
    expect(screen.getByText("Trend top modulo")).toBeInTheDocument();
    expect(screen.getAllByText("0%")).toHaveLength(3);
    expect(screen.getAllByText("Nessun dato disponibile.").length).toBe(9);
    expect(screen.queryByText("Apri contesto")).not.toBeInTheDocument();
  });

  test("loads summary, schedule, retention and module series with the expected requests", async () => {
    await renderLoaded();

    expect(mocks.getWikiTelemetrySummary).toHaveBeenCalledWith("token", { days: 30 });
    expect(mocks.getWikiTelemetrySeries).toHaveBeenNthCalledWith(1, "token", { days: 30, dimensionType: "global", granularity: "day" });
    expect(mocks.getWikiTelemetrySeries).toHaveBeenNthCalledWith(2, "token", {
      days: 30,
      dimensionType: "module",
      dimensionKey: "accessi",
      granularity: "day",
    });
    expect(screen.getByText("79%")).toBeInTheDocument();
    expect(screen.getByText("latenza media 82 ms")).toBeInTheDocument();
    expect(screen.getByText("Trend top modulo: Accessi")).toBeInTheDocument();
    expect(screen.getByText("Apri contesto")).toHaveAttribute("href", "/nas-control");
    expect(screen.getByText("Ultimo periodo P-global")).toBeInTheDocument();
    expect(signal("Fallback prevalente:")).toBe("Fallback prevalente: docs_enrichment · 5 casi");
    expect(signal("Mode dominante:")).toBe("Mode dominante: Live");
    expect(screen.getByText("10 / 4 / 6")).toBeInTheDocument();
    expect(screen.getByText("366")).toBeInTheDocument();
    expect(screen.getByText("730")).toBeInTheDocument();
    expect(screen.getByText("35")).toBeInTheDocument();
  });

  test.each([
    ["n/d", "Nessuna mode dominante"],
    ["docs_only", "Docs"],
    ["live_data", "Live"],
    ["logic", "Logic"],
    ["hybrid", "Hybrid"],
    ["custom_mode", "custom_mode"],
  ])("maps the dominant mode %s to %s", async (mode, label) => {
    mocks.getWikiTelemetrySummary.mockResolvedValue(makeSummary({ top_modes: [{ key: mode, count: 1 }] }));
    await renderLoaded();

    expect(signal("Mode dominante:")).toBe(`Mode dominante: ${label}`);
  });

  test("humanizes every module, mode and fallback key in the top lists", async () => {
    mocks.getWikiTelemetrySummary.mockResolvedValue(
      makeSummary({
        top_modules: [
          { key: "accessi", count: 8 },
          { key: "rete", count: 7 },
          { key: "n/d", count: 6 },
          { key: "catasto", count: 5 },
          { key: "custom_module", count: 4 },
        ],
        top_modes: [
          { key: "docs_only", count: 6 },
          { key: "live_data", count: 5 },
          { key: "logic", count: 4 },
          { key: "hybrid", count: 3 },
          { key: "n/d", count: 2 },
          { key: "", count: 1 },
          { key: "other_mode", count: 1 },
        ],
        top_fallback_reasons: [
          { key: "docs_only", count: 7 },
          { key: "docs_insufficient_context", count: 6 },
          { key: "unsupported_access_request", count: 5 },
          { key: "unsupported_action_request", count: 4 },
          { key: "unsupported_external_live", count: 3 },
          { key: "n/d", count: 2 },
          { key: "other_reason", count: 1 },
        ],
      }),
    );
    await renderLoaded();

    const modules = section("Top moduli");
    expect(within(modules).getByText("Accessi")).toHaveAttribute("href", "/nas-control");
    expect(within(modules).getByText("catasto")).toHaveAttribute("href", "/catasto");
    expect(within(modules).getByText("Rete").tagName).toBe("SPAN");
    expect(within(modules).getByText("Modulo non dichiarato").tagName).toBe("SPAN");
    expect(within(modules).getByText("custom_module").tagName).toBe("SPAN");

    const modes = section("Top mode");
    for (const label of ["Docs", "Live", "Logic", "Hybrid", "other_mode"]) {
      expect(within(modes).getByText(label)).toBeInTheDocument();
    }
    expect(within(modes).getAllByText("Mode non dichiarata")).toHaveLength(2);

    const fallbacks = screen.getAllByText("Top fallback").map((node) => node.closest("article")).find(Boolean) as HTMLElement;
    for (const label of [
      "Docs only",
      "Docs insufficient context",
      "Access request blocked",
      "Action request blocked",
      "External live blocked",
      "Nessun fallback",
      "other_reason",
    ]) {
      expect(within(fallbacks).getByText(label)).toBeInTheDocument();
    }

    const tools = section("Top tool");
    expect(within(tools).getByText("find_share_by_name").tagName).toBe("SPAN");
    expect(signal("Mode dominante:")).toBe("Mode dominante: Docs");
    expect(signal("Fallback prevalente:")).toBe("Fallback prevalente: Docs only · 7 casi");
  });

  test("skips the module series for an undeclared top module and hides empty fallback counts", async () => {
    mocks.getWikiTelemetrySummary.mockResolvedValue(
      makeSummary({ top_modules: [{ key: "n/d", count: 3 }], top_fallback_reasons: [{ key: "n/d", count: 0 }] }),
    );
    mocks.getWikiTelemetrySchedule.mockResolvedValue({ enabled: false, cron: "0 1 * * *", timezone: "UTC", lookback_days: 7 });
    render(<WikiTelemetryPage />);

    await waitFor(() => expect(screen.getByText("Job disattivo · 0 1 * * * · UTC")).toBeInTheDocument());
    expect(mocks.getWikiTelemetrySeries).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Disattivo")).toBeInTheDocument();
    expect(screen.getByText("Trend top modulo: Modulo non dichiarato")).toBeInTheDocument();
    expect(signal("Fallback prevalente:")).toBe("Fallback prevalente: Nessun fallback");
  });

  test("skips the module series when there are no top modules", async () => {
    mocks.getWikiTelemetrySummary.mockResolvedValue(makeSummary({ top_modules: [], top_fallback_reasons: [] }));
    render(<WikiTelemetryPage />);

    await waitFor(() => expect(screen.getByText("Job attivo · 30 3 * * * · Europe/Rome")).toBeInTheDocument());
    expect(mocks.getWikiTelemetrySeries).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Trend top modulo")).toBeInTheDocument();
    expect(screen.getAllByText("Ricorrenze 0")).toHaveLength(2);
  });

  test("shows the session empty state when no token is stored", async () => {
    mocks.getStoredAccessToken.mockReturnValue(null);
    render(<WikiTelemetryPage />);

    expect(await screen.findByText("Telemetria Wiki non disponibile")).toBeInTheDocument();
    expect(screen.getByText("Sessione non disponibile.")).toBeInTheDocument();
    expect(mocks.getWikiTelemetrySummary).not.toHaveBeenCalled();
  });

  test.each([
    [new Error("summary down"), "summary down"],
    ["boom", "Errore caricamento telemetria Wiki"],
  ])("shows the load error empty state (%s)", async (failure, message) => {
    mocks.getWikiTelemetrySummary.mockRejectedValue(failure);
    render(<WikiTelemetryPage />);

    expect(await screen.findByText("Telemetria Wiki non disponibile")).toBeInTheDocument();
    expect(screen.getByText(message)).toBeInTheDocument();
  });

  test("reloads with the selected window and granularity from selects and pills", async () => {
    await renderLoaded();
    const [daysSelect, granularitySelect] = screen.getAllByRole("combobox");

    fireEvent.change(daysSelect, { target: { value: "60" } });
    await waitFor(() => expect(mocks.getWikiTelemetrySummary).toHaveBeenLastCalledWith("token", { days: 60 }));
    await waitFor(() => expect(screen.getByText("Ultimi 60 giorni")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "90g" }));
    await waitFor(() => expect(mocks.getWikiTelemetrySummary).toHaveBeenLastCalledWith("token", { days: 90 }));

    fireEvent.change(granularitySelect, { target: { value: "week" } });
    await waitFor(() =>
      expect(mocks.getWikiTelemetrySeries).toHaveBeenCalledWith("token", { days: 90, dimensionType: "global", granularity: "week" }),
    );
    expect(screen.getByText("Settimanale", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByText("settimanale")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Month" }));
    await waitFor(() =>
      expect(mocks.getWikiTelemetrySeries).toHaveBeenCalledWith("token", { days: 90, dimensionType: "global", granularity: "month" }),
    );
    await waitFor(() => expect(screen.getByText("Mensile", { selector: "p" })).toBeInTheDocument());
  });

  test("refreshes metrics and reloads summary and global series", async () => {
    await renderLoaded();
    mocks.getWikiTelemetrySummary.mockResolvedValue(makeSummary({ total: 99 }));

    fireEvent.click(screen.getByRole("button", { name: "Refresh metriche" }));

    expect(screen.getByRole("button", { name: "Refresh..." })).toBeDisabled();
    await waitFor(() => expect(screen.getByText("99")).toBeInTheDocument());
    expect(mocks.refreshWikiTelemetry).toHaveBeenCalledWith("token", { days: 30 });
    expect(screen.getByRole("button", { name: "Refresh metriche" })).toBeEnabled();
  });

  test.each([
    [new Error("refresh down"), "refresh down"],
    ["boom", "Errore refresh telemetria Wiki"],
  ])("keeps the page and shows the refresh error (%s)", async (failure, message) => {
    await renderLoaded();
    mocks.refreshWikiTelemetry.mockRejectedValue(failure);

    fireEvent.click(screen.getByRole("button", { name: "Refresh metriche" }));

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByText("24")).toBeInTheDocument();
  });

  test("prunes retention and reloads summary and global series", async () => {
    await renderLoaded();
    mocks.getWikiTelemetrySummary.mockResolvedValue(makeSummary({ total: 77 }));

    fireEvent.click(screen.getByRole("button", { name: "Prune retention" }));

    await waitFor(() => expect(screen.getByText("77")).toBeInTheDocument());
    expect(mocks.pruneWikiTelemetry).toHaveBeenCalledWith("token");
  });

  test.each([
    [new Error("prune down"), "prune down"],
    ["boom", "Errore prune telemetria Wiki"],
  ])("shows the prune error (%s)", async (failure, message) => {
    await renderLoaded();
    mocks.pruneWikiTelemetry.mockRejectedValue(failure);

    fireEvent.click(screen.getByRole("button", { name: "Prune retention" }));

    expect(await screen.findByText(message)).toBeInTheDocument();
  });

  test("exports the global series as a CSV download", async () => {
    const createObjectURL = vi.fn(() => "blob:r296");
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, "createObjectURL", { configurable: true, writable: true, value: createObjectURL });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, writable: true, value: revokeObjectURL });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    await renderLoaded();

    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));

    await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith("blob:r296"));
    expect(mocks.exportWikiTelemetrySeries).toHaveBeenCalledWith("token", { days: 30, dimensionType: "global", granularity: "day" });
    expect(click).toHaveBeenCalledTimes(1);
    expect(document.querySelector('a[download="wiki-telemetry-global-day.csv"]')).toBeNull();
    click.mockRestore();
  });

  test.each([
    [new Error("export down"), "export down"],
    ["boom", "Errore export telemetria Wiki"],
  ])("shows the export error (%s)", async (failure, message) => {
    await renderLoaded();
    mocks.exportWikiTelemetrySeries.mockRejectedValue(failure);

    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));

    expect(await screen.findByText(message)).toBeInTheDocument();
  });

  test.each(["Refresh metriche", "Export CSV", "Prune retention"])(
    "reports a missing session when %s is clicked without token",
    async (buttonName) => {
      await renderLoaded();
      mocks.getStoredAccessToken.mockReturnValue(null);

      fireEvent.click(screen.getByRole("button", { name: buttonName }));

      expect(await screen.findByText("Sessione non disponibile.")).toBeInTheDocument();
      expect(mocks.refreshWikiTelemetry).not.toHaveBeenCalled();
      expect(mocks.exportWikiTelemetrySeries).not.toHaveBeenCalled();
      expect(mocks.pruneWikiTelemetry).not.toHaveBeenCalled();
    },
  );
});
