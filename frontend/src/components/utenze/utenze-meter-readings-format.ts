import type { CatMeterReading } from "@/types/catasto";
import { parseNumeric } from "./number-format";

export type YearSummary = {
  year: number;
  items: CatMeterReading[];
  totalConsumption: number;
  uniquePoints: number;
  warningCount: number;
  validatedCount: number;
  latestDate: string | null;
  associatedCost: number | null;
  costSource: "tariff_rules" | "ruolo_0985" | "payment_notices" | null;
  tariffCoverage: number;
};

export function formatEuro(value: number | null): string {
  if (value == null) return "-";
  return new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR", maximumFractionDigits: 2 }).format(value);
}

export function formatConsumption(value: number | null): string {
  if (value == null) return "-";
  return `${new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0 }).format(value)} mc`;
}

export function readingConsumption(item: CatMeterReading): number | null {
  const explicitConsumption = parseNumeric(item.consumo_effettivo_mc ?? item.consumo_mc);
  if (explicitConsumption != null) {
    return explicitConsumption;
  }
  const start = parseNumeric(item.lettura_iniziale);
  const end = parseNumeric(item.lettura_finale);
  if (start == null || end == null || end < start) {
    return null;
  }
  return end - start;
}

export function formatPerCubicMeter(cost: number | null, consumption: number): string {
  if (cost == null || consumption <= 0) return "-";
  return `${new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR", maximumFractionDigits: 2 }).format(cost / consumption)}/mc`;
}

export function isManuallyValidated(item: CatMeterReading): boolean {
  return item.manual_audits.some((audit) => {
    const newValues = audit.new_values && !Array.isArray(audit.new_values) ? audit.new_values : null;
    return newValues?.validation_status === "valid";
  });
}

export function warningTone(count: number): "warning" | "default" {
  return count > 0 ? "warning" : "default";
}

// One decision on the cost source feeds both the hero description and the per-year source label.
export function costSourceText(summary: YearSummary): { heroDescription: string; label: string } {
  const perCubicMeter = formatPerCubicMeter(summary.associatedCost, summary.totalConsumption);
  if (summary.costSource === "tariff_rules") {
    return {
      heroDescription: `Tariffa distrettuale stimata - medio ${perCubicMeter}`,
      label: `Fonte tariffa distrettuale (${summary.tariffCoverage}/${summary.items.length} letture)`,
    };
  }
  if (summary.costSource === "ruolo_0985") {
    return { heroDescription: `Voce Ruolo 0985 - medio ${perCubicMeter}`, label: "Fonte Ruolo 0985" };
  }
  if (summary.costSource === "payment_notices") {
    return { heroDescription: `Fallback carico avvisi - medio ${perCubicMeter}`, label: "Fallback avvisi pagamento" };
  }
  return { heroDescription: "Nessun costo economico disponibile", label: "Nessuna fonte economica" };
}
