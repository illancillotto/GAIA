import type { WikiRequest } from "@/types/api";

export type RequestStatusFilter = "all" | "new" | "triaged" | "investigating" | "waiting_user" | "planned" | "resolved" | "duplicate" | "rejected";
export type RequestCategoryFilter = "all" | "feature_request" | "bug_report" | "question" | "support_request";
export type RequestPriorityFilter = "all" | "low" | "medium" | "high" | "urgent";
export type RequestTypeFilter = "all" | "help_request" | "bug_report" | "feature_request" | "access_issue" | "data_issue" | "other_request";
export type RequestSeverityFilter = "all" | "low" | "medium" | "high" | "critical";
export type DeliveryStatusValue = "discovery" | "planned" | "in_progress" | "released" | "wont_do";
export type RequestDeliveryFilter = "all" | DeliveryStatusValue | "missing";
export type RequestTicketFilter = "all" | "linked" | "unlinked";

export type WikiRequestFilterState = {
  supportOnly: boolean;
  status: RequestStatusFilter;
  category: RequestCategoryFilter;
  requestType: RequestTypeFilter;
  priority: RequestPriorityFilter;
  severity: RequestSeverityFilter;
  delivery: RequestDeliveryFilter;
  ticket: RequestTicketFilter;
};

// Request types shown by the support console (supportOnly scope).
export const SUPPORT_REQUEST_TYPES: readonly string[] = ["help_request", "bug_report", "access_issue", "data_issue", "other_request"];

const EQUALITY_FILTERS = [
  ["status", "status"],
  ["category", "category"],
  ["requestType", "request_type"],
  ["priority", "priority"],
  ["severity", "severity"],
] as const satisfies ReadonlyArray<readonly [keyof WikiRequestFilterState, keyof WikiRequest]>;

export function isSupportRequest(item: WikiRequest): boolean {
  return SUPPORT_REQUEST_TYPES.includes(item.request_type);
}

function matchesEqualityFilters(item: WikiRequest, filters: WikiRequestFilterState): boolean {
  return EQUALITY_FILTERS.every(([filterKey, field]) => filters[filterKey] === "all" || item[field] === filters[filterKey]);
}

export function matchesDeliveryFilter(item: WikiRequest, delivery: RequestDeliveryFilter): boolean {
  if (delivery === "all") {
    return true;
  }
  if (delivery === "missing") {
    return !item.delivery_status;
  }
  return item.delivery_status === delivery;
}

export function matchesTicketFilter(item: WikiRequest, ticket: RequestTicketFilter): boolean {
  const hasExternalTicket = Boolean(item.external_ticket_key || item.external_ticket_url);
  switch (ticket) {
    case "linked":
      return hasExternalTicket;
    case "unlinked":
      return !hasExternalTicket;
    default:
      return true;
  }
}

// Array#join renders null/undefined entries as empty strings, like the former `?? ""` fallbacks.
export function buildRequestSearchHaystack(item: WikiRequest): string {
  return [
    item.user_question,
    item.agent_response,
    item.created_by,
    item.admin_notes,
    item.assigned_to,
    item.assigned_to_name,
    item.external_ticket_key,
    item.external_ticket_url,
    item.delivery_status,
    item.delivery_notes,
    item.module_key,
    item.request_type,
    item.page_path,
    item.severity,
    item.source_channel,
    item.category,
    item.status,
    item.priority,
  ]
    .join(" ")
    .toLowerCase();
}

// `normalizedQuery` is already trimmed and lower-cased by the caller.
export function matchesWikiRequestFilters(item: WikiRequest, filters: WikiRequestFilterState, normalizedQuery: string): boolean {
  return (
    (!filters.supportOnly || isSupportRequest(item)) &&
    matchesEqualityFilters(item, filters) &&
    matchesDeliveryFilter(item, filters.delivery) &&
    matchesTicketFilter(item, filters.ticket) &&
    (!normalizedQuery || buildRequestSearchHaystack(item).includes(normalizedQuery))
  );
}
