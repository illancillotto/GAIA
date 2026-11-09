export type AuditModeFilter = "all" | "docs_only" | "live_data" | "logic" | "hybrid";
export type AuditIntentFilter = "all" | "docs_only" | "live_data" | "logic";
export type AuditSuccessFilter = "all" | "success" | "denied";

export const modeOptions: Array<{ value: AuditModeFilter; label: string }> = [
  { value: "all", label: "Tutte le mode" },
  { value: "docs_only", label: "Docs" },
  { value: "live_data", label: "Live" },
  { value: "logic", label: "Logic" },
  { value: "hybrid", label: "Hybrid" },
];

export const intentOptions: Array<{ value: AuditIntentFilter; label: string }> = [
  { value: "all", label: "Tutti gli intent" },
  { value: "docs_only", label: "Docs only" },
  { value: "live_data", label: "Live data" },
  { value: "logic", label: "Logic" },
];

export const successOptions: Array<{ value: AuditSuccessFilter; label: string }> = [
  { value: "all", label: "Tutti gli esiti" },
  { value: "success", label: "Successo" },
  { value: "denied", label: "Denied / failure" },
];

export const quickModeOptions = [
  { value: "all", label: "Tutto" },
  { value: "docs_only", label: "Docs" },
  { value: "live_data", label: "Live" },
  { value: "logic", label: "Logic" },
  { value: "hybrid", label: "Hybrid" },
] as const;

export const quickSuccessOptions = [
  { value: "all", label: "Tutti" },
  { value: "success", label: "Successi" },
  { value: "denied", label: "Denied" },
] as const;

export function modeBadgeVariant(mode: string): "success" | "info" | "warning" | "neutral" {
  if (mode === "live_data") {
    return "info";
  }
  if (mode === "logic") {
    return "warning";
  }
  if (mode === "hybrid") {
    return "neutral";
  }
  return "success";
}

export function successBadgeVariant(success: boolean): "success" | "danger" {
  return success ? "success" : "danger";
}

export function humanizeMode(mode: string): string {
  if (mode === "docs_only") return "Docs";
  if (mode === "live_data") return "Live";
  if (mode === "logic") return "Logic";
  if (mode === "hybrid") return "Hybrid";
  return mode;
}

export function humanizeIntent(intent: string): string {
  if (intent === "docs_only") return "Docs only";
  if (intent === "live_data") return "Live data";
  if (intent === "logic") return "Logic";
  if (intent === "hybrid") return "Hybrid";
  return intent;
}

export function humanizeModule(moduleKey: string | null | undefined): string {
  if (!moduleKey || moduleKey === "n/d") return "Modulo non dichiarato";
  if (moduleKey === "rete") return "Rete";
  if (moduleKey === "accessi") return "Accessi";
  if (moduleKey === "catasto") return "Catasto";
  if (moduleKey === "operazioni") return "Operazioni";
  if (moduleKey === "riordino") return "Riordino";
  if (moduleKey === "ruolo") return "Ruolo";
  if (moduleKey === "wiki") return "Wiki";
  return moduleKey;
}

export function humanizeFallback(value: string | null | undefined): string {
  if (!value || value === "n/d") return "Nessun fallback";
  if (value === "docs_only") return "Docs only";
  if (value === "docs_insufficient_context") return "Contesto docs insufficiente";
  if (value === "unsupported_access_request") return "Richiesta accesso bloccata";
  if (value === "unsupported_action_request") return "Richiesta azione bloccata";
  if (value === "unsupported_external_live") return "Richiesta live esterna bloccata";
  return value;
}

type WikiAuditActiveFiltersInput = {
  deferredUsernameFilter: string;
  deferredToolFilter: string;
  deferredModuleFilter: string;
  intentFilter: AuditIntentFilter;
  modeFilter: AuditModeFilter;
  successFilter: AuditSuccessFilter;
  conversationIdFilter: string;
};

export function buildWikiAuditActiveFilters({
  deferredUsernameFilter,
  deferredToolFilter,
  deferredModuleFilter,
  intentFilter,
  modeFilter,
  successFilter,
  conversationIdFilter,
}: WikiAuditActiveFiltersInput): string[] {
  return [
      deferredUsernameFilter ? `Utente: ${deferredUsernameFilter}` : null,
      deferredToolFilter ? `Tool: ${deferredToolFilter}` : null,
      deferredModuleFilter ? `Modulo: ${humanizeModule(deferredModuleFilter)}` : null,
      intentFilter !== "all" ? `Intent: ${humanizeIntent(intentFilter)}` : null,
      modeFilter !== "all" ? `Mode: ${humanizeMode(modeFilter)}` : null,
      successFilter !== "all" ? `Esito: ${successFilter === "success" ? "Successo" : "Denied"}` : null,
      conversationIdFilter ? "Filtro conversazione attivo" : null,
  ].filter(Boolean) as string[];
}
