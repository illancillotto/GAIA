"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { getUtenzeVisureRoutingAnomalies, resolveUtenzeVisureRoutingAnomaly } from "@/lib/api";
import { errorMessageOr } from "@/lib/presentation";
import type { UtenzeVisuraRoutingAnomaly, UtenzeVisuraRoutingAnomalyListResponse } from "@/types/api";

export const PAGE_SIZE = 25;

export type VisureRoutingAnomaliesState = ReturnType<typeof useVisureRoutingAnomalies>;

export function useVisureRoutingAnomalies(token: string, isAdmin: boolean) {
  const [items, setItems] = useState<UtenzeVisuraRoutingAnomaly[]>([]);
  const [summary, setSummary] = useState<UtenzeVisuraRoutingAnomalyListResponse | null>(null);
  const [resolvedFilter, setResolvedFilter] = useState<"open" | "resolved" | "all">("open");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [resolvingId, setResolvingId] = useState<string | null>(null);

  const resolvedParam = useMemo(() => {
    if (resolvedFilter === "all") return undefined;
    return resolvedFilter === "resolved";
  }, [resolvedFilter]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await getUtenzeVisureRoutingAnomalies(token, {
        resolved: resolvedParam,
        search: query || undefined,
        page,
        pageSize: PAGE_SIZE,
      });
      setItems(response.items);
      setSummary(response);
    } catch (loadError) {
      setError(errorMessageOr(loadError, "Errore caricamento anomalie visure"));
    } finally {
      setLoading(false);
    }
  }, [page, query, resolvedParam, token]);

  useEffect(() => {
    if (!isAdmin) return;
    void load();
  }, [isAdmin, load]);

  return {
    items,
    summary,
    resolvedFilter,
    setResolvedFilter,
    search,
    setSearch,
    setQuery,
    page,
    setPage,
    loading,
    error,
    setError,
    resolvingId,
    setResolvingId,
    load,
  };
}

export function createVisureRoutingAnomalyActions(token: string, state: VisureRoutingAnomaliesState) {
  async function handleResolve(anomalyId: string) {
    state.setResolvingId(anomalyId);
    state.setError(null);
    try {
      await resolveUtenzeVisureRoutingAnomaly(token, anomalyId);
      await state.load();
    } catch (resolveError) {
      state.setError(errorMessageOr(resolveError, "Errore risoluzione anomalia"));
    } finally {
      state.setResolvingId(null);
    }
  }

  return {
    handleResolve,
  };
}
