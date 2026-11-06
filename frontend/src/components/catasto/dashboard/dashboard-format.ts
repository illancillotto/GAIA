import type { CatDashboardSummary } from "@/types/catasto";

export function formatNumber(value: number | null | undefined): string {
  return new Intl.NumberFormat("it-IT").format(Number.isFinite(value) ? Number(value) : 0);
}

export function formatEuro(value: number | null | undefined): string {
  return new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(
    Number.isFinite(value) ? Number(value) : 0,
  );
}

export function formatHa(valueMq: number | null | undefined): string {
  const ha = (Number.isFinite(valueMq) ? Number(valueMq) : 0) / 10_000;
  return new Intl.NumberFormat("it-IT", { maximumFractionDigits: 1 }).format(ha);
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  return new Date(value).toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit", year: "numeric" });
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  return new Date(value).toLocaleString("it-IT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function describeDashboardAnomalyType(tipo: string): string {
  switch (tipo) {
    case "VAL-01-sup_eccede":
      return "La superficie irrigabile risulta superiore alla superficie catastale.";
    case "VAL-02-cf_invalido":
      return "Il codice fiscale o la partita IVA non supera i controlli formali.";
    case "VAL-03-cf_mancante":
      return "Manca il codice fiscale o la partita IVA sulla riga importata.";
    case "VAL-04-comune_invalido":
      return "Il comune della riga ruolo non coincide con un comune valido del riferimento GAIA.";
    case "VAL-05-particella_assente":
      return "La particella indicata non trova un match nell'anagrafica catastale corrente.";
    case "VAL-06-imponibile":
      return "L'importo imponibile non torna con il calcolo basato su superficie irrigabile e indice spese fisse.";
    case "VAL-07-importi":
      return "Gli importi del ruolo non coincidono con i calcoli attesi.";
    default:
      return "Anomalia dati da verificare nel workflow Catasto.";
  }
}

export function percent(part: number, total: number): number {
  if (!Number.isFinite(part) || !Number.isFinite(total) || total <= 0) return 0;
  return Math.round((part / total) * 100);
}

export function statusTone(summary: CatDashboardSummary | null): "success" | "warning" | "danger" | "default" {
  if (!summary) return "default";
  if (summary.imports.processing_batch > 0) return "warning";
  if (summary.imports.failed_batch > 0 || summary.anomalie.error > 0) return "danger";
  if (summary.imports.latest_completed) return "success";
  return "default";
}

export function toneWhenPositive<Tone extends string>(count: number | undefined, positiveTone: Tone, zeroTone: Tone): Tone {
  return (count ?? 0) > 0 ? positiveTone : zeroTone;
}
