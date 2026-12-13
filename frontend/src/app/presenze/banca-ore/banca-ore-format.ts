import type {
  PresenzeBankHoursAdjustment,
  PresenzeBankHoursCollaboratorDetailResponse,
  PresenzeBankHoursDashboardResponse,
  PresenzeCollaborator,
} from "@/types/api";

import type { AdjustmentFormState } from "./adjustment-form-fields";

export function formatMinutes(value: number | null | undefined): string {
  if (value == null) return "0h";
  const sign = value < 0 ? "-" : "";
  const absolute = Math.abs(value);
  const hours = Math.floor(absolute / 60);
  const minutes = absolute % 60;
  return `${sign}${hours}h${minutes === 0 ? "" : ` ${String(minutes).padStart(2, "0")}m`}`;
}

export function formatContractKind(value: PresenzeCollaborator["contract_kind"] | null | undefined): string {
  if (!value) return "Profilo non definito";
  const labels: Record<NonNullable<PresenzeCollaborator["contract_kind"]>, string> = {
    operaio: "Operaio",
    impiegato: "Impiegato",
    quadro: "Quadro",
    altro: "Altro",
  };
  return labels[value] ?? value;
}

export function formatStandardDays(value: number | null | undefined): string {
  if (value == null) return "—";
  return `${value.toFixed(2)} gg`;
}

export function contractProfileSourceLabel(value: PresenzeBankHoursDashboardResponse["items"][number]["contract_profile_source"] | PresenzeBankHoursCollaboratorDetailResponse["contract_profile_source"]): string {
  if (value === "explicit") return "profilo manuale";
  if (value === "derived") return "profilo derivato";
  return "profilo mancante";
}

export function buildSuggestedLiquidationReason(detail: PresenzeBankHoursCollaboratorDetailResponse): string {
  const label = detail.date_from && detail.date_to
    ? `Liquidazione guidata ${detail.date_from} / ${detail.date_to}`
    : "Liquidazione guidata banca ore";
  return label;
}

export function adjustmentStatusTone(status: PresenzeBankHoursAdjustment["approval_status"]): string {
  if (status === "approved") return "bg-emerald-100 text-emerald-800";
  if (status === "rejected") return "bg-rose-100 text-rose-800";
  return "bg-amber-100 text-amber-800";
}

export function adjustmentKindLabel(kind: AdjustmentFormState["kind"]): string {
  if (kind === "credit") return "Carico";
  if (kind === "debit") return "Scarico";
  if (kind === "liquidation") return "Liquidazione";
  return "Correzione";
}

export function parseDeltaMinutes(kind: AdjustmentFormState["kind"], value: string): number | null {
  const normalized = value.replace(",", ".").trim();
  if (!normalized) return null;
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed === 0) return null;
  const minutes = Math.round(parsed * 60);
  if (kind === "credit") return Math.abs(minutes);
  if (kind === "debit" || kind === "liquidation") return -Math.abs(minutes);
  return minutes;
}

export type BankHoursTotalTile<Key extends string> = {
  key: Key;
  label: string;
  cardClassName: string;
  labelClassName: string;
  valueClassName: string;
};

type DashboardTotalKey = "imported_balance_total_minutes" | "approved_adjustment_total_minutes" | "effective_balance_total_minutes" | "liquidation_total_minutes";

export const DASHBOARD_TOTAL_TILES: BankHoursTotalTile<DashboardTotalKey>[] = [
  {
    key: "imported_balance_total_minutes",
    label: "Saldo importato",
    cardClassName: "rounded-2xl border border-teal-100 bg-teal-50/80 p-4",
    labelClassName: "text-xs uppercase tracking-[0.16em] text-teal-700",
    valueClassName: "mt-2 text-2xl font-semibold text-teal-950",
  },
  {
    key: "approved_adjustment_total_minutes",
    label: "Rettifiche approvate",
    cardClassName: "rounded-2xl border border-sky-100 bg-sky-50/80 p-4",
    labelClassName: "text-xs uppercase tracking-[0.16em] text-sky-700",
    valueClassName: "mt-2 text-2xl font-semibold text-sky-950",
  },
  {
    key: "effective_balance_total_minutes",
    label: "Saldo effettivo",
    cardClassName: "rounded-2xl border border-emerald-100 bg-emerald-50/80 p-4",
    labelClassName: "text-xs uppercase tracking-[0.16em] text-emerald-700",
    valueClassName: "mt-2 text-2xl font-semibold text-emerald-950",
  },
  {
    key: "liquidation_total_minutes",
    label: "Liquidato",
    cardClassName: "rounded-2xl border border-amber-100 bg-amber-50/80 p-4",
    labelClassName: "text-xs uppercase tracking-[0.16em] text-amber-700",
    valueClassName: "mt-2 text-2xl font-semibold text-amber-950",
  },
];

type CcnlTotalKey = "night_minutes_total" | "overtime_day_minutes_total" | "overtime_night_minutes_total" | "overtime_festive_night_minutes_total";

export const CCNL_TOTAL_TILES: BankHoursTotalTile<CcnlTotalKey>[] = [
  {
    key: "night_minutes_total",
    label: "Notturno totale",
    cardClassName: "rounded-2xl border border-slate-100 bg-slate-50 p-4",
    labelClassName: "text-xs uppercase tracking-[0.16em] text-slate-500",
    valueClassName: "mt-2 text-2xl font-semibold text-slate-950",
  },
  {
    key: "overtime_day_minutes_total",
    label: "Straord. diurno",
    cardClassName: "rounded-2xl border border-indigo-100 bg-indigo-50 p-4",
    labelClassName: "text-xs uppercase tracking-[0.16em] text-indigo-600",
    valueClassName: "mt-2 text-2xl font-semibold text-indigo-950",
  },
  {
    key: "overtime_night_minutes_total",
    label: "Straord. notturno",
    cardClassName: "rounded-2xl border border-fuchsia-100 bg-fuchsia-50 p-4",
    labelClassName: "text-xs uppercase tracking-[0.16em] text-fuchsia-600",
    valueClassName: "mt-2 text-2xl font-semibold text-fuchsia-950",
  },
  {
    key: "overtime_festive_night_minutes_total",
    label: "Straord. fest. nott.",
    cardClassName: "rounded-2xl border border-orange-100 bg-orange-50 p-4",
    labelClassName: "text-xs uppercase tracking-[0.16em] text-orange-600",
    valueClassName: "mt-2 text-2xl font-semibold text-orange-950",
  },
];
