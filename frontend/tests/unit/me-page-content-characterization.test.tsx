import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import MePageContent from "@/app/me/me-page-content";
import type {
  MeAssignedDevice,
  MeModuleStatusResponse,
  MeOperazioniActivity,
  MeOperazioniCase,
  MeOperazioniReport,
  MeOperazioniSummaryResponse,
  MePresenzeStatusResponse,
  MeSummaryResponse,
  MeVehicleAssignment,
  MeVehicleUsageSession,
  PresenzeDailyPunch,
  PresenzeDailyRecord,
  PresenzeEventSummary,
} from "@/types/api";

// Characterization of the CURRENT behavior of MePageContent (R169, decision D-CO2).
// Only API/auth clients and boundary modules (navigation, ProtectedPage shell, xlsx,
// browser download primitives) are mocked. Nothing is written to disk: downloads are
// intercepted in memory.

class FakeAuthError extends Error {}

const api = vi.hoisted(() => ({
  getMePresenzeDailyRecord: vi.fn(),
  getMePresenzeStatus: vi.fn(),
  getMePresenzeSummary: vi.fn(),
  getMeOperazioniSummary: vi.fn(),
  getMeStatus: vi.fn(),
  getMeSummary: vi.fn(),
  isAuthError: vi.fn(),
  listMeAssignedDevices: vi.fn(),
  listMePresenzeDailyRecords: vi.fn(),
  listMeOperazioniActivities: vi.fn(),
  listMeOperazioniCases: vi.fn(),
  listMeOperazioniReports: vi.fn(),
  listMeVehicleAssignments: vi.fn(),
  listMeVehicleSessions: vi.fn(),
}));

const auth = vi.hoisted(() => ({ getStoredAccessToken: vi.fn() }));

const nav = vi.hoisted(() => {
  const router = { push: vi.fn(), replace: vi.fn() };
  return { router, pathname: "/me", searchParams: new URLSearchParams("period=current") };
});

const xlsx = vi.hoisted(() => ({
  book_new: vi.fn(() => ({ sheets: [] as string[] })),
  json_to_sheet: vi.fn((rows: unknown[]) => ({ rows })),
  book_append_sheet: vi.fn(),
  write: vi.fn(() => new Uint8Array([1, 2, 3])),
}));

vi.mock("@/lib/api", () => api);
vi.mock("@/lib/auth", () => auth);
vi.mock("xlsx", () => ({
  utils: { book_new: xlsx.book_new, json_to_sheet: xlsx.json_to_sheet, book_append_sheet: xlsx.book_append_sheet },
  write: xlsx.write,
}));
vi.mock("@/components/app/protected-page", () => ({
  ProtectedPage: ({ children, title }: { children: React.ReactNode; title: string }) => (
    <main>
      <h1>{title}</h1>
      {children}
    </main>
  ),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => nav.router,
  useSearchParams: () => nav.searchParams,
}));

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function punch(overrides: Partial<PresenzeDailyPunch>): PresenzeDailyPunch {
  return { id: "p-1", daily_record_id: "r", sequence: 1, entry_time: null, exit_time: null, terminal_label: null, ...overrides };
}

function dailyRecord(overrides: Partial<PresenzeDailyRecord>): PresenzeDailyRecord {
  return {
    id: "record-1",
    collaborator_id: "collab-1",
    owner_user_id: null,
    application_user_id: 1,
    work_date: "2026-08-05",
    schedule_code: null,
    teo_minutes: null,
    ordinary_minutes: null,
    absence_minutes: null,
    justified_minutes: null,
    maggiorazione_minutes: null,
    mpe_minutes: null,
    straordinario_minutes: null,
    km_value: null,
    trasferta_minutes: null,
    trasferta_montano: false,
    reperibilita_unit: "none",
    reperibilita_quantity: null,
    override_straordinario_minutes: null,
    override_mpe_minutes: null,
    manual_note: null,
    request_type: null,
    request_description: null,
    request_status: null,
    request_authorized_by: null,
    resolved_absence_cause: null,
    validation_status: "pending",
    validated_by_user_id: null,
    validated_at: null,
    validation_note: null,
    effective_straordinario_minutes: null,
    effective_mpe_minutes: null,
    effective_extra_minutes: null,
    operational_status: "unknown",
    operational_formula_code: null,
    operational_expected_minutes: null,
    operational_worked_minutes: null,
    operational_missing_minutes: 0,
    operational_mpe_minutes: 0,
    operational_notes: [],
    night_minutes: 0,
    festive_minutes: 0,
    festive_night_minutes: 0,
    ordinary_night_minutes: 0,
    overtime_day_minutes: 0,
    overtime_night_minutes: 0,
    overtime_festive_minutes: 0,
    overtime_festive_night_minutes: 0,
    shift_festive_day_minutes: 0,
    shift_night_minutes: 0,
    shift_festive_night_minutes: 0,
    monthly_night_shift_count: 0,
    ordinary_night_bonus_threshold_met: false,
    ordinary_night_bonus_rate: null,
    stato: null,
    evidenze: null,
    raw_weekday: null,
    detail_title: null,
    detail_status: null,
    detail_programmed_schedule: null,
    detail_effective_schedule: null,
    detail_time_slots: null,
    detail_schedule_type: null,
    detail_theoretical_hours: null,
    detail_absence_hours: null,
    detail_day_summary: {},
    detail_day_totals: {},
    detail_requests: [],
    detail_anomalies: [],
    detail_punch_rows: [],
    detail_text: null,
    detail_error: null,
    special_day: null,
    holiday_kind: null,
    grants_recovery_day: false,
    recovery_day_credit: 0,
    uses_recovery_day: false,
    recovery_day_debit: 0,
    recovery_day_balance_delta: 0,
    raw_payload_json: {},
    source_job_id: null,
    created_at: "2026-08-06T08:00:00Z",
    updated_at: "2026-08-06T08:00:00Z",
    punches: [],
    ...overrides,
  } as PresenzeDailyRecord;
}

function meStatus(capabilities: Partial<MeModuleStatusResponse["capabilities"]>, username = "mario.rossi"): MeModuleStatusResponse {
  return {
    module: "me",
    enabled: true,
    username,
    capabilities: { presenze: false, operazioni: false, network: false, ...capabilities },
    message: "",
  };
}

function summary(overrides: Partial<MeSummaryResponse> = {}): MeSummaryResponse {
  return {
    period_start: "2026-08-01",
    period_end: "2026-08-31",
    ordinary_minutes: 0,
    extra_minutes: 0,
    absence_minutes: 0,
    worked_days: 0,
    anomaly_days: 0,
    km_from_presenze: 0,
    activities_count: 0,
    activity_minutes: 0,
    reports_count: 0,
    assigned_cases_count: 0,
    open_cases_count: 0,
    closed_cases_count: 0,
    vehicle_sessions_count: 0,
    vehicle_km: 0,
    assigned_devices_count: 0,
    active_vehicle_assignments_count: 0,
    ...overrides,
  };
}

function presenzeStatus(overrides: Partial<MePresenzeStatusResponse> = {}): MePresenzeStatusResponse {
  return {
    module: "presenze",
    enabled: true,
    mapped: true,
    collaborator_id: "collab-1",
    collaborator_name: "ROSSI MARIO",
    employee_code: "1234",
    message: "",
    ...overrides,
  };
}

function eventSummary(overrides: Partial<PresenzeEventSummary>): PresenzeEventSummary {
  return {
    id: "ev-1",
    collaborator_id: "collab-1",
    owner_user_id: null,
    application_user_id: 1,
    period_start: "2026-08-01",
    period_end: "2026-08-31",
    event_code: null,
    description: "Ferie",
    valid_from: null,
    valid_to: null,
    spettante_minutes: null,
    fruito_minutes: null,
    residuo_prec_minutes: null,
    saldo_minutes: null,
    autorizzato_minutes: null,
    pianificato_minutes: null,
    richiesto_minutes: null,
    saldo_totale_minutes: null,
    unitamisura: null,
    raw_payload_json: null,
    source_job_id: null,
    created_at: "2026-08-01T00:00:00Z",
    updated_at: "2026-08-01T00:00:00Z",
    ...overrides,
  };
}

function opSummary(overrides: Partial<MeOperazioniSummaryResponse> = {}): MeOperazioniSummaryResponse {
  return {
    period_start: "2026-08-01",
    period_end: "2026-08-31",
    activities_count: 0,
    activity_minutes: 0,
    reports_count: 0,
    assigned_cases_count: 0,
    open_cases_count: 0,
    closed_cases_count: 0,
    vehicle_sessions_count: 0,
    vehicle_km: 0,
    distinct_vehicles_count: 0,
    activity_statuses: [],
    activity_categories: [],
    ...overrides,
  };
}

function activity(overrides: Partial<MeOperazioniActivity>): MeOperazioniActivity {
  return {
    id: "act-1",
    activity_catalog_id: "cat-1",
    activity_name: null,
    activity_category: null,
    vehicle_id: null,
    vehicle_name: null,
    vehicle_plate_number: null,
    status: "submitted",
    started_at: "2026-08-03T07:00:00Z",
    ended_at: null,
    duration_minutes: null,
    text_note: null,
    review_outcome: null,
    review_note: null,
    submitted_at: null,
    created_at: "2026-08-03T07:00:00Z",
    ...overrides,
  };
}

function report(overrides: Partial<MeOperazioniReport>): MeOperazioniReport {
  return {
    id: "rep-1",
    report_number: "SEG-1",
    title: "Perdita canale",
    description: null,
    status: "open",
    category_name: null,
    severity_name: null,
    vehicle_name: null,
    vehicle_plate_number: null,
    created_at: "2026-08-03T08:00:00Z",
    updated_at: "2026-08-04T08:00:00Z",
    ...overrides,
  };
}

function caseItem(overrides: Partial<MeOperazioniCase>): MeOperazioniCase {
  return {
    id: "case-1",
    case_number: "PR-1",
    title: "Pratica uno",
    status: "open",
    priority_rank: null,
    category_name: null,
    severity_name: null,
    source_report_number: null,
    created_at: "2026-08-03T09:00:00Z",
    updated_at: "2026-08-03T09:00:00Z",
    started_at: null,
    resolved_at: null,
    closed_at: null,
    ...overrides,
  };
}

function session(overrides: Partial<MeVehicleUsageSession>): MeVehicleUsageSession {
  return {
    id: "ses-1",
    vehicle_id: "veh-1",
    vehicle_name: null,
    vehicle_plate_number: null,
    status: "closed",
    started_at: "2026-08-03T10:00:00Z",
    ended_at: null,
    km: 0,
    notes: null,
    operator_name: null,
    created_at: "2026-08-03T10:00:00Z",
    ...overrides,
  };
}

function device(overrides: Partial<MeAssignedDevice>): MeAssignedDevice {
  return {
    id: 1,
    ip_address: "10.0.0.1",
    hostname: null,
    display_name: null,
    resolved_label: "PC-01",
    lifecycle_state: "active",
    status: "online",
    device_type: null,
    operating_system: null,
    asset_label: null,
    location_hint: null,
    last_seen_at: "2026-08-05T12:00:00Z",
    updated_at: "2026-08-05T12:00:00Z",
    ...overrides,
  };
}

function assignment(overrides: Partial<MeVehicleAssignment>): MeVehicleAssignment {
  return {
    id: "asg-1",
    vehicle_id: "veh-1",
    vehicle_name: "Panda",
    vehicle_plate_number: null,
    vehicle_type: "auto",
    assignment_target_type: "user",
    start_at: "2026-01-10T08:00:00Z",
    end_at: null,
    reason: null,
    notes: null,
    is_active: true,
    ...overrides,
  };
}

function page<T>(items: T[]) {
  return { items, total: items.length, page: 1, page_size: 50 };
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

function dateTimeLabel(value: string): string {
  return new Intl.DateTimeFormat("it-IT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function setCapabilities(capabilities: Partial<MeModuleStatusResponse["capabilities"]>, username?: string) {
  api.getMeStatus.mockResolvedValue(meStatus(capabilities, username));
}

async function renderLoaded(props: Parameters<typeof MePageContent>[0] = {}) {
  const view = render(<MePageContent {...props} />);
  await waitFor(() => expect(screen.queryByText("Caricamento")).not.toBeInTheDocument());
  return view;
}

function metricCard(label: string, scope: HTMLElement = document.body): HTMLElement {
  const labelNode = within(scope)
    .getAllByText(label, { selector: "p" })
    .find((node) => node.parentElement?.classList.contains("metric-card"));
  if (!labelNode?.parentElement) throw new Error(`metric card ${label} not found`);
  return labelNode.parentElement;
}

function metricValue(label: string, scope?: HTMLElement): string {
  return metricCard(label, scope).querySelectorAll("p")[1].textContent ?? "";
}

function metricValueClass(label: string, scope?: HTMLElement): string {
  return metricCard(label, scope).querySelectorAll("p")[1].className;
}

function metricSub(label: string, scope?: HTMLElement): string | null {
  return metricCard(label, scope).querySelectorAll("p")[2]?.textContent ?? null;
}

function cardOf(text: string): HTMLElement {
  const node = screen.getByText(text);
  const card = node.closest(".rounded-2xl");
  if (!card) throw new Error(`card for ${text} not found`);
  return card as HTMLElement;
}

function modal(headingLabel: string): HTMLElement {
  const label = screen.getByText(headingLabel);
  const article = label.closest("article");
  if (!article) throw new Error(`modal ${headingLabel} not found`);
  return article as HTMLElement;
}

type Download = { filename: string; href: string; blob: Blob };
let downloads: Download[] = [];
let blobsByUrl: Map<string, Blob>;
const originalCreateObjectURL = URL.createObjectURL;
const originalRevokeObjectURL = URL.revokeObjectURL;

function installDownloadCapture() {
  downloads = [];
  blobsByUrl = new Map();
  let counter = 0;
  URL.createObjectURL = vi.fn((blob: Blob) => {
    counter += 1;
    const url = `blob:me-${counter}`;
    blobsByUrl.set(url, blob);
    return url;
  }) as typeof URL.createObjectURL;
  URL.revokeObjectURL = vi.fn() as typeof URL.revokeObjectURL;
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function click(this: HTMLAnchorElement) {
    downloads.push({ filename: this.download, href: this.getAttribute("href") ?? "", blob: blobsByUrl.get(this.getAttribute("href") ?? "") as Blob });
  });
}

function sheetRows(): Array<{ name: string; rows: unknown }> {
  return xlsx.book_append_sheet.mock.calls.map((call) => ({ name: call[2] as string, rows: (call[1] as { rows: unknown }).rows }));
}

function resetApiDefaults() {
  auth.getStoredAccessToken.mockReturnValue("token");
  api.isAuthError.mockImplementation((error: unknown) => error instanceof FakeAuthError);
  setCapabilities({});
  api.getMeSummary.mockResolvedValue(summary());
  api.getMePresenzeStatus.mockResolvedValue(presenzeStatus());
  api.listMePresenzeDailyRecords.mockResolvedValue({ ...page<PresenzeDailyRecord>([]), page_size: 200 });
  api.getMePresenzeSummary.mockResolvedValue({ period_start: "2026-08-01", period_end: "2026-08-31", items: [] });
  api.getMeOperazioniSummary.mockResolvedValue(opSummary());
  api.listMeOperazioniActivities.mockResolvedValue(page<MeOperazioniActivity>([]));
  api.listMeOperazioniReports.mockResolvedValue(page<MeOperazioniReport>([]));
  api.listMeOperazioniCases.mockResolvedValue(page<MeOperazioniCase>([]));
  api.listMeVehicleSessions.mockResolvedValue(page<MeVehicleUsageSession>([]));
  api.listMeAssignedDevices.mockResolvedValue({ items: [], total: 0 });
  api.listMeVehicleAssignments.mockResolvedValue({ items: [], total: 0 });
  api.getMePresenzeDailyRecord.mockResolvedValue(dailyRecord({}));
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-08-06T10:00:00Z"));
  vi.clearAllMocks();
  nav.pathname = "/me";
  nav.searchParams = new URLSearchParams("period=current");
  window.location.hash = "";
  resetApiDefaults();
  installDownloadCapture();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  URL.createObjectURL = originalCreateObjectURL;
  URL.revokeObjectURL = originalRevokeObjectURL;
  window.location.hash = "";
});

// ---------------------------------------------------------------------------
// Load orchestration
// ---------------------------------------------------------------------------

describe("MePageContent load orchestration", () => {
  test("without a stored token no API call is made and the loading badge stays visible", async () => {
    auth.getStoredAccessToken.mockReturnValue(null);

    render(<MePageContent />);
    await act(async () => {});

    expect(api.getMeStatus).not.toHaveBeenCalled();
    expect(api.getMeSummary).not.toHaveBeenCalled();
    expect(screen.getByText("Caricamento")).toBeInTheDocument();
    expect(screen.getByText("Giornaliere off")).toBeInTheDocument();
    expect(screen.getByText("Operazioni off")).toBeInTheDocument();
    expect(screen.getByText("Rete off")).toBeInTheDocument();
    expect(screen.getByText("Utente corrente")).toBeInTheDocument();
    // initial overview with a null summary falls back to zero everywhere
    expect(metricValue("Ore ordinarie")).toBe("0.0 h");
    expect(metricSub("Attività")).toBe("0.0 h registrate");
    expect(metricSub("Segnalazioni")).toBe("0 pratiche assegnate");
    expect(metricSub("KM mezzi")).toBe("0 sessioni");
    expect(metricSub("Dotazioni")).toBe("0 mezzi attivi");
    expect(metricValueClass("Anomalie giornaliere")).toContain("text-gray-900");
    expect(screen.getByText("0.0 km")).toBeInTheDocument();
  });

  test("with every capability off only status and summary are requested", async () => {
    setCapabilities({}, "");

    await renderLoaded();

    expect(api.getMeStatus).toHaveBeenCalledWith("token");
    expect(api.getMeSummary).toHaveBeenCalledWith("token", { periodStart: "2026-08-01", periodEnd: "2026-08-31" });
    for (const fn of [
      api.getMePresenzeStatus,
      api.listMePresenzeDailyRecords,
      api.getMePresenzeSummary,
      api.getMeOperazioniSummary,
      api.listMeOperazioniActivities,
      api.listMeOperazioniReports,
      api.listMeOperazioniCases,
      api.listMeVehicleSessions,
      api.listMeAssignedDevices,
      api.listMeVehicleAssignments,
    ]) {
      expect(fn).not.toHaveBeenCalled();
    }
    expect(screen.getByText("Giornaliere off")).toBeInTheDocument();
    expect(screen.getByText("Operazioni off")).toBeInTheDocument();
    expect(screen.getByText("Rete off")).toBeInTheDocument();
    expect(screen.getByText("Utente corrente")).toBeInTheDocument();
    expect(screen.getByText("Il modulo Giornaliere non è attivo per questo utente.")).toBeInTheDocument();
    expect(screen.getByText("Modulo Giornaliere non abilitato.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Export CSV" })).not.toBeInTheDocument();
  });

  test("with every capability on all eleven requests receive the period bounds", async () => {
    setCapabilities({ presenze: true, operazioni: true, network: true });

    await renderLoaded();

    const bounds = { periodStart: "2026-08-01", periodEnd: "2026-08-31" };
    expect(api.getMeSummary).toHaveBeenCalledWith("token", bounds);
    expect(api.getMePresenzeStatus).toHaveBeenCalledWith("token");
    expect(api.listMePresenzeDailyRecords).toHaveBeenCalledWith("token", { dateFrom: "2026-08-01", dateTo: "2026-08-31", page: 1, pageSize: 200 });
    expect(api.getMePresenzeSummary).toHaveBeenCalledWith("token", "2026-08-01", "2026-08-31");
    expect(api.getMeOperazioniSummary).toHaveBeenCalledWith("token", bounds);
    expect(api.listMeOperazioniActivities).toHaveBeenCalledWith("token", { ...bounds, page: 1, pageSize: 50 });
    expect(api.listMeOperazioniReports).toHaveBeenCalledWith("token", { ...bounds, page: 1, pageSize: 50 });
    expect(api.listMeOperazioniCases).toHaveBeenCalledWith("token", { ...bounds, page: 1, pageSize: 50 });
    expect(api.listMeVehicleSessions).toHaveBeenCalledWith("token", { ...bounds, page: 1, pageSize: 50 });
    expect(api.listMeAssignedDevices).toHaveBeenCalledWith("token");
    expect(api.listMeVehicleAssignments).toHaveBeenCalledWith("token");
    expect(api.getMeStatus.mock.invocationCallOrder[0]).toBeLessThan(api.getMeSummary.mock.invocationCallOrder[0]);
    expect(screen.getByText("Giornaliere")).toBeInTheDocument();
    expect(screen.getByText("Operazioni")).toBeInTheDocument();
    expect(screen.getByText("Rete")).toBeInTheDocument();
    expect(screen.getByText("mario.rossi")).toBeInTheDocument();
  });

  test("operazioni capability alone gates activities, reports, cases, sessions and vehicle assignments", async () => {
    setCapabilities({ operazioni: true });

    await renderLoaded();

    expect(api.getMeOperazioniSummary).toHaveBeenCalledTimes(1);
    expect(api.listMeVehicleAssignments).toHaveBeenCalledTimes(1);
    expect(api.listMeAssignedDevices).not.toHaveBeenCalled();
    expect(api.getMePresenzeStatus).not.toHaveBeenCalled();
  });

  test("network capability alone only adds assigned devices", async () => {
    setCapabilities({ network: true });

    await renderLoaded();

    expect(api.listMeAssignedDevices).toHaveBeenCalledTimes(1);
    expect(api.listMeVehicleAssignments).not.toHaveBeenCalled();
    expect(api.getMeOperazioniSummary).not.toHaveBeenCalled();
  });

  test("an auth error shows the session message and clears the loading badge", async () => {
    api.getMeStatus.mockRejectedValue(new FakeAuthError("401"));

    await renderLoaded();

    expect(screen.getByText("Sessione non valida. Effettua nuovamente il login.")).toBeInTheDocument();
    expect(api.getMeSummary).not.toHaveBeenCalled();
  });

  test("a generic Error from any parallel request shows its message", async () => {
    setCapabilities({ presenze: true });
    api.listMePresenzeDailyRecords.mockRejectedValue(new Error("presenze offline"));

    await renderLoaded();

    expect(screen.getByText("presenze offline")).toBeInTheDocument();
    // status was already stored before the parallel phase failed
    expect(screen.getByText("Giornaliere")).toBeInTheDocument();
  });

  test("a non-Error rejection shows the fallback message", async () => {
    api.getMeSummary.mockRejectedValue("boom");

    await renderLoaded();

    expect(screen.getByText("Errore caricamento modulo personale")).toBeInTheDocument();
  });

  // D-CO1: the period load is guarded by a cancellation flag in the effect cleanup, so a
  // response belonging to a superseded period never touches data, loading or error state.
  function deferSummaryByPeriod() {
    const pending = new Map<string, ReturnType<typeof deferred<MeSummaryResponse>>>();
    api.getMeSummary.mockImplementation((_token: string, params: { periodStart: string }) => {
      const entry = deferred<MeSummaryResponse>();
      pending.set(params.periodStart, entry);
      return entry.promise;
    });
    return pending;
  }

  async function switchToPreviousMonth(pending: Map<string, unknown>) {
    render(<MePageContent />);
    await waitFor(() => expect(pending.has("2026-08-01")).toBe(true));
    fireEvent.click(screen.getByRole("button", { name: "Mese precedente" }));
    await waitFor(() => expect(pending.has("2026-07-01")).toBe(true));
    expect(screen.getByText("luglio 2026 · 2026-07-01 / 2026-07-31")).toBeInTheDocument();
  }

  test("a slow response for the previous period is ignored once the newer period has loaded", async () => {
    setCapabilities({ presenze: true, operazioni: true, network: true });
    const pending = deferSummaryByPeriod();
    await switchToPreviousMonth(pending);

    await act(async () => {
      pending.get("2026-07-01")?.resolve(summary({ ordinary_minutes: 120 }));
    });
    expect(metricValue("Ore ordinarie")).toBe("2.0 h");
    expect(screen.queryByText("Caricamento")).not.toBeInTheDocument();

    await act(async () => {
      pending.get("2026-08-01")?.resolve(summary({ ordinary_minutes: 420 }));
    });
    // The stale August payload is dropped: data and label both stay on July.
    expect(screen.getByText("luglio 2026 · 2026-07-01 / 2026-07-31")).toBeInTheDocument();
    expect(metricValue("Ore ordinarie")).toBe("2.0 h");
    expect(screen.queryByText("Caricamento")).not.toBeInTheDocument();
  });

  test("a stale response arriving first neither shows its data nor ends the current loading", async () => {
    const pending = deferSummaryByPeriod();
    await switchToPreviousMonth(pending);

    await act(async () => {
      pending.get("2026-08-01")?.resolve(summary({ ordinary_minutes: 420 }));
    });
    expect(screen.getByText("Caricamento")).toBeInTheDocument();
    expect(metricValue("Ore ordinarie")).toBe("0.0 h");

    await act(async () => {
      pending.get("2026-07-01")?.resolve(summary({ ordinary_minutes: 120 }));
    });
    expect(metricValue("Ore ordinarie")).toBe("2.0 h");
    expect(screen.queryByText("Caricamento")).not.toBeInTheDocument();
  });

  test("a stale failure neither shows its error nor ends the current loading", async () => {
    const pending = deferSummaryByPeriod();
    await switchToPreviousMonth(pending);

    await act(async () => {
      pending.get("2026-08-01")?.reject(new Error("agosto offline"));
    });
    expect(screen.queryByText("agosto offline")).not.toBeInTheDocument();
    expect(screen.getByText("Caricamento")).toBeInTheDocument();

    await act(async () => {
      pending.get("2026-07-01")?.resolve(summary({ ordinary_minutes: 120 }));
    });
    expect(metricValue("Ore ordinarie")).toBe("2.0 h");
    expect(screen.queryByText("agosto offline")).not.toBeInTheDocument();
    expect(screen.queryByText("Caricamento")).not.toBeInTheDocument();
  });

  test("a stale status response is dropped before the parallel phase starts", async () => {
    const statuses: Array<ReturnType<typeof deferred<MeModuleStatusResponse>>> = [];
    api.getMeStatus.mockImplementation(() => {
      const entry = deferred<MeModuleStatusResponse>();
      statuses.push(entry);
      return entry.promise;
    });

    render(<MePageContent />);
    await waitFor(() => expect(statuses).toHaveLength(1));
    fireEvent.click(screen.getByRole("button", { name: "Mese precedente" }));
    await waitFor(() => expect(statuses).toHaveLength(2));

    await act(async () => {
      statuses[1].resolve(meStatus({}, "utente.luglio"));
    });
    await waitFor(() => expect(screen.queryByText("Caricamento")).not.toBeInTheDocument());

    await act(async () => {
      statuses[0].resolve(meStatus({ presenze: true }, "utente.agosto"));
    });
    expect(screen.getByText("utente.luglio")).toBeInTheDocument();
    expect(screen.queryByText("utente.agosto")).not.toBeInTheDocument();
    expect(api.getMeSummary).toHaveBeenCalledTimes(1);
    expect(api.getMeSummary).toHaveBeenCalledWith("token", { periodStart: "2026-07-01", periodEnd: "2026-07-31" });
    expect(api.getMePresenzeStatus).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Period presets
// ---------------------------------------------------------------------------

describe("MePageContent period presets", () => {
  test("each preset reloads with its bounds and label", async () => {
    await renderLoaded();
    expect(screen.getByText("agosto 2026 · 2026-08-01 / 2026-08-31")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mese corrente" })).toHaveClass("btn-primary");

    fireEvent.click(screen.getByRole("button", { name: "Mese precedente" }));
    await waitFor(() => expect(api.getMeSummary).toHaveBeenLastCalledWith("token", { periodStart: "2026-07-01", periodEnd: "2026-07-31" }));
    expect(screen.getByRole("button", { name: "Mese precedente" })).toHaveClass("btn-primary");
    expect(screen.getByRole("button", { name: "Mese corrente" })).toHaveClass("btn-secondary");

    fireEvent.click(screen.getByRole("button", { name: "Trimestre" }));
    await waitFor(() => expect(api.getMeSummary).toHaveBeenLastCalledWith("token", { periodStart: "2026-07-01", periodEnd: "2026-09-30" }));
    expect(screen.getByText("Q3 2026 · 2026-07-01 / 2026-09-30")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Trimestre" })).toHaveClass("btn-primary");

    fireEvent.click(screen.getByRole("button", { name: "Anno" }));
    await waitFor(() => expect(api.getMeSummary).toHaveBeenLastCalledWith("token", { periodStart: "2026-01-01", periodEnd: "2026-12-31" }));
    expect(screen.getByText("2026 · 2026-01-01 / 2026-12-31")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Anno" })).toHaveClass("btn-primary");

    fireEvent.click(screen.getByRole("button", { name: "Mese corrente" }));
    await waitFor(() => expect(api.getMeSummary).toHaveBeenLastCalledWith("token", { periodStart: "2026-08-01", periodEnd: "2026-08-31" }));
    expect(api.getMeSummary).toHaveBeenCalledTimes(5);
    expect(api.getMeStatus).toHaveBeenCalledTimes(5);
  });
});

// ---------------------------------------------------------------------------
// URL / navigation synchronisation
// ---------------------------------------------------------------------------

describe("MePageContent URL synchronisation", () => {
  test("valid query params seed the filters and the period", async () => {
    nav.pathname = "/me/operativita";
    nav.searchParams = new URLSearchParams("period=quarter&section=reports&status=open&q=canale");
    setCapabilities({ operazioni: true });

    await renderLoaded({ initialTab: "operativita" });

    expect(api.getMeSummary).toHaveBeenLastCalledWith("token", { periodStart: "2026-07-01", periodEnd: "2026-09-30" });
    expect(screen.getByPlaceholderText("attività, report, mezzo, pratica")).toHaveValue("canale");
    expect(screen.getAllByRole("combobox")[0]).toHaveValue("reports");
    // Current behavior: the first commit syncs the URL with the default state
    // before the seeded filters are applied; afterwards state and URL match.
    expect(nav.router.replace).toHaveBeenCalledTimes(1);
    expect(nav.router.replace).toHaveBeenCalledWith("/me/operativita?period=current", { scroll: false });
  });

  test("invalid period and section params are ignored, an empty q is applied", async () => {
    nav.pathname = "/me/operativita";
    nav.searchParams = new URLSearchParams("period=decade&section=bogus&q=");

    await renderLoaded({ initialTab: "operativita" });

    expect(api.getMeSummary).toHaveBeenCalledTimes(1);
    expect(api.getMeSummary).toHaveBeenCalledWith("token", { periodStart: "2026-08-01", periodEnd: "2026-08-31" });
    expect(screen.getAllByRole("combobox")[0]).toHaveValue("all");
    expect(nav.router.replace).toHaveBeenCalledWith("/me/operativita?period=current", { scroll: false });
  });

  test("filter changes are mirrored into the URL and cleared when reset", async () => {
    nav.pathname = "/me/operativita";
    setCapabilities({ operazioni: true });
    api.listMeOperazioniReports.mockResolvedValue(page([report({ status: "open" })]));

    await renderLoaded({ initialTab: "operativita" });
    nav.router.replace.mockClear();

    fireEvent.change(screen.getAllByRole("combobox")[0], { target: { value: "reports" } });
    expect(nav.router.replace).toHaveBeenLastCalledWith("/me/operativita?period=current&section=reports", { scroll: false });

    fireEvent.change(screen.getAllByRole("combobox")[1], { target: { value: "open" } });
    expect(nav.router.replace).toHaveBeenLastCalledWith("/me/operativita?period=current&section=reports&status=open", { scroll: false });

    fireEvent.change(screen.getByPlaceholderText("attività, report, mezzo, pratica"), { target: { value: "  perdita  " } });
    expect(nav.router.replace).toHaveBeenLastCalledWith("/me/operativita?period=current&section=reports&status=open&q=perdita", { scroll: false });

    fireEvent.change(screen.getByPlaceholderText("attività, report, mezzo, pratica"), { target: { value: "   " } });
    expect(nav.router.replace).toHaveBeenLastCalledWith("/me/operativita?period=current&section=reports&status=open", { scroll: false });
    fireEvent.change(screen.getAllByRole("combobox")[1], { target: { value: "all" } });
    expect(nav.router.replace).toHaveBeenLastCalledWith("/me/operativita?period=current&section=reports", { scroll: false });
    const callsBeforeReset = nav.router.replace.mock.calls.length;
    fireEvent.change(screen.getAllByRole("combobox")[0], { target: { value: "all" } });
    // target equals the URL already in place (/me/operativita?period=current): no replace
    expect(nav.router.replace).toHaveBeenCalledTimes(callsBeforeReset);
  });

  test("an empty query string is replaced with the period param on the current path", async () => {
    nav.pathname = "/me";
    nav.searchParams = new URLSearchParams("");

    await renderLoaded();

    expect(nav.router.replace).toHaveBeenCalledWith("/me?period=current", { scroll: false });
  });

  test.each([
    ["#presenze", "/me/presenze"],
    ["#operativita", "/me/operativita"],
    ["#dotazioni", "/me/dotazioni"],
    ["#anomalie", "/me/anomalie"],
  ])("legacy hash %s on /me redirects to %s keeping the query", async (hash, path) => {
    window.location.hash = hash;
    nav.searchParams = new URLSearchParams("period=current");

    await renderLoaded();

    expect(nav.router.replace).toHaveBeenCalledWith(`${path}?period=current`, { scroll: false });
  });

  test("legacy hash without query redirects to the bare tab path", async () => {
    window.location.hash = "#dotazioni";
    nav.searchParams = new URLSearchParams("");

    await renderLoaded();

    expect(nav.router.replace).toHaveBeenCalledWith("/me/dotazioni", { scroll: false });
  });

  test("legacy hash is ignored outside /me and an unknown hash keeps the overview", async () => {
    window.location.hash = "#presenze";
    nav.pathname = "/me/dotazioni";
    nav.searchParams = new URLSearchParams("period=current");

    await renderLoaded({ initialTab: "dotazioni" });
    expect(nav.router.replace).not.toHaveBeenCalled();

    window.location.hash = "#unknown";
    nav.pathname = "/me";
    await renderLoaded();
    expect(nav.router.replace).not.toHaveBeenCalledWith(expect.stringContaining("/me/"), { scroll: false });
  });

  test("tab buttons push the tab path preserving the query and switch the tab", async () => {
    await renderLoaded();

    const cases: Array<[string, string]> = [
      ["Presenze", "/me/presenze?period=current"],
      ["Operatività", "/me/operativita?period=current"],
      ["Dotazioni", "/me/dotazioni?period=current"],
      ["Anomalie", "/me/anomalie?period=current"],
      ["Panoramica", "/me?period=current"],
    ];
    for (const [label, target] of cases) {
      fireEvent.click(screen.getByRole("button", { name: label }));
      expect(nav.router.push).toHaveBeenLastCalledWith(target, { scroll: false });
      expect(screen.getByRole("button", { name: label })).toHaveClass("btn-primary");
    }
  });

  test("tab buttons push the bare path when there is no query", async () => {
    nav.searchParams = new URLSearchParams("");

    await renderLoaded();
    fireEvent.click(screen.getByRole("button", { name: "Presenze" }));

    expect(nav.router.push).toHaveBeenLastCalledWith("/me/presenze", { scroll: false });
    expect(screen.getByRole("heading", { name: "Eventi e saldi giornaliere" })).toBeInTheDocument();
  });

  test("a new initialTab prop switches the visible tab", async () => {
    const view = await renderLoaded({ initialTab: "overview" });
    expect(screen.getByRole("heading", { name: "Ultime giornate disponibili" })).toBeInTheDocument();

    view.rerender(<MePageContent initialTab="dotazioni" />);

    expect(screen.getByRole("heading", { name: "Dispositivi e mezzi assegnati" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Ultime giornate disponibili" })).not.toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------

describe("MePageContent overview", () => {
  test("renders summary metrics, deltas and the mapped collaborator", async () => {
    setCapabilities({ presenze: true });
    api.getMeSummary.mockResolvedValue(
      summary({
        ordinary_minutes: 600,
        extra_minutes: 90,
        absence_minutes: 30,
        activities_count: 4,
        activity_minutes: 30,
        reports_count: 2,
        assigned_cases_count: 3,
        vehicle_km: 12,
        km_from_presenze: 20,
        vehicle_sessions_count: 5,
        assigned_devices_count: 6,
        active_vehicle_assignments_count: 1,
        anomaly_days: 2,
        open_cases_count: 7,
        closed_cases_count: 8,
      }),
    );

    await renderLoaded();

    expect(metricValue("Ore ordinarie")).toBe("10.0 h");
    expect(metricValue("Extra effettivi")).toBe("1.5 h");
    expect(metricValue("Attività")).toBe("4");
    expect(metricSub("Attività")).toBe("0.5 h registrate");
    expect(metricValue("Segnalazioni")).toBe("2");
    expect(metricSub("Segnalazioni")).toBe("3 pratiche assegnate");
    expect(metricValue("KM mezzi")).toBe("12");
    expect(metricSub("KM mezzi")).toBe("5 sessioni");
    expect(metricValue("Dotazioni")).toBe("6");
    expect(metricSub("Dotazioni")).toBe("1 mezzi attivi");
    expect(metricValue("Anomalie giornaliere")).toBe("2");
    expect(metricValueClass("Anomalie giornaliere")).toContain("text-amber-600");
    expect(metricValue("Assenze")).toBe("0.5 h");
    expect(metricValue("Pratiche aperte")).toBe("7");
    expect(metricValue("Pratiche chiuse")).toBe("8");
    expect(screen.getByText("1.0 h")).toBeInTheDocument();
    expect(screen.getByText("8.0 km")).toBeInTheDocument();
    expect(screen.getByText("ROSSI MARIO")).toBeInTheDocument();
    expect(screen.getByText("Matricola 1234")).toBeInTheDocument();
    expect(screen.getByText("Nessuna giornaliera disponibile nel periodo selezionato.")).toBeInTheDocument();
  });

  test("unmapped presenze collaborator shows the mapping warning", async () => {
    setCapabilities({ presenze: true });
    api.getMePresenzeStatus.mockResolvedValue(presenzeStatus({ mapped: false }));

    await renderLoaded();

    expect(screen.getByText("Nessun collaboratore giornaliere associato al tuo utente GAIA.")).toBeInTheDocument();
  });

  test("shows the 8 most recent compiled records with schedule, status and request fallbacks", async () => {
    setCapabilities({ presenze: true });
    const records = [
      dailyRecord({ id: "future", work_date: "2026-08-07", stato: "Regolare futura" }),
      dailyRecord({ id: "to-compute", work_date: "2026-08-04", detail_status: "  Giornata da calcolare " }),
      dailyRecord({ id: "r1", work_date: "2026-08-06", detail_status: "Dettaglio", stato: "Ignorato", detail_programmed_schedule: "Prog A", resolved_absence_cause: "FERIE_GODUTE", ordinary_minutes: 420, effective_extra_minutes: 60, km_value: 15 }),
      dailyRecord({ id: "r2", work_date: "2026-08-05", stato: "Stato base", schedule_code: "SC1", request_description: "Permesso breve" }),
      dailyRecord({ id: "r3", work_date: "2026-07-31" }),
      dailyRecord({ id: "r4", work_date: "2026-07-30", stato: "Regolare" }),
      dailyRecord({ id: "r5", work_date: "2026-07-29", stato: "Regolare" }),
      dailyRecord({ id: "r6", work_date: "2026-07-28", stato: "Regolare" }),
      dailyRecord({ id: "r7", work_date: "2026-07-27", stato: "Regolare" }),
      dailyRecord({ id: "r8", work_date: "2026-07-24", stato: "Regolare" }),
      dailyRecord({ id: "r9-oldest", work_date: "2026-07-23", stato: "Regolare" }),
    ];
    api.listMePresenzeDailyRecords.mockResolvedValue({ ...page(records), page_size: 200 });

    await renderLoaded();

    expect(screen.getAllByRole("button", { name: "Apri dettaglio giornata" })).toHaveLength(8);
    expect(screen.queryByText("ven 07/08/2026")).not.toBeInTheDocument();
    expect(screen.queryByText("mar 04/08/2026")).not.toBeInTheDocument();
    expect(screen.queryByText("gio 23/07/2026")).not.toBeInTheDocument();

    const first = cardOf("gio 06/08/2026");
    expect(within(first).getByText("Prog A")).toBeInTheDocument();
    expect(within(first).getByText("Dettaglio")).toBeInTheDocument();
    expect(within(first).getByText("Ordinarie 7.0 h")).toBeInTheDocument();
    expect(within(first).getByText("Extra 1.0 h")).toBeInTheDocument();
    expect(within(first).getByText("KM 15")).toBeInTheDocument();
    expect(within(first).getByText("FERIE GODUTE")).toBeInTheDocument();

    const second = cardOf("mer 05/08/2026");
    expect(within(second).getByText("SC1")).toBeInTheDocument();
    expect(within(second).getByText("Stato base")).toBeInTheDocument();
    expect(within(second).getByText("Permesso breve")).toBeInTheDocument();

    const third = cardOf("ven 31/07/2026");
    expect(within(third).getByText("Orario non disponibile")).toBeInTheDocument();
    expect(within(third).getByText("Regolare")).toBeInTheDocument();
    expect(within(third).getByText("Ordinarie 0.0 h")).toBeInTheDocument();
    expect(within(third).getByText("KM 0")).toBeInTheDocument();

    const ordered = screen.getAllByText(/\d{2}\/\d{2}\/2026$/).map((node) => node.textContent);
    expect(ordered[0]).toBe("gio 06/08/2026");
    expect(ordered[7]).toBe("ven 24/07/2026");
  });

  test("overview Export CSV downloads all period records as quoted CSV", async () => {
    setCapabilities({ presenze: true });
    api.listMePresenzeDailyRecords.mockResolvedValue({
      ...page([
        dailyRecord({ id: "a", work_date: "2026-08-05", detail_status: 'Stato "quotato"', ordinary_minutes: 420, effective_extra_minutes: 30, absence_minutes: 10, km_value: 5, resolved_absence_cause: "MALATTIA_X" }),
        dailyRecord({ id: "b", work_date: "2026-08-04", stato: "Base" }),
        dailyRecord({ id: "c", work_date: "2026-08-03" }),
      ]),
      page_size: 200,
    });

    await renderLoaded();
    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));

    expect(downloads).toHaveLength(1);
    expect(downloads[0].filename).toBe("me-presenze.csv");
    expect(downloads[0].blob.type).toBe("text/csv;charset=utf-8;");
    expect(await downloads[0].blob.text()).toBe(
      [
        '"Data","Ordinarie minuti","Extra minuti","Assenza minuti","KM","Stato","Richiesta"',
        '"2026-08-05","420","30","10","5","Stato ""quotato""","MALATTIA X"',
        '"2026-08-04","0","0","0","0","Base",""',
        '"2026-08-03","0","0","0","0","",""',
      ].join("\n"),
    );
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(downloads[0].href);
  });
});

// ---------------------------------------------------------------------------
// Daily record detail modal
// ---------------------------------------------------------------------------

describe("MePageContent daily record detail", () => {
  async function openFirstOverviewDetail() {
    setCapabilities({ presenze: true });
    api.listMePresenzeDailyRecords.mockResolvedValue({ ...page([dailyRecord({ id: "rec-1", stato: "Regolare" })]), page_size: 200 });
    await renderLoaded();
    fireEvent.click(screen.getByRole("button", { name: "Apri dettaglio giornata" }));
  }

  test("shows the loading state and then the full detail", async () => {
    const detail = deferred<PresenzeDailyRecord>();
    api.getMePresenzeDailyRecord.mockReturnValue(detail.promise);

    await openFirstOverviewDetail();

    expect(api.getMePresenzeDailyRecord).toHaveBeenCalledWith("token", "rec-1");
    expect(screen.getByRole("heading", { name: "Caricamento scheda" })).toBeInTheDocument();
    expect(screen.getByText("Caricamento dettaglio in corso.")).toBeInTheDocument();

    await act(async () => {
      detail.resolve(
        dailyRecord({
          id: "rec-1",
          work_date: "2026-08-05",
          ordinary_minutes: 420,
          effective_extra_minutes: 60,
          absence_minutes: 30,
          km_value: 12,
          detail_programmed_schedule: "08-16",
          detail_status: "Validata",
          detail_time_slots: "08:00-12:00",
          detail_theoretical_hours: "7:12",
          resolved_absence_cause: "PERMESSO_ORARIO",
          punches: [punch({ id: "p1", entry_time: "08:00", exit_time: "12:00" }), punch({ id: "p2" })],
          detail_day_totals: { Ordinarie: "7:00" },
          detail_requests: [{ tipo: "Permesso", stato: "Approvato" }],
          detail_anomalies: [{ codice: "A1", descrizione: "Timbratura mancante" }],
        }),
      );
    });

    const box = modal("Dettaglio giornata");
    expect(within(box).getByRole("heading", { name: "mer 05/08/2026" })).toBeInTheDocument();
    expect(within(box).queryByText("Caricamento dettaglio in corso.")).not.toBeInTheDocument();
    expect(metricValue("Ordinarie", box)).toBe("7.0 h");
    expect(metricSub("Ordinarie", box)).toBe("08-16");
    expect(metricValue("Extra", box)).toBe("1.0 h");
    expect(metricValue("Assenza", box)).toBe("0.5 h");
    expect(metricSub("Assenza", box)).toBe("PERMESSO ORARIO");
    expect(metricValue("KM", box)).toBe("12");
    expect(within(box).getByText("08:00 → 12:00")).toBeInTheDocument();
    expect(within(box).getByText("--:-- → --:--")).toBeInTheDocument();
    expect(within(box).getByText("Validata")).toBeInTheDocument();
    expect(within(box).getByText("08-16", { selector: "span" })).toBeInTheDocument();
    expect(within(box).getByText("08:00-12:00")).toBeInTheDocument();
    expect(within(box).getByText("7:12")).toBeInTheDocument();
    expect(within(box).getByText("Ordinarie", { selector: "span" })).toBeInTheDocument();
    expect(within(box).getByText("7:00")).toBeInTheDocument();
    expect(within(box).getByText("Permesso · Approvato")).toBeInTheDocument();
    expect(within(box).getByText("A1 · Timbratura mancante")).toBeInTheDocument();
    expect(within(box).queryByText("Nessuna richiesta o anomalia registrata.")).not.toBeInTheDocument();

    fireEvent.click(within(box).getByRole("button", { name: "Chiudi" }));
    expect(screen.queryByText("Dettaglio giornata")).not.toBeInTheDocument();
  });

  test("renders empty-detail fallbacks and closes from the backdrop", async () => {
    api.getMePresenzeDailyRecord.mockResolvedValue(dailyRecord({ id: "rec-1", work_date: "2026-08-05", stato: "Stato base", schedule_code: "SC9" }));

    await openFirstOverviewDetail();

    const box = await waitFor(() => modal("Dettaglio giornata"));
    await within(box).findByRole("heading", { name: "mer 05/08/2026" });
    expect(metricValue("Ordinarie", box)).toBe("0.0 h");
    expect(metricSub("Ordinarie", box)).toBe("Programma");
    expect(metricValue("Extra", box)).toBe("0.0 h");
    expect(metricValue("Assenza", box)).toBe("0.0 h");
    expect(metricSub("Assenza", box)).toBe("Nessuna");
    expect(metricValue("KM", box)).toBe("0");
    expect(within(box).getByText("Nessuna timbratura disponibile.")).toBeInTheDocument();
    expect(within(box).getByText("Stato base")).toBeInTheDocument();
    expect(within(box).getByText("SC9")).toBeInTheDocument();
    expect(within(box).getAllByText("n/d")).toHaveLength(2);
    expect(within(box).getByText("Nessun totale disponibile.")).toBeInTheDocument();
    expect(within(box).getByText("Nessuna richiesta o anomalia registrata.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Chiudi dettaglio giornata" }));
    expect(screen.queryByText("Dettaglio giornata")).not.toBeInTheDocument();
  });

  test("status and schedule fall back to Regolare and n/d", async () => {
    api.getMePresenzeDailyRecord.mockResolvedValue(dailyRecord({ id: "rec-1", work_date: "2026-08-05" }));

    await openFirstOverviewDetail();

    const box = await waitFor(() => modal("Dettaglio giornata"));
    await within(box).findByRole("heading", { name: "mer 05/08/2026" });
    expect(within(box).getByText("Regolare")).toBeInTheDocument();
    expect(within(box).getAllByText("n/d")).toHaveLength(3);
  });

  test("an Error while loading the detail shows its message", async () => {
    api.getMePresenzeDailyRecord.mockRejectedValue(new Error("dettaglio non trovato"));

    await openFirstOverviewDetail();

    expect(await screen.findByText("dettaglio non trovato")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Caricamento scheda" })).toBeInTheDocument();
  });

  test("a non-Error rejection while loading the detail shows the fallback", async () => {
    api.getMePresenzeDailyRecord.mockRejectedValue({ status: 500 });

    await openFirstOverviewDetail();

    expect(await screen.findByText("Errore caricamento dettaglio giornata")).toBeInTheDocument();
  });

  test("without a token at click time the detail is not requested", async () => {
    setCapabilities({ presenze: true });
    api.listMePresenzeDailyRecords.mockResolvedValue({ ...page([dailyRecord({ id: "rec-1", stato: "Regolare" })]), page_size: 200 });
    await renderLoaded();

    auth.getStoredAccessToken.mockReturnValue(null);
    fireEvent.click(screen.getByRole("button", { name: "Apri dettaglio giornata" }));
    await act(async () => {});

    expect(api.getMePresenzeDailyRecord).not.toHaveBeenCalled();
    expect(screen.queryByText("Dettaglio giornata")).not.toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Presenze tab
// ---------------------------------------------------------------------------

describe("MePageContent presenze tab", () => {
  test("empty period shows empty summary and records messages with the monthly heading", async () => {
    await renderLoaded({ initialTab: "presenze" });

    expect(screen.getByText("Nessun riepilogo giornaliere disponibile per il periodo selezionato.")).toBeInTheDocument();
    expect(screen.getByText("Nessuna giornaliera disponibile.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Calendario mensile giornaliere" })).toBeInTheDocument();
    expect(screen.getByText(/Il mese si legge per giorno/)).toBeInTheDocument();
    expect(screen.getByText("0 righe")).toBeInTheDocument();
  });

  test("summary rows show at most 8 entries with code, unit and minute fallbacks", async () => {
    setCapabilities({ presenze: true });
    const rows = [
      eventSummary({ id: "e1", description: "Ferie", event_code: "FER", unitamisura: "ore", fruito_minutes: 120, saldo_minutes: 600 }),
      eventSummary({ id: "e2", description: "ROL" }),
      ...Array.from({ length: 7 }, (_, index) => eventSummary({ id: `x${index}`, description: `Voce ${index}` })),
    ];
    api.getMePresenzeSummary.mockResolvedValue({ period_start: "2026-08-01", period_end: "2026-08-31", items: rows });

    await renderLoaded({ initialTab: "presenze" });

    expect(screen.getByText("Voce 5")).toBeInTheDocument();
    expect(screen.queryByText("Voce 6")).not.toBeInTheDocument();
    const ferie = cardOf("Ferie");
    expect(within(ferie).getByText("FER")).toBeInTheDocument();
    expect(within(ferie).getByText("ore")).toBeInTheDocument();
    expect(within(ferie).getByText("2.0 h")).toBeInTheDocument();
    expect(within(ferie).getByText("10.0 h")).toBeInTheDocument();
    const rol = cardOf("ROL");
    expect(within(rol).getByText("Voce riepilogo")).toBeInTheDocument();
    expect(within(rol).getAllByText("0.0 h")).toHaveLength(2);
    expect(rol.querySelector(".rounded-full")).toBeNull();
  });

  test("monthly calendar opens the daily record detail", async () => {
    setCapabilities({ presenze: true });
    api.listMePresenzeDailyRecords.mockResolvedValue({ ...page([dailyRecord({ id: "cal-1", work_date: "2026-08-05", stato: "Regolare" })]), page_size: 200 });

    await renderLoaded({ initialTab: "presenze" });
    expect(screen.getByText("1 righe")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Apri dettaglio presenze mer 05/08/2026" }));

    await waitFor(() => expect(api.getMePresenzeDailyRecord).toHaveBeenCalledWith("token", "cal-1"));
  });

  test("long periods render the agenda list with tone badges, punches and request labels", async () => {
    setCapabilities({ presenze: true });
    const records = [
      // weekend, nothing worked -> info
      dailyRecord({ id: "w-idle", work_date: "2026-08-01", stato: "Riposo sab", punches: [punch({ id: "e0" })] }),
      // weekend worked through operational minutes -> neutral
      dailyRecord({ id: "w-op", work_date: "2026-08-02", stato: "Dom op", operational_worked_minutes: 30 }),
      // weekend worked through ordinary minutes -> neutral
      dailyRecord({ id: "w-ord", work_date: "2026-07-25", stato: "Sab ord", ordinary_minutes: 60 }),
      // weekend worked through extra minutes -> success
      dailyRecord({ id: "w-extra", work_date: "2026-07-26", stato: "Dom extra", effective_extra_minutes: 30 }),
      // weekend with an entry punch only -> neutral
      dailyRecord({ id: "w-entry", work_date: "2026-07-18", stato: "Sab entrata", punches: [punch({ id: "e1", entry_time: "07:00" })] }),
      // weekend with an exit punch only -> neutral
      dailyRecord({ id: "w-exit", work_date: "2026-07-19", stato: "Dom uscita", punches: [punch({ id: "e2", exit_time: "13:00" })] }),
      // weekday with anomalies -> warning
      dailyRecord({ id: "d-anom", work_date: "2026-08-03", stato: "Anomalia lun", detail_anomalies: [{ codice: "X" }] }),
      // weekday special day -> warning
      dailyRecord({ id: "d-special", work_date: "2026-08-04", stato: "Speciale mar", special_day: true }),
      // weekday without anomalies array (payload without the field) -> neutral
      { ...dailyRecord({ id: "d-plain", work_date: "2026-08-05", schedule_code: "T1", request_description: "Richiesta smart" }), detail_anomalies: undefined } as unknown as PresenzeDailyRecord,
    ];
    api.listMePresenzeDailyRecords.mockResolvedValue({ ...page(records), page_size: 200 });

    await renderLoaded({ initialTab: "presenze" });
    fireEvent.click(screen.getByRole("button", { name: "Trimestre" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Agenda giornaliere del periodo" })).toBeInTheDocument());
    await waitFor(() => expect(screen.queryByText("Caricamento")).not.toBeInTheDocument());

    expect(screen.getByText(/Per periodi lunghi manteniamo una lista sintetica/)).toBeInTheDocument();
    expect(screen.getByText("Riposo sab")).toHaveClass("text-blue-700");
    expect(screen.getByText("Dom op")).toHaveClass("text-gray-500");
    expect(screen.getByText("Sab ord")).toHaveClass("text-gray-500");
    expect(screen.getByText("Dom extra")).toHaveClass("text-green-700");
    expect(screen.getByText("Sab entrata")).toHaveClass("text-gray-500");
    expect(screen.getByText("Dom uscita")).toHaveClass("text-gray-500");
    expect(screen.getByText("Anomalia lun")).toHaveClass("text-amber-700");
    expect(screen.getByText("Speciale mar")).toHaveClass("text-amber-700");
    const plain = cardOf("mer 05/08/2026");
    expect(within(plain).getByText("Regolare")).toHaveClass("text-gray-500");
    expect(within(plain).getByText("T1")).toBeInTheDocument();
    expect(within(plain).getByText("Richiesta smart")).toBeInTheDocument();
    expect(within(plain).getAllByText("0.0 h")).toHaveLength(3);

    expect(within(cardOf("sab 18/07/2026")).getByText("07:00 → --:--")).toBeInTheDocument();
    expect(within(cardOf("dom 19/07/2026")).getByText("--:-- → 13:00")).toBeInTheDocument();
    expect(within(cardOf("sab 01/08/2026")).getByText("--:-- → --:--")).toBeInTheDocument();
    expect(within(cardOf("lun 03/08/2026")).getByText("Orario non disponibile")).toBeInTheDocument();

    fireEvent.click(within(plain).getByRole("button", { name: "Visualizza scheda completa" }));
    await waitFor(() => expect(api.getMePresenzeDailyRecord).toHaveBeenCalledWith("token", "d-plain"));
  });

  test("agenda list also renders the programmed schedule and record minutes", async () => {
    setCapabilities({ presenze: true });
    api.listMePresenzeDailyRecords.mockResolvedValue({
      ...page([dailyRecord({ id: "full", work_date: "2026-08-05", detail_programmed_schedule: "P-08", detail_status: "OK", ordinary_minutes: 420, effective_extra_minutes: 60, absence_minutes: 30, km_value: 7 })]),
      page_size: 200,
    });

    await renderLoaded({ initialTab: "presenze" });
    fireEvent.click(screen.getByRole("button", { name: "Anno" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Agenda giornaliere del periodo" })).toBeInTheDocument());
    await waitFor(() => expect(screen.queryByText("Caricamento")).not.toBeInTheDocument());

    const card = cardOf("mer 05/08/2026");
    expect(within(card).getByText("P-08")).toBeInTheDocument();
    expect(within(card).getByText("OK")).toBeInTheDocument();
    expect(within(card).getByText("7.0 h")).toBeInTheDocument();
    expect(within(card).getByText("1.0 h")).toBeInTheDocument();
    expect(within(card).getByText("0.5 h")).toBeInTheDocument();
    expect(within(card).getByText("7")).toBeInTheDocument();
  });

  test("presenze export buttons produce CSV and XLSX workbooks", async () => {
    setCapabilities({ presenze: true });
    api.listMePresenzeDailyRecords.mockResolvedValue({
      ...page([
        dailyRecord({ id: "a", work_date: "2026-08-05", detail_status: "Det", ordinary_minutes: 420, effective_extra_minutes: 30, absence_minutes: 10, km_value: 5, request_description: "Permesso" }),
        dailyRecord({ id: "b", work_date: "2026-08-04", stato: "Base" }),
        dailyRecord({ id: "c", work_date: "2026-08-03" }),
      ]),
      page_size: 200,
    });

    await renderLoaded({ initialTab: "presenze" });
    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
    fireEvent.click(screen.getByRole("button", { name: "Export XLSX" }));

    expect(downloads.map((item) => item.filename)).toEqual(["me-presenze.csv", "me-presenze.xlsx"]);
    expect(await downloads[0].blob.text()).toContain('"2026-08-05","420","30","10","5","Det","Permesso"');
    expect(downloads[1].blob.type).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    expect(xlsx.write).toHaveBeenCalledWith(expect.anything(), { bookType: "xlsx", type: "array" });
    expect(sheetRows()).toEqual([
      {
        name: "presenze",
        rows: [
          { data: "2026-08-05", stato: "Det", ordinarie_minuti: 420, extra_minuti: 30, assenza_minuti: 10, km: 5, richiesta: "Permesso" },
          { data: "2026-08-04", stato: "Base", ordinarie_minuti: 0, extra_minuti: 0, assenza_minuti: 0, km: 0, richiesta: "" },
          { data: "2026-08-03", stato: "", ordinarie_minuti: 0, extra_minuti: 0, assenza_minuti: 0, km: 0, richiesta: "" },
        ],
      },
    ]);
  });
});

// ---------------------------------------------------------------------------
// Operatività tab
// ---------------------------------------------------------------------------

describe("MePageContent operatività tab", () => {
  function seedOperativita() {
    setCapabilities({ operazioni: true });
    api.getMeOperazioniSummary.mockResolvedValue(
      opSummary({
        activities_count: 3,
        activity_minutes: 90,
        reports_count: 2,
        assigned_cases_count: 4,
        open_cases_count: 1,
        vehicle_sessions_count: 2,
        distinct_vehicles_count: 1,
        vehicle_km: 120,
        activity_statuses: [{ status: "approved", count: 2 }],
        activity_categories: [{ category: "Manutenzione", count: 3 }],
      }),
    );
    api.listMeOperazioniActivities.mockResolvedValue(
      page([
        activity({ id: "a1", activity_name: "Sfalcio argini", activity_category: "Manutenzione", status: "approved", duration_minutes: 45, vehicle_name: "Trattore", text_note: "Tratto nord" }),
        activity({ id: "a2", status: "submitted" }),
      ]),
    );
    api.listMeOperazioniReports.mockResolvedValue(
      page([
        report({ id: "r1", report_number: "SEG-10", title: "Perdita canale", category_name: "Idraulica", status: "open" }),
        report({ id: "r2", report_number: "SEG-11", title: "Albero caduto", status: "closed" }),
      ]),
    );
    api.listMeOperazioniCases.mockResolvedValue(
      page([
        caseItem({ id: "c1", case_number: "PR-20", title: "Ripristino argine", source_report_number: "SEG-10", status: "closed" }),
        caseItem({ id: "c2", case_number: "PR-21", title: "Verifica paratoia", status: "open" }),
      ]),
    );
    api.listMeVehicleSessions.mockResolvedValue(
      page([
        session({ id: "s1", vehicle_name: "Trattore", vehicle_plate_number: "AB123CD", km: 80, status: "closed" }),
        session({ id: "s2", km: 40, status: "open" }),
      ]),
    );
  }

  test("initial render on the tab uses zero fallbacks before the summary arrives", async () => {
    setCapabilities({ operazioni: true });
    const status = deferred<MeModuleStatusResponse>();
    api.getMeStatus.mockReturnValue(status.promise);

    render(<MePageContent initialTab="operativita" />);

    expect(metricValue("Attività")).toBe("0");
    expect(metricSub("Attività")).toBe("0.0 h");
    expect(metricSub("Pratiche assegnate")).toBe("0 aperte");
    expect(metricSub("Sessioni mezzo")).toBe("0 mezzi");
    expect(metricValue("KM percorsi")).toBe("0");
    expect(screen.getByText("Nessuna attività personale nel periodo selezionato.")).toBeInTheDocument();
    expect(screen.getByText("Nessuna segnalazione o pratica personale coerente con i filtri selezionati.")).toBeInTheDocument();
    expect(screen.getByText("Nessuna sessione mezzo personale nel periodo selezionato.")).toBeInTheDocument();

    await act(async () => {
      status.resolve(meStatus({}));
    });
  });

  test("renders summary chips and lists with their fallbacks", async () => {
    seedOperativita();

    await renderLoaded({ initialTab: "operativita" });

    expect(metricValue("Attività")).toBe("3");
    expect(metricSub("Attività")).toBe("1.5 h");
    expect(metricValue("Segnalazioni")).toBe("2");
    expect(metricValue("Pratiche assegnate")).toBe("4");
    expect(metricSub("Pratiche assegnate")).toBe("1 aperte");
    expect(metricValue("Sessioni mezzo")).toBe("2");
    expect(metricSub("Sessioni mezzo")).toBe("1 mezzi");
    expect(metricValue("KM percorsi")).toBe("120");
    expect(screen.getByText("approved:").textContent).toBe("approved: 2");
    expect(screen.getByText("Manutenzione:").textContent).toBe("Manutenzione: 3");

    const sfalcio = cardOf("Sfalcio argini");
    expect(within(sfalcio).getByText(`Manutenzione · ${dateTimeLabel("2026-08-03T07:00:00Z")}`)).toBeInTheDocument();
    expect(within(sfalcio).getByText("45 min")).toBeInTheDocument();
    expect(within(sfalcio).getByText("Trattore")).toBeInTheDocument();
    expect(within(sfalcio).getByText("Tratto nord")).toBeInTheDocument();
    const genericActivity = screen.getByText("Attività", { selector: "p.text-sm" }).closest(".rounded-2xl") as HTMLElement;
    expect(within(genericActivity).getByText(/^Senza categoria · /)).toBeInTheDocument();
    expect(within(genericActivity).getByText("0 min")).toBeInTheDocument();

    expect(within(cardOf("Perdita canale")).getByText(/^SEG-10 · Idraulica · /)).toBeInTheDocument();
    expect(within(cardOf("Albero caduto")).getByText(/^SEG-11 · Categoria · /)).toBeInTheDocument();
    expect(within(cardOf("Ripristino argine")).getByText(/^PR-20 · SEG-10 · /)).toBeInTheDocument();
    expect(within(cardOf("Ripristino argine")).getByText("closed")).toHaveClass("text-green-700");
    expect(within(cardOf("Verifica paratoia")).getByText(/^PR-21 · Senza report · /)).toBeInTheDocument();
    expect(within(cardOf("Verifica paratoia")).getByText("open")).toHaveClass("text-amber-700");

    const trattore = screen.getByText("80 km").closest(".rounded-2xl") as HTMLElement;
    expect(within(trattore).getByText(/^AB123CD · /)).toBeInTheDocument();
    const genericSession = screen.getByText("40 km").closest(".rounded-2xl") as HTMLElement;
    expect(within(genericSession).getByText("Mezzo")).toBeInTheDocument();
    expect(within(genericSession).getByText(/^Targa n\/d · /)).toBeInTheDocument();

    const statusOptions = within(screen.getAllByRole("combobox")[1]).getAllByRole("option").map((option) => option.textContent);
    expect(statusOptions).toEqual(["Tutti", "approved", "closed", "open", "submitted"]);
  });

  test("section filter shows only the chosen area", async () => {
    seedOperativita();
    await renderLoaded({ initialTab: "operativita" });
    const section = screen.getAllByRole("combobox")[0];

    fireEvent.change(section, { target: { value: "reports" } });
    expect(screen.getAllByText("Filtro sezione attivo su un’altra area.")).toHaveLength(2);
    expect(screen.getByText("Perdita canale")).toBeInTheDocument();
    expect(screen.queryByText("Ripristino argine")).not.toBeInTheDocument();

    fireEvent.change(section, { target: { value: "cases" } });
    expect(screen.getByText("Ripristino argine")).toBeInTheDocument();
    expect(screen.queryByText("Perdita canale")).not.toBeInTheDocument();
    expect(screen.getAllByText("Filtro sezione attivo su un’altra area.")).toHaveLength(2);

    fireEvent.change(section, { target: { value: "vehicles" } });
    expect(screen.getByText("80 km")).toBeInTheDocument();
    expect(screen.getAllByText("Filtro sezione attivo su un’altra area.")).toHaveLength(1);
    expect(screen.queryByText("Perdita canale")).not.toBeInTheDocument();
    expect(screen.queryByText("Ripristino argine")).not.toBeInTheDocument();
    expect(screen.queryByText("Nessuna segnalazione o pratica personale coerente con i filtri selezionati.")).not.toBeInTheDocument();

    fireEvent.change(section, { target: { value: "activities" } });
    expect(screen.getByText("Sfalcio argini")).toBeInTheDocument();
    expect(screen.getAllByText("Filtro sezione attivo su un’altra area.")).toHaveLength(1);
    expect(screen.queryByText("Perdita canale")).not.toBeInTheDocument();
  });

  test("status and text filters narrow every list and show the empty messages", async () => {
    seedOperativita();
    await renderLoaded({ initialTab: "operativita" });
    const status = screen.getAllByRole("combobox")[1];
    const search = screen.getByPlaceholderText("attività, report, mezzo, pratica");

    fireEvent.change(status, { target: { value: "closed" } });
    expect(screen.queryByText("Sfalcio argini")).not.toBeInTheDocument();
    expect(screen.getByText("Nessuna attività personale nel periodo selezionato.")).toBeInTheDocument();
    expect(screen.getByText("Albero caduto")).toBeInTheDocument();
    expect(screen.queryByText("Perdita canale")).not.toBeInTheDocument();
    expect(screen.getByText("Ripristino argine")).toBeInTheDocument();
    expect(screen.queryByText("Verifica paratoia")).not.toBeInTheDocument();
    expect(screen.getByText("80 km")).toBeInTheDocument();
    expect(screen.queryByText("40 km")).not.toBeInTheDocument();

    fireEvent.change(status, { target: { value: "all" } });
    fireEvent.change(search, { target: { value: "  TRATTORE " } });
    expect(screen.getByText("Sfalcio argini")).toBeInTheDocument();
    expect(screen.queryByText("Nessuna attività personale nel periodo selezionato.")).not.toBeInTheDocument();
    expect(screen.getByText("80 km")).toBeInTheDocument();
    expect(screen.queryByText("40 km")).not.toBeInTheDocument();
    expect(screen.getByText("Nessuna segnalazione o pratica personale coerente con i filtri selezionati.")).toBeInTheDocument();

    fireEvent.change(search, { target: { value: "seg-10" } });
    expect(screen.getByText("Perdita canale")).toBeInTheDocument();
    expect(screen.getByText("Ripristino argine")).toBeInTheDocument();
    expect(screen.queryByText("Albero caduto")).not.toBeInTheDocument();
    expect(screen.queryByText("Verifica paratoia")).not.toBeInTheDocument();

    fireEvent.change(search, { target: { value: "nessun match" } });
    expect(screen.getByText("Nessuna sessione mezzo personale nel periodo selezionato.")).toBeInTheDocument();
  });

  test("activities list is capped at 12 and reports/cases at 8", async () => {
    setCapabilities({ operazioni: true });
    api.listMeOperazioniActivities.mockResolvedValue(page(Array.from({ length: 13 }, (_, i) => activity({ id: `a${i}`, activity_name: `Att ${i}` }))));
    api.listMeOperazioniReports.mockResolvedValue(page(Array.from({ length: 9 }, (_, i) => report({ id: `r${i}`, title: `Rep ${i}` }))));
    api.listMeOperazioniCases.mockResolvedValue(page(Array.from({ length: 9 }, (_, i) => caseItem({ id: `c${i}`, title: `Case ${i}` }))));

    await renderLoaded({ initialTab: "operativita" });

    expect(screen.getByText("Att 11")).toBeInTheDocument();
    expect(screen.queryByText("Att 12")).not.toBeInTheDocument();
    expect(screen.getByText("Rep 7")).toBeInTheDocument();
    expect(screen.queryByText("Rep 8")).not.toBeInTheDocument();
    expect(screen.getByText("Case 7")).toBeInTheDocument();
    expect(screen.queryByText("Case 8")).not.toBeInTheDocument();
  });

  test("operatività exports CSV and XLSX with every section", async () => {
    seedOperativita();
    await renderLoaded({ initialTab: "operativita" });

    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
    fireEvent.click(screen.getByRole("button", { name: "Export XLSX" }));

    expect(downloads.map((item) => item.filename)).toEqual(["me-operativita.csv", "me-operativita.xlsx"]);
    expect(await downloads[0].blob.text()).toBe(
      [
        '"Sezione","Riferimento","Titolo","Stato","Data","Dettaglio"',
        '"Attivita","a1","Sfalcio argini","approved","2026-08-03T07:00:00Z","45 min"',
        '"Attivita","a2","","submitted","2026-08-03T07:00:00Z","0 min"',
        '"Segnalazioni","SEG-10","Perdita canale","open","2026-08-03T08:00:00Z","Idraulica"',
        '"Segnalazioni","SEG-11","Albero caduto","closed","2026-08-03T08:00:00Z",""',
        '"Pratiche","PR-20","Ripristino argine","closed","2026-08-03T09:00:00Z","SEG-10"',
        '"Pratiche","PR-21","Verifica paratoia","open","2026-08-03T09:00:00Z",""',
        '"Mezzi","s1","Trattore","closed","2026-08-03T10:00:00Z","80 km"',
        '"Mezzi","s2","","open","2026-08-03T10:00:00Z","40 km"',
      ].join("\n"),
    );
    expect(sheetRows()).toEqual([
      {
        name: "attivita",
        rows: [
          { nome: "Sfalcio argini", categoria: "Manutenzione", stato: "approved", inizio: "2026-08-03T07:00:00Z", minuti: 45, mezzo: "Trattore" },
          { nome: "", categoria: "", stato: "submitted", inizio: "2026-08-03T07:00:00Z", minuti: 0, mezzo: "" },
        ],
      },
      {
        name: "segnalazioni",
        rows: [
          { numero: "SEG-10", titolo: "Perdita canale", stato: "open", categoria: "Idraulica", creata_il: "2026-08-03T08:00:00Z" },
          { numero: "SEG-11", titolo: "Albero caduto", stato: "closed", categoria: "", creata_il: "2026-08-03T08:00:00Z" },
        ],
      },
      {
        name: "pratiche",
        rows: [
          { numero: "PR-20", titolo: "Ripristino argine", stato: "closed", priorita: "", report_origine: "SEG-10" },
          { numero: "PR-21", titolo: "Verifica paratoia", stato: "open", priorita: "", report_origine: "" },
        ],
      },
      {
        name: "mezzi",
        rows: [
          { mezzo: "Trattore", targa: "AB123CD", stato: "closed", inizio: "2026-08-03T10:00:00Z", km: 80 },
          { mezzo: "", targa: "", stato: "open", inizio: "2026-08-03T10:00:00Z", km: 40 },
        ],
      },
    ]);
  });

  test("XLSX keeps the case priority rank when present", async () => {
    setCapabilities({ operazioni: true });
    api.listMeOperazioniCases.mockResolvedValue(page([caseItem({ id: "c9", priority_rank: 2 })]));
    await renderLoaded({ initialTab: "operativita" });

    fireEvent.click(screen.getByRole("button", { name: "Export XLSX" }));

    expect(sheetRows()[2].rows).toEqual([{ numero: "PR-1", titolo: "Pratica uno", stato: "open", priorita: 2, report_origine: "" }]);
  });

  test("CSV export writes an empty cell for a missing raw value", async () => {
    setCapabilities({ operazioni: true });
    // payload violating the declared type (started_at is non-null in the contract)
    api.listMeOperazioniActivities.mockResolvedValue(page([{ ...activity({ id: "a-null" }), started_at: null } as unknown as MeOperazioniActivity]));
    await renderLoaded({ initialTab: "operativita" });

    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));

    expect((await downloads[0].blob.text()).split("\n")[1]).toBe('"Attivita","a-null","","submitted","","0 min"');
  });
});

// ---------------------------------------------------------------------------
// Operatività detail modal
// ---------------------------------------------------------------------------

describe("MePageContent operatività detail", () => {
  test("activity detail with full data, closed from the Chiudi button", async () => {
    setCapabilities({ operazioni: true });
    api.listMeOperazioniActivities.mockResolvedValue(
      page([
        activity({
          id: "a1",
          activity_name: "Sfalcio",
          activity_category: "Verde",
          vehicle_name: "Trattore",
          vehicle_plate_number: "AB123CD",
          status: "approved",
          duration_minutes: 45,
          ended_at: "2026-08-03T08:00:00Z",
          submitted_at: "2026-08-03T09:00:00Z",
          review_outcome: "ok",
          review_note: "Ben fatto",
          text_note: "Nota libera",
        }),
      ]),
    );
    await renderLoaded({ initialTab: "operativita" });

    fireEvent.click(screen.getByRole("button", { name: "Apri scheda attività" }));
    const box = modal("Scheda operatività");

    expect(within(box).getByRole("heading", { name: "Sfalcio" })).toBeInTheDocument();
    expect(metricValue("Stato", box)).toBe("approved");
    expect(metricValue("Durata", box)).toBe("45 min");
    expect(metricValue("Inizio", box)).toBe(dateTimeLabel("2026-08-03T07:00:00Z"));
    expect(metricValue("Fine", box)).toBe(dateTimeLabel("2026-08-03T08:00:00Z"));
    expect(within(box).getByText("Verde")).toBeInTheDocument();
    expect(within(box).getByText("Trattore")).toBeInTheDocument();
    expect(within(box).getByText("AB123CD")).toBeInTheDocument();
    expect(within(box).getByText(dateTimeLabel("2026-08-03T09:00:00Z"))).toBeInTheDocument();
    expect(within(box).getByText("ok")).toBeInTheDocument();
    expect(within(box).getByText("Ben fatto")).toBeInTheDocument();
    expect(within(box).getByText("Nota libera")).toBeInTheDocument();

    fireEvent.click(within(box).getByRole("button", { name: "Chiudi" }));
    expect(screen.queryByText("Scheda operatività")).not.toBeInTheDocument();
  });

  test("activity detail fallbacks, closed from the backdrop", async () => {
    setCapabilities({ operazioni: true });
    api.listMeOperazioniActivities.mockResolvedValue(page([activity({ id: "a2" })]));
    await renderLoaded({ initialTab: "operativita" });

    fireEvent.click(screen.getByRole("button", { name: "Apri scheda attività" }));
    const box = modal("Scheda operatività");

    expect(within(box).getByRole("heading", { name: "Attività" })).toBeInTheDocument();
    expect(metricValue("Durata", box)).toBe("0 min");
    expect(metricValue("Fine", box)).toBe("n/d");
    expect(within(box).getByText("nessuno")).toBeInTheDocument();
    expect(within(box).getAllByText("n/d").length).toBeGreaterThanOrEqual(3);
    expect(within(box).getByText("non disponibile")).toBeInTheDocument();
    expect(within(box).getByText("Nessuna nota di revisione.")).toBeInTheDocument();
    expect(within(box).getByText("Nessuna nota testuale registrata.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Chiudi dettaglio operatività" }));
    expect(screen.queryByText("Scheda operatività")).not.toBeInTheDocument();
  });

  test("report detail with data and with fallbacks", async () => {
    setCapabilities({ operazioni: true });
    api.listMeOperazioniReports.mockResolvedValue(
      page([
        report({ id: "r1", title: "Perdita", report_number: "SEG-1", status: "open", category_name: "Idraulica", severity_name: "Alta", vehicle_name: "Panda", vehicle_plate_number: "ZZ999ZZ", description: "Acqua in strada" }),
        report({ id: "r2", title: "Vuota", report_number: "SEG-2" }),
      ]),
    );
    await renderLoaded({ initialTab: "operativita" });

    fireEvent.click(screen.getAllByRole("button", { name: "Apri scheda segnalazione" })[0]);
    let box = modal("Scheda operatività");
    expect(within(box).getByRole("heading", { name: "Perdita" })).toBeInTheDocument();
    expect(metricValue("Numero", box)).toBe("SEG-1");
    expect(metricValue("Stato", box)).toBe("open");
    expect(metricValue("Creata", box)).toBe(dateTimeLabel("2026-08-03T08:00:00Z"));
    expect(metricValue("Aggiornata", box)).toBe(dateTimeLabel("2026-08-04T08:00:00Z"));
    for (const text of ["Idraulica", "Alta", "Panda", "ZZ999ZZ", "Acqua in strada"]) {
      expect(within(box).getByText(text)).toBeInTheDocument();
    }
    fireEvent.click(within(box).getByRole("button", { name: "Chiudi" }));

    fireEvent.click(screen.getAllByRole("button", { name: "Apri scheda segnalazione" })[1]);
    box = modal("Scheda operatività");
    expect(within(box).getByRole("heading", { name: "Vuota" })).toBeInTheDocument();
    expect(within(box).getAllByText("n/d")).toHaveLength(3);
    expect(within(box).getByText("non associato")).toBeInTheDocument();
    expect(within(box).getByText("Nessuna descrizione disponibile.")).toBeInTheDocument();
  });

  test("case detail for closed and open cases", async () => {
    setCapabilities({ operazioni: true });
    api.listMeOperazioniCases.mockResolvedValue(
      page([
        caseItem({
          id: "c1",
          title: "Chiusa",
          case_number: "PR-1",
          status: "closed",
          priority_rank: 3,
          source_report_number: "SEG-1",
          category_name: "Argini",
          severity_name: "Media",
          started_at: "2026-08-03T10:00:00Z",
          resolved_at: "2026-08-03T11:00:00Z",
          closed_at: "2026-08-03T12:00:00Z",
        }),
        caseItem({ id: "c2", title: "Aperta", case_number: "PR-2", status: "open" }),
      ]),
    );
    await renderLoaded({ initialTab: "operativita" });

    fireEvent.click(screen.getAllByRole("button", { name: "Apri scheda pratica" })[0]);
    let box = modal("Scheda operatività");
    expect(within(box).getByRole("heading", { name: "Chiusa" })).toBeInTheDocument();
    expect(metricValue("Numero", box)).toBe("PR-1");
    expect(metricValueClass("Stato", box)).toContain("text-green-700");
    expect(metricValue("Priorità", box)).toBe("3");
    expect(metricValue("Report origine", box)).toBe("SEG-1");
    expect(within(box).getByText("Argini")).toBeInTheDocument();
    expect(within(box).getByText("Media")).toBeInTheDocument();
    expect(within(box).getByText(dateTimeLabel("2026-08-03T12:00:00Z"))).toBeInTheDocument();
    expect(within(box).getByText("La pratica risulta chiusa nel periodo selezionato.")).toBeInTheDocument();
    fireEvent.click(within(box).getByRole("button", { name: "Chiudi" }));

    fireEvent.click(screen.getAllByRole("button", { name: "Apri scheda pratica" })[1]);
    box = modal("Scheda operatività");
    expect(within(box).getByRole("heading", { name: "Aperta" })).toBeInTheDocument();
    expect(metricValueClass("Stato", box)).toContain("text-amber-600");
    expect(metricValue("Priorità", box)).toBe("n/d");
    expect(metricValue("Report origine", box)).toBe("n/d");
    expect(within(box).getByText("La pratica richiede ancora presidio operativo o verifica dello stato finale.")).toBeInTheDocument();
  });

  test("vehicle session detail with data and with fallbacks", async () => {
    setCapabilities({ operazioni: true });
    api.listMeVehicleSessions.mockResolvedValue(
      page([
        session({ id: "s1", vehicle_name: "Trattore", vehicle_plate_number: "AB123CD", operator_name: "Mario", km: 80, notes: "Pieno fatto", ended_at: "2026-08-03T12:00:00Z" }),
        session({ id: "s2", km: 5 }),
      ]),
    );
    await renderLoaded({ initialTab: "operativita" });

    fireEvent.click(screen.getAllByRole("button", { name: "Apri scheda sessione" })[0]);
    let box = modal("Scheda operatività");
    expect(within(box).getByRole("heading", { name: "Trattore" })).toBeInTheDocument();
    expect(metricValue("KM", box)).toBe("80");
    expect(metricValue("Stato", box)).toBe("closed");
    expect(metricValue("Inizio", box)).toBe(dateTimeLabel("2026-08-03T10:00:00Z"));
    expect(metricValue("Fine", box)).toBe(dateTimeLabel("2026-08-03T12:00:00Z"));
    for (const text of ["AB123CD", "Mario", "Pieno fatto"]) {
      expect(within(box).getByText(text)).toBeInTheDocument();
    }
    fireEvent.click(within(box).getByRole("button", { name: "Chiudi" }));

    fireEvent.click(screen.getAllByRole("button", { name: "Apri scheda sessione" })[1]);
    box = modal("Scheda operatività");
    expect(within(box).getByRole("heading", { name: "Sessione mezzo" })).toBeInTheDocument();
    expect(within(box).getAllByText("n/d").length).toBeGreaterThanOrEqual(3);
    expect(within(box).getByText("Nessuna nota registrata sulla sessione mezzo.")).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Dotazioni tab
// ---------------------------------------------------------------------------

describe("MePageContent dotazioni tab", () => {
  test("empty lists show their messages and zero metrics", async () => {
    await renderLoaded({ initialTab: "dotazioni" });

    expect(screen.getByText("Nessun dispositivo assegnato.")).toBeInTheDocument();
    expect(screen.getByText("Nessuna assegnazione mezzi registrata.")).toBeInTheDocument();
    expect(metricValue("Dispositivi")).toBe("0");
    expect(metricValue("Ultimo storico")).toBe("agosto 2026");
  });

  test("devices and assignments render with fallbacks and export", async () => {
    setCapabilities({ network: true, operazioni: true });
    api.listMeAssignedDevices.mockResolvedValue({
      items: [
        device({ id: 1, resolved_label: "PC-01", ip_address: "10.0.0.1", device_type: "Desktop", operating_system: "Windows", status: "online" }),
        device({ id: 2, resolved_label: "NB-02", ip_address: "10.0.0.2", status: "offline" }),
      ],
      total: 2,
    });
    api.listMeVehicleAssignments.mockResolvedValue({
      items: [
        assignment({ id: "g1", vehicle_name: "Panda", vehicle_plate_number: "AA111AA", is_active: true, notes: "Uso esclusivo" }),
        assignment({ id: "g2", vehicle_name: "Ducato", vehicle_type: "furgone", is_active: false, end_at: "2026-06-30T00:00:00Z" }),
      ],
      total: 2,
    });

    await renderLoaded({ initialTab: "dotazioni" });

    expect(metricValue("Dispositivi")).toBe("2");
    expect(metricValue("Mezzi attivi")).toBe("1");
    expect(metricValue("Mezzi storici")).toBe("2");
    const pc = cardOf("PC-01");
    expect(within(pc).getByText("10.0.0.1 · Desktop · Windows")).toBeInTheDocument();
    expect(within(pc).getByText("online")).toHaveClass("text-green-700");
    expect(within(pc).getByText(`Ultimo visto ${dateTimeLabel("2026-08-05T12:00:00Z")}`)).toBeInTheDocument();
    const nb = cardOf("NB-02");
    expect(within(nb).getByText("10.0.0.2 · Tipo n/d · OS n/d")).toBeInTheDocument();
    expect(within(nb).getByText("offline")).toHaveClass("text-amber-700");
    const panda = cardOf("Panda");
    expect(within(panda).getByText(`AA111AA · auto · dal ${dateTimeLabel("2026-01-10T08:00:00Z")}`)).toBeInTheDocument();
    expect(within(panda).getByText("attiva")).toHaveClass("text-green-700");
    expect(within(panda).getByText("Uso esclusivo")).toBeInTheDocument();
    const ducato = cardOf("Ducato");
    expect(within(ducato).getByText(/^Targa n\/d · furgone · dal /)).toBeInTheDocument();
    expect(within(ducato).getByText("chiusa")).toHaveClass("text-gray-500");

    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
    fireEvent.click(screen.getByRole("button", { name: "Export XLSX" }));
    expect(downloads.map((item) => item.filename)).toEqual(["me-dotazioni.csv", "me-dotazioni.xlsx"]);
    expect(await downloads[0].blob.text()).toBe(
      [
        '"Sezione","Etichetta","Riferimento","Stato","Dettaglio"',
        '"Dispositivo","PC-01","10.0.0.1","online","Desktop"',
        '"Dispositivo","NB-02","10.0.0.2","offline",""',
        '"Mezzo","Panda","AA111AA","attivo","auto"',
        '"Mezzo","Ducato","","chiuso","furgone"',
      ].join("\n"),
    );
    expect(sheetRows()).toEqual([
      {
        name: "dispositivi",
        rows: [
          { etichetta: "PC-01", ip: "10.0.0.1", stato: "online", tipo: "Desktop", sistema_operativo: "Windows", ultimo_visto: "2026-08-05T12:00:00Z" },
          { etichetta: "NB-02", ip: "10.0.0.2", stato: "offline", tipo: "", sistema_operativo: "", ultimo_visto: "2026-08-05T12:00:00Z" },
        ],
      },
      {
        name: "mezzi_assegnati",
        rows: [
          { mezzo: "Panda", targa: "AA111AA", tipo: "auto", attiva: "si", start_at: "2026-01-10T08:00:00Z", end_at: "" },
          { mezzo: "Ducato", targa: "", tipo: "furgone", attiva: "no", start_at: "2026-01-10T08:00:00Z", end_at: "2026-06-30T00:00:00Z" },
        ],
      },
    ]);
  });
});

// ---------------------------------------------------------------------------
// Anomalie tab
// ---------------------------------------------------------------------------

describe("MePageContent anomalie tab", () => {
  test("empty state shows default metrics and messages", async () => {
    await renderLoaded({ initialTab: "anomalie" });

    expect(metricValue("Giornate anomale")).toBe("0");
    expect(metricValueClass("Giornate anomale")).toContain("text-gray-900");
    expect(metricValueClass("Pratiche aperte")).toContain("text-gray-900");
    expect(metricValue("Assenze")).toBe("0.0 h");
    expect(metricValue("Extra")).toBe("0.0 h");
    expect(screen.getByText("Nessuna anomalia giornaliere nel periodo selezionato.")).toBeInTheDocument();
    expect(screen.getByText("Nessuna pratica aperta da seguire nel periodo selezionato.")).toBeInTheDocument();
  });

  test("lists anomalous days and open cases with their fallbacks", async () => {
    setCapabilities({ presenze: true, operazioni: true });
    api.getMeSummary.mockResolvedValue(summary({ absence_minutes: 60, extra_minutes: 120 }));
    api.listMePresenzeDailyRecords.mockResolvedValue({
      ...page([
        dailyRecord({ id: "an-1", work_date: "2026-08-03", detail_anomalies: [{ codice: "X" }], resolved_absence_cause: "MALATTIA" }),
        dailyRecord({ id: "an-2", work_date: "2026-08-04", special_day: true, stato: "Festivo", evidenze: "Evidenza manuale" }),
        dailyRecord({ id: "an-3", work_date: "2026-08-05", detail_status: "Anomalia timbrature" }),
        dailyRecord({ id: "ok-1", work_date: "2026-07-31", stato: "Regolare" }),
        dailyRecord({ id: "ok-2", work_date: "2026-07-30" }),
        { ...dailyRecord({ id: "ok-3", work_date: "2026-07-29", stato: "Regolare" }), detail_anomalies: undefined } as unknown as PresenzeDailyRecord,
      ]),
      page_size: 200,
    });
    api.listMeOperazioniCases.mockResolvedValue(
      page([
        caseItem({ id: "c-open", title: "Da seguire", case_number: "PR-7", status: "in_progress", source_report_number: "SEG-7" }),
        caseItem({ id: "c-nosrc", title: "Senza origine", case_number: "PR-8", status: "open" }),
        caseItem({ id: "c-closed", title: "Chiusa", status: "closed" }),
        caseItem({ id: "c-resolved", title: "Risolta", status: "resolved" }),
      ]),
    );

    await renderLoaded({ initialTab: "anomalie" });

    expect(metricValue("Giornate anomale")).toBe("3");
    expect(metricValueClass("Giornate anomale")).toContain("text-amber-600");
    expect(metricValue("Pratiche aperte")).toBe("2");
    expect(metricValueClass("Pratiche aperte")).toContain("text-amber-600");
    expect(metricValue("Assenze")).toBe("1.0 h");
    expect(metricValue("Extra")).toBe("2.0 h");

    const first = cardOf("lun 03/08/2026");
    expect(within(first).getByText("Anomalia")).toBeInTheDocument();
    expect(within(first).getByText("MALATTIA")).toBeInTheDocument();
    const second = cardOf("mar 04/08/2026");
    expect(within(second).getByText("Festivo")).toBeInTheDocument();
    expect(within(second).getByText("Evidenza manuale")).toBeInTheDocument();
    const third = cardOf("mer 05/08/2026");
    expect(within(third).getByText("Anomalia timbrature")).toBeInTheDocument();
    expect(within(third).getByText("Controllo richiesto sul cartellino")).toBeInTheDocument();
    expect(screen.queryByText("ven 31/07/2026")).not.toBeInTheDocument();

    expect(within(cardOf("Da seguire")).getByText(/^PR-7 · SEG-7 · /)).toBeInTheDocument();
    expect(within(cardOf("Senza origine")).getByText(/^PR-8 · Senza report · /)).toBeInTheDocument();
    expect(screen.queryByText("Chiusa")).not.toBeInTheDocument();
    expect(screen.queryByText("Risolta")).not.toBeInTheDocument();

    fireEvent.click(within(first).getByRole("button", { name: "Apri dettaglio" }));
    await waitFor(() => expect(api.getMePresenzeDailyRecord).toHaveBeenCalledWith("token", "an-1"));

    fireEvent.click(within(cardOf("Da seguire")).getByRole("button", { name: "Apri scheda pratica" }));
    expect(within(modal("Scheda operatività")).getByRole("heading", { name: "Da seguire" })).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Daily record cards and day-detail close (R223)
// ---------------------------------------------------------------------------

function childShape(element: Element): string[] {
  return Array.from(element.children).map((child) => `${child.tagName.toLowerCase()}.${child.className}`);
}

const DAILY_RECORD_HEADER_CLASS = "flex flex-wrap items-start justify-between gap-3";
const DAILY_RECORD_ACTION_CLASS = "mt-3 text-xs font-medium text-[#1D4E35] transition hover:text-[#173527]";
const DAILY_RECORD_NOTE_CLASS = "mt-3 text-xs text-gray-500";

function expectDailyRecordHeader(header: Element, dateLabel: string, scheduleLabel: string, statusLabel: string) {
  expect(header.tagName).toBe("DIV");
  expect(header.className).toBe(DAILY_RECORD_HEADER_CLASS);
  expect(header.children).toHaveLength(2);
  const [titleBlock, badge] = Array.from(header.children);
  expect(childShape(titleBlock)).toEqual(["p.text-sm font-semibold text-gray-900", "p.mt-1 text-xs text-gray-500"]);
  expect(titleBlock.children[0].textContent).toBe(dateLabel);
  expect(titleBlock.children[1].textContent).toBe(scheduleLabel);
  expect(badge.tagName).toBe("SPAN");
  expect(badge.textContent).toBe(statusLabel);
}

describe("MePageContent daily record cards (R223)", () => {
  test("overview card keeps header, chips, action and request note in order", async () => {
    setCapabilities({ presenze: true });
    api.listMePresenzeDailyRecords.mockResolvedValue({
      ...page([
        dailyRecord({ id: "ov-note", work_date: "2026-08-05", stato: "Base", schedule_code: "SC1", request_description: "Permesso breve", km_value: 3 }),
        dailyRecord({ id: "ov-plain", work_date: "2026-08-04", detail_status: "Validata", detail_programmed_schedule: "P-1" }),
      ]),
      page_size: 200,
    });

    await renderLoaded();

    const withNote = cardOf("mer 05/08/2026");
    expect(withNote.tagName).toBe("DIV");
    expect(withNote.className).toBe("rounded-2xl border border-gray-100 bg-gray-50/80 p-4");
    expect(childShape(withNote)).toEqual([
      `div.${DAILY_RECORD_HEADER_CLASS}`,
      "div.mt-3 flex flex-wrap gap-2 text-xs text-gray-600",
      `button.${DAILY_RECORD_ACTION_CLASS}`,
      `p.${DAILY_RECORD_NOTE_CLASS}`,
    ]);
    expectDailyRecordHeader(withNote.children[0], "mer 05/08/2026", "SC1", "Base");
    expect(Array.from(withNote.children[1].children).map((chip) => chip.textContent)).toEqual(["Ordinarie 0.0 h", "Extra 0.0 h", "KM 3"]);
    const action = withNote.children[2] as HTMLButtonElement;
    expect(action.type).toBe("button");
    expect(action.textContent?.trim()).toBe("Apri dettaglio giornata");
    expect(withNote.children[3].textContent).toBe("Permesso breve");

    const plain = cardOf("mar 04/08/2026");
    expect(childShape(plain)).toEqual([
      `div.${DAILY_RECORD_HEADER_CLASS}`,
      "div.mt-3 flex flex-wrap gap-2 text-xs text-gray-600",
      `button.${DAILY_RECORD_ACTION_CLASS}`,
    ]);
    expectDailyRecordHeader(plain.children[0], "mar 04/08/2026", "P-1", "Validata");

    fireEvent.click(within(plain).getByRole("button", { name: "Apri dettaglio giornata" }));
    await waitFor(() => expect(api.getMePresenzeDailyRecord).toHaveBeenCalledWith("token", "ov-plain"));
    expect(api.getMePresenzeDailyRecord).toHaveBeenCalledTimes(1);
  });

  test("agenda card keeps header, minutes, punches, action and request note in order", async () => {
    setCapabilities({ presenze: true });
    api.listMePresenzeDailyRecords.mockResolvedValue({
      ...page([
        dailyRecord({ id: "ag-full", work_date: "2026-08-05", stato: "Base", resolved_absence_cause: "FERIE_GODUTE", punches: [punch({ id: "ag-p1", entry_time: "08:00" })] }),
        dailyRecord({ id: "ag-plain", work_date: "2026-08-04", detail_status: "Validata", detail_programmed_schedule: "P-2" }),
      ]),
      page_size: 200,
    });

    await renderLoaded({ initialTab: "presenze" });
    fireEvent.click(screen.getByRole("button", { name: "Anno" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Agenda giornaliere del periodo" })).toBeInTheDocument());
    await waitFor(() => expect(screen.queryByText("Caricamento")).not.toBeInTheDocument());

    const full = cardOf("mer 05/08/2026");
    expect(full.tagName).toBe("DIV");
    expect(full.className).toBe("rounded-2xl border border-gray-100 bg-white p-4 shadow-sm");
    expect(childShape(full)).toEqual([
      `div.${DAILY_RECORD_HEADER_CLASS}`,
      "div.mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-4",
      "div.mt-3 flex flex-wrap gap-2",
      `button.${DAILY_RECORD_ACTION_CLASS}`,
      `p.${DAILY_RECORD_NOTE_CLASS}`,
    ]);
    expectDailyRecordHeader(full.children[0], "mer 05/08/2026", "Orario non disponibile", "Base");
    expect(full.children[2].textContent).toBe("08:00 → --:--");
    const action = full.children[3] as HTMLButtonElement;
    expect(action.type).toBe("button");
    expect(action.textContent?.trim()).toBe("Visualizza scheda completa");
    expect(full.children[4].textContent).toBe("FERIE GODUTE");

    const plain = cardOf("mar 04/08/2026");
    expect(childShape(plain)).toEqual([
      `div.${DAILY_RECORD_HEADER_CLASS}`,
      "div.mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-4",
      `button.${DAILY_RECORD_ACTION_CLASS}`,
    ]);
    expectDailyRecordHeader(plain.children[0], "mar 04/08/2026", "P-2", "Validata");

    fireEvent.click(within(full).getByRole("button", { name: "Visualizza scheda completa" }));
    await waitFor(() => expect(api.getMePresenzeDailyRecord).toHaveBeenCalledWith("token", "ag-full"));
    expect(api.getMePresenzeDailyRecord).toHaveBeenCalledTimes(1);
  });

  test.each([
    ["the backdrop", "Chiudi dettaglio giornata"],
    ["the Chiudi button", "Chiudi"],
  ])("closing from %s while the detail is loading hides the dialog", async (_label, buttonName) => {
    const detail = deferred<PresenzeDailyRecord>();
    api.getMePresenzeDailyRecord.mockReturnValue(detail.promise);
    setCapabilities({ presenze: true });
    api.listMePresenzeDailyRecords.mockResolvedValue({ ...page([dailyRecord({ id: "rec-1", stato: "Regolare" })]), page_size: 200 });
    await renderLoaded();

    fireEvent.click(screen.getByRole("button", { name: "Apri dettaglio giornata" }));
    expect(screen.getByText("Caricamento dettaglio in corso.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: buttonName }));
    expect(screen.queryByText("Dettaglio giornata")).not.toBeInTheDocument();
    expect(screen.queryByText("Caricamento dettaglio in corso.")).not.toBeInTheDocument();
  });

  test.each([
    ["the backdrop", "Chiudi dettaglio giornata"],
    ["the Chiudi button", "Chiudi"],
  ])("closing from %s clears a detail error", async (_label, buttonName) => {
    api.getMePresenzeDailyRecord.mockRejectedValue(new Error("Dettaglio non disponibile"));
    setCapabilities({ presenze: true });
    api.listMePresenzeDailyRecords.mockResolvedValue({ ...page([dailyRecord({ id: "rec-1", stato: "Regolare" })]), page_size: 200 });
    await renderLoaded();

    fireEvent.click(screen.getByRole("button", { name: "Apri dettaglio giornata" }));
    await screen.findByText("Dettaglio non disponibile");

    fireEvent.click(screen.getByRole("button", { name: buttonName }));
    expect(screen.queryByText("Dettaglio giornata")).not.toBeInTheDocument();
    expect(screen.queryByText("Dettaglio non disponibile")).not.toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Period and tab button groups (R240, R1232)
// ---------------------------------------------------------------------------

function buttonGroupOf(label: string): HTMLElement {
  const group = screen.getByRole("button", { name: label }).parentElement;
  if (!group) throw new Error(`button group of ${label} not found`);
  return group;
}

function buttonShape(button: Element): { tag: string; attributes: string[]; text: string | null } {
  return {
    tag: button.tagName,
    attributes: Array.from(button.attributes).map((attribute) => `${attribute.name}=${attribute.value}`),
    text: button.textContent,
  };
}

function expectedButtonShapes(labels: string[], active: string) {
  return labels.map((label) => ({
    tag: "BUTTON",
    attributes: [`class=${label === active ? "btn-primary" : "btn-secondary"}`, "type=button"],
    text: label,
  }));
}

describe("MePageContent period and tab button groups (R240)", () => {
  test("period buttons keep order, attributes, text and the single active preset", async () => {
    await renderLoaded();

    const group = buttonGroupOf("Mese corrente");
    expect(group.tagName).toBe("DIV");
    expect(group.className).toBe("mt-3 flex flex-wrap gap-2");
    const labels = ["Mese corrente", "Mese precedente", "Trimestre", "Anno"];
    expect(Array.from(group.children).map(buttonShape)).toEqual(expectedButtonShapes(labels, "Mese corrente"));

    fireEvent.click(screen.getByRole("button", { name: "Trimestre" }));
    await waitFor(() => expect(api.getMeSummary).toHaveBeenLastCalledWith("token", { periodStart: "2026-07-01", periodEnd: "2026-09-30" }));
    expect(Array.from(group.children).map(buttonShape)).toEqual(expectedButtonShapes(labels, "Trimestre"));
    expect(nav.router.push).not.toHaveBeenCalled();
  });

  test("tab buttons keep order, attributes, text and the trailing loading badge", async () => {
    await renderLoaded({ initialTab: "dotazioni" });

    const group = buttonGroupOf("Panoramica");
    expect(group.tagName).toBe("DIV");
    expect(group.className).toBe("flex flex-wrap items-center gap-3");
    const labels = ["Panoramica", "Presenze", "Operatività", "Dotazioni", "Anomalie"];
    expect(Array.from(group.children).map(buttonShape)).toEqual(expectedButtonShapes(labels, "Dotazioni"));

    fireEvent.click(screen.getByRole("button", { name: "Operatività" }));
    expect(nav.router.push).toHaveBeenCalledTimes(1);
    expect(nav.router.push).toHaveBeenCalledWith("/me/operativita?period=current", { scroll: false });
    expect(Array.from(group.children).map(buttonShape)).toEqual(expectedButtonShapes(labels, "Operatività"));

    api.getMeStatus.mockReturnValue(new Promise(() => undefined));
    fireEvent.click(screen.getByRole("button", { name: "Anno" }));
    await waitFor(() => expect(within(group).getByText("Caricamento")).toBeInTheDocument());
    expect(group.children).toHaveLength(6);
    expect(group.lastElementChild?.tagName).toBe("SPAN");
    expect(group.lastElementChild?.textContent).toBe("Caricamento");
  });
});

// ---------------------------------------------------------------------------
// Operatività list filters and URL period (R1232)
// ---------------------------------------------------------------------------

const FILTER_NEEDLE = "zqxneedle";
const ACTIVITY_BUTTON = "Apri scheda attività";
const REPORT_BUTTON = "Apri scheda segnalazione";
const CASE_BUTTON = "Apri scheda pratica";
const SESSION_BUTTON = "Apri scheda sessione";

function seedActivities(...overrides: Array<Partial<MeOperazioniActivity>>) {
  api.listMeOperazioniActivities.mockResolvedValue(page(overrides.map((item, index) => activity({ id: `a${index}`, ...item }))));
}

function seedReports(...overrides: Array<Partial<MeOperazioniReport>>) {
  api.listMeOperazioniReports.mockResolvedValue(page(overrides.map((item, index) => report({ id: `r${index}`, ...item }))));
}

function seedCases(...overrides: Array<Partial<MeOperazioniCase>>) {
  api.listMeOperazioniCases.mockResolvedValue(page(overrides.map((item, index) => caseItem({ id: `c${index}`, ...item }))));
}

function seedSessions(...overrides: Array<Partial<MeVehicleUsageSession>>) {
  api.listMeVehicleSessions.mockResolvedValue(page(overrides.map((item, index) => session({ id: `s${index}`, ...item }))));
}

function operativitaButtons(name: string): HTMLElement[] {
  return screen.queryAllByRole("button", { name });
}

describe("MePageContent operatività list filters (R1232)", () => {
  test.each<[string, string, () => void]>([
    [ACTIVITY_BUTTON, "activity_name", () => seedActivities({ activity_name: FILTER_NEEDLE })],
    [ACTIVITY_BUTTON, "activity_category", () => seedActivities({ activity_category: FILTER_NEEDLE })],
    [ACTIVITY_BUTTON, "vehicle_name", () => seedActivities({ vehicle_name: FILTER_NEEDLE })],
    [ACTIVITY_BUTTON, "text_note", () => seedActivities({ text_note: FILTER_NEEDLE })],
    [REPORT_BUTTON, "report_number", () => seedReports({ report_number: FILTER_NEEDLE })],
    [REPORT_BUTTON, "title", () => seedReports({ title: FILTER_NEEDLE })],
    [REPORT_BUTTON, "category_name", () => seedReports({ category_name: FILTER_NEEDLE })],
    [REPORT_BUTTON, "vehicle_name", () => seedReports({ vehicle_name: FILTER_NEEDLE })],
    [CASE_BUTTON, "case_number", () => seedCases({ case_number: FILTER_NEEDLE })],
    [CASE_BUTTON, "title", () => seedCases({ title: FILTER_NEEDLE })],
    [CASE_BUTTON, "source_report_number", () => seedCases({ source_report_number: FILTER_NEEDLE })],
    [CASE_BUTTON, "category_name", () => seedCases({ category_name: FILTER_NEEDLE })],
    [SESSION_BUTTON, "vehicle_name", () => seedSessions({ vehicle_name: FILTER_NEEDLE })],
    [SESSION_BUTTON, "vehicle_plate_number", () => seedSessions({ vehicle_plate_number: FILTER_NEEDLE })],
    [SESSION_BUTTON, "operator_name", () => seedSessions({ operator_name: FILTER_NEEDLE })],
    [SESSION_BUTTON, "notes", () => seedSessions({ notes: FILTER_NEEDLE })],
  ])("%s is matched on %s, trimmed and case-insensitive", async (button, _field, seed) => {
    setCapabilities({ operazioni: true });
    seed();
    await renderLoaded({ initialTab: "operativita" });
    const search = screen.getByPlaceholderText("attività, report, mezzo, pratica");

    fireEvent.change(search, { target: { value: `  ${FILTER_NEEDLE.toUpperCase()} ` } });
    expect(operativitaButtons(button)).toHaveLength(1);

    fireEvent.change(search, { target: { value: "testo-assente" } });
    expect(operativitaButtons(button)).toHaveLength(0);
  });

  test.each<[string, string, () => void]>([
    [ACTIVITY_BUTTON, "vehicle_plate_number", () => seedActivities({ vehicle_plate_number: FILTER_NEEDLE })],
    [ACTIVITY_BUTTON, "review_note", () => seedActivities({ review_note: FILTER_NEEDLE })],
    [REPORT_BUTTON, "description", () => seedReports({ description: FILTER_NEEDLE })],
    [REPORT_BUTTON, "vehicle_plate_number", () => seedReports({ vehicle_plate_number: FILTER_NEEDLE })],
    [CASE_BUTTON, "severity_name", () => seedCases({ severity_name: FILTER_NEEDLE })],
    [SESSION_BUTTON, "vehicle_id", () => seedSessions({ vehicle_id: FILTER_NEEDLE })],
  ])("%s is not matched on %s", async (button, _field, seed) => {
    setCapabilities({ operazioni: true });
    seed();
    await renderLoaded({ initialTab: "operativita" });
    expect(operativitaButtons(button)).toHaveLength(1);

    fireEvent.change(screen.getByPlaceholderText("attività, report, mezzo, pratica"), { target: { value: FILTER_NEEDLE } });
    expect(operativitaButtons(button)).toHaveLength(0);
  });

  test.each<[string, (first: string, second: string) => void]>([
    [ACTIVITY_BUTTON, (first, second) => seedActivities({ status: first, activity_name: FILTER_NEEDLE }, { status: second, activity_name: FILTER_NEEDLE })],
    [REPORT_BUTTON, (first, second) => seedReports({ status: first, title: FILTER_NEEDLE }, { status: second, title: FILTER_NEEDLE })],
    [CASE_BUTTON, (first, second) => seedCases({ status: first, title: FILTER_NEEDLE }, { status: second, title: FILTER_NEEDLE })],
    [SESSION_BUTTON, (first, second) => seedSessions({ status: first, notes: FILTER_NEEDLE }, { status: second, notes: FILTER_NEEDLE })],
  ])("%s applies the status filter together with the text filter", async (button, seed) => {
    setCapabilities({ operazioni: true });
    seed("sospesa", "aperta");
    await renderLoaded({ initialTab: "operativita" });
    const status = screen.getAllByRole("combobox")[1];
    const search = screen.getByPlaceholderText("attività, report, mezzo, pratica");
    expect(operativitaButtons(button)).toHaveLength(2);

    fireEvent.change(status, { target: { value: "sospesa" } });
    expect(operativitaButtons(button)).toHaveLength(1);

    fireEvent.change(search, { target: { value: FILTER_NEEDLE } });
    expect(operativitaButtons(button)).toHaveLength(1);

    fireEvent.change(search, { target: { value: "testo-assente" } });
    expect(operativitaButtons(button)).toHaveLength(0);

    fireEvent.change(search, { target: { value: FILTER_NEEDLE } });
    fireEvent.change(status, { target: { value: "all" } });
    expect(operativitaButtons(button)).toHaveLength(2);
  });

  test("without a period in the URL the synchronised target always carries the period", async () => {
    nav.pathname = "/me/anomalie";
    nav.searchParams = new URLSearchParams("");

    await renderLoaded({ initialTab: "anomalie" });

    expect(nav.router.replace).toHaveBeenCalledTimes(1);
    expect(nav.router.replace).toHaveBeenCalledWith("/me/anomalie?period=current", { scroll: false });
  });
});
