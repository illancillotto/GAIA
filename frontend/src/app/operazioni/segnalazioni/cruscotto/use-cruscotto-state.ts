import { useEffect, useState } from "react";

import { getReportsDashboard } from "@/features/operazioni/api/client";

type DashboardEvent = {
  event_type: string;
  event_at: string | null;
  note: string | null;
};

export type DashboardItem = {
  id: string;
  external_code: string | null;
  report_number: string;
  title: string;
  description: string | null;
  status: string;
  area_code: string | null;
  reporter_name: string | null;
  latitude: number | null;
  longitude: number | null;
  assigned_responsibles: string | null;
  completion_time_text: string | null;
  completion_time_minutes: number | null;
  created_at: string | null;
  resolved_at: string | null;
  source_system: string | null;
  case_id: string | null;
  case_status: string | null;
  events_count: number;
  events: DashboardEvent[];
};

type DashboardAggregateItem = {
  area?: string;
  name?: string;
  count: number;
};

export type DashboardResponse = {
  items: DashboardItem[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
  aggregates: {
    by_status: Record<string, number>;
    by_area: DashboardAggregateItem[];
    by_reporter: DashboardAggregateItem[];
    avg_completion_minutes: number | null;
    total_with_events: number;
    total_without_events: number;
  };
};

export type SortKey =
  | "code"
  | "status"
  | "title"
  | "area"
  | "reporter"
  | "created_at"
  | "events_count"
  | "completion_time_minutes";

export type CruscottoState = ReturnType<typeof useCruscottoState>;

function buildPageParams(state: {
  selectedStatuses: string[];
  areaCode: string;
  reporterName: string;
  search: string;
  dateFrom: string;
  dateTo: string;
  page: number;
}): Record<string, string> {
  const params: Record<string, string> = {
    page: String(state.page),
    page_size: "25",
  };
  if (state.selectedStatuses.length > 0) {
    params.status_filter = state.selectedStatuses.join(",");
  }
  if (state.areaCode) {
    params.area_code = state.areaCode;
  }
  if (state.reporterName) {
    params.reporter_name = state.reporterName;
  }
  if (state.search) {
    params.search = state.search;
  }
  if (state.dateFrom) {
    params.date_from = state.dateFrom;
  }
  if (state.dateTo) {
    params.date_to = state.dateTo;
  }
  return params;
}

export function useCruscottoState() {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedStatuses, setSelectedStatuses] = useState<string[]>([]);
  const [areaCode, setAreaCode] = useState("");
  const [reporterName, setReporterName] = useState("");
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [viewMode, setViewMode] = useState<"list" | "map">("list");
  const [page, setPage] = useState(1);
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});
  const [sortKey, setSortKey] = useState<SortKey>("created_at");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");
  const [importOpen, setImportOpen] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);

  return {
    data,
    setData,
    loading,
    setLoading,
    error,
    setError,
    selectedStatuses,
    setSelectedStatuses,
    areaCode,
    setAreaCode,
    reporterName,
    setReporterName,
    search,
    setSearch,
    dateFrom,
    setDateFrom,
    dateTo,
    setDateTo,
    viewMode,
    setViewMode,
    page,
    setPage,
    expandedRows,
    setExpandedRows,
    sortKey,
    setSortKey,
    sortDirection,
    setSortDirection,
    importOpen,
    setImportOpen,
    reloadToken,
    setReloadToken,
  };
}

// setData, setError e setLoading arrivano da useCruscottoState (setter di useState, stabili): sono le sole deps
// aggiunte all array dell originale, che restano invariate e nello stesso ordine.
export function useCruscottoDashboardLoad({
  selectedStatuses,
  areaCode,
  reporterName,
  search,
  dateFrom,
  dateTo,
  page,
  reloadToken,
  setData,
  setError,
  setLoading,
}: CruscottoState) {
  useEffect(() => {
    let cancelled = false;

    async function loadDashboard(): Promise<void> {
      setLoading(true);
      try {
        const response = (await getReportsDashboard(
          buildPageParams({
            selectedStatuses,
            areaCode,
            reporterName,
            search,
            dateFrom,
            dateTo,
            page,
          }),
        )) as DashboardResponse;
        if (!cancelled) {
          setData(response);
          setError(null);
        }
      } catch (currentError) {
        if (!cancelled) {
          setError(currentError instanceof Error ? currentError.message : "Errore caricamento cruscotto");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadDashboard();
    return () => {
      cancelled = true;
    };
  }, [selectedStatuses, areaCode, reporterName, search, dateFrom, dateTo, page, reloadToken, setData, setError, setLoading]);
}
