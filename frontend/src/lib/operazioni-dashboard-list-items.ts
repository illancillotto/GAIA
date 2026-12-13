/**
 * Row models of the Operazioni dashboard collections (vehicles, activities, reports, cases).
 *
 * Each mapper turns one API record into the props of an `OperazioniListLink` row plus the
 * workspace modal opened by a click on that row. The same mapper serves both the recent list
 * and the quick-search results of its collection.
 */

export type DashboardListItemModal = {
  href: string;
  title: string;
  description: string;
};

export type DashboardListItem = {
  key: string;
  title: string;
  meta: string;
  status: string;
  statusTone: string;
  modal: DashboardListItemModal;
};

type DashboardRecord = Record<string, unknown>;

const FALLBACK_STATUS_TONE = "bg-gray-100 text-gray-600";

const vehicleStatusTone: Record<string, string> = {
  available: "bg-emerald-50 text-emerald-700",
  assigned: "bg-sky-50 text-sky-700",
  in_use: "bg-amber-50 text-amber-700",
  maintenance: "bg-rose-50 text-rose-700",
  out_of_service: "bg-gray-100 text-gray-600",
};

const vehicleStatusLabels: Record<string, string> = {
  available: "Disponibile",
  assigned: "Assegnato",
  in_use: "In utilizzo",
  maintenance: "Manutenzione",
  out_of_service: "Fuori servizio",
};

const activityStatusTone: Record<string, string> = {
  draft: "bg-gray-100 text-gray-600",
  in_progress: "bg-sky-50 text-sky-700",
  submitted: "bg-amber-50 text-amber-700",
  under_review: "bg-purple-50 text-purple-700",
  approved: "bg-emerald-50 text-emerald-700",
  rejected: "bg-rose-50 text-rose-700",
};

const activityStatusLabels: Record<string, string> = {
  draft: "Bozza",
  in_progress: "In corso",
  submitted: "Inviata",
  under_review: "In revisione",
  approved: "Approvata",
  rejected: "Respinta",
};

const caseStatusTone: Record<string, string> = {
  open: "bg-sky-50 text-sky-700",
  assigned: "bg-indigo-50 text-indigo-700",
  acknowledged: "bg-purple-50 text-purple-700",
  in_progress: "bg-amber-50 text-amber-700",
  resolved: "bg-emerald-50 text-emerald-700",
  closed: "bg-gray-100 text-gray-600",
  cancelled: "bg-rose-50 text-rose-700",
  reopened: "bg-orange-50 text-orange-700",
};

const caseStatusLabels: Record<string, string> = {
  open: "Aperta",
  assigned: "Assegnata",
  acknowledged: "Presa in carico",
  in_progress: "In lavorazione",
  resolved: "Risolto",
  closed: "Chiusa",
  cancelled: "Annullata",
  reopened: "Riaperta",
};

function truncateText(value: unknown, maxLength = 64): string {
  if (typeof value !== "string") {
    return "";
  }
  const normalized = value.trim().replace(/\s+/g, " ");
  if (normalized.length <= maxLength) {
    return normalized;
  }
  return `${normalized.slice(0, maxLength - 1)}…`;
}

function formatDateLabel(value: unknown): string {
  if (typeof value !== "string") {
    return "";
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return "";
  }
  return parsed.toLocaleDateString("it-IT");
}

export function vehicleListItem(vehicle: DashboardRecord): DashboardListItem {
  return {
    key: String(vehicle.id),
    title: String(vehicle.name),
    meta: `${String(vehicle.code ?? "")}${vehicle.plate_number ? ` · ${vehicle.plate_number}` : ""}${truncateText(vehicle.notes) ? ` · ${truncateText(vehicle.notes)}` : ""}`,
    status: vehicleStatusLabels[String(vehicle.current_status)] || String(vehicle.current_status),
    statusTone: vehicleStatusTone[String(vehicle.current_status)] || FALLBACK_STATUS_TONE,
    modal: {
      href: `/operazioni/mezzi/${String(vehicle.id)}`,
      title: String(vehicle.name),
      description: `Scheda veicolo · ${String(vehicle.code ?? vehicle.id)}${vehicle.plate_number ? ` · ${vehicle.plate_number}` : ""}`,
    },
  };
}

export function activityListItem(activity: DashboardRecord): DashboardListItem {
  return {
    key: String(activity.id),
    title: String(activity.catalog_name ?? `Attività ${String(activity.id).substring(0, 8)}…`),
    meta: `Operatore ID ${String(activity.operator_user_id ?? "—")}${formatDateLabel(activity.started_at) ? ` · ${formatDateLabel(activity.started_at)}` : ""}${truncateText(activity.text_note) ? ` · ${truncateText(activity.text_note)}` : ""}`,
    status: activityStatusLabels[String(activity.status)] || String(activity.status),
    statusTone: activityStatusTone[String(activity.status)] || FALLBACK_STATUS_TONE,
    modal: {
      href: `/operazioni/attivita/${String(activity.id)}`,
      title: String(activity.catalog_name ?? `Attività ${String(activity.id).substring(0, 8)}…`),
      description: "Dettaglio attività operatore in modale.",
    },
  };
}

export function reportListItem(report: DashboardRecord): DashboardListItem {
  return {
    key: String(report.id),
    title: String(report.title ?? "Senza titolo"),
    meta: `${String(report.report_number ?? "")}${formatDateLabel(report.created_at) ? ` · ${formatDateLabel(report.created_at)}` : ""}${truncateText(report.description) ? ` · ${truncateText(report.description)}` : ""}`,
    status: report.internal_case_id ? "Con pratica" : "Senza pratica",
    statusTone: report.internal_case_id ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700",
    modal: {
      href: `/operazioni/segnalazioni/${String(report.id)}`,
      title: String(report.title ?? "Segnalazione"),
      description: report.report_number ? `Segnalazione ${String(report.report_number)}` : "Dettaglio segnalazione in modale.",
    },
  };
}

export function caseListItem(caseItem: DashboardRecord): DashboardListItem {
  return {
    key: String(caseItem.id),
    title: String(caseItem.title ?? "Senza titolo"),
    meta: `${String(caseItem.case_number ?? "")}${formatDateLabel(caseItem.created_at) ? ` · ${formatDateLabel(caseItem.created_at)}` : ""}${truncateText(caseItem.description) ? ` · ${truncateText(caseItem.description)}` : ""}`,
    status: caseStatusLabels[String(caseItem.status)] || String(caseItem.status),
    statusTone: caseStatusTone[String(caseItem.status)] || FALLBACK_STATUS_TONE,
    modal: {
      href: `/operazioni/pratiche/${String(caseItem.id)}`,
      title: String(caseItem.title ?? "Pratica"),
      description: caseItem.case_number ? `Pratica ${String(caseItem.case_number)}` : "Dettaglio pratica in modale.",
    },
  };
}
