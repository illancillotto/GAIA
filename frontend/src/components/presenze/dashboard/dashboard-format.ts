import type { PresenzeSyncJobProgress } from "@/types/api";

export function currentMonthBounds(): { start: string; end: string } {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  const format = (value: Date) =>
    `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
  return { start: format(start), end: format(end) };
}

export function formatMonthLabelFromIso(isoDate: string): string {
  return new Intl.DateTimeFormat("it-IT", { month: "long", year: "numeric" }).format(new Date(`${isoDate}T00:00:00`));
}

export function formatHours(minutes: number): string {
  return `${(minutes / 60).toFixed(1)} h`;
}

export function safeDisplay(value: unknown, fallback = "n/d"): string {
  if (value == null) return fallback;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (typeof record.name === "string" && record.name.trim()) {
      return record.name;
    }
    if (typeof record.employee_code === "string" && record.employee_code.trim()) {
      return record.employee_code;
    }
  }
  return fallback;
}

export function formatMontanoSuffix(trasfertaMontanoDays: number): string {
  return trasfertaMontanoDays > 0 ? ` · montano ${trasfertaMontanoDays}` : "";
}

export function hasJobProgress(progress: PresenzeSyncJobProgress | undefined): progress is PresenzeSyncJobProgress {
  return Boolean(progress?.index && progress?.total);
}
