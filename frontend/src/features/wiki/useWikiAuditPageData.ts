import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";

import {
  exportWikiToolAuditLogs,
  resolveWikiConversationContextLink,
  getWikiToolAuditLogDetail,
  getWikiToolAuditLogs,
  getWikiToolAuditRelatedLogs,
  getWikiToolAuditSummary,
} from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import type { WikiConversationContextLink, WikiToolAuditLog, WikiToolAuditSummary } from "@/types/api";
import { buildWikiAuditStats, type WikiAuditStats } from "./audit-utils";
import {
  buildWikiAuditActiveFilters,
  type AuditIntentFilter,
  type AuditModeFilter,
  type AuditSuccessFilter,
} from "./wiki-audit-format";

const PAGE_SIZE = 25;

function useWikiAuditRecordsState() {
  const [items, setItems] = useState<WikiToolAuditLog[]>([]);
  const [summary, setSummary] = useState<WikiToolAuditSummary | null>(null);
  const [selectedLog, setSelectedLog] = useState<WikiToolAuditLog | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<WikiToolAuditLog | null>(null);
  const [relatedLogs, setRelatedLogs] = useState<WikiToolAuditLog[]>([]);
  const [resolvedContextLink, setResolvedContextLink] = useState<WikiConversationContextLink | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [refreshTick, setRefreshTick] = useState(0);

  return {
    items,
    setItems,
    summary,
    setSummary,
    selectedLog,
    setSelectedLog,
    selectedDetail,
    setSelectedDetail,
    relatedLogs,
    setRelatedLogs,
    resolvedContextLink,
    setResolvedContextLink,
    detailLoading,
    setDetailLoading,
    page,
    setPage,
    total,
    setTotal,
    refreshTick,
    setRefreshTick,
  };
}

type WikiAuditRecordsState = ReturnType<typeof useWikiAuditRecordsState>;

function useWikiAuditFiltersState(searchParams: ReturnType<typeof useSearchParams>) {
  const [usernameFilter, setUsernameFilter] = useState("");
  const [toolFilter, setToolFilter] = useState("");
  const [moduleFilter, setModuleFilter] = useState("");
  const [intentFilter, setIntentFilter] = useState<AuditIntentFilter>("all");
  const [modeFilter, setModeFilter] = useState<AuditModeFilter>("all");
  const [successFilter, setSuccessFilter] = useState<AuditSuccessFilter>("all");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const deferredUsernameFilter = useDeferredValue(usernameFilter.trim());
  const deferredToolFilter = useDeferredValue(toolFilter.trim());
  const deferredModuleFilter = useDeferredValue(moduleFilter.trim());
  const conversationIdFilter = searchParams?.get("conversation_id")?.trim() ?? "";

  return {
    usernameFilter,
    setUsernameFilter,
    toolFilter,
    setToolFilter,
    moduleFilter,
    setModuleFilter,
    intentFilter,
    setIntentFilter,
    modeFilter,
    setModeFilter,
    successFilter,
    setSuccessFilter,
    isLoading,
    setIsLoading,
    error,
    setError,
    deferredUsernameFilter,
    deferredToolFilter,
    deferredModuleFilter,
    conversationIdFilter,
  };
}

type WikiAuditFiltersState = ReturnType<typeof useWikiAuditFiltersState>;

type WikiAuditLogsLoaderInput = Pick<
  WikiAuditRecordsState,
  "page" | "refreshTick" | "setItems" | "setSummary" | "setPage" | "setTotal"
> &
  Pick<
    WikiAuditFiltersState,
    | "deferredUsernameFilter"
    | "deferredToolFilter"
    | "deferredModuleFilter"
    | "intentFilter"
    | "modeFilter"
    | "successFilter"
    | "conversationIdFilter"
    | "setIsLoading"
    | "setError"
  >;

function useWikiAuditLogsLoader({
  page,
  refreshTick,
  setItems,
  setSummary,
  setPage,
  setTotal,
  deferredUsernameFilter,
  deferredToolFilter,
  deferredModuleFilter,
  intentFilter,
  modeFilter,
  successFilter,
  conversationIdFilter,
  setIsLoading,
  setError,
}: WikiAuditLogsLoaderInput) {
  useEffect(() => {
    setPage(1);
  }, [deferredUsernameFilter, deferredToolFilter, deferredModuleFilter, intentFilter, modeFilter, successFilter, conversationIdFilter, setPage]);

  useEffect(() => {
    async function loadAudit() {
      const token = getStoredAccessToken();
      if (!token) {
        setError("Sessione non disponibile.");
        setItems([]);
        setTotal(0);
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      try {
        const params = {
          username: deferredUsernameFilter || undefined,
          toolName: deferredToolFilter || undefined,
          moduleKey: deferredModuleFilter || undefined,
          conversationId: conversationIdFilter || undefined,
          intent: intentFilter === "all" ? undefined : intentFilter,
          mode: modeFilter === "all" ? undefined : modeFilter,
          success:
            successFilter === "all"
              ? null
              : successFilter === "success",
        } as const;
        const [response, summaryResponse] = await Promise.all([
          getWikiToolAuditLogs(token, {
            page,
            pageSize: PAGE_SIZE,
            ...params,
          }),
          getWikiToolAuditSummary(token, params),
        ]);
        setItems(response.items);
        setTotal(response.total);
        setSummary(summaryResponse);
        setError(null);
      } catch (loadError) {
        setItems([]);
        setTotal(0);
        setSummary(null);
        setError(loadError instanceof Error ? loadError.message : "Errore caricamento audit Wiki");
      } finally {
        setIsLoading(false);
      }
    }

    void loadAudit();
  }, [page, deferredUsernameFilter, deferredToolFilter, deferredModuleFilter, intentFilter, modeFilter, successFilter, refreshTick, conversationIdFilter, setError, setItems, setTotal, setIsLoading, setSummary]);
}

function useWikiAuditDetailLoader({
  selectedLog,
  setSelectedDetail,
  setRelatedLogs,
  setResolvedContextLink,
  setDetailLoading,
}: Pick<WikiAuditRecordsState, "selectedLog" | "setSelectedDetail" | "setRelatedLogs" | "setResolvedContextLink" | "setDetailLoading">) {
  useEffect(() => {
    async function loadDetail() {
      if (!selectedLog) {
        setSelectedDetail(null);
        setRelatedLogs([]);
        return;
      }
      const token = getStoredAccessToken();
      if (!token) {
        return;
      }
      setDetailLoading(true);
      try {
        const response = await getWikiToolAuditLogDetail(token, selectedLog.id);
        const relatedResponse = await getWikiToolAuditRelatedLogs(token, selectedLog.id, { limit: 8 });
        const contextLink = await resolveWikiConversationContextLink(token, {
          entityKey: response.item.entity_key,
          moduleKey: response.item.module_key,
        });
        setSelectedDetail(response.item);
        setRelatedLogs(relatedResponse.items);
        setResolvedContextLink(contextLink);
      } catch {
        setSelectedDetail(selectedLog);
        setRelatedLogs([]);
        setResolvedContextLink(null);
      } finally {
        setDetailLoading(false);
      }
    }

    void loadDetail();
  }, [selectedLog, setSelectedDetail, setRelatedLogs, setDetailLoading, setResolvedContextLink]);
}

function buildWikiAuditOverview(summary: WikiToolAuditSummary | null, pageStats: WikiAuditStats) {
  const topTools = summary?.top_tools ?? pageStats.topTools;
  const topModules = summary?.top_modules ?? pageStats.topModules;
  const topIntents = summary?.top_intents ?? pageStats.topIntents;
  const topDeniedTools = summary?.top_denied_tools ?? pageStats.topDeniedTools;
  const docsOnlyCount = summary?.docs_only_count ?? pageStats.docsCount;
  const noMatchCount = summary?.no_match_count ?? pageStats.noMatchCount;
  const avgLatencyMs = summary?.avg_latency_ms ?? pageStats.avgLatencyMs;

  return {
    topTools,
    topModules,
    topIntents,
    topDeniedTools,
    docsOnlyCount,
    noMatchCount,
    avgLatencyMs,
  };
}

function createWikiAuditExportAction({
  deferredUsernameFilter,
  deferredToolFilter,
  deferredModuleFilter,
  intentFilter,
  modeFilter,
  successFilter,
  setError,
}: Pick<
  WikiAuditFiltersState,
  | "deferredUsernameFilter"
  | "deferredToolFilter"
  | "deferredModuleFilter"
  | "intentFilter"
  | "modeFilter"
  | "successFilter"
  | "setError"
>) {
  return async function handleExportAudit() {
    const token = getStoredAccessToken();
    if (!token) {
      setError("Sessione non disponibile.");
      return;
    }
    try {
      const blob = await exportWikiToolAuditLogs(token, {
        username: deferredUsernameFilter || undefined,
        toolName: deferredToolFilter || undefined,
        moduleKey: deferredModuleFilter || undefined,
        intent: intentFilter === "all" ? undefined : intentFilter,
        mode: modeFilter === "all" ? undefined : modeFilter,
        success: successFilter === "all" ? null : successFilter === "success",
      });
      const href = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = href;
      link.download = "wiki-audit-tool-calls.csv";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(href);
    } catch (downloadError) {
      setError(downloadError instanceof Error ? downloadError.message : "Errore export audit Wiki");
    }
  };
}

export function useWikiAuditPageData() {
  const searchParams = useSearchParams();
  const records = useWikiAuditRecordsState();
  const filters = useWikiAuditFiltersState(searchParams);

  useWikiAuditLogsLoader({ ...records, ...filters });
  useWikiAuditDetailLoader(records);

  const pageStats = useMemo(() => buildWikiAuditStats(records.items), [records.items]);
  const pageCount = Math.max(1, Math.ceil(records.total / PAGE_SIZE));

  return {
    ...records,
    ...filters,
    pageStats,
    pageCount,
    ...buildWikiAuditOverview(records.summary, pageStats),
    activeFilters: buildWikiAuditActiveFilters(filters),
    handleExportAudit: createWikiAuditExportAction(filters),
  };
}

export type WikiAuditPageData = ReturnType<typeof useWikiAuditPageData>;
