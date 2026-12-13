import { useCallback, useEffect, useState } from "react";

import { getActivities, getOperators } from "@/features/operazioni/api/client";

import type { OperatorOption, ScopeFilter } from "./attivita-presentation";

export function useAttivitaContentState(
  initialScopeFilter: ScopeFilter,
  initialOperatorUserId: string | null,
) {
  const [activities, setActivities] = useState<Record<string, unknown>[]>([]);
  const [operators, setOperators] = useState<OperatorOption[]>([]);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>(initialScopeFilter);
  const [operatorFilter, setOperatorFilter] = useState(initialOperatorUserId ?? "");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  useEffect(() => {
    setScopeFilter(initialScopeFilter);
  }, [initialScopeFilter]);

  useEffect(() => {
    setOperatorFilter(initialOperatorUserId ?? "");
  }, [initialOperatorUserId]);

  useEffect(() => {
    let cancelled = false;
    void getOperators({ page_size: "100" })
      .then((payload) => {
        if (cancelled) return;
        setOperators(Array.isArray(payload.items) ? (payload.items as OperatorOption[]) : []);
      })
      .catch(() => {
        if (!cancelled) {
          setOperators([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return {
    activities,
    setActivities,
    operators,
    total,
    setTotal,
    isLoading,
    setIsLoading,
    loadError,
    setLoadError,
    searchTerm,
    setSearchTerm,
    statusFilter,
    setStatusFilter,
    scopeFilter,
    setScopeFilter,
    operatorFilter,
    setOperatorFilter,
    dateFrom,
    setDateFrom,
    dateTo,
    setDateTo,
  };
}

export type AttivitaContentState = ReturnType<typeof useAttivitaContentState>;

export function useAttivitaActivitiesLoader({
  setActivities,
  setTotal,
  setIsLoading,
  setLoadError,
  searchTerm,
  statusFilter,
  scopeFilter,
  operatorFilter,
  dateFrom,
  dateTo,
}: AttivitaContentState) {
  const loadData = useCallback(async () => {
    try {
      setIsLoading(true);
      const params: Record<string, string> = { page_size: "50" };
      if (searchTerm.trim()) params.search = searchTerm.trim();
      if (statusFilter) params.status = statusFilter;
      if (operatorFilter) params.operator_user_id = operatorFilter;
      if (dateFrom) params.date_from = `${dateFrom}T00:00:00`;
      if (dateTo) params.date_to = `${dateTo}T23:59:59`;
      if (scopeFilter === "mobile_meter") params.mobile_meter_only = "true";
      const data = await getActivities(params);
      setActivities(data.items ?? []);
      setTotal(data.total ?? 0);
      setLoadError(null);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Errore nel caricamento attività");
    } finally {
      setIsLoading(false);
    }
  }, [dateFrom, dateTo, operatorFilter, scopeFilter, searchTerm, statusFilter, setActivities, setIsLoading, setLoadError, setTotal]);

  useEffect(() => {
    void loadData();
  }, [loadData]);
}
