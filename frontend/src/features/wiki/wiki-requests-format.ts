import type { WikiRequest } from "@/types/api";

import type { WikiRequestsListItemFormatters } from "./WikiRequestsListItem";
import type {
  DeliveryStatusValue,
  RequestCategoryFilter,
  RequestDeliveryFilter,
  RequestPriorityFilter,
  RequestSeverityFilter,
  RequestStatusFilter,
  RequestTicketFilter,
  RequestTypeFilter,
} from "./request-filters";

export const statusOptions: Array<{ value: RequestStatusFilter; label: string }> = [
  { value: "all", label: "Tutti gli stati" },
  { value: "new", label: "Nuova" },
  { value: "triaged", label: "Triaged" },
  { value: "investigating", label: "Investigating" },
  { value: "waiting_user", label: "Waiting user" },
  { value: "planned", label: "Planned" },
  { value: "resolved", label: "Resolved" },
  { value: "duplicate", label: "Duplicate" },
  { value: "rejected", label: "Rejected" },
];

export const categoryOptions: Array<{ value: RequestCategoryFilter; label: string }> = [
  { value: "all", label: "Tutte le categorie" },
  { value: "feature_request", label: "Feature request" },
  { value: "bug_report", label: "Bug report" },
  { value: "question", label: "Question" },
  { value: "support_request", label: "Support request" },
];

export const requestTypeOptions: Array<{ value: RequestTypeFilter; label: string }> = [
  { value: "all", label: "Tutti i tipi" },
  { value: "help_request", label: "Supporto operativo" },
  { value: "bug_report", label: "Problema / anomalia" },
  { value: "feature_request", label: "Nuova funzionalità" },
  { value: "access_issue", label: "Problema di accesso" },
  { value: "data_issue", label: "Problema dati" },
  { value: "other_request", label: "Altro" },
];

export const priorityOptions: Array<{ value: RequestPriorityFilter; label: string }> = [
  { value: "all", label: "Tutte le priorità" },
  { value: "low", label: "Bassa" },
  { value: "medium", label: "Media" },
  { value: "high", label: "Alta" },
  { value: "urgent", label: "Urgente" },
];

export const severityOptions: Array<{ value: RequestSeverityFilter; label: string }> = [
  { value: "all", label: "Tutte le severità" },
  { value: "low", label: "Bassa" },
  { value: "medium", label: "Media" },
  { value: "high", label: "Alta" },
  { value: "critical", label: "Critica" },
];

export const deliveryStatusOptions: Array<{ value: DeliveryStatusValue; label: string }> = [
  { value: "discovery", label: "Discovery" },
  { value: "planned", label: "Planned" },
  { value: "in_progress", label: "In progress" },
  { value: "released", label: "Released" },
  { value: "wont_do", label: "Won't do" },
];

export const deliveryFilterOptions: Array<{ value: RequestDeliveryFilter; label: string }> = [
  { value: "all", label: "Tutto il delivery" },
  { value: "missing", label: "Delivery mancante" },
  { value: "discovery", label: "Discovery" },
  { value: "planned", label: "Planned" },
  { value: "in_progress", label: "In progress" },
  { value: "released", label: "Released" },
  { value: "wont_do", label: "Won't do" },
];

export const ticketFilterOptions: Array<{ value: RequestTicketFilter; label: string }> = [
  { value: "all", label: "Tutti i ticket" },
  { value: "linked", label: "Con ticket esterno" },
  { value: "unlinked", label: "Senza ticket esterno" },
];

export function statusBadgeClasses(status: WikiRequest["status"]): string {
  switch (status) {
    case "resolved":
      return "border-green-200 bg-green-50 text-green-700";
    case "planned":
      return "border-blue-200 bg-blue-50 text-blue-700";
    case "triaged":
      return "border-amber-200 bg-amber-50 text-amber-700";
    case "investigating":
      return "border-orange-200 bg-orange-50 text-orange-700";
    case "waiting_user":
      return "border-violet-200 bg-violet-50 text-violet-700";
    case "duplicate":
      return "border-gray-200 bg-gray-50 text-gray-700";
    case "rejected":
      return "border-rose-200 bg-rose-50 text-rose-700";
    default:
      return "border-emerald-200 bg-emerald-50 text-emerald-700";
  }
}

export function statusLabel(status: WikiRequest["status"]): string {
  if (status === "new") return "Nuova";
  if (status === "triaged") return "Triaged";
  if (status === "investigating") return "Investigating";
  if (status === "waiting_user") return "Waiting user";
  if (status === "planned") return "Planned";
  if (status === "resolved") return "Resolved";
  if (status === "duplicate") return "Duplicate";
  if (status === "rejected") return "Rejected";
  return status;
}

export function requestTypeLabel(requestType: WikiRequest["request_type"]): string {
  if (requestType === "help_request") return "Supporto operativo";
  if (requestType === "bug_report") return "Problema / anomalia";
  if (requestType === "feature_request") return "Nuova funzionalità";
  if (requestType === "access_issue") return "Problema di accesso";
  if (requestType === "data_issue") return "Problema dati";
  if (requestType === "other_request") return "Altro";
  return requestType;
}

export function priorityBadgeClasses(priority: WikiRequest["priority"]): string {
  switch (priority) {
    case "urgent":
      return "border-red-200 bg-red-50 text-red-700";
    case "high":
      return "border-amber-200 bg-amber-50 text-amber-700";
    case "low":
      return "border-gray-200 bg-gray-50 text-gray-600";
    default:
      return "border-blue-200 bg-blue-50 text-blue-700";
  }
}

export function priorityLabel(priority: WikiRequest["priority"]): string {
  if (priority === "low") return "Bassa";
  if (priority === "medium") return "Media";
  if (priority === "high") return "Alta";
  if (priority === "urgent") return "Urgente";
  return priority;
}

export function severityBadgeClasses(severity: WikiRequest["severity"]): string {
  switch (severity) {
    case "critical":
      return "border-red-200 bg-red-50 text-red-700";
    case "high":
      return "border-amber-200 bg-amber-50 text-amber-700";
    case "low":
      return "border-gray-200 bg-gray-50 text-gray-600";
    default:
      return "border-blue-200 bg-blue-50 text-blue-700";
  }
}

export function severityLabel(severity: WikiRequest["severity"]): string {
  if (severity === "low") return "Bassa";
  if (severity === "medium") return "Media";
  if (severity === "high") return "Alta";
  if (severity === "critical") return "Critica";
  return severity;
}

export function formatDateTime(value: string): string {
  try {
    return new Intl.DateTimeFormat("it-IT", {
      dateStyle: "short",
      timeStyle: "short",
    }).format(new Date(value));
  } catch {
    return value;
  }
}

export function averageResolutionHours(items: WikiRequest[]): string {
  const resolved = items
    .filter((item) => item.status === "resolved")
    .map((item) => {
      const createdAt = new Date(item.created_at).getTime();
      const updatedAt = new Date(item.updated_at).getTime();
      return Number.isFinite(createdAt) && Number.isFinite(updatedAt) && updatedAt >= createdAt
        ? (updatedAt - createdAt) / (1000 * 60 * 60)
        : null;
    })
    .filter((value): value is number => value != null);

  if (resolved.length === 0) {
    return "n/d";
  }
  const avg = resolved.reduce((sum, value) => sum + value, 0) / resolved.length;
  return `${Math.round(avg)}h`;
}

export const wikiRequestFormatters: WikiRequestsListItemFormatters = {
  formatDateTime,
  statusBadgeClasses,
  statusLabel,
  requestTypeLabel,
  priorityBadgeClasses,
  priorityLabel,
  severityBadgeClasses,
  severityLabel,
};
