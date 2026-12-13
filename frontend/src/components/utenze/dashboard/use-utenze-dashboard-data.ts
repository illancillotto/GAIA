"use client";

import type { ReadonlyURLSearchParams } from "next/navigation";
import { useCallback, useDeferredValue, useEffect, useState } from "react";

import { getUtenzeDocumentSummary, getUtenzeImportJobs, getUtenzeStats, getUtenzeSubjects, searchUtenzeSubjects } from "@/lib/api";
import type { UtenzeDocumentSummary, UtenzeImportJob, UtenzeStats, UtenzeSubjectListItem } from "@/types/api";

const emptyStats: UtenzeStats = {
  total_subjects: 0,
  total_persons: 0,
  total_companies: 0,
  total_unknown: 0,
  total_documents: 0,
  requires_review: 0,
  active_subjects: 0,
  inactive_subjects: 0,
  documents_unclassified: 0,
  deceased_updates_last_24h: 0,
  deceased_updates_current_month: 0,
  deceased_updates_current_year: 0,
  by_letter: {},
};

export type UtenzeDashboardState = ReturnType<typeof useUtenzeDashboardState>;

export function useUtenzeDashboardState(searchParams: ReadonlyURLSearchParams) {
  const [stats, setStats] = useState<UtenzeStats>(emptyStats);
  const [subjects, setSubjects] = useState<UtenzeSubjectListItem[]>([]);
  const [jobs, setJobs] = useState<UtenzeImportJob[]>([]);
  const [searchTerm, setSearchTerm] = useState(() => searchParams.get("search")?.trim() ?? "");
  const [searchResults, setSearchResults] = useState<UtenzeSubjectListItem[]>([]);
  const [searchTotal, setSearchTotal] = useState(0);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedSubject, setSelectedSubject] = useState<UtenzeSubjectListItem | null>(null);
  const [documentSummary, setDocumentSummary] = useState<UtenzeDocumentSummary | null>(null);
  const [isDocumentSummaryOpen, setIsDocumentSummaryOpen] = useState(false);
  const [isLoadingDocumentSummary, setIsLoadingDocumentSummary] = useState(false);
  const [documentSummaryError, setDocumentSummaryError] = useState<string | null>(null);
  const deferredSearchTerm = useDeferredValue(searchTerm);
  const normalizedSearchTerm = deferredSearchTerm.trim();
  const canSearch = normalizedSearchTerm.length >= 3;

  useEffect(() => {
    const nextSearch = searchParams.get("search")?.trim() ?? "";
    setSearchTerm((current) => (current === nextSearch ? current : nextSearch));
  }, [searchParams]);

  return {
    stats,
    setStats,
    subjects,
    setSubjects,
    jobs,
    setJobs,
    searchTerm,
    setSearchTerm,
    searchResults,
    setSearchResults,
    searchTotal,
    setSearchTotal,
    searchError,
    setSearchError,
    isSearching,
    setIsSearching,
    loadError,
    setLoadError,
    isLoading,
    setIsLoading,
    selectedSubject,
    setSelectedSubject,
    documentSummary,
    setDocumentSummary,
    isDocumentSummaryOpen,
    setIsDocumentSummaryOpen,
    isLoadingDocumentSummary,
    setIsLoadingDocumentSummary,
    documentSummaryError,
    setDocumentSummaryError,
    normalizedSearchTerm,
    canSearch,
  };
}

// I setter arrivano da useUtenzeDashboardState: sono setter restituiti da useState, stabili, per questo
// compaiono nelle deps di loadDashboardData ([token] nell originale) e dell effetto ([loadDashboardData]).
export function useUtenzeDashboardLoad(
  token: string,
  {
    setStats,
    setSubjects,
    setJobs,
    setLoadError,
    setIsLoading,
  }: UtenzeDashboardState,
) {
  const loadDashboardData = useCallback(async () => {
    try {
      const [statsResponse, subjectsResponse, jobsResponse] = await Promise.all([
        getUtenzeStats(token),
        getUtenzeSubjects(token, { pageSize: 6 }),
        getUtenzeImportJobs(token),
      ]);
      setStats(statsResponse);
      setSubjects(subjectsResponse.items);
      setJobs(jobsResponse.slice(0, 5));
      setLoadError(null);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Errore nel caricamento modulo");
    }
  }, [token, setStats, setSubjects, setJobs, setLoadError]);

  useEffect(() => {
    let cancelled = false;
    async function run() {
      setIsLoading(true);
      await loadDashboardData();
      if (!cancelled) {
        setIsLoading(false);
      }
    }
    void run();
    return () => {
      cancelled = true;
    };
  }, [loadDashboardData, setIsLoading]);

  return {
    loadDashboardData,
  };
}

// Stessa ragione: i quattro setter sono stabili e si aggiungono alle deps [canSearch, normalizedSearchTerm, token].
export function useUtenzeSubjectSearch(
  token: string,
  {
    canSearch,
    normalizedSearchTerm,
    setSearchResults,
    setSearchTotal,
    setSearchError,
    setIsSearching,
  }: UtenzeDashboardState,
) {
  useEffect(() => {
    async function loadSearchResults() {
      if (!canSearch) {
        setSearchResults([]);
        setSearchTotal(0);
        setSearchError(null);
        setIsSearching(false);
        return;
      }

      setIsSearching(true);
      try {
        const response = await searchUtenzeSubjects(token, normalizedSearchTerm, 12);
        setSearchResults(response.items);
        setSearchTotal(response.total);
        setSearchError(null);
      } catch (error) {
        setSearchError(error instanceof Error ? error.message : "Errore durante la ricerca");
        setSearchResults([]);
        setSearchTotal(0);
      } finally {
        setIsSearching(false);
      }
    }

    void loadSearchResults();
  }, [canSearch, normalizedSearchTerm, token, setSearchResults, setSearchTotal, setSearchError, setIsSearching]);
}

export function createUtenzeDashboardActions(state: UtenzeDashboardState, token: string) {
  async function handleOpenDocumentSummary() {
    state.setIsDocumentSummaryOpen(true);
    if (state.documentSummary || state.isLoadingDocumentSummary) {
      return;
    }

    state.setIsLoadingDocumentSummary(true);
    state.setDocumentSummaryError(null);
    try {
      const response = await getUtenzeDocumentSummary(token);
      state.setDocumentSummary(response);
    } catch (error) {
      state.setDocumentSummaryError(error instanceof Error ? error.message : "Errore caricamento riepilogo documenti");
    } finally {
      state.setIsLoadingDocumentSummary(false);
    }
  }

  return {
    handleOpenDocumentSummary,
  };
}
