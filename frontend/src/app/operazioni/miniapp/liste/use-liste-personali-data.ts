import { useCallback, useEffect, useMemo, useState } from "react";

import { getActivities, getCases, getReports } from "@/features/operazioni/api/client";
import { errorMessageOr } from "@/lib/presentation";

import type { ActivityItem, CaseItem, ReportItem } from "./personal-list-links";

function itemsOf<T>(payload: unknown): T[] {
  const items = (payload as { items?: T[] }).items;
  return Array.isArray(items) ? items : [];
}

function filterBySearch<T>(items: T[], normalizedSearch: string, fields: (keyof T)[]): T[] {
  if (!normalizedSearch) {
    return items;
  }
  return items.filter((item) =>
    fields
      .map((field) => item[field])
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(normalizedSearch)),
  );
}

export function useListePersonaliData(currentUserId: number) {
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [cases, setCases] = useState<CaseItem[]>([]);
  const [isOnline, setIsOnline] = useState(true);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [focus, setFocus] = useState("");

  useEffect(() => {
    const syncStatus = () => setIsOnline(window.navigator.onLine);
    syncStatus();
    window.addEventListener("online", syncStatus);
    window.addEventListener("offline", syncStatus);
    return () => {
      window.removeEventListener("online", syncStatus);
      window.removeEventListener("offline", syncStatus);
    };
  }, []);

  const loadData = useCallback(async () => {
    try {
      setError(null);
      const [activitiesData, reportsData, casesData] = await Promise.all([
        getActivities({ page_size: "6", operator_user_id: String(currentUserId), status: "in_progress" }),
        getReports({ page_size: "6", reporter_user_id: String(currentUserId) }),
        getCases({ page_size: "6", assigned_to_user_id: String(currentUserId) }),
      ]);
      setActivities(itemsOf<ActivityItem>(activitiesData));
      setReports(itemsOf<ReportItem>(reportsData));
      setCases(itemsOf<CaseItem>(casesData));
    } catch (loadError) {
      setError(errorMessageOr(loadError, "Errore caricamento liste personali"));
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [currentUserId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  return {
    activities,
    reports,
    cases,
    isOnline,
    isLoading,
    isRefreshing,
    setIsRefreshing,
    error,
    search,
    setSearch,
    focus,
    setFocus,
    loadData,
  };
}

export function usePersonalListFilters(activities: ActivityItem[], reports: ReportItem[], cases: CaseItem[], search: string) {
  const normalizedSearch = search.trim().toLowerCase();
  const isFiltered = normalizedSearch !== "";

  const filteredActivities = useMemo(() => filterBySearch(activities, normalizedSearch, ["id", "status", "started_at"]), [activities, normalizedSearch]);
  const filteredReports = useMemo(() => filterBySearch(reports, normalizedSearch, ["id", "title", "report_number", "status"]), [reports, normalizedSearch]);
  const filteredCases = useMemo(() => filterBySearch(cases, normalizedSearch, ["id", "title", "case_number", "status"]), [cases, normalizedSearch]);

  return {
    isFiltered,
    filteredActivities,
    filteredReports,
    filteredCases,
  };
}
