import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import * as client from "@/features/operazioni/api/client";

// Relative base: getApiBaseUrl rejects absolute URLs in the browser (jsdom).
const BASE = "/gaia-api";
const TOKEN = "tok-123";
const TOKEN_KEY = "gaia.access_token";

type FakeBlob = { type: string; text: ReturnType<typeof vi.fn> };

type FakeResponseInit = {
  ok?: boolean;
  statusText?: string;
  json?: () => Promise<unknown>;
  headers?: Record<string, string>;
  blob?: FakeBlob;
};

function fakeResponse({ ok = true, statusText = "OK", json, headers = {}, blob }: FakeResponseInit = {}) {
  return {
    ok,
    statusText,
    json: vi.fn(json ?? (() => Promise.resolve({ ok: true }))),
    headers: new Headers(headers),
    blob: vi.fn(() => Promise.resolve(blob)),
  } as unknown as Response;
}

let fetchMock: ReturnType<typeof vi.fn>;

function lastCall(): [string, RequestInit] {
  expect(fetchMock).toHaveBeenCalledTimes(1);
  return fetchMock.mock.calls[0] as [string, RequestInit];
}

function jsonHeaders(withToken = true): Record<string, string> {
  return withToken
    ? { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN}` }
    : { "Content-Type": "application/json" };
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", `${BASE}/`);
  window.localStorage.setItem(TOKEN_KEY, TOKEN);
  fetchMock = vi.fn(() => Promise.resolve(fakeResponse({ json: () => Promise.resolve({ parsed: true }) })));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  window.localStorage.clear();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

type JsonCase = {
  name: string;
  fn: keyof typeof client;
  call: () => Promise<unknown>;
  path: string;
  method?: string;
  body?: unknown;
};

const PAYLOAD = { a: 1, nested: { b: "x" } };
const PARAMS = { status: "open", q: "a b&c" };
const PARAMS_QS = "?status=open&q=a+b%26c";

const jsonCases: JsonCase[] = [
  // Vehicles
  { name: "getVehicles no params", fn: "getVehicles", call: () => client.getVehicles(), path: "/vehicles" },
  { name: "getVehicles params", fn: "getVehicles", call: () => client.getVehicles(PARAMS), path: `/vehicles${PARAMS_QS}` },
  { name: "getVehicles empty params", fn: "getVehicles", call: () => client.getVehicles({}), path: "/vehicles?" },
  { name: "getVehicle", fn: "getVehicle", call: () => client.getVehicle("v1"), path: "/vehicles/v1" },
  { name: "updateVehicle", fn: "updateVehicle", call: () => client.updateVehicle("v1", PAYLOAD), path: "/vehicles/v1", method: "PATCH", body: PAYLOAD },
  { name: "getVehicleAutodocSyncStatus", fn: "getVehicleAutodocSyncStatus", call: () => client.getVehicleAutodocSyncStatus(), path: "/vehicles/autodoc-sync/status" },
  { name: "queueVehicleAutodocSync no data", fn: "queueVehicleAutodocSync", call: () => client.queueVehicleAutodocSync(), path: "/vehicles/autodoc-sync", method: "POST", body: {} },
  {
    name: "queueVehicleAutodocSync data",
    fn: "queueVehicleAutodocSync",
    call: () => client.queueVehicleAutodocSync({ vehicle_ids: ["v1"], only_with_autodoc_url: true, force_refresh: false }),
    path: "/vehicles/autodoc-sync",
    method: "POST",
    body: { vehicle_ids: ["v1"], only_with_autodoc_url: true, force_refresh: false },
  },
  { name: "queueSingleVehicleAutodocSync", fn: "queueSingleVehicleAutodocSync", call: () => client.queueSingleVehicleAutodocSync("v2"), path: "/vehicles/v2/autodoc-sync", method: "POST" },
  { name: "getVehicleFuelLogs no params", fn: "getVehicleFuelLogs", call: () => client.getVehicleFuelLogs("v1"), path: "/vehicles/v1/fuel-logs" },
  { name: "getVehicleFuelLogs params", fn: "getVehicleFuelLogs", call: () => client.getVehicleFuelLogs("v1", PARAMS), path: `/vehicles/v1/fuel-logs${PARAMS_QS}` },
  { name: "createVehicle", fn: "createVehicle", call: () => client.createVehicle(PAYLOAD), path: "/vehicles", method: "POST", body: PAYLOAD },
  { name: "startVehicleUsageSession", fn: "startVehicleUsageSession", call: () => client.startVehicleUsageSession(PAYLOAD), path: "/vehicles/usage-sessions/start", method: "POST", body: PAYLOAD },
  { name: "stopVehicleUsageSession", fn: "stopVehicleUsageSession", call: () => client.stopVehicleUsageSession("s1", PAYLOAD), path: "/vehicles/usage-sessions/s1/stop", method: "POST", body: PAYLOAD },
  // Activities
  { name: "getActivityCatalog", fn: "getActivityCatalog", call: () => client.getActivityCatalog(), path: "/activities/catalog" },
  { name: "getActivities no params", fn: "getActivities", call: () => client.getActivities(), path: "/activities" },
  { name: "getActivities params", fn: "getActivities", call: () => client.getActivities(PARAMS), path: `/activities${PARAMS_QS}` },
  { name: "getActivity", fn: "getActivity", call: () => client.getActivity("a1"), path: "/activities/a1" },
  { name: "getActivityAttachments", fn: "getActivityAttachments", call: () => client.getActivityAttachments("a1"), path: "/activities/a1/attachments" },
  { name: "getActivityGpsSummary", fn: "getActivityGpsSummary", call: () => client.getActivityGpsSummary("a1"), path: "/activities/a1/gps-summary" },
  { name: "getActivityGpsViewer", fn: "getActivityGpsViewer", call: () => client.getActivityGpsViewer("a1"), path: "/activities/a1/gps-viewer" },
  { name: "startActivity", fn: "startActivity", call: () => client.startActivity(PAYLOAD), path: "/activities/start", method: "POST", body: PAYLOAD },
  { name: "stopActivity", fn: "stopActivity", call: () => client.stopActivity("a1", PAYLOAD), path: "/activities/a1/stop", method: "POST", body: PAYLOAD },
  { name: "approveActivity", fn: "approveActivity", call: () => client.approveActivity("a1", PAYLOAD), path: "/activities/a1/approve", method: "POST", body: PAYLOAD },
  // Reports
  { name: "getReports no params", fn: "getReports", call: () => client.getReports(), path: "/reports" },
  { name: "getReports params", fn: "getReports", call: () => client.getReports(PARAMS), path: `/reports${PARAMS_QS}` },
  { name: "createReport", fn: "createReport", call: () => client.createReport(PAYLOAD), path: "/reports", method: "POST", body: PAYLOAD },
  { name: "getReport", fn: "getReport", call: () => client.getReport("r1"), path: "/reports/r1" },
  { name: "getReportAttachments", fn: "getReportAttachments", call: () => client.getReportAttachments("r1"), path: "/reports/r1/attachments" },
  { name: "getReportsDashboard no params", fn: "getReportsDashboard", call: () => client.getReportsDashboard(), path: "/reports/dashboard" },
  { name: "getReportsDashboard params", fn: "getReportsDashboard", call: () => client.getReportsDashboard(PARAMS), path: `/reports/dashboard${PARAMS_QS}` },
  // Fleet transactions
  {
    name: "resolveFleetTransactions",
    fn: "resolveFleetTransactions",
    call: () =>
      client.resolveFleetTransactions([
        {
          vehicle_id: "v1",
          fueled_at_iso: "2026-01-01T10:00:00Z",
          liters: "40",
          total_cost: null,
          odometer_km: null,
          card_code: "C1",
          station_name: null,
          notes_extra: null,
          unresolved_id: "u1",
        },
      ]),
    path: "/vehicles/fuel-logs/resolve-fleet-transactions",
    method: "POST",
    body: [
      {
        vehicle_id: "v1",
        fueled_at_iso: "2026-01-01T10:00:00Z",
        liters: "40",
        total_cost: null,
        odometer_km: null,
        card_code: "C1",
        station_name: null,
        notes_extra: null,
        unresolved_id: "u1",
      },
    ],
  },
  { name: "getWhiteRefuelEvents no params", fn: "getWhiteRefuelEvents", call: () => client.getWhiteRefuelEvents(), path: "/vehicles/refuel-events" },
  { name: "getWhiteRefuelEvents params", fn: "getWhiteRefuelEvents", call: () => client.getWhiteRefuelEvents(PARAMS), path: `/vehicles/refuel-events${PARAMS_QS}` },
  // Cases
  { name: "getCases no params", fn: "getCases", call: () => client.getCases(), path: "/cases" },
  { name: "getCases params", fn: "getCases", call: () => client.getCases(PARAMS), path: `/cases${PARAMS_QS}` },
  { name: "getCase", fn: "getCase", call: () => client.getCase("c1"), path: "/cases/c1" },
  { name: "getCaseAttachments", fn: "getCaseAttachments", call: () => client.getCaseAttachments("c1"), path: "/cases/c1/attachments" },
  { name: "assignCase", fn: "assignCase", call: () => client.assignCase("c1", PAYLOAD), path: "/cases/c1/assign", method: "POST", body: PAYLOAD },
  { name: "acknowledgeCase", fn: "acknowledgeCase", call: () => client.acknowledgeCase("c1", PAYLOAD), path: "/cases/c1/acknowledge", method: "POST", body: PAYLOAD },
  { name: "startCase", fn: "startCase", call: () => client.startCase("c1", PAYLOAD), path: "/cases/c1/start", method: "POST", body: PAYLOAD },
  { name: "resolveCase", fn: "resolveCase", call: () => client.resolveCase("c1", PAYLOAD), path: "/cases/c1/resolve", method: "POST", body: PAYLOAD },
  { name: "closeCase", fn: "closeCase", call: () => client.closeCase("c1", PAYLOAD), path: "/cases/c1/close", method: "POST", body: PAYLOAD },
  { name: "reopenCase", fn: "reopenCase", call: () => client.reopenCase("c1", PAYLOAD), path: "/cases/c1/reopen", method: "POST", body: PAYLOAD },
  { name: "getCaseEvents", fn: "getCaseEvents", call: () => client.getCaseEvents("c1"), path: "/cases/c1/events" },
  // Storage
  { name: "getStorageLatestMetric", fn: "getStorageLatestMetric", call: () => client.getStorageLatestMetric(), path: "/storage/metrics/latest" },
  { name: "getStorageAlerts", fn: "getStorageAlerts", call: () => client.getStorageAlerts(), path: "/storage/alerts" },
  { name: "recalculateStorage", fn: "recalculateStorage", call: () => client.recalculateStorage(), path: "/storage/recalculate", method: "POST" },
  // Lookups
  { name: "getReportCategories", fn: "getReportCategories", call: () => client.getReportCategories(), path: "/lookups/report-categories" },
  { name: "getReportSeverities", fn: "getReportSeverities", call: () => client.getReportSeverities(), path: "/lookups/report-severities" },
  { name: "getTeams", fn: "getTeams", call: () => client.getTeams(), path: "/lookups/teams" },
  { name: "getMaintenanceTypes", fn: "getMaintenanceTypes", call: () => client.getMaintenanceTypes(), path: "/lookups/maintenance-types" },
  // Operators
  { name: "getOperators no params", fn: "getOperators", call: () => client.getOperators(), path: "/operators" },
  { name: "getOperators params", fn: "getOperators", call: () => client.getOperators(PARAMS), path: `/operators${PARAMS_QS}` },
  { name: "getOperator", fn: "getOperator", call: () => client.getOperator("o1"), path: "/operators/o1" },
  { name: "getOperatorDetail", fn: "getOperatorDetail", call: () => client.getOperatorDetail("o1"), path: "/operators/o1/detail" },
  {
    name: "updateGateMobileConsolePermissions",
    fn: "updateGateMobileConsolePermissions",
    call: () => client.updateGateMobileConsolePermissions("o1", { enabled: true, role: "viewer" }),
    path: "/operators/o1/gate-mobile-console",
    method: "PATCH",
    body: { enabled: true, role: "viewer" },
  },
  { name: "getUnlinkedOperators", fn: "getUnlinkedOperators", call: () => client.getUnlinkedOperators(), path: "/operators/unlinked" },
  { name: "getGaiaUsersForLinking no search", fn: "getGaiaUsersForLinking", call: () => client.getGaiaUsersForLinking(), path: "/operators/gaia-users" },
  { name: "getGaiaUsersForLinking empty search", fn: "getGaiaUsersForLinking", call: () => client.getGaiaUsersForLinking(""), path: "/operators/gaia-users" },
  { name: "getGaiaUsersForLinking search", fn: "getGaiaUsersForLinking", call: () => client.getGaiaUsersForLinking("rossi m&"), path: "/operators/gaia-users?search=rossi+m%26" },
  { name: "autoLinkGaiaOperators", fn: "autoLinkGaiaOperators", call: () => client.autoLinkGaiaOperators(), path: "/operators/auto-link-gaia", method: "POST" },
  { name: "linkGaiaUser", fn: "linkGaiaUser", call: () => client.linkGaiaUser("o1", 42), path: "/operators/o1/link-gaia", method: "POST", body: { gaia_user_id: 42 } },
  { name: "unlinkGaiaUser", fn: "unlinkGaiaUser", call: () => client.unlinkGaiaUser("o1"), path: "/operators/o1/unlink-gaia", method: "POST" },
  { name: "inviteOperator", fn: "inviteOperator", call: () => client.inviteOperator("w1"), path: "/operators/w1/invite", method: "POST" },
  { name: "getInvitationStatus", fn: "getInvitationStatus", call: () => client.getInvitationStatus("w1"), path: "/operators/w1/invitation-status" },
  { name: "bulkImportOperatorsAsGaiaUsers", fn: "bulkImportOperatorsAsGaiaUsers", call: () => client.bulkImportOperatorsAsGaiaUsers(), path: "/operators/bulk-import-gaia", method: "POST" },
  // Areas
  { name: "getAreas no params", fn: "getAreas", call: () => client.getAreas(), path: "/areas" },
  { name: "getAreas params", fn: "getAreas", call: () => client.getAreas(PARAMS), path: `/areas${PARAMS_QS}` },
  { name: "getArea", fn: "getArea", call: () => client.getArea("ar1"), path: "/areas/ar1" },
  // Fuel cards
  { name: "getFuelCards no params", fn: "getFuelCards", call: () => client.getFuelCards(), path: "/fuel-cards" },
  { name: "getFuelCards params", fn: "getFuelCards", call: () => client.getFuelCards(PARAMS), path: `/fuel-cards${PARAMS_QS}` },
  { name: "getFuelCardAssignments", fn: "getFuelCardAssignments", call: () => client.getFuelCardAssignments("fc1"), path: "/fuel-cards/fc1/assignments" },
  { name: "getUnmatchedFuelCards no params", fn: "getUnmatchedFuelCards", call: () => client.getUnmatchedFuelCards(), path: "/fuel-cards/unmatched" },
  { name: "getUnmatchedFuelCards params", fn: "getUnmatchedFuelCards", call: () => client.getUnmatchedFuelCards(PARAMS), path: `/fuel-cards/unmatched${PARAMS_QS}` },
  {
    name: "assignFuelCard",
    fn: "assignFuelCard",
    call: () => client.assignFuelCard("fc1", { wc_operator_id: "w1", driver_raw: null, note: "n" }),
    path: "/fuel-cards/fc1/assign",
    method: "POST",
    body: { wc_operator_id: "w1", driver_raw: null, note: "n" },
  },
  { name: "ignoreFuelCardDriver no note", fn: "ignoreFuelCardDriver", call: () => client.ignoreFuelCardDriver("fc1"), path: "/fuel-cards/fc1/ignore", method: "POST" },
  { name: "ignoreFuelCardDriver null note", fn: "ignoreFuelCardDriver", call: () => client.ignoreFuelCardDriver("fc1", null), path: "/fuel-cards/fc1/ignore", method: "POST" },
  { name: "ignoreFuelCardDriver note", fn: "ignoreFuelCardDriver", call: () => client.ignoreFuelCardDriver("fc1", "non è mio"), path: "/fuel-cards/fc1/ignore?note=non+%C3%A8+mio", method: "POST" },
  // Analytics
  { name: "getAnalyticsAvailablePeriods", fn: "getAnalyticsAvailablePeriods", call: () => client.getAnalyticsAvailablePeriods(), path: "/analytics/available-periods" },
  { name: "getAnalyticsSummary no params", fn: "getAnalyticsSummary", call: () => client.getAnalyticsSummary(), path: "/analytics/summary" },
  {
    name: "getAnalyticsSummary params",
    fn: "getAnalyticsSummary",
    call: () => client.getAnalyticsSummary({ from_date: "2026-01-01", to_date: "2026-01-31" }),
    path: "/analytics/summary?from_date=2026-01-01&to_date=2026-01-31",
  },
  { name: "getAnalyticsFuel no params", fn: "getAnalyticsFuel", call: () => client.getAnalyticsFuel(), path: "/analytics/fuel" },
  { name: "getAnalyticsFuel params", fn: "getAnalyticsFuel", call: () => client.getAnalyticsFuel({ granularity: "week" }), path: "/analytics/fuel?granularity=week" },
  // Characterization: an explicitly undefined key is serialized as the literal string "undefined".
  {
    name: "getAnalyticsFuel undefined key",
    fn: "getAnalyticsFuel",
    call: () => client.getAnalyticsFuel({ from_date: "2026-01-01", granularity: undefined }),
    path: "/analytics/fuel?from_date=2026-01-01&granularity=undefined",
  },
  { name: "getAnalyticsKm no params", fn: "getAnalyticsKm", call: () => client.getAnalyticsKm(), path: "/analytics/km" },
  { name: "getAnalyticsKm params", fn: "getAnalyticsKm", call: () => client.getAnalyticsKm({ granularity: "day" }), path: "/analytics/km?granularity=day" },
  { name: "getAnalyticsWorkHours no params", fn: "getAnalyticsWorkHours", call: () => client.getAnalyticsWorkHours(), path: "/analytics/work-hours" },
  { name: "getAnalyticsWorkHours params", fn: "getAnalyticsWorkHours", call: () => client.getAnalyticsWorkHours({ granularity: "month" }), path: "/analytics/work-hours?granularity=month" },
  { name: "getAnalyticsAnomalies no params", fn: "getAnalyticsAnomalies", call: () => client.getAnalyticsAnomalies(), path: "/analytics/anomalies" },
  {
    name: "getAnalyticsAnomalies params",
    fn: "getAnalyticsAnomalies",
    call: () => client.getAnalyticsAnomalies({ from_date: "2026-02-01", type: "fuel" }),
    path: "/analytics/anomalies?from_date=2026-02-01&type=fuel",
  },
];

function expectedInit(method?: string, body?: unknown, withToken = true): RequestInit {
  const init: RequestInit = { headers: jsonHeaders(withToken), cache: "no-store" };
  if (method !== undefined) init.method = method;
  if (body !== undefined) init.body = JSON.stringify(body);
  return init;
}

describe("operazioni client JSON endpoints", () => {
  it.each(jsonCases.map((c) => [c.name, c] as const))("%s sends the exact request and returns the parsed body", async (_name, c) => {
    await expect(c.call()).resolves.toEqual({ parsed: true });
    const [url, init] = lastCall();
    expect(url).toBe(`${BASE}/operazioni${c.path}`);
    expect(init).toStrictEqual(expectedInit(c.method, c.body));
  });

  it("omits Authorization when no token is stored", async () => {
    window.localStorage.removeItem(TOKEN_KEY);
    await client.createVehicle(PAYLOAD);
    const [url, init] = lastCall();
    expect(url).toBe(`${BASE}/operazioni/vehicles`);
    expect(init).toStrictEqual(expectedInit("POST", PAYLOAD, false));
  });

  it("falls back to the default /api base URL", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", undefined as unknown as string);
    delete process.env.NEXT_PUBLIC_API_BASE_URL;
    await client.getTeams();
    expect(lastCall()[0]).toBe("/api/operazioni/lookups/teams");
  });

  it("skipUnresolvedTransaction posts and resolves to undefined", async () => {
    await expect(client.skipUnresolvedTransaction("u9")).resolves.toBeUndefined();
    const [url, init] = lastCall();
    expect(url).toBe(`${BASE}/operazioni/vehicles/fuel-logs/unresolved-transactions/u9/skip`);
    expect(init).toStrictEqual(expectedInit("POST"));
  });
});

describe("operazioni client multipart uploads", () => {
  const uploads = [
    ["importWhiteReports", (f: File) => client.importWhiteReports(f), "/reports/import-white"],
    ["importFleetTransactions", (f: File) => client.importFleetTransactions(f), "/vehicles/fuel-logs/import-fleet-transactions"],
    ["importFuelCards", (f: File) => client.importFuelCards(f), "/fuel-cards/import-excel"],
  ] as const;

  it.each(uploads)("%s posts FormData without Content-Type", async (_name, call, path) => {
    const file = new File(["col1;col2"], "upload.xlsx", { type: "application/vnd.ms-excel" });
    await expect(call(file)).resolves.toEqual({ parsed: true });
    const [url, init] = lastCall();
    expect(url).toBe(`${BASE}/operazioni${path}`);
    expect(Object.keys(init).sort()).toEqual(["body", "cache", "headers", "method"]);
    expect(init.method).toBe("POST");
    expect(init.cache).toBe("no-store");
    expect(init.headers).toStrictEqual({ Authorization: `Bearer ${TOKEN}` });
    expect(init.body).toBeInstanceOf(FormData);
    const body = init.body as FormData;
    expect([...body.keys()]).toEqual(["file"]);
    expect((body.get("file") as File).name).toBe("upload.xlsx");
  });
});

describe("operazioni client query builders", () => {
  it.each([
    ["undefined", undefined, ""],
    ["empty object", {}, ""],
    ["status only", { status_filter: "pending" }, "?status_filter=pending"],
    ["page only", { page: 2 }, "?page=2"],
    ["page_size only", { page_size: 50 }, "?page_size=50"],
    ["all", { status_filter: "resolved", page: 3, page_size: 25 }, "?status_filter=resolved&page=3&page_size=25"],
    ["falsy values are dropped", { status_filter: "", page: 0, page_size: 0 }, ""],
  ] as const)("getUnresolvedTransactions with %s", async (_name, params, qs) => {
    await client.getUnresolvedTransactions(params);
    const [url, init] = lastCall();
    expect(url).toBe(`${BASE}/operazioni/vehicles/fuel-logs/unresolved-transactions${qs}`);
    expect(init).toStrictEqual(expectedInit());
  });

  it.each([
    ["undefined", undefined, ""],
    ["empty object", {}, ""],
    ["liters only", { liters_threshold: 80 }, "?liters_threshold=80"],
    ["same day only", { same_day_min: 3 }, "?same_day_min=3"],
    ["both", { liters_threshold: 90.5, same_day_min: 2 }, "?liters_threshold=90.5&same_day_min=2"],
    ["zero values are dropped", { liters_threshold: 0, same_day_min: 0 }, ""],
  ] as const)("getUnresolvedAnomalies with %s", async (_name, params, qs) => {
    await client.getUnresolvedAnomalies(params);
    const [url, init] = lastCall();
    expect(url).toBe(`${BASE}/operazioni/vehicles/fuel-logs/unresolved-transactions/anomalies${qs}`);
    expect(init).toStrictEqual(expectedInit());
  });
});

describe("operazioni client error messages (operazioniErrorMessage)", () => {
  it.each([
    ["detail string", { detail: "Veicolo non trovato" }, "Bad Request", "Veicolo non trovato"],
    ["detail empty string", { detail: "" }, "Bad Request", ""],
    [
      "detail list",
      { detail: [{ msg: "campo obbligatorio" }, { msg: 7 }, { loc: ["body"] }, null, "raw", 3] },
      "Unprocessable",
      'campo obbligatorio, 7, {"loc":["body"]}, null, "raw", 3',
    ],
    ["detail empty list", { detail: [] }, "Unprocessable", ""],
    ["detail object", { detail: { code: "X" } }, "Conflict", "Conflict"],
    ["detail number", { detail: 404 }, "Not Found", "Not Found"],
    ["detail object with error message", { detail: { code: "X" }, error: { message: "da error" } }, "Conflict", "da error"],
    ["error message", { error: { message: "errore applicativo" } }, "Server Error", "errore applicativo"],
    ["error without message", { error: {} }, "Server Error", "Server Error"],
    ["error with empty message", { error: { message: "" } }, "Server Error", "Server Error"],
    ["error null", { error: null }, "Server Error", "Server Error"],
    ["Error instance payload", new Error("boom"), "Server Error", "Server Error"],
    ["string payload", "testo", "Server Error", "Server Error"],
    ["number payload", 0, "Server Error", "Server Error"],
    ["null payload", null, "Server Error", "Server Error"],
    ["unrelated object", { message: "ignored" }, "", "Request failed"],
    ["null payload and empty statusText", null, "", "Request failed"],
  ] as const)("fetchOperazioni with %s", async (_name, payload, statusText, message) => {
    fetchMock.mockResolvedValueOnce(fakeResponse({ ok: false, statusText, json: () => Promise.resolve(payload) }));
    await expect(client.getVehicle("v1")).rejects.toThrow(new Error(message));
  });

  it.each([
    ["Error", new Error("invalid json"), "Bad Gateway", "Bad Gateway"],
    ["non-Error", "not json", "", "Request failed"],
  ] as const)("fetchOperazioni when json() rejects with %s", async (_name, reason, statusText, message) => {
    fetchMock.mockResolvedValueOnce(fakeResponse({ ok: false, statusText, json: () => Promise.reject(reason) }));
    await expect(client.getVehicle("v1")).rejects.toThrow(new Error(message));
  });

  it.each([
    ["detail string", () => Promise.resolve({ detail: "Allegato mancante" }), "Not Found", "Allegato mancante"],
    ["error message", () => Promise.resolve({ error: { message: "storage down" } }), "Server Error", "storage down"],
    ["json rejects", () => Promise.reject(new Error("x")), "Gone", "Gone"],
    ["json rejects, empty statusText", () => Promise.reject("x"), "", "Request failed"],
  ] as const)("fetchOperazioniBlob with %s", async (_name, json, statusText, message) => {
    fetchMock.mockResolvedValueOnce(fakeResponse({ ok: false, statusText, json }));
    await expect(client.getAttachmentPreviewData("att1")).rejects.toThrow(new Error(message));
    await expect(client.downloadAttachment("att1")).rejects.toThrow();
  });

  it("propagates a network failure unchanged", async () => {
    const failure = new TypeError("Failed to fetch");
    fetchMock.mockRejectedValueOnce(failure);
    await expect(client.getVehicles()).rejects.toBe(failure);
  });
});

function blobOf(type: string, text: () => Promise<string>): FakeBlob {
  return { type, text: vi.fn(text) };
}

describe("getAttachmentPreviewData", () => {
  it("sends a GET with Authorization only and parses the filename", async () => {
    const blob = blobOf("text/plain", () => Promise.resolve("ciao"));
    fetchMock.mockResolvedValueOnce(
      fakeResponse({ headers: { "content-disposition": 'attachment; filename="verbale 1.txt"' }, blob }),
    );
    await expect(client.getAttachmentPreviewData("att1")).resolves.toStrictEqual({
      blob,
      filename: "verbale 1.txt",
      mimeType: "text/plain",
      textContent: "ciao",
    });
    const [url, init] = lastCall();
    expect(url).toBe(`${BASE}/operazioni/attachments/att1/download`);
    expect(init).toStrictEqual({ method: "GET", headers: { Authorization: `Bearer ${TOKEN}` }, cache: "no-store" });
  });

  it("sends no headers when no token is stored", async () => {
    window.localStorage.removeItem(TOKEN_KEY);
    fetchMock.mockResolvedValueOnce(fakeResponse({ blob: blobOf("image/png", () => Promise.resolve("")) }));
    await client.getAttachmentPreviewData("att2");
    expect(lastCall()[1]).toStrictEqual({ method: "GET", headers: {}, cache: "no-store" });
  });

  it.each([
    ["text/plain", "text/plain", true],
    ["text/csv", "text/csv", true],
    ["text/html", "text/html", true],
    ["application/json", "application/json", true],
    ["application/ld+json", "application/ld+json", true],
    ["application/xml", "application/xml", true],
    ["image/png", "image/png", false],
    ["application/pdf", "application/pdf", false],
    ["empty type", "", false],
  ] as const)("mime %s", async (_name, type, textLike) => {
    const blob = blobOf(type, () => Promise.resolve("contenuto"));
    fetchMock.mockResolvedValueOnce(fakeResponse({ blob }));
    const result = await client.getAttachmentPreviewData("att3");
    expect(result.mimeType).toBe(type || "application/octet-stream");
    expect(result.textContent).toBe(textLike ? "contenuto" : null);
    expect(blob.text).toHaveBeenCalledTimes(textLike ? 1 : 0);
    expect(result.filename).toBeUndefined();
  });

  it("returns null textContent when blob.text() rejects", async () => {
    fetchMock.mockResolvedValueOnce(fakeResponse({ blob: blobOf("application/json", () => Promise.reject(new Error("decode"))) }));
    await expect(client.getAttachmentPreviewData("att4")).resolves.toMatchObject({ textContent: null });
  });

  it.each([
    ["quoted", 'attachment; filename="report.pdf"', "report.pdf"],
    ["unquoted", "attachment; filename=report.pdf", "report.pdf"],
    ["case-insensitive", 'inline; FILENAME="Foto.JPG"', "Foto.JPG"],
    // Characterization of the current regex: trailing parameters and RFC 5987 forms are not parsed.
    ["unquoted with trailing parameter", "attachment; filename=report.pdf; size=10", "report.pdf; size=10"],
    ["rfc5987 extended form only", "attachment; filename*=UTF-8''r%C3%A9sum%C3%A9.pdf", undefined],
    ["no filename", "inline", undefined],
  ] as const)("content-disposition %s", async (_name, disposition, filename) => {
    fetchMock.mockResolvedValueOnce(
      fakeResponse({ headers: { "content-disposition": disposition }, blob: blobOf("image/png", () => Promise.resolve("")) }),
    );
    const result = await client.getAttachmentPreviewData("att5");
    expect(result.filename).toBe(filename);
  });
});

describe("downloadAttachment", () => {
  function setupDom() {
    const events: string[] = [];
    const createObjectURL = vi.fn((blob: unknown) => {
      events.push("createObjectURL");
      expect(blob).toBe(downloadBlob);
      return "blob:http://gaia.test/obj-1";
    });
    const revokeObjectURL = vi.fn(() => {
      events.push("revokeObjectURL");
    });
    Object.defineProperty(URL, "createObjectURL", { configurable: true, writable: true, value: createObjectURL });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, writable: true, value: revokeObjectURL });

    const anchors: HTMLAnchorElement[] = [];
    const originalCreate = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation(((tag: string) => {
      const el = originalCreate(tag);
      events.push(`createElement:${tag}`);
      if (el instanceof HTMLAnchorElement) anchors.push(el);
      return el;
    }) as typeof document.createElement);
    const originalAppend = document.body.appendChild.bind(document.body);
    vi.spyOn(document.body, "appendChild").mockImplementation(<T extends Node>(node: T): T => {
      const anchor = node as unknown as HTMLAnchorElement;
      events.push(`appendChild:${anchor.href}|${anchor.download}`);
      return originalAppend(node);
    });
    const originalRemove = document.body.removeChild.bind(document.body);
    vi.spyOn(document.body, "removeChild").mockImplementation(<T extends Node>(node: T): T => {
      events.push("removeChild");
      return originalRemove(node);
    });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      events.push(`click:connected=${this.isConnected}`);
    });
    return { events, anchors, createObjectURL, revokeObjectURL, click };
  }

  let downloadBlob: FakeBlob;

  beforeEach(() => {
    downloadBlob = blobOf("application/pdf", () => Promise.resolve(""));
  });

  it("creates, clicks and removes the link in order, then revokes the URL after 60s", async () => {
    vi.useFakeTimers();
    const dom = setupDom();
    fetchMock.mockResolvedValueOnce(
      fakeResponse({ headers: { "content-disposition": 'attachment; filename="dal-server.pdf"' }, blob: downloadBlob }),
    );

    await expect(client.downloadAttachment("att7", "scelto.pdf")).resolves.toBeUndefined();

    const [url, init] = lastCall();
    expect(url).toBe(`${BASE}/operazioni/attachments/att7/download`);
    expect(init).toStrictEqual({ method: "GET", headers: { Authorization: `Bearer ${TOKEN}` }, cache: "no-store" });
    expect(dom.events).toEqual([
      "createObjectURL",
      "createElement:a",
      "appendChild:blob:http://gaia.test/obj-1|scelto.pdf",
      "click:connected=true",
      "removeChild",
    ]);
    expect(dom.anchors).toHaveLength(1);
    expect(dom.anchors[0].isConnected).toBe(false);
    expect(dom.click).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(59_999);
    expect(dom.revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(dom.revokeObjectURL).toHaveBeenCalledTimes(1);
    expect(dom.revokeObjectURL).toHaveBeenCalledWith("blob:http://gaia.test/obj-1");
    expect(dom.events.at(-1)).toBe("revokeObjectURL");
  });

  it.each([
    ["preferred name wins", "scelto.pdf", 'attachment; filename="server.pdf"', "scelto.pdf"],
    ["empty preferred name is kept", "", 'attachment; filename="server.pdf"', ""],
    ["server filename", undefined, 'attachment; filename="server.pdf"', "server.pdf"],
    ["fallback name", undefined, undefined, "attachment-att8"],
  ] as const)("filename: %s", async (_name, preferred, disposition, expected) => {
    vi.useFakeTimers();
    const dom = setupDom();
    fetchMock.mockResolvedValueOnce(
      fakeResponse({ headers: disposition ? { "content-disposition": disposition } : {}, blob: downloadBlob }),
    );
    await client.downloadAttachment("att8", preferred);
    expect(dom.anchors[0].download).toBe(expected);
    expect(dom.anchors[0].href).toBe("blob:http://gaia.test/obj-1");
  });
});

describe("operazioni client export inventory", () => {
  it("every exported function is exercised by this file", () => {
    const covered = new Set<string>([
      ...jsonCases.map((c) => c.fn),
      "skipUnresolvedTransaction",
      "importWhiteReports",
      "importFleetTransactions",
      "importFuelCards",
      "getUnresolvedTransactions",
      "getUnresolvedAnomalies",
      "getAttachmentPreviewData",
      "downloadAttachment",
    ]);
    const exported = Object.entries(client)
      .filter(([, value]) => typeof value === "function")
      .map(([name]) => name)
      .sort();
    expect(exported).toHaveLength(76);
    expect([...covered].sort()).toEqual(exported);
  });
});
