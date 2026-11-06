"use client";

import type { ChangeEvent, ReactNode } from "react";

import { EmptyState } from "@/components/ui/empty-state";
import { SearchIcon } from "@/components/ui/icons";
import { buildWikiContextHref } from "./context-links";
import { WikiConversationCard, WikiConversationDetail, WikiConversationsSummary } from "./WikiConversationsSections";
import {
  createWikiConversationsActions,
  useGroupedConversations,
  useWikiConversationsLoader,
  useWikiConversationsState,
} from "./useWikiConversationsData";
import type { PriorityFilter, ReviewFilter, ReviewReasonFilter, SortOption, StatusFilter } from "./useWikiConversationsData";

const STATUS_OPTIONS: ReadonlyArray<{ value: StatusFilter; label: string }> = [
  { value: "all", label: "Tutti" },
  { value: "open", label: "Open" },
  { value: "in_review", label: "In review" },
  { value: "waiting_user", label: "Waiting user" },
  { value: "resolved", label: "Resolved" },
];

const PRIORITY_OPTIONS: ReadonlyArray<{ value: PriorityFilter; label: string }> = [
  { value: "all", label: "Tutte" },
  { value: "high", label: "High" },
  { value: "medium", label: "Medium" },
  { value: "low", label: "Low" },
];

const REVIEW_OPTIONS: ReadonlyArray<{ value: ReviewFilter; label: string }> = [
  { value: "all", label: "Tutte" },
  { value: "needs_review", label: "Solo backlog" },
  { value: "clean", label: "Solo pulite" },
];

const REVIEW_REASON_OPTIONS: ReadonlyArray<{ value: ReviewReasonFilter; label: string }> = [
  { value: "all", label: "Tutte" },
  { value: "denied_present", label: "Denied" },
  { value: "fallback_heavy", label: "Fallback heavy" },
  { value: "no_match_repeated", label: "No match" },
  { value: "high_latency", label: "High latency" },
  { value: "manual_flag", label: "Manual flag" },
];

const SORT_OPTIONS: ReadonlyArray<{ value: SortOption; label: string }> = [
  { value: "urgent", label: "Più urgenti" },
  { value: "recent", label: "Più recenti" },
  { value: "oldest", label: "Più vecchi" },
  { value: "denied", label: "Più denied" },
  { value: "fallback", label: "Più fallback" },
];

function FilterField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="space-y-1">
      <span className="text-xs font-medium uppercase tracking-wide text-gray-400">{label}</span>
      {children}
    </label>
  );
}

function FilterSelect<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: T;
  onChange: (event: ChangeEvent<HTMLSelectElement>) => void;
  options: ReadonlyArray<{ value: T; label: string }>;
}) {
  return (
    <FilterField label={label}>
      <select value={value} onChange={onChange} className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm text-gray-700">
        {options.map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
    </FilterField>
  );
}

export function WikiConversationsPage() {
  const state = useWikiConversationsState();
  const refresh = useWikiConversationsLoader(state);
  const grouped = useGroupedConversations(state.items, state.sortBy);
  const actions = createWikiConversationsActions(state, refresh);

  if (state.error && !state.loading && state.items.length === 0) {
    return <EmptyState icon={SearchIcon} title="Conversazioni Wiki non disponibili" description={state.error} />;
  }

  const contextHref =
    state.selectedConversation && (state.selectedContextLink?.href ?? buildWikiContextHref(state.selectedConversation.latest_entity_key, state.selectedConversation.top_module));

  return (
    <div className="space-y-6">
      <section>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gray-400">Thread persistiti</p>
        <h2 className="mt-1 text-xl font-semibold text-gray-900">Conversazioni Wiki</h2>
        <p className="mt-1 text-sm text-gray-500">Coda operativa dei thread Wiki con ownership, priorità e review backlog.</p>
      </section>

      <section className="grid gap-3 lg:grid-cols-7">
        <label className="space-y-1 lg:col-span-2">
          <span className="text-xs font-medium uppercase tracking-wide text-gray-400">Ricerca</span>
          <input
            value={state.search}
            onChange={(event) => state.setSearch(event.target.value)}
            placeholder="titolo, articolo, testo..."
            className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm text-gray-700 outline-none transition focus:border-[#1D4E35] focus:ring-2 focus:ring-[#1D4E35]/10"
          />
        </label>
        <FilterSelect label="Stato" value={state.statusFilter} onChange={(event) => state.setStatusFilter(event.target.value as StatusFilter)} options={STATUS_OPTIONS} />
        <FilterSelect label="Priorità" value={state.priorityFilter} onChange={(event) => state.setPriorityFilter(event.target.value as PriorityFilter)} options={PRIORITY_OPTIONS} />
        <FilterSelect label="Review" value={state.reviewFilter} onChange={(event) => state.setReviewFilter(event.target.value as ReviewFilter)} options={REVIEW_OPTIONS} />
        <FilterSelect label="Reason" value={state.reviewReasonFilter} onChange={(event) => state.setReviewReasonFilter(event.target.value as ReviewReasonFilter)} options={REVIEW_REASON_OPTIONS} />
        <FilterField label="Assegnatario">
          <input
            value={state.assignedToFilter}
            onChange={(event) => state.setAssignedToFilter(event.target.value)}
            placeholder="username"
            className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm text-gray-700 outline-none transition focus:border-[#1D4E35] focus:ring-2 focus:ring-[#1D4E35]/10"
          />
        </FilterField>
        <FilterSelect label="Ordina" value={state.sortBy} onChange={(event) => state.setSortBy(event.target.value as SortOption)} options={SORT_OPTIONS} />
      </section>

      <WikiConversationsSummary summary={state.summary} />

      <section className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(320px,1fr)]">
        <div className="grid gap-3 md:grid-cols-2">
        {grouped.length > 0 ? grouped.map((conversation) => (
          <WikiConversationCard
            key={conversation.id}
            conversation={conversation}
            currentUser={state.currentUser}
            openConversationDetail={actions.openConversationDetail}
            runQuickAction={actions.runQuickAction}
          />
        )) : (
          <div className="rounded-2xl border border-dashed border-gray-200 bg-[#fafaf7] px-4 py-6 text-sm text-gray-500">
            {state.loading ? "Caricamento conversazioni..." : "Nessuna conversazione corrisponde al filtro corrente."}
          </div>
        )}
        </div>
        <WikiConversationDetail
          selectedConversation={state.selectedConversation}
          selectedAuditLogs={state.selectedAuditLogs}
          selectedContextLink={state.selectedContextLink}
          contextHref={contextHref}
        />
      </section>

      {state.error ? (
        <article className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{state.error}</article>
      ) : null}
    </div>
  );
}
