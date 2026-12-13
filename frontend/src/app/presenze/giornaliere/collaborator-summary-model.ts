import type { PresenzeCollaborator } from "@/types/api";
import type { CollaboratorMonthTotals } from "./monthly-record-insights";

function formatSaturdayOrdinal(ordinal: number): string {
  return `${ordinal}°`;
}

export function collaboratorSaturdayPolicyLabel(collaborator: PresenzeCollaborator): string | null {
  if (collaborator.operai_group === "agrario") return "Sabati GAIA 1° · 3°";
  if (collaborator.operai_group === "catasto_magazzino") return "Sabati GAIA alterni / scambiabili";
  return null;
}

export function collaboratorProfileBadgeLabel(collaborator: PresenzeCollaborator): string {
  if (collaborator.contract_kind === "impiegato") return "Impiegato";
  if (collaborator.operai_group === "agrario") return "Operaio agrario";
  if (collaborator.operai_group === "catasto_magazzino") return "Operaio catasto / magazzino";
  if (collaborator.contract_kind === "operaio") return "Operaio da classificare";
  return "Profilo non impostato";
}

export function operaiGroupBadgeVariant(value: PresenzeCollaborator["operai_group"] | null | undefined): "success" | "info" | "neutral" {
  if (value === "agrario") return "success";
  if (value === "catasto_magazzino") return "info";
  return "neutral";
}

export function formatHoursCompact(minutes: number | null | undefined): string {
  if (!minutes) return "0";
  const value = minutes / 60;
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export function buildMonthlyOperationalSummary(totals: CollaboratorMonthTotals) {
  const absenceEntries = Array.from(totals.absencesByCause.entries()).sort((left, right) => right[1] - left[1]);
  const saturdaySummary = totals.saturdayEntries.length
    ? totals.saturdayEntries.sort((left, right) => left.ordinal - right.ordinal)
        .map((entry) => `${formatSaturdayOrdinal(entry.ordinal)} ${entry.label}`).join(" · ")
    : "";
  const saturdayBorder = totals.extra > 0 || absenceEntries.length > 0 ? "border-b border-slate-100" : "";
  const supplements = [
    ...(totals.extra > 0 ? [{
      key: "extra", label: "Extra", value: `${formatHoursCompact(totals.extra)}h`,
      gridLabelClass: "border-b border-slate-100 px-2 py-1.5 font-medium text-emerald-700",
      gridValueClass: "border-b border-l border-slate-100 px-2 py-1.5 text-right font-semibold text-emerald-700",
      modalClass: "flex items-center justify-between rounded-xl border border-emerald-100 bg-emerald-50 px-3 py-2 text-xs",
      modalLabelClass: "font-medium text-emerald-700", modalValueClass: "font-semibold text-emerald-800",
    }] : []),
    ...(saturdaySummary ? [{
      key: "saturday", label: "Sabati mese", value: saturdaySummary,
      gridLabelClass: `${saturdayBorder} px-2 py-1.5 font-medium text-violet-700`,
      gridValueClass: `${saturdayBorder} border-l border-slate-100 px-2 py-1.5 text-right font-semibold text-violet-800`,
      modalClass: "flex items-center justify-between gap-3 rounded-xl border border-violet-100 bg-violet-50 px-3 py-2 text-xs",
      modalLabelClass: "font-medium text-violet-700", modalValueClass: "text-right font-semibold text-violet-800",
    }] : []),
  ];
  const absences = absenceEntries.map(([cause, minutes], index) => {
    const tone = absenceCauseSummaryTone(cause);
    const label = formatAbsenceCause(cause);
    const value = `${formatHoursCompact(minutes)}h`;
    const border = index < absenceEntries.length - 1 ? "border-b border-slate-100" : "";
    return { cause, tone, label, value, border };
  });
  return { supplements, absences };
}

export function formatAbsenceCause(cause: string | null | undefined): string {
  if (!cause) return "—";
  const labels: Record<string, string> = {
    ferie: "Ferie",
    permesso: "Permesso",
    malattia: "Malattia",
    riposo: "Riposo",
    festivita: "Festivita",
    banca_ore: "Banca ore",
    assenza_da_giustificare: "Assenza da giustificare", assenza_giustificata: "Assenza di timbrature (Avventizio)",
  };
  return labels[cause] ?? cause.replaceAll("_", " ");
}

function absenceCauseSummaryTone(cause: string): { label: string; value: string } {
  const tones: Record<string, { label: string; value: string }> = {
    ferie: { label: "text-amber-700", value: "text-amber-800" },
    permesso: { label: "text-sky-700", value: "text-sky-800" },
    malattia: { label: "text-slate-600", value: "text-slate-700" },
    riposo: { label: "text-violet-700", value: "text-violet-800" },
    festivita: { label: "text-fuchsia-700", value: "text-fuchsia-800" },
    banca_ore: { label: "text-cyan-700", value: "text-cyan-800" },
    assenza_da_giustificare: { label: "text-rose-700", value: "text-rose-800" },
  };
  return tones[cause] ?? { label: "text-slate-600", value: "text-slate-700" };
}
