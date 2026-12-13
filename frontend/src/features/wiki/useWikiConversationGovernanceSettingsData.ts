import { useEffect, useState } from "react";

import {
  clearWikiConversationMetricsBackfillJobHistory,
  enqueueWikiConversationMetricsBackfill,
  getLatestWikiConversationMetricsBackfillJob,
  getWikiConversationGovernanceConfig,
  getWikiConversationMetricsBackfillJobChainDetail,
  getWikiConversationMetricsBackfillJobChainSummary,
  listWikiConversationMetricsBackfillJobChains,
  retryWikiConversationMetricsBackfillJob,
  updateWikiConversationGovernanceConfig,
} from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr } from "@/lib/presentation";
import type {
  WikiConversationGovernanceConfig,
  WikiConversationMetricsBackfillJob,
  WikiConversationMetricsBackfillJobChain,
  WikiConversationMetricsBackfillJobChainDetail,
  WikiConversationMetricsBackfillJobChainSummary,
} from "@/types/api";

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function getActiveFilters(input: {
  chainStatusFilter: string;
  chainOwnerFilter: string;
  chainActiveRetryFilter: string;
  chainSortBy: string;
}) {
  return {
    latestStatus: input.chainStatusFilter !== "all" ? input.chainStatusFilter : undefined,
    requestedBy: input.chainOwnerFilter || undefined,
    hasActiveRetry:
      input.chainActiveRetryFilter === "all" ? undefined : input.chainActiveRetryFilter === "active",
    sortBy: input.chainSortBy,
  };
}

export function useWikiConversationGovernanceSettingsState() {
  const [config, setConfig] = useState<WikiConversationGovernanceConfig | null>(null);
  const [fallbackThreshold, setFallbackThreshold] = useState("2");
  const [noMatchThreshold, setNoMatchThreshold] = useState("2");
  const [latencyThreshold, setLatencyThreshold] = useState("1000");
  const [startDate, setStartDate] = useState(todayIso());
  const [endDate, setEndDate] = useState(todayIso());
  const [dataCompleteFrom, setDataCompleteFrom] = useState(todayIso());
  const [loading, setLoading] = useState(true);
  const [savingRules, setSavingRules] = useState(false);
  const [queueingBackfill, setQueueingBackfill] = useState(false);
  const [retryingJobId, setRetryingJobId] = useState<string | null>(null);
  const [clearingHistory, setClearingHistory] = useState(false);
  const [chainStatusFilter, setChainStatusFilter] = useState("all");
  const [chainOwnerFilter, setChainOwnerFilter] = useState("");
  const [chainActiveRetryFilter, setChainActiveRetryFilter] = useState("all");
  const [chainSortBy, setChainSortBy] = useState("failed_first");
  const [backfillJob, setBackfillJob] = useState<WikiConversationMetricsBackfillJob | null>(null);
  const [backfillChains, setBackfillChains] = useState<WikiConversationMetricsBackfillJobChain[]>([]);
  const [chainSummary, setChainSummary] = useState<WikiConversationMetricsBackfillJobChainSummary | null>(null);
  const [selectedChain, setSelectedChain] = useState<WikiConversationMetricsBackfillJobChainDetail | null>(null);
  const [selectedChainId, setSelectedChainId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  return {
    config,
    setConfig,
    fallbackThreshold,
    setFallbackThreshold,
    noMatchThreshold,
    setNoMatchThreshold,
    latencyThreshold,
    setLatencyThreshold,
    startDate,
    setStartDate,
    endDate,
    setEndDate,
    dataCompleteFrom,
    setDataCompleteFrom,
    loading,
    setLoading,
    savingRules,
    setSavingRules,
    queueingBackfill,
    setQueueingBackfill,
    retryingJobId,
    setRetryingJobId,
    clearingHistory,
    setClearingHistory,
    chainStatusFilter,
    setChainStatusFilter,
    chainOwnerFilter,
    setChainOwnerFilter,
    chainActiveRetryFilter,
    setChainActiveRetryFilter,
    chainSortBy,
    setChainSortBy,
    backfillJob,
    setBackfillJob,
    backfillChains,
    setBackfillChains,
    chainSummary,
    setChainSummary,
    selectedChain,
    setSelectedChain,
    selectedChainId,
    setSelectedChainId,
    error,
    setError,
  };
}

export type WikiConversationGovernanceSettingsState = ReturnType<typeof useWikiConversationGovernanceSettingsState>;

export type ChainConsoleLoader = (token: string, selectedRootJobId?: string | null) => Promise<void>;

export function createWikiGovernanceChainConsoleLoader({
  chainStatusFilter,
  chainOwnerFilter,
  chainActiveRetryFilter,
  chainSortBy,
  selectedChainId,
  setChainSummary,
  setBackfillChains,
  setSelectedChain,
  setSelectedChainId,
}: WikiConversationGovernanceSettingsState): ChainConsoleLoader {
  const filters = getActiveFilters({
    chainStatusFilter,
    chainOwnerFilter,
    chainActiveRetryFilter,
    chainSortBy,
  });

  async function loadChainConsole(token: string, selectedRootJobId?: string | null) {
    const [chainSummaryResponse, chainResponse] = await Promise.all([
      getWikiConversationMetricsBackfillJobChainSummary(token, filters),
      listWikiConversationMetricsBackfillJobChains(token, 6, filters),
    ]);
    setChainSummary(chainSummaryResponse);
    setBackfillChains(chainResponse.items);

    const detailRootId = selectedRootJobId ?? selectedChainId;
    if (!detailRootId) {
      setSelectedChain(null);
      return;
    }
    const existing = chainResponse.items.find((item) => item.root_job_id === detailRootId);
    if (!existing) {
      setSelectedChain(null);
      setSelectedChainId(null);
      return;
    }
    const detail = await getWikiConversationMetricsBackfillJobChainDetail(token, detailRootId);
    setSelectedChain(detail);
    setSelectedChainId(detailRootId);
  }

  return loadChainConsole;
}

export function useWikiGovernanceSettingsLoad(
  {
    setConfig,
    setFallbackThreshold,
    setNoMatchThreshold,
    setLatencyThreshold,
    setDataCompleteFrom,
    setLoading,
    chainStatusFilter,
    chainOwnerFilter,
    chainActiveRetryFilter,
    chainSortBy,
    setBackfillJob,
    selectedChainId,
    setError,
  }: WikiConversationGovernanceSettingsState,
  loadChainConsole: ChainConsoleLoader,
) {
  useEffect(() => {
    async function load() {
      const token = getStoredAccessToken();
      if (!token) {
        setError("Sessione non disponibile.");
        setLoading(false);
        return;
      }
      try {
        const [configResponse, latestJobResponse] = await Promise.all([
          getWikiConversationGovernanceConfig(token),
          getLatestWikiConversationMetricsBackfillJob(token),
        ]);
        await loadChainConsole(token, selectedChainId);
        setConfig(configResponse);
        setBackfillJob(latestJobResponse);
        setFallbackThreshold(String(configResponse.fallback_heavy_threshold));
        setNoMatchThreshold(String(configResponse.no_match_repeated_threshold));
        setLatencyThreshold(String(configResponse.high_latency_ms_threshold));
        if (configResponse.data_complete_from) {
          setDataCompleteFrom(configResponse.data_complete_from);
        }
        setError(null);
      } catch (loadError) {
        setError(errorMessageOr(loadError, "Errore caricamento configurazione"));
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, [
    chainActiveRetryFilter,
    chainOwnerFilter,
    chainSortBy,
    chainStatusFilter,
    setConfig,
    setFallbackThreshold,
    setNoMatchThreshold,
    setLatencyThreshold,
    setDataCompleteFrom,
    setLoading,
    setBackfillJob,
    setError,
  ]);
}

export function useWikiGovernanceBackfillPolling(
  {
    setConfig,
    chainStatusFilter,
    chainOwnerFilter,
    chainActiveRetryFilter,
    chainSortBy,
    backfillJob,
    setBackfillJob,
    selectedChainId,
  }: WikiConversationGovernanceSettingsState,
  loadChainConsole: ChainConsoleLoader,
) {
  useEffect(() => {
    if (!backfillJob || !["pending", "running"].includes(backfillJob.status)) {
      return;
    }
    const token = getStoredAccessToken();
    if (!token) {
      return;
    }
    const intervalId = window.setInterval(() => {
      void (async () => {
        try {
          const [latestJobResponse, configResponse] = await Promise.all([
            getLatestWikiConversationMetricsBackfillJob(token),
            getWikiConversationGovernanceConfig(token),
          ]);
          await loadChainConsole(token, selectedChainId);
          setBackfillJob(latestJobResponse);
          setConfig(configResponse);
        } catch {
          // Ignore transient polling errors and keep last rendered state.
        }
      })();
    }, 1500);
    return () => window.clearInterval(intervalId);
  }, [backfillJob, selectedChainId, chainActiveRetryFilter, chainOwnerFilter, chainSortBy, chainStatusFilter, setBackfillJob, setConfig]);
}

export function createWikiGovernanceFormActions(
  state: WikiConversationGovernanceSettingsState,
  loadChainConsole: ChainConsoleLoader,
) {
  async function handleSaveRules() {
    const token = getStoredAccessToken();
    if (!token) {
      state.setError("Sessione non disponibile.");
      return;
    }
    state.setSavingRules(true);
    try {
      const response = await updateWikiConversationGovernanceConfig(token, {
        fallback_heavy_threshold: Number(state.fallbackThreshold),
        no_match_repeated_threshold: Number(state.noMatchThreshold),
        high_latency_ms_threshold: Number(state.latencyThreshold),
      });
      state.setConfig(response);
      state.setError(null);
    } catch (saveError) {
      state.setError(errorMessageOr(saveError, "Errore salvataggio soglie"));
    } finally {
      state.setSavingRules(false);
    }
  }

  async function handleBackfill() {
    const token = getStoredAccessToken();
    if (!token) {
      state.setError("Sessione non disponibile.");
      return;
    }
    state.setQueueingBackfill(true);
    try {
      const response = await enqueueWikiConversationMetricsBackfill(token, {
        start_date: state.startDate,
        end_date: state.endDate,
        data_complete_from: state.dataCompleteFrom,
      });
      state.setBackfillJob(response);
      await loadChainConsole(token, state.selectedChainId);
      state.setError(null);
    } catch (saveError) {
      state.setError(errorMessageOr(saveError, "Errore backfill metriche"));
    } finally {
      state.setQueueingBackfill(false);
    }
  }

  return {
    handleSaveRules,
    handleBackfill,
  };
}

export function createWikiGovernanceChainActions(
  state: WikiConversationGovernanceSettingsState,
  loadChainConsole: ChainConsoleLoader,
) {
  async function handleRetry(jobId: string, rootJobId: string) {
    const token = getStoredAccessToken();
    if (!token) {
      state.setError("Sessione non disponibile.");
      return;
    }
    state.setRetryingJobId(jobId);
    try {
      const response = await retryWikiConversationMetricsBackfillJob(token, jobId);
      state.setBackfillJob(response);
      await loadChainConsole(token, rootJobId);
      state.setError(null);
    } catch (retryError) {
      state.setError(errorMessageOr(retryError, "Errore riaccodamento job"));
    } finally {
      state.setRetryingJobId(null);
    }
  }

  async function handleClearHistory() {
    const token = getStoredAccessToken();
    if (!token) {
      state.setError("Sessione non disponibile.");
      return;
    }
    state.setClearingHistory(true);
    try {
      await clearWikiConversationMetricsBackfillJobHistory(token);
      await loadChainConsole(token, state.selectedChainId);
      state.setError(null);
    } catch (clearError) {
      state.setError(errorMessageOr(clearError, "Errore pulizia storico"));
    } finally {
      state.setClearingHistory(false);
    }
  }

  async function handleSelectChain(rootJobId: string) {
    const token = getStoredAccessToken();
    if (!token) {
      state.setError("Sessione non disponibile.");
      return;
    }
    try {
      const detail = await getWikiConversationMetricsBackfillJobChainDetail(token, rootJobId);
      state.setSelectedChain(detail);
      state.setSelectedChainId(rootJobId);
    } catch (detailError) {
      state.setError(errorMessageOr(detailError, "Errore caricamento chain"));
    }
  }

  function handleResetFilters() {
    state.setChainStatusFilter("all");
    state.setChainOwnerFilter("");
    state.setChainActiveRetryFilter("all");
    state.setChainSortBy("failed_first");
  }

  return {
    handleRetry,
    handleClearHistory,
    handleSelectChain,
    handleResetFilters,
  };
}

export type WikiGovernanceFormActions = ReturnType<typeof createWikiGovernanceFormActions>;

export type WikiGovernanceChainActions = ReturnType<typeof createWikiGovernanceChainActions>;
