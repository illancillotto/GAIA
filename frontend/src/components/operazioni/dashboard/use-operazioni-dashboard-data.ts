"use client";

import { useCallback, useDeferredValue, useEffect, useState, type Dispatch, type SetStateAction } from "react";

import {
  getActivities,
  getCases,
  getReports,
  getVehicleAutodocSyncStatus,
  getVehicles,
  queueVehicleAutodocSync,
  type VehicleAutodocSyncJob,
} from "@/features/operazioni/api/client";

export type QuickSearchState = {
  items: Record<string, unknown>[];
  total: number;
  isSearching: boolean;
  error: string | null;
};

export const EMPTY_QUICK_SEARCH_STATE: QuickSearchState = {
  items: [],
  total: 0,
  isSearching: false,
  error: null,
};

export function normalizeSearchTerm(value: string): string {
  return value.trim();
}

export type DashboardRecordsState = ReturnType<typeof useDashboardRecordsState>;
export type QuickSearchStateHook = ReturnType<typeof useQuickSearchState>;
export type AutodocSyncState = ReturnType<typeof useAutodocSyncState>;
export type DeferredSearchTerms = ReturnType<typeof useDeferredSearchTerms>;

function listTotal(payload: { items?: unknown[]; total?: number }): number {
  if (typeof payload.total === "number") {
    return payload.total;
  }
  return payload.items?.length ?? 0;
}

// Corpo condiviso dai quattro effetti di ricerca rapida (prima copiato quattro volte salvo setter, chiamata API
// e messaggio). Il ramo `length === 0` dell originale era ridondante: faceva le stesse due istruzioni del ramo
// `length < 3`, che lo include.
function runQuickSearch(
  term: string,
  setSearch: Dispatch<SetStateAction<QuickSearchState>>,
  fetchMatches: () => Promise<{ items?: Record<string, unknown>[]; total?: number }>,
  errorFallback: string,
): (() => void) | undefined {
  if (term.length < 3) {
    setSearch(EMPTY_QUICK_SEARCH_STATE);
    return;
  }
  let cancelled = false;
  setSearch((current) => ({ ...current, isSearching: true, error: null }));
  void fetchMatches()
    .then((payload) => {
      if (cancelled) {
        return;
      }
      setSearch({
        items: payload.items ?? [],
        total: listTotal(payload),
        isSearching: false,
        error: null,
      });
    })
    .catch((error) => {
      if (cancelled) {
        return;
      }
      setSearch({
        items: [],
        total: 0,
        isSearching: false,
        error: error instanceof Error ? error.message : errorFallback,
      });
    });
  return () => {
    cancelled = true;
  };
}

export function useDashboardRecordsState() {
  const [vehicles, setVehicles] = useState<Record<string, unknown>[]>([]);
  const [activities, setActivities] = useState<Record<string, unknown>[]>([]);
  const [reports, setReports] = useState<Record<string, unknown>[]>([]);
  const [cases, setCases] = useState<Record<string, unknown>[]>([]);
  const [totals, setTotals] = useState({ vehicles: 0, activities: 0, reports: 0, cases: 0 });
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  return {
    vehicles,
    setVehicles,
    activities,
    setActivities,
    reports,
    setReports,
    cases,
    setCases,
    totals,
    setTotals,
    isLoading,
    setIsLoading,
    loadError,
    setLoadError,
  };
}

export function useQuickSearchState() {
  const [searchTerms, setSearchTerms] = useState({
    vehicles: "",
    activities: "",
    reports: "",
    cases: "",
  });
  const [vehicleSearch, setVehicleSearch] = useState<QuickSearchState>(EMPTY_QUICK_SEARCH_STATE);
  const [activitySearch, setActivitySearch] = useState<QuickSearchState>(EMPTY_QUICK_SEARCH_STATE);
  const [reportSearch, setReportSearch] = useState<QuickSearchState>(EMPTY_QUICK_SEARCH_STATE);
  const [caseSearch, setCaseSearch] = useState<QuickSearchState>(EMPTY_QUICK_SEARCH_STATE);

  return {
    searchTerms,
    setSearchTerms,
    vehicleSearch,
    setVehicleSearch,
    activitySearch,
    setActivitySearch,
    reportSearch,
    setReportSearch,
    caseSearch,
    setCaseSearch,
  };
}

export function useAutodocSyncState() {
  const [autodocSyncJob, setAutodocSyncJob] = useState<VehicleAutodocSyncJob | null>(null);
  const [autodocSyncLoading, setAutodocSyncLoading] = useState(false);
  const [autodocSyncError, setAutodocSyncError] = useState<string | null>(null);

  return {
    autodocSyncJob,
    setAutodocSyncJob,
    autodocSyncLoading,
    setAutodocSyncLoading,
    autodocSyncError,
    setAutodocSyncError,
  };
}

export function useDeferredSearchTerms(searchTerms: QuickSearchStateHook["searchTerms"]) {
  const deferredVehicleSearch = useDeferredValue(normalizeSearchTerm(searchTerms.vehicles));
  const deferredActivitySearch = useDeferredValue(normalizeSearchTerm(searchTerms.activities));
  const deferredReportSearch = useDeferredValue(normalizeSearchTerm(searchTerms.reports));
  const deferredCaseSearch = useDeferredValue(normalizeSearchTerm(searchTerms.cases));

  return {
    deferredVehicleSearch,
    deferredActivitySearch,
    deferredReportSearch,
    deferredCaseSearch,
  };
}

// I setter arrivano da useDashboardRecordsState: sono setter restituiti da useState, stabili, per questo
// compaiono nelle deps di loadData al posto dell array vuoto dell originale.
export function useDashboardRecordsLoad({
  setVehicles,
  setActivities,
  setReports,
  setCases,
  setTotals,
  setIsLoading,
  setLoadError,
}: DashboardRecordsState) {
  const loadData = useCallback(async () => {
    try {
      const [vData, aData, rData, cData] = await Promise.all([
        getVehicles({ page_size: "5" }),
        getActivities({ page_size: "5" }),
        getReports({ page_size: "5" }),
        getCases({ page_size: "5" }),
      ]);
      setVehicles(vData.items ?? []);
      setActivities(aData.items ?? []);
      setReports(rData.items ?? []);
      setCases(cData.items ?? []);
      setTotals({
        vehicles: listTotal(vData),
        activities: listTotal(aData),
        reports: listTotal(rData),
        cases: listTotal(cData),
      });
      setLoadError(null);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Errore nel caricamento dati");
    } finally {
      setIsLoading(false);
    }
  }, [setVehicles, setActivities, setReports, setCases, setTotals, setIsLoading, setLoadError]);

  useEffect(() => {
    void loadData();
  }, [loadData]);
}

// I setter arrivano da useAutodocSyncState (setter di useState, stabili): sono le sole deps aggiunte
// all array vuoto di loadAutodocSyncStatus.
export function useAutodocSync({ setAutodocSyncJob, setAutodocSyncLoading, setAutodocSyncError }: AutodocSyncState) {
  const loadAutodocSyncStatus = useCallback(async () => {
    try {
      const payload = await getVehicleAutodocSyncStatus();
      setAutodocSyncJob(payload);
      setAutodocSyncError(null);
    } catch (error) {
      setAutodocSyncError(error instanceof Error ? error.message : "Errore stato sync AUTODOC");
    }
  }, [setAutodocSyncJob, setAutodocSyncError]);

  useEffect(() => {
    void loadAutodocSyncStatus();
  }, [loadAutodocSyncStatus]);

  async function handleAutodocSync(): Promise<void> {
    setAutodocSyncLoading(true);
    try {
      const payload = await queueVehicleAutodocSync({ only_with_autodoc_url: true, force_refresh: true });
      setAutodocSyncJob(payload.job);
      setAutodocSyncError(null);
    } catch (error) {
      setAutodocSyncError(error instanceof Error ? error.message : "Errore accodamento sync AUTODOC");
    } finally {
      setAutodocSyncLoading(false);
    }
  }

  return {
    handleAutodocSync,
  };
}

// Ogni setter arriva da useQuickSearchState (setter di useState, stabile): e l unica dep aggiunta a ciascun effetto
// accanto al termine differito dell originale.
export function useQuickSearchEffects(
  { setVehicleSearch, setActivitySearch, setReportSearch, setCaseSearch }: QuickSearchStateHook,
  { deferredVehicleSearch, deferredActivitySearch, deferredReportSearch, deferredCaseSearch }: DeferredSearchTerms,
) {
  useEffect(() => {
    return runQuickSearch(deferredVehicleSearch, setVehicleSearch, () => getVehicles({ search: deferredVehicleSearch, page_size: "5" }), "Errore ricerca mezzi");
  }, [deferredVehicleSearch, setVehicleSearch]);

  useEffect(() => {
    return runQuickSearch(deferredActivitySearch, setActivitySearch, () => getActivities({ search: deferredActivitySearch, page_size: "5" }), "Errore ricerca attività");
  }, [deferredActivitySearch, setActivitySearch]);

  useEffect(() => {
    return runQuickSearch(deferredReportSearch, setReportSearch, () => getReports({ search: deferredReportSearch, page_size: "5" }), "Errore ricerca segnalazioni");
  }, [deferredReportSearch, setReportSearch]);

  useEffect(() => {
    return runQuickSearch(deferredCaseSearch, setCaseSearch, () => getCases({ search: deferredCaseSearch, page_size: "5" }), "Errore ricerca pratiche");
  }, [deferredCaseSearch, setCaseSearch]);
}
