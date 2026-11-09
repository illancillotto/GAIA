import type { PresenzeDailyRecord } from "@/types/api";

// Pure presentation model of the selected-day detail modal of Giornaliere:
// status label, INAZ refresh feedback, technical absence, detected cause and
// the INAZ anomaly rows. State, hooks, API calls and JSX stay in the page.

type RefreshMessageTone = "success" | "error" | "info";
type SyncJobBadgeVariant = "success" | "danger" | "warning";
type DetailAnomaly = PresenzeDailyRecord["detail_anomalies"][number];

export const REFRESH_MESSAGE_TONE_CLASSES: Record<RefreshMessageTone, string> = {
  success: "border-emerald-200 bg-emerald-50 text-emerald-800",
  info: "border-sky-200 bg-sky-50 text-sky-800",
  error: "border-red-200 bg-red-50 text-red-800",
};

const SYNC_JOB_BADGE_VARIANTS = new Map<string, SyncJobBadgeVariant>([
  ["completed", "success"],
  ["failed", "danger"],
]);

const DETAIL_ANOMALY_TITLE_KEYS = ["anomaliagiornata", "Anomalia giornata", "col_1"];

export function syncJobBadgeVariant(status: string): SyncJobBadgeVariant {
  return SYNC_JOB_BADGE_VARIANTS.get(status) ?? "warning";
}

export function recordStatusLabel(record: PresenzeDailyRecord, fallback: string): string {
  return record.detail_status ?? record.stato ?? fallback;
}

export function hasInazTechnicalAbsence(record: PresenzeDailyRecord): boolean {
  return (record.ordinary_minutes ?? 0) > 0 && (record.absence_minutes ?? 0) > 0;
}

export function hasDetectedCause(record: PresenzeDailyRecord): boolean {
  return Boolean(record.request_description || record.resolved_absence_cause || record.request_status);
}

export function detailAnomalyTitle(anomaly: DetailAnomaly, index: number): string {
  return anomaly.anomaliagiornata ?? anomaly["Anomalia giornata"] ?? anomaly.col_1 ?? "Anomalia " + (index + 1);
}

export function detailAnomalyAttributes(anomaly: DetailAnomaly): Array<[string, string]> {
  return Object.entries(anomaly)
    .filter(([label]) => !DETAIL_ANOMALY_TITLE_KEYS.includes(label))
    .map(([label, value]) => [label, value || "—"]);
}

export function isFerieRecord(record: PresenzeDailyRecord): boolean {
  return record.resolved_absence_cause === "ferie";
}
