import { beforeEach, describe, expect, test, vi } from "vitest";

import { loadMeDashboardSections } from "@/app/me/me-dashboard-data";
import type { MeModuleStatusResponse } from "@/types/api";

const api = vi.hoisted(() => ({
  getMeSummary: vi.fn(),
  getMePresenzeStatus: vi.fn(),
  listMePresenzeDailyRecords: vi.fn(),
  getMePresenzeSummary: vi.fn(),
  getMeOperazioniSummary: vi.fn(),
  listMeOperazioniActivities: vi.fn(),
  listMeOperazioniReports: vi.fn(),
  listMeOperazioniCases: vi.fn(),
  listMeVehicleSessions: vi.fn(),
  listMeAssignedDevices: vi.fn(),
  listMeVehicleAssignments: vi.fn(),
}));

vi.mock("@/lib/api", () => api);

type ApiName = keyof typeof api;

const bounds = { start: "2026-07-01", end: "2026-07-31" };
const period = { periodStart: "2026-07-01", periodEnd: "2026-07-31" };
const pagedPeriod = { ...period, page: 1, pageSize: 50 };

const expectedCalls: Array<[ApiName, unknown[]]> = [
  ["getMeSummary", ["token", period]],
  ["getMePresenzeStatus", ["token"]],
  ["listMePresenzeDailyRecords", ["token", { dateFrom: "2026-07-01", dateTo: "2026-07-31", page: 1, pageSize: 200 }]],
  ["getMePresenzeSummary", ["token", "2026-07-01", "2026-07-31"]],
  ["getMeOperazioniSummary", ["token", period]],
  ["listMeOperazioniActivities", ["token", pagedPeriod]],
  ["listMeOperazioniReports", ["token", pagedPeriod]],
  ["listMeOperazioniCases", ["token", pagedPeriod]],
  ["listMeVehicleSessions", ["token", pagedPeriod]],
  ["listMeAssignedDevices", ["token"]],
  ["listMeVehicleAssignments", ["token"]],
];

const gate: Record<ApiName, "always" | "presenze" | "operazioni" | "network"> = {
  getMeSummary: "always",
  getMePresenzeStatus: "presenze",
  listMePresenzeDailyRecords: "presenze",
  getMePresenzeSummary: "presenze",
  getMeOperazioniSummary: "operazioni",
  listMeOperazioniActivities: "operazioni",
  listMeOperazioniReports: "operazioni",
  listMeOperazioniCases: "operazioni",
  listMeVehicleSessions: "operazioni",
  listMeAssignedDevices: "network",
  listMeVehicleAssignments: "operazioni",
};

function status(capabilities: Partial<MeModuleStatusResponse["capabilities"]>): Pick<MeModuleStatusResponse, "capabilities"> {
  return { capabilities: { presenze: false, operazioni: false, network: false, ...capabilities } };
}

function mockAllResolved(): void {
  api.getMeSummary.mockResolvedValue({ id: "summary" });
  api.getMePresenzeStatus.mockResolvedValue({ id: "presenze-status" });
  api.listMePresenzeDailyRecords.mockResolvedValue({ items: ["record"] });
  api.getMePresenzeSummary.mockResolvedValue({ items: ["summary-row"] });
  api.getMeOperazioniSummary.mockResolvedValue({ id: "operazioni-summary" });
  api.listMeOperazioniActivities.mockResolvedValue({ items: ["activity"] });
  api.listMeOperazioniReports.mockResolvedValue({ items: ["report"] });
  api.listMeOperazioniCases.mockResolvedValue({ items: ["case"] });
  api.listMeVehicleSessions.mockResolvedValue({ items: ["session"] });
  api.listMeAssignedDevices.mockResolvedValue({ items: ["device"] });
  api.listMeVehicleAssignments.mockResolvedValue({ items: ["assignment"] });
}

function calledInOrder(): ApiName[] {
  return (Object.keys(api) as ApiName[])
    .filter((name) => api[name].mock.calls.length > 0)
    .sort((a, b) => api[a].mock.invocationCallOrder[0] - api[b].mock.invocationCallOrder[0]);
}

beforeEach(() => {
  vi.resetAllMocks();
  mockAllResolved();
});

describe("loadMeDashboardSections", () => {
  test.each([
    ["all off", {}],
    ["presenze only", { presenze: true }],
    ["operazioni only", { operazioni: true }],
    ["network only", { network: true }],
    ["all on", { presenze: true, operazioni: true, network: true }],
  ])("starts only the requests enabled by the capabilities, in order, with the period arguments (%s)", async (_label, capabilities) => {
    const caps = status(capabilities).capabilities;
    await loadMeDashboardSections("token", status(capabilities), bounds);

    const enabled = expectedCalls.filter(([name]) => gate[name] === "always" || caps[gate[name]]);
    expect(calledInOrder()).toEqual(enabled.map(([name]) => name));
    for (const [name, args] of enabled) {
      expect(api[name]).toHaveBeenCalledTimes(1);
      expect(api[name]).toHaveBeenCalledWith(...args);
    }
  });

  test("returns raw single payloads and the items of every list when all capabilities are on", async () => {
    await expect(loadMeDashboardSections("token", status({ presenze: true, operazioni: true, network: true }), bounds)).resolves.toEqual({
      summary: { id: "summary" },
      presenzeStatus: { id: "presenze-status" },
      presenzeRecords: ["record"],
      presenzeSummaryRows: ["summary-row"],
      operazioniSummary: { id: "operazioni-summary" },
      activities: ["activity"],
      reports: ["report"],
      cases: ["case"],
      vehicleSessions: ["session"],
      assignedDevices: ["device"],
      vehicleAssignments: ["assignment"],
    });
  });

  test("returns null single payloads and empty lists for disabled capabilities", async () => {
    await expect(loadMeDashboardSections("token", status({}), bounds)).resolves.toEqual({
      summary: { id: "summary" },
      presenzeStatus: null,
      presenzeRecords: [],
      presenzeSummaryRows: [],
      operazioniSummary: null,
      activities: [],
      reports: [],
      cases: [],
      vehicleSessions: [],
      assignedDevices: [],
      vehicleAssignments: [],
    });
  });

  test("normalizes list payloads without items to empty lists", async () => {
    for (const name of expectedCalls.map(([apiName]) => apiName)) {
      if (name !== "getMeSummary") api[name].mockResolvedValue({});
    }

    const sections = await loadMeDashboardSections("token", status({ presenze: true, operazioni: true, network: true }), bounds);

    expect(sections.presenzeStatus).toEqual({});
    expect(sections.operazioniSummary).toEqual({});
    expect(sections.presenzeRecords).toEqual([]);
    expect(sections.presenzeSummaryRows).toEqual([]);
    expect(sections.activities).toEqual([]);
    expect(sections.reports).toEqual([]);
    expect(sections.cases).toEqual([]);
    expect(sections.vehicleSessions).toEqual([]);
    expect(sections.assignedDevices).toEqual([]);
    expect(sections.vehicleAssignments).toEqual([]);
  });

  test("rejects with the first rejection after starting every enabled request", async () => {
    api.listMeOperazioniReports.mockRejectedValue(new Error("reports offline"));
    api.listMeAssignedDevices.mockRejectedValue(new Error("devices offline"));

    await expect(loadMeDashboardSections("token", status({ presenze: true, operazioni: true, network: true }), bounds)).rejects.toThrow(
      "reports offline",
    );
    expect(calledInOrder()).toHaveLength(11);
  });

  test("starts all 11 enabled requests before any of them settles", () => {
    for (const [name] of expectedCalls) api[name].mockReturnValue(new Promise(() => {}));

    void loadMeDashboardSections("token", status({ presenze: true, operazioni: true, network: true }), bounds);

    // Synchronously after the call, with every request still pending: the phase is concurrent.
    expect(calledInOrder()).toEqual(expectedCalls.map(([name]) => name));
  });

  test("reads the capabilities only after starting the summary request", async () => {
    const malformed = {} as Pick<MeModuleStatusResponse, "capabilities">;

    await expect(loadMeDashboardSections("token", malformed, bounds)).rejects.toThrow(TypeError);
    expect(calledInOrder()).toEqual(["getMeSummary"]);
  });
});
