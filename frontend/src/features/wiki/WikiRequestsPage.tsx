"use client";

import { EmptyState } from "@/components/ui/empty-state";
import { SearchIcon } from "@/components/ui/icons";
import { WikiRequestsFilters } from "./WikiRequestsFilters";
import { WikiRequestsExportBar, WikiRequestsOverview, WikiRequestsWorkspace } from "./WikiRequestsPageSections";
import {
  createWikiRequestCanonicalActions,
  createWikiRequestDuplicateActions,
  createWikiRequestExportActions,
  createWikiRequestSaveActions,
} from "./wiki-requests-page-actions";
import {
  categoryOptions,
  deliveryFilterOptions,
  priorityOptions,
  requestTypeOptions,
  severityOptions,
  statusOptions,
  ticketFilterOptions,
} from "./wiki-requests-format";
import { useWikiRequestsPageState } from "./useWikiRequestsPageState";
import type {
  RequestCategoryFilter,
  RequestDeliveryFilter,
  RequestPriorityFilter,
  RequestSeverityFilter,
  RequestStatusFilter,
  RequestTicketFilter,
  RequestTypeFilter,
} from "./request-filters";

export function WikiRequestsPage({ supportOnly = false, initialRequestId = null }: { supportOnly?: boolean; initialRequestId?: string | null }) {
  const detailMode = Boolean(initialRequestId) && !supportOnly;
  const s = useWikiRequestsPageState(supportOnly, initialRequestId);
  const saveActions = createWikiRequestSaveActions(s);
  const duplicateActions = createWikiRequestDuplicateActions(s);
  const canonicalActions = createWikiRequestCanonicalActions(s);
  const exportActions = createWikiRequestExportActions(s);

  if (s.error && !s.loading && s.items.length === 0) {
    return <EmptyState icon={SearchIcon} title="Richieste Wiki non disponibili" description={s.error} />;
  }

  return (
    <div className="space-y-6">
      <WikiRequestsOverview {...s} detailMode={detailMode} supportOnly={supportOnly} />

      <WikiRequestsFilters
        supportOnly={supportOnly}
        query={s.query}
        statusFilter={s.statusFilter}
        categoryFilter={s.categoryFilter}
        priorityFilter={s.priorityFilter}
        requestTypeFilter={s.requestTypeFilter}
        severityFilter={s.severityFilter}
        deliveryFilter={s.deliveryFilter}
        ticketFilter={s.ticketFilter}
        statusOptions={statusOptions}
        categoryOptions={categoryOptions}
        priorityOptions={priorityOptions}
        requestTypeOptions={requestTypeOptions}
        severityOptions={severityOptions}
        deliveryOptions={deliveryFilterOptions}
        ticketOptions={ticketFilterOptions}
        onQueryChange={s.setQuery}
        onStatusChange={(value) => s.setStatusFilter(value as RequestStatusFilter)}
        onCategoryChange={(value) => s.setCategoryFilter(value as RequestCategoryFilter)}
        onPriorityChange={(value) => s.setPriorityFilter(value as RequestPriorityFilter)}
        onRequestTypeChange={(value) => s.setRequestTypeFilter(value as RequestTypeFilter)}
        onSeverityChange={(value) => s.setSeverityFilter(value as RequestSeverityFilter)}
        onDeliveryChange={(value) => s.setDeliveryFilter(value as RequestDeliveryFilter)}
        onTicketChange={(value) => s.setTicketFilter(value as RequestTicketFilter)}
      />

      <WikiRequestsExportBar {...s} {...exportActions} />

      <WikiRequestsWorkspace {...s} {...saveActions} {...duplicateActions} {...canonicalActions} {...exportActions} detailMode={detailMode} />
    </div>
  );
}
