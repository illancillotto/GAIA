import { useEffect, useMemo, useState } from "react";

import {
  getCurrentUser,
  getWikiConversationDetail,
  getWikiConversationSummary,
  getWikiConversations,
  getWikiToolAuditLogs,
  resolveWikiConversationContextLink,
  updateWikiConversation,
} from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr } from "@/lib/presentation";
import type { CurrentUser, WikiToolAuditLog } from "@/types/api";
import type { WikiConversation, WikiConversationContextLink, WikiConversationSummary, WikiConversationSummaryMetrics } from "./types";

export type StatusFilter = "all" | "open" | "in_review" | "waiting_user" | "resolved";
export type PriorityFilter = "all" | "low" | "medium" | "high";
export type ReviewReasonFilter = "all" | "denied_present" | "fallback_heavy" | "no_match_repeated" | "high_latency" | "manual_flag";
export type ReviewFilter = "all" | "needs_review" | "clean";
export type SortOption = "recent" | "oldest" | "denied" | "fallback" | "urgent";

async function fetchCurrentUser(): Promise<CurrentUser> {
  const token = getStoredAccessToken();
  if (!token) {
    throw new Error("Sessione non disponibile.");
  }
  return getCurrentUser(token);
}

async function fetchConversations(params: {
  search: string;
  status: StatusFilter;
  priority: PriorityFilter;
  assignedTo: string;
  reviewReason: ReviewReasonFilter;
  reviewFilter: ReviewFilter;
}): Promise<WikiConversationSummary[]> {
  const token = getStoredAccessToken();
  if (!token) {
    throw new Error("Sessione non disponibile.");
  }
  return getWikiConversations(token, {
    limit: 100,
    search: params.search.trim() || null,
    status: params.status !== "all" ? params.status : null,
    priority: params.priority !== "all" ? params.priority : null,
    assignedTo: params.assignedTo.trim() || null,
    reviewReason: params.reviewReason !== "all" ? params.reviewReason : null,
    needsReview:
      params.reviewFilter === "needs_review"
        ? true
        : params.reviewFilter === "clean"
          ? false
          : null,
  });
}

async function fetchConversationSummary(): Promise<WikiConversationSummaryMetrics> {
  const token = getStoredAccessToken();
  if (!token) {
    throw new Error("Sessione non disponibile.");
  }
  return getWikiConversationSummary(token);
}

async function fetchConversationDetail(conversationId: string): Promise<WikiConversation> {
  const token = getStoredAccessToken();
  if (!token) {
    throw new Error("Sessione non disponibile.");
  }
  return getWikiConversationDetail(token, conversationId);
}

async function patchConversation(
  conversationId: string,
  payload: Partial<Pick<WikiConversationSummary, "status" | "priority" | "assigned_to">>,
): Promise<void> {
  const token = getStoredAccessToken();
  if (!token) {
    throw new Error("Sessione non disponibile.");
  }
  await updateWikiConversation(token, conversationId, payload);
}

export function useWikiConversationsState() {
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>("all");
  const [assignedToFilter, setAssignedToFilter] = useState("");
  const [reviewReasonFilter, setReviewReasonFilter] = useState<ReviewReasonFilter>("all");
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>("all");
  const [sortBy, setSortBy] = useState<SortOption>("urgent");
  const [summary, setSummary] = useState<WikiConversationSummaryMetrics | null>(null);
  const [items, setItems] = useState<WikiConversationSummary[]>([]);
  const [selectedConversation, setSelectedConversation] = useState<WikiConversation | null>(null);
  const [selectedAuditLogs, setSelectedAuditLogs] = useState<WikiToolAuditLog[]>([]);
  const [selectedContextLink, setSelectedContextLink] = useState<WikiConversationContextLink | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  return {
    currentUser,
    setCurrentUser,
    search,
    setSearch,
    statusFilter,
    setStatusFilter,
    priorityFilter,
    setPriorityFilter,
    assignedToFilter,
    setAssignedToFilter,
    reviewReasonFilter,
    setReviewReasonFilter,
    reviewFilter,
    setReviewFilter,
    sortBy,
    setSortBy,
    summary,
    setSummary,
    items,
    setItems,
    selectedConversation,
    setSelectedConversation,
    selectedAuditLogs,
    setSelectedAuditLogs,
    selectedContextLink,
    setSelectedContextLink,
    loading,
    setLoading,
    error,
    setError,
  };
}

export type WikiConversationsState = ReturnType<typeof useWikiConversationsState>;

export function useWikiConversationsLoader({
  setCurrentUser,
  search,
  statusFilter,
  priorityFilter,
  assignedToFilter,
  reviewReasonFilter,
  reviewFilter,
  setSummary,
  setItems,
  setLoading,
  setError,
}: WikiConversationsState) {
  async function refresh() {
    const [user, summaryData, data] = await Promise.all([
      fetchCurrentUser(),
      fetchConversationSummary(),
      fetchConversations({
        search,
        status: statusFilter,
        priority: priorityFilter,
        assignedTo: assignedToFilter,
        reviewReason: reviewReasonFilter,
        reviewFilter,
      }),
    ]);
    setCurrentUser(user);
    setSummary(summaryData);
    setItems(data);
    setError(null);
  }

  useEffect(() => {
    let active = true;
    setLoading(true);
    refresh()
      .catch((loadError) => {
        if (!active) return;
        setItems([]);
        setError(errorMessageOr(loadError, "Errore caricamento conversazioni Wiki"));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [search, statusFilter, priorityFilter, assignedToFilter, reviewReasonFilter, reviewFilter, setItems, setError, setLoading]);

  return refresh;
}

export function useGroupedConversations(items: WikiConversationSummary[], sortBy: SortOption) {
  const grouped = useMemo(() => {
    const cloned = [...items];
    if (sortBy === "oldest") {
      cloned.sort((a, b) => new Date(a.updated_at).getTime() - new Date(b.updated_at).getTime());
      return cloned;
    }
    if (sortBy === "denied") {
      cloned.sort((a, b) => b.denied_count - a.denied_count || b.review_score - a.review_score);
      return cloned;
    }
    if (sortBy === "fallback") {
      cloned.sort((a, b) => b.fallback_count - a.fallback_count || b.review_score - a.review_score);
      return cloned;
    }
    if (sortBy === "urgent") {
      cloned.sort((a, b) => b.review_score - a.review_score || new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());
      return cloned;
    }
    cloned.sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());
    return cloned;
  }, [items, sortBy]);

  return grouped;
}

export function createWikiConversationsActions(state: WikiConversationsState, refresh: () => Promise<void>) {
  async function runQuickAction(
    conversationId: string,
    payload: Partial<Pick<WikiConversationSummary, "status" | "priority" | "assigned_to">>,
  ) {
    try {
      await patchConversation(conversationId, payload);
      await refresh();
    } catch (updateError) {
      state.setError(errorMessageOr(updateError, "Errore aggiornamento conversazione"));
    }
  }

  async function openConversationDetail(conversationId: string) {
    try {
      const token = getStoredAccessToken();
      if (!token) throw new Error("Sessione non disponibile.");
      const [detail, auditResponse] = await Promise.all([
        fetchConversationDetail(conversationId),
        getWikiToolAuditLogs(token, { conversationId, page: 1, pageSize: 2 }),
      ]);
      const contextLink = await resolveWikiConversationContextLink(token, {
        entityKey: detail.latest_entity_key,
        moduleKey: detail.top_module,
      });
      state.setSelectedConversation(detail);
      state.setSelectedAuditLogs(auditResponse.items);
      state.setSelectedContextLink(contextLink);
      state.setError(null);
    } catch (detailError) {
      state.setError(errorMessageOr(detailError, "Errore caricamento dettaglio conversazione"));
    }
  }

  return {
    runQuickAction,
    openConversationDetail,
  };
}

export type WikiConversationsActions = ReturnType<typeof createWikiConversationsActions>;
