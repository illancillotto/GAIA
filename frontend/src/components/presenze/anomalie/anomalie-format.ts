import type { PresenzeDailyRecord } from "@/types/api";

export type DailyEditForm = {
  kmValue: string;
  trasfertaMinutes: string;
  trasfertaMontano: boolean;
  reperibilitaGiornaliera: boolean;
  overrideStraordinario: string;
  overrideMpe: string;
  manualNote: string;
};

export const MONTHS_TO_SCAN = 12;

export function formatHours(minutes: number | null): string {
  return minutes == null ? "—" : `${(minutes / 60).toFixed(2)} h`;
}

export function formatMinutesInput(minutes: number | null): string {
  if (minutes == null) return "";
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return `${String(hours).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
}

export function parseMinutesInput(value: string): number | null {
  const normalized = value.trim();
  if (!normalized) return null;
  const match = normalized.match(/^(\d{1,2}):(\d{2})$/);
  if (match) {
    return Number(match[1]) * 60 + Number(match[2]);
  }
  const asNumber = Number(normalized);
  if (Number.isFinite(asNumber)) {
    return Math.max(0, Math.round(asNumber));
  }
  return null;
}

export function formatReperibilitaDisplay(unit: PresenzeDailyRecord["reperibilita_unit"], quantity: number | null): string {
  if (unit === "none") return "Nessuna";
  if (unit === "days" && (quantity ?? 0) > 0) return "Giornaliera";
  const labels: Record<Exclude<PresenzeDailyRecord["reperibilita_unit"], "none">, string> = {
    hours: "ore",
    days: "giorni",
    shifts: "turni",
  };
  return `${quantity ?? "—"} ${labels[unit]}`;
}

export function formatTrasfertaDisplay(minutes: number | null, montano: boolean): string {
  if (montano) {
    return minutes && minutes > 0 ? `${formatHours(minutes)} · comune montano` : "Comune montano (X)";
  }
  if (minutes == null || minutes <= 0) return "Nessuna";
  return formatHours(minutes);
}

export function anomalyBadgeVariant(flagged: boolean | string | null, specialDay: boolean | null) {
  return flagged ? "danger" : specialDay ? "warning" : "neutral";
}
