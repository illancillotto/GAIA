import {
  getMeOperazioniSummary,
  getMePresenzeStatus,
  getMePresenzeSummary,
  getMeSummary,
  listMeAssignedDevices,
  listMeOperazioniActivities,
  listMeOperazioniCases,
  listMeOperazioniReports,
  listMePresenzeDailyRecords,
  listMeVehicleAssignments,
  listMeVehicleSessions,
} from "@/lib/api";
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
  PresenzeDailyRecord,
  PresenzeEventSummary,
} from "@/types/api";

export type MeDashboardBounds = { start: string; end: string };

export type MeDashboardSections = {
  summary: MeSummaryResponse;
  presenzeStatus: MePresenzeStatusResponse | null;
  presenzeRecords: PresenzeDailyRecord[];
  presenzeSummaryRows: PresenzeEventSummary[];
  operazioniSummary: MeOperazioniSummaryResponse | null;
  activities: MeOperazioniActivity[];
  reports: MeOperazioniReport[];
  cases: MeOperazioniCase[];
  vehicleSessions: MeVehicleUsageSession[];
  assignedDevices: MeAssignedDevice[];
  vehicleAssignments: MeVehicleAssignment[];
};

function whenEnabled<T>(enabled: boolean, request: () => Promise<T>): Promise<T | null> {
  return enabled ? request() : Promise.resolve(null);
}

function itemsOf<T>(payload: { items?: T[] } | null): T[] {
  return payload?.items ?? [];
}

/**
 * Period-scoped phase of the personal dossier load: starts the 11 requests gated by the
 * capabilities of the `getMeStatus` payload, in the original order, and waits for all of them
 * (the first rejection wins). List payloads are normalized to their `items` (or `[]`).
 */
export async function loadMeDashboardSections(
  token: string,
  status: Pick<MeModuleStatusResponse, "capabilities">,
  bounds: MeDashboardBounds,
): Promise<MeDashboardSections> {
  const [summary, presenzeStatus, presenzeRecords, presenzeSummary, operazioniSummary, activities, reports, cases, vehicleSessions, devices, vehicleAssignments] =
    await Promise.all([
      getMeSummary(token, { periodStart: bounds.start, periodEnd: bounds.end }),
      whenEnabled(status.capabilities.presenze, () => getMePresenzeStatus(token)),
      whenEnabled(status.capabilities.presenze, () => listMePresenzeDailyRecords(token, { dateFrom: bounds.start, dateTo: bounds.end, page: 1, pageSize: 200 })),
      whenEnabled(status.capabilities.presenze, () => getMePresenzeSummary(token, bounds.start, bounds.end)),
      whenEnabled(status.capabilities.operazioni, () => getMeOperazioniSummary(token, { periodStart: bounds.start, periodEnd: bounds.end })),
      whenEnabled(status.capabilities.operazioni, () => listMeOperazioniActivities(token, { periodStart: bounds.start, periodEnd: bounds.end, page: 1, pageSize: 50 })),
      whenEnabled(status.capabilities.operazioni, () => listMeOperazioniReports(token, { periodStart: bounds.start, periodEnd: bounds.end, page: 1, pageSize: 50 })),
      whenEnabled(status.capabilities.operazioni, () => listMeOperazioniCases(token, { periodStart: bounds.start, periodEnd: bounds.end, page: 1, pageSize: 50 })),
      whenEnabled(status.capabilities.operazioni, () => listMeVehicleSessions(token, { periodStart: bounds.start, periodEnd: bounds.end, page: 1, pageSize: 50 })),
      whenEnabled(status.capabilities.network, () => listMeAssignedDevices(token)),
      whenEnabled(status.capabilities.operazioni, () => listMeVehicleAssignments(token)),
    ]);

  return {
    summary,
    presenzeStatus,
    presenzeRecords: itemsOf(presenzeRecords),
    presenzeSummaryRows: itemsOf(presenzeSummary),
    operazioniSummary,
    activities: itemsOf(activities),
    reports: itemsOf(reports),
    cases: itemsOf(cases),
    vehicleSessions: itemsOf(vehicleSessions),
    assignedDevices: itemsOf(devices),
    vehicleAssignments: itemsOf(vehicleAssignments),
  };
}
