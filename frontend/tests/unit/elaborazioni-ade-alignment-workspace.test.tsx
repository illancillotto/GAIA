import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { ElaborazioniAdeAlignmentWorkspace } from "@/components/elaborazioni/ade-alignment-workspace";
import type { CatDashboardSummary, CatDistretto } from "@/types/catasto";
import type {
  AdeAlignmentApplyPreviewResponse,
  AdeAlignmentApplyResponse,
  AdeAlignmentReportResponse,
  AdeWfsRunStatusResponse,
  AdeWfsSyncBboxResponse,
} from "@/types/gis";

const apiMocks = vi.hoisted(() => ({
  catastoGetDashboardAdeAlignment: vi.fn(),
  catastoGetDashboardSummary: vi.fn(),
  catastoGetDistrettoGeojson: vi.fn(),
  catastoGisApplyAdeAlignment: vi.fn(),
  catastoGisGetAdeAlignmentReport: vi.fn(),
  catastoGisGetAdeWfsRunStatus: vi.fn(),
  catastoGisGetLatestAdeWfsRunStatus: vi.fn(),
  catastoGisMarkAdeWfsRunFailed: vi.fn(),
  catastoGisPreviewAdeAlignmentApply: vi.fn(),
  catastoGisSyncAdeWfsBboxAsync: vi.fn(),
  catastoListDistretti: vi.fn(),
}));
const auth = vi.hoisted(() => ({ token: "tok" as string | null }));

vi.mock("@/lib/api/catasto", () => apiMocks);
vi.mock("@/lib/auth", () => ({ getStoredAccessToken: () => auth.token }));
vi.mock("@/components/app/protected-page", () => ({
  ProtectedPage: ({ children, title, requiredRoles }: { children: ReactNode; title: string; requiredRoles: string[] }) => (
    <main data-testid="protected-page" data-roles={requiredRoles.join(",")}>
      <h1>{title}</h1>
      {children}
    </main>
  ),
}));

function dashboard(overrides: Partial<CatDashboardSummary["ade_alignment"]> = {}): CatDashboardSummary {
  return {
    ade_alignment: {
      checked: false,
      has_disallineamenti: false,
      staged_particelle: 0,
      nuove_in_ade: 0,
      geometrie_variate: 0,
      mancanti_in_ade: 0,
      latest_fetched_at: null,
      message: "Placeholder AdE",
      ...overrides,
    },
  } as unknown as CatDashboardSummary;
}

function distretto(id: string, num: string, attivo = true): CatDistretto {
  return { id, num_distretto: num, attivo } as unknown as CatDistretto;
}

function runStatus(overrides: Partial<AdeWfsRunStatusResponse> = {}): AdeWfsRunStatusResponse {
  return {
    run_id: "abcdef1234567890",
    status: "completed",
    progress_phase: "completed",
    progress_message: null,
    requested_bbox: {},
    tiles: 10,
    tiles_completed: 10,
    progress_percent: 100,
    features: 1234,
    upserted: 5,
    with_geometry: 7,
    error: null,
    started_at: "2026-10-01T08:00:00Z",
    completed_at: "2026-10-01T09:00:00Z",
    ...overrides,
  };
}

function report(overrides: Partial<AdeAlignmentReportResponse["counters"]> = {}, threshold = 1): AdeAlignmentReportResponse {
  return {
    run_id: "abcdef1234567890",
    status: "completed",
    requested_bbox: {},
    geometry_threshold_m: threshold,
    started_at: "2026-10-01T08:00:00Z",
    completed_at: null,
    counters: {
      staged_particelle: 41,
      allineate: 42,
      nuove_in_ade: 43,
      geometrie_variate: 44,
      match_ambiguo: 0,
      mancanti_in_ade: 46,
      ...overrides,
    },
    samples: [],
  };
}

function preview(warnings: string[] = []): AdeAlignmentApplyPreviewResponse {
  return {
    run_id: "abcdef1234567890",
    status: "preview",
    selected_categories: [],
    geometry_threshold_m: 1,
    counters: { insert_new: 51, update_geometry: 52, suppress_missing: 0, skipped_ambiguous: 53, skipped_not_selected: 0 },
    impact: { affected_particelle: 0, utenze_collegate: 61, consorzio_units_collegate: 62, saved_selection_items: 0, ruolo_particelle_collegate: 63 },
    warnings,
    samples: [],
  };
}

function applyResult(): AdeAlignmentApplyResponse {
  return {
    run_id: "abcdef1234567890",
    status: "applied",
    selected_categories: [],
    geometry_threshold_m: 1,
    counters: { inserted_new: 71, updated_geometry: 72, suppressed_missing: 0, skipped_ambiguous: 0, skipped_not_selected: 0, skipped_missing_comune: 0 },
    warnings: [],
  };
}

function syncResponse(overrides: Partial<AdeWfsSyncBboxResponse> = {}): AdeWfsSyncBboxResponse {
  return {
    run_id: "feedface00000000",
    status: "queued",
    progress_phase: "queued",
    progress_message: "In attesa",
    requested_bbox: {},
    tiles: 12,
    tiles_completed: 0,
    progress_percent: 0,
    features: 0,
    upserted: 0,
    with_geometry: 0,
    ...overrides,
  };
}

function never<T>(): Promise<T> {
  return new Promise<T>(() => undefined);
}

async function flush(ms = 0): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

function setupLoad({
  summary = dashboard(),
  distretti = [] as CatDistretto[],
  latest = Promise.reject(new Error("no run")) as Promise<AdeWfsRunStatusResponse>,
  ade = never<CatDashboardSummary["ade_alignment"]>(),
}: {
  summary?: CatDashboardSummary | null;
  distretti?: CatDistretto[];
  latest?: Promise<AdeWfsRunStatusResponse>;
  ade?: Promise<CatDashboardSummary["ade_alignment"]>;
} = {}): void {
  apiMocks.catastoGetDashboardSummary.mockResolvedValue(summary);
  apiMocks.catastoListDistretti.mockResolvedValue(distretti);
  apiMocks.catastoGetDashboardAdeAlignment.mockReturnValue(ade);
  apiMocks.catastoGisGetLatestAdeWfsRunStatus.mockReturnValue(latest);
}

async function renderEmbedded(): Promise<void> {
  render(<ElaborazioniAdeAlignmentWorkspace embedded />);
  await flush();
}

function button(name: string | RegExp): HTMLButtonElement {
  return screen.getByRole("button", { name }) as HTMLButtonElement;
}

beforeEach(() => {
  vi.useFakeTimers();
  auth.token = "tok";
  for (const mock of Object.values(apiMocks)) mock.mockReset();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("ElaborazioniAdeAlignmentWorkspace", () => {
  test("standalone page without token renders empty states and skips every request", async () => {
    auth.token = null;
    render(<ElaborazioniAdeAlignmentWorkspace />);
    await flush();

    const page = screen.getByTestId("protected-page");
    expect(page.dataset.roles).toBe("admin,super_admin");
    expect(screen.getByRole("heading", { level: 1, name: "Allineamento AdE" })).toBeTruthy();
    expect(screen.getByText("Nessun dato disponibile.")).toBeTruthy();
    expect(screen.getByText("nessun run")).toBeTruthy();
    expect(screen.getByText("0/0")).toBeTruthy();
    expect(screen.getByText("Nessun run AdE")).toBeTruthy();
    expect(screen.getByText("Nessun report disponibile")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Preview applicazione" })).toBeNull();

    fireEvent.click(button("Aggiorna"));
    fireEvent.click(button("Allinea comprensorio"));
    await flush(5000);
    expect(apiMocks.catastoGetDashboardSummary).not.toHaveBeenCalled();
    expect(apiMocks.catastoGisSyncAdeWfsBboxAsync).not.toHaveBeenCalled();
    expect(screen.queryByText("Errore workspace")).toBeNull();
  });

  test("loads dashboard, active districts, completed run and report, then previews and applies", async () => {
    setupLoad({
      summary: dashboard({ latest_fetched_at: "2026-10-02T10:30:00Z" }),
      distretti: [distretto("d1", "01"), distretto("d2", "FD"), distretto("d3", "03", false), distretto("d4", "04")],
      latest: Promise.resolve(runStatus({ progress_message: "Tutto ok", error: "avviso run", completed_at: undefined })),
      ade: Promise.resolve(dashboard({ message: "AdE aggiornato", latest_fetched_at: "2026-10-02T10:30:00Z" }).ade_alignment),
    });
    apiMocks.catastoGisGetAdeAlignmentReport.mockResolvedValueOnce(report({}, 2));
    const { container } = render(<ElaborazioniAdeAlignmentWorkspace embedded />);
    await flush();

    expect(screen.queryByTestId("protected-page")).toBeNull();
    expect(container.firstElementChild?.className).toBe("space-y-6");
    expect(apiMocks.catastoGisGetAdeAlignmentReport).toHaveBeenCalledWith("tok", "abcdef1234567890", { geometryThresholdM: 1 });
    expect(screen.getByText("AdE aggiornato")).toBeTruthy();
    expect(screen.getByText("Distretti attivi").nextElementSibling?.textContent).toBe("2");
    expect(screen.getByText("Ultimo update").nextElementSibling?.textContent).not.toBe("—");
    expect(screen.getByText("abcdef12")).toBeTruthy();
    expect(screen.getByText("Completato · completed")).toBeTruthy();
    expect(screen.getByText("10/10")).toBeTruthy();
    expect(screen.getByText("Tutto ok")).toBeTruthy();
    expect(screen.getByText("avviso run").className).toBe("text-rose-700");
    expect(screen.getByText("Completato:").querySelector("span")?.textContent).toBe("—");
    expect(screen.getByText("completed", { selector: "span.rounded-full" }).className).toContain("text-emerald-700 bg-emerald-50");
    expect(screen.queryByRole("button", { name: "Segna come fallito" })).toBeNull();
    expect(screen.getByText("Staging run").nextElementSibling?.textContent).toBe("41");
    expect(screen.getByText("Match ambigui").nextElementSibling?.textContent).toBe("0");

    let resolvePreview: (value: AdeAlignmentApplyPreviewResponse) => void = () => undefined;
    apiMocks.catastoGisPreviewAdeAlignmentApply.mockReturnValueOnce(new Promise((resolve) => { resolvePreview = resolve; }));
    fireEvent.click(button("Preview applicazione"));
    await flush();
    expect(button("Allinea comprensorio").textContent).toBe("Allinea comprensorio");
    expect(button("Allinea comprensorio").disabled).toBe(true);
    resolvePreview(preview(["Attenzione A.", "Attenzione B."]));
    await flush();

    expect(apiMocks.catastoGisPreviewAdeAlignmentApply).toHaveBeenCalledWith("tok", "abcdef1234567890", {
      categories: ["nuove_in_ade", "geometrie_variate"],
      geometry_threshold_m: 2,
    });
    expect(screen.getByText("Preview applicazione calcolata.")).toBeTruthy();
    expect(screen.getByText("Attenzione A. Attenzione B.")).toBeTruthy();
    const input = screen.getByPlaceholderText("APPLICA abcdef12") as HTMLInputElement;
    const applyButton = button("Applica nuove e geometrie");
    expect(applyButton.disabled).toBe(true);
    fireEvent.change(input, { target: { value: "  APPLICA abcdef12  " } });
    expect(applyButton.disabled).toBe(false);

    apiMocks.catastoGisApplyAdeAlignment.mockResolvedValueOnce(applyResult());
    apiMocks.catastoGisGetAdeAlignmentReport.mockResolvedValueOnce(report({ staged_particelle: 99 }, 2));
    fireEvent.click(applyButton);
    await flush();

    expect(apiMocks.catastoGisApplyAdeAlignment).toHaveBeenCalledWith("tok", "abcdef1234567890", {
      categories: ["nuove_in_ade", "geometrie_variate"],
      geometry_threshold_m: 2,
      confirm: true,
      allow_suppress_missing: false,
    });
    expect(apiMocks.catastoGisGetAdeAlignmentReport).toHaveBeenLastCalledWith("tok", "abcdef1234567890", { geometryThresholdM: 2 });
    expect(screen.getByText("Apply AdE completato.")).toBeTruthy();
    expect(screen.getByText("Inserite 71 nuove particelle, aggiornate 72 geometrie.")).toBeTruthy();
    expect(screen.queryByText("Dry-run apply")).toBeNull();
    expect(screen.getByText("Staging run").nextElementSibling?.textContent).toBe("99");
  });

  test("blocks apply with ambiguous matches and reports preview/apply errors", async () => {
    setupLoad({ latest: Promise.resolve(runStatus()) });
    apiMocks.catastoGisGetAdeAlignmentReport.mockResolvedValue(report({ match_ambiguo: 3 }));
    await renderEmbedded();

    apiMocks.catastoGisPreviewAdeAlignmentApply.mockRejectedValueOnce(new Error("preview ko"));
    fireEvent.click(button("Preview applicazione"));
    await flush();
    expect(screen.getByText("preview ko")).toBeTruthy();

    apiMocks.catastoGisPreviewAdeAlignmentApply.mockRejectedValueOnce("x");
    fireEvent.click(button("Preview applicazione"));
    await flush();
    expect(screen.getByText("Errore preview applicazione")).toBeTruthy();

    apiMocks.catastoGisPreviewAdeAlignmentApply.mockResolvedValueOnce(preview());
    fireEvent.click(button("Preview applicazione"));
    await flush();
    expect(screen.getByText("Apply bloccato: sono presenti match ambigui.")).toBeTruthy();
    expect(screen.queryByPlaceholderText("APPLICA abcdef12")).toBeNull();
    expect(screen.queryByText("Errore workspace")).toBeNull();
  });

  test("apply failures surface Error message or fallback", async () => {
    setupLoad({ latest: Promise.resolve(runStatus()) });
    apiMocks.catastoGisGetAdeAlignmentReport.mockResolvedValue(report());
    apiMocks.catastoGisPreviewAdeAlignmentApply.mockResolvedValue(preview());
    await renderEmbedded();
    fireEvent.click(button("Preview applicazione"));
    await flush();
    fireEvent.change(screen.getByPlaceholderText("APPLICA abcdef12"), { target: { value: "APPLICA abcdef12" } });

    apiMocks.catastoGisApplyAdeAlignment.mockRejectedValueOnce(new Error("apply ko"));
    fireEvent.click(button("Applica nuove e geometrie"));
    await flush();
    expect(screen.getByText("apply ko")).toBeTruthy();

    apiMocks.catastoGisApplyAdeAlignment.mockRejectedValueOnce(42);
    fireEvent.click(button("Applica nuove e geometrie"));
    await flush();
    expect(screen.getByText("Errore apply AdE")).toBeTruthy();
    expect(screen.getByText("Dry-run apply")).toBeTruthy();
  });

  test("handlers return early when the token disappears", async () => {
    setupLoad({ latest: Promise.resolve(runStatus()) });
    apiMocks.catastoGisGetAdeAlignmentReport.mockResolvedValue(report());
    apiMocks.catastoGisPreviewAdeAlignmentApply.mockResolvedValue(preview());
    await renderEmbedded();
    fireEvent.click(button("Preview applicazione"));
    await flush();
    fireEvent.change(screen.getByPlaceholderText("APPLICA abcdef12"), { target: { value: "APPLICA abcdef12" } });

    auth.token = null;
    fireEvent.click(button("Applica nuove e geometrie"));
    fireEvent.click(button("Preview applicazione"));
    await flush();
    expect(apiMocks.catastoGisApplyAdeAlignment).not.toHaveBeenCalled();
    expect(apiMocks.catastoGisPreviewAdeAlignmentApply).toHaveBeenCalledTimes(1);
  });

  test("load failures show Error message or fallback; null dashboard ignores AdE update", async () => {
    apiMocks.catastoGetDashboardSummary.mockRejectedValueOnce(new Error("dash ko"));
    apiMocks.catastoListDistretti.mockResolvedValue([]);
    await renderEmbedded();
    expect(screen.getByText("Errore workspace")).toBeTruthy();
    expect(screen.getByText("dash ko")).toBeTruthy();
    cleanup();

    apiMocks.catastoGetDashboardSummary.mockRejectedValueOnce("boom");
    await renderEmbedded();
    expect(screen.getByText("Errore caricamento workspace AdE")).toBeTruthy();
    cleanup();

    setupLoad({ summary: null, ade: Promise.resolve(dashboard({ message: "mai visto" }).ade_alignment) });
    await renderEmbedded();
    expect(screen.queryByText("mai visto")).toBeNull();
    expect(screen.getByText("Nessun dato disponibile.")).toBeTruthy();
    cleanup();

    setupLoad({ ade: Promise.reject(new Error("ade ko")) });
    await renderEmbedded();
    expect(screen.getByText("Placeholder AdE")).toBeTruthy();
    expect(screen.getByText("Ultimo update").nextElementSibling?.textContent).toBe("—");
    expect(screen.getByText("Nessun run AdE")).toBeTruthy();
    expect(screen.queryByText("Errore workspace")).toBeNull();
  });

  test("polls a processing run until completion and loads the report", async () => {
    setupLoad({
      latest: Promise.resolve(runStatus({ status: "processing", progress_phase: "fetching", progress_percent: 140.25, tiles_completed: 3, started_at: undefined as unknown as string })),
    });
    const { container } = render(<ElaborazioniAdeAlignmentWorkspace embedded />);
    await flush();

    expect(apiMocks.catastoGisGetAdeAlignmentReport).not.toHaveBeenCalled();
    expect(screen.getAllByText("Download tile").length).toBeGreaterThan(0);
    expect(screen.getByText("processing", { selector: "span.rounded-full" }).className).toContain("text-sky-700 bg-sky-50");
    expect((container.querySelector(".transition-\\[width\\]") as HTMLElement).style.width).toBe("100%");
    expect(screen.getByText("Avviato:").querySelector("span")?.textContent).toBe("—");
    expect(button("Segna come fallito")).toBeTruthy();

    apiMocks.catastoGisGetAdeWfsRunStatus.mockResolvedValueOnce(runStatus({ status: "processing", progress_phase: "persisting", progress_percent: -5 }));
    await flush(2499);
    expect(apiMocks.catastoGisGetAdeWfsRunStatus).not.toHaveBeenCalled();
    await flush(1);
    expect(apiMocks.catastoGisGetAdeWfsRunStatus).toHaveBeenCalledWith("tok", "abcdef1234567890");
    expect(screen.getAllByText("Persistenza").length).toBeGreaterThan(0);
    expect((container.querySelector(".transition-\\[width\\]") as HTMLElement).style.width).toBe("0%");

    apiMocks.catastoGisGetAdeWfsRunStatus.mockResolvedValueOnce(runStatus());
    apiMocks.catastoGisGetAdeAlignmentReport.mockResolvedValueOnce(report());
    await flush(2500);
    expect(apiMocks.catastoGisGetAdeAlignmentReport).toHaveBeenCalledWith("tok", "abcdef1234567890", { geometryThresholdM: 1 });
    expect(screen.getByText(`Run AdE completato: ${(1234).toLocaleString("it-IT")} particelle scaricate.`)).toBeTruthy();
    expect(screen.getByText("Differenze AdE / GAIA")).toBeTruthy();
    await flush(5000);
    expect(apiMocks.catastoGisGetAdeWfsRunStatus).toHaveBeenCalledTimes(2);
  });

  test("polling reports failed runs and polling errors", async () => {
    setupLoad({ latest: Promise.resolve(runStatus({ status: "queued", progress_phase: "queued" })) });
    await renderEmbedded();
    expect(screen.getByText("queued", { selector: "span.rounded-full" }).className).toContain("text-amber-700 bg-amber-50");
    expect(screen.getAllByText("In coda").length).toBeGreaterThan(0);
    apiMocks.catastoGisGetAdeWfsRunStatus.mockResolvedValueOnce(runStatus({ status: "failed", progress_phase: "failed", error: "tile ko" }));
    await flush(2500);
    expect(screen.getByText("tile ko", { selector: "p.text-rose-700" })).toBeTruthy();
    expect(screen.getByText("failed", { selector: "span.rounded-full" }).className).toContain("text-rose-700 bg-rose-50");
    expect(screen.getAllByText("Fallito").length).toBeGreaterThan(0);
    cleanup();

    setupLoad({ latest: Promise.resolve(runStatus({ status: "queued", progress_phase: "queued" })) });
    await renderEmbedded();
    apiMocks.catastoGisGetAdeWfsRunStatus.mockResolvedValueOnce(runStatus({ status: "failed", progress_phase: "mystery", error: null }));
    await flush(2500);
    expect(screen.getByText("Run AdE fallito.")).toBeTruthy();
    expect(screen.getAllByText("mystery").length).toBeGreaterThan(0);
    cleanup();

    setupLoad({ latest: Promise.resolve(runStatus({ status: "processing" })) });
    await renderEmbedded();
    apiMocks.catastoGisGetAdeWfsRunStatus.mockRejectedValueOnce(new Error("poll ko"));
    await flush(2500);
    expect(screen.getByText("poll ko")).toBeTruthy();
    cleanup();

    setupLoad({ latest: Promise.resolve(runStatus({ status: "processing" })) });
    await renderEmbedded();
    apiMocks.catastoGisGetAdeWfsRunStatus.mockRejectedValueOnce(null);
    await flush(2500);
    expect(screen.getByText("Errore polling run AdE")).toBeTruthy();
  });

  test("unknown status uses neutral tone and no polling; missing token stops polling", async () => {
    setupLoad({ latest: Promise.resolve(runStatus({ status: "paused", progress_phase: "completed" })) });
    await renderEmbedded();
    expect(screen.getByText("paused", { selector: "span.rounded-full" }).className).toContain("text-slate-700 bg-slate-100");
    await flush(5000);
    expect(apiMocks.catastoGisGetAdeWfsRunStatus).not.toHaveBeenCalled();
    cleanup();

    let resolveLatest: (value: AdeWfsRunStatusResponse) => void = () => undefined;
    setupLoad({ latest: new Promise((resolve) => { resolveLatest = resolve; }) });
    await renderEmbedded();
    auth.token = null;
    resolveLatest(runStatus({ status: "processing" }));
    await flush(5000);
    expect(button("Segna come fallito")).toBeTruthy();
    expect(apiMocks.catastoGisGetAdeWfsRunStatus).not.toHaveBeenCalled();
    fireEvent.click(button("Segna come fallito"));
    await flush();
    expect(apiMocks.catastoGisMarkAdeWfsRunFailed).not.toHaveBeenCalled();
  });

  test("marks an active run as failed or reports the error", async () => {
    setupLoad({ latest: Promise.resolve(runStatus({ status: "processing" })) });
    apiMocks.catastoGisGetAdeWfsRunStatus.mockReturnValue(never());
    await renderEmbedded();

    apiMocks.catastoGisMarkAdeWfsRunFailed.mockRejectedValueOnce(new Error("mark ko"));
    fireEvent.click(button("Segna come fallito"));
    await flush();
    expect(screen.getByText("mark ko")).toBeTruthy();

    apiMocks.catastoGisMarkAdeWfsRunFailed.mockRejectedValueOnce(undefined);
    fireEvent.click(button("Segna come fallito"));
    await flush();
    expect(screen.getByText("Errore interruzione run AdE")).toBeTruthy();

    apiMocks.catastoGisMarkAdeWfsRunFailed.mockResolvedValueOnce(runStatus({ status: "failed", progress_phase: "failed" }));
    fireEvent.click(button("Segna come fallito"));
    await flush();
    expect(apiMocks.catastoGisMarkAdeWfsRunFailed).toHaveBeenLastCalledWith("tok", "abcdef1234567890");
    expect(screen.getByText("Run AdE marcato come fallito.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Segna come fallito" })).toBeNull();
  });

  test("start run requires active districts", async () => {
    setupLoad({ distretti: [distretto("d1", "FD"), distretto("d2", "02", false)] });
    await renderEmbedded();
    fireEvent.click(button("Allinea comprensorio"));
    await flush();
    expect(screen.getByText("Nessun distretto attivo disponibile per il comprensorio.")).toBeTruthy();
    expect(apiMocks.catastoGetDistrettoGeojson).not.toHaveBeenCalled();
  });

  test("start run computes the comprensorio bbox and queues the async run", async () => {
    setupLoad({ distretti: [distretto("d1", "01"), distretto("d2", "02"), distretto("d3", "03")] });
    await renderEmbedded();

    let resolveFirst: (value: unknown) => void = () => undefined;
    apiMocks.catastoGetDistrettoGeojson
      .mockReturnValueOnce(new Promise((resolve) => { resolveFirst = resolve; }))
      .mockResolvedValueOnce({ type: "Feature", properties: {}, geometry: { type: "MultiPolygon", coordinates: [[[[8.5, 39.9], [8.75, 40.1, 12], ["x", "y"]]]] } })
      .mockResolvedValueOnce({ type: "Feature", properties: {}, geometry: { type: "GeometryCollection", geometries: [] } });
    let resolveSync: (value: AdeWfsSyncBboxResponse) => void = () => undefined;
    apiMocks.catastoGisSyncAdeWfsBboxAsync.mockReturnValueOnce(new Promise((resolve) => { resolveSync = resolve; }));
    apiMocks.catastoGisGetAdeWfsRunStatus.mockReturnValue(never());

    fireEvent.click(button("Allinea comprensorio"));
    await flush();
    expect(screen.getByText("Calcolo bbox comprensorio e accodamento run AdE...")).toBeTruthy();
    expect(button("Allinea comprensorio").textContent).toBe("Allinea comprensorio");
    expect(apiMocks.catastoGetDistrettoGeojson.mock.calls.map((call) => call[1])).toEqual(["d1", "d2", "d3"]);

    resolveFirst({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[8.123456789, 39.5], [8.6, 40.25]]] } });
    await flush();
    expect(apiMocks.catastoGisSyncAdeWfsBboxAsync).toHaveBeenCalledWith("tok", {
      min_lon: 8.123457,
      min_lat: 39.5,
      max_lon: 8.75,
      max_lat: 40.25,
      max_tile_km2: 4,
      max_tiles: 400,
      count: 1000,
      max_pages_per_tile: 20,
    });

    resolveSync(syncResponse());
    await flush();
    expect(screen.getByText("Run AdE accodato: 12 tile stimati.")).toBeTruthy();
    expect(screen.getByText("feedface00000000")).toBeTruthy();
    expect(screen.getByText("In attesa")).toBeTruthy();
    expect(button("Run in corso...").disabled).toBe(true);
    expect(screen.getByText("Nessun report disponibile")).toBeTruthy();
  });

  test("start run errors: missing bbox, Error and non-Error failures", async () => {
    setupLoad({ distretti: [distretto("d1", "01")] });
    await renderEmbedded();

    apiMocks.catastoGetDistrettoGeojson.mockResolvedValueOnce({ type: "Feature", properties: {}, geometry: null });
    fireEvent.click(button("Allinea comprensorio"));
    await flush();
    expect(screen.getByText("BBox comprensorio non disponibile.")).toBeTruthy();

    apiMocks.catastoGetDistrettoGeojson.mockResolvedValueOnce({
      type: "Feature",
      properties: {},
      geometry: { type: "GeometryCollection", geometries: [{ type: "Point", coordinates: [] }] },
    });
    fireEvent.click(button("Allinea comprensorio"));
    await flush();
    expect(screen.getByText("BBox comprensorio non disponibile.")).toBeTruthy();
    expect(apiMocks.catastoGisSyncAdeWfsBboxAsync).not.toHaveBeenCalled();

    apiMocks.catastoGetDistrettoGeojson.mockResolvedValueOnce({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [8, 39] } });
    apiMocks.catastoGisSyncAdeWfsBboxAsync.mockRejectedValueOnce("sync ko");
    fireEvent.click(button("Allinea comprensorio"));
    await flush();
    expect(apiMocks.catastoGisSyncAdeWfsBboxAsync).toHaveBeenCalledWith("tok", expect.objectContaining({ min_lon: 8, min_lat: 39, max_lon: 8, max_lat: 39 }));
    expect(screen.getByText("Impossibile avviare il run AdE")).toBeTruthy();

    apiMocks.catastoGetDistrettoGeojson.mockRejectedValueOnce(new Error("geojson ko"));
    fireEvent.click(button("Allinea comprensorio"));
    await flush();
    expect(screen.getByText("geojson ko")).toBeTruthy();
    expect(button("Allinea comprensorio").disabled).toBe(false);
  });

  test("report counter cards and run KPIs keep order, classes and values", async () => {
    setupLoad({ latest: Promise.resolve(runStatus({ tiles: 9, tiles_completed: 4, features: 321, started_at: undefined })) });
    apiMocks.catastoGisGetAdeAlignmentReport.mockResolvedValueOnce(report());
    await renderEmbedded();

    const cards = [
      ["Staging run", "rounded-2xl bg-sky-50 p-4", "sky", "41"],
      ["Allineate", "rounded-2xl bg-emerald-50 p-4", "emerald", "42"],
      ["Nuove AdE", "rounded-2xl bg-amber-50 p-4", "amber", "43"],
      ["Geom. variate", "rounded-2xl bg-rose-50 p-4", "rose", "44"],
      ["Match ambigui", "rounded-2xl bg-slate-100 p-4 md:col-span-2 xl:col-span-1", "slate", "0"],
    ] as const;
    const first = screen.getByText("Staging run").parentElement as HTMLElement;
    const grid = first.parentElement as HTMLElement;
    expect(grid.className).toBe("grid gap-4 md:grid-cols-2 xl:grid-cols-4");
    expect(grid.children).toHaveLength(cards.length);
    cards.forEach(([label, boxClass, tone, value], index) => {
      const card = grid.children[index] as HTMLElement;
      const [eyebrow, figure] = Array.from(card.children) as HTMLElement[];
      expect(card.className).toBe(boxClass);
      expect(eyebrow.textContent).toBe(label);
      const eyebrowTone = tone === "slate" ? "text-slate-600" : `text-${tone}-700`;
      expect(eyebrow.className).toBe(`text-xs uppercase tracking-[0.18em] ${eyebrowTone}`);
      expect(figure.className).toBe(`mt-2 text-2xl font-semibold text-${tone}-900`);
      expect(figure.textContent).toBe(value);
    });

    expect(screen.getByText("Tile run").parentElement?.textContent).toContain("4/9");
    expect(screen.getByText("Particelle run").parentElement?.textContent).toContain("321");
    expect(screen.getByText("Staging report").parentElement?.textContent).toContain("41");
    expect(screen.getByText("Avviato:").querySelector("span")?.textContent).toBe("—");
    expect(button("Allinea comprensorio").disabled).toBe(false);
  });
});
