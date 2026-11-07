import type { PresenzeDailyRecord, PresenzeRecoveryAdjustment } from "@/types/api";

export function currentYearBounds(): { start: string; end: string } {
  const now = new Date();
  return {
    start: `${now.getFullYear()}-01-01`,
    end: `${now.getFullYear()}-12-31`,
  };
}

export function formatDateLabel(value: string | null): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("it-IT", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(`${value}T00:00:00`));
}

export function formatDateTimeLabel(value: string | null): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("it-IT", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

export function adjustmentStatusTone(status: PresenzeRecoveryAdjustment["approval_status"]): string {
  if (status === "approved") return "bg-emerald-100 text-emerald-800";
  if (status === "rejected") return "bg-red-100 text-red-800";
  return "bg-amber-100 text-amber-800";
}

export function adjustmentStatusLabel(status: PresenzeRecoveryAdjustment["approval_status"]): string {
  if (status === "approved") return "Approvata";
  if (status === "rejected") return "Respinta";
  return "In attesa";
}

export function activityLabel(record: PresenzeDailyRecord): string {
  if (record.grants_recovery_day) return `Maturato +${record.recovery_day_credit}`;
  return `Fruito -${record.recovery_day_debit}`;
}

export function activityTone(record: PresenzeDailyRecord): string {
  if (record.grants_recovery_day) return "border-violet-200 bg-violet-50 text-violet-900";
  return "border-fuchsia-200 bg-fuchsia-50 text-fuchsia-900";
}

export function recoveryBalanceTone(balanceDays: number): string {
  return balanceDays < 0 ? "text-red-700" : "text-emerald-700";
}
