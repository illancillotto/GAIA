"use client";

import { useEffect, useMemo, useState } from "react";

import { ProtectedPage } from "@/components/app/protected-page";
import { getPresenceSummary } from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr } from "@/lib/presentation";
import type { UserPresenceSummary, UserPresenceSummaryItem } from "@/types/api";

import { ActivityBucketChips, ActivityIntroCard } from "./activity-overview-sections";
import {
  ActivityFiltersPanel,
  ActivitySummaryCards,
  ActivityUsersTable,
  routeLabelOrPath,
  type ActivityRouteBucket,
} from "./activity-sections";

const emptySummary: UserPresenceSummary = {
  window_minutes: 15,
  active_users: 0,
  visible_users: 0,
  items: [],
  by_module: [],
};

type ActivityFilters = {
  moduleFilter: string;
  routeFilter: string;
  visibilityFilter: string;
  normalizedQuery: string;
};

function matchesActivityFilters(item: UserPresenceSummaryItem, filters: ActivityFilters): boolean {
  if (filters.moduleFilter !== "all" && item.module_key !== filters.moduleFilter) {
    return false;
  }
  if (filters.routeFilter !== "all" && routeLabelOrPath(item) !== filters.routeFilter) {
    return false;
  }
  if (filters.visibilityFilter === "visible" && !item.visible) {
    return false;
  }
  if (filters.visibilityFilter === "hidden" && item.visible) {
    return false;
  }
  if (!filters.normalizedQuery) {
    return true;
  }
  const haystack = [
    item.username,
    item.full_name,
    item.role,
    item.module_key,
    item.route_label,
    item.path,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return haystack.includes(filters.normalizedQuery);
}

function useActivitySummaryState() {
  const [summary, setSummary] = useState<UserPresenceSummary>(emptySummary);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [moduleFilter, setModuleFilter] = useState("all");
  const [routeFilter, setRouteFilter] = useState("all");
  const [visibilityFilter, setVisibilityFilter] = useState("all");

  async function loadSummary() {
    const token = getStoredAccessToken();
    if (!token) {
      setIsLoading(false);
      return;
    }

    try {
      const payload = await getPresenceSummary(token, { windowMinutes: 15 });
      setSummary(payload);
      setError(null);
    } catch (loadError) {
      setError(errorMessageOr(loadError, "Errore caricamento attività utenti"));
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;

    const guardedLoadSummary = async () => {
      if (cancelled) return;
      await loadSummary();
    };

    void guardedLoadSummary();
    const intervalId = window.setInterval(() => void guardedLoadSummary(), 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, []);

  return {
    summary,
    isLoading,
    setIsLoading,
    error,
    searchTerm,
    setSearchTerm,
    moduleFilter,
    setModuleFilter,
    routeFilter,
    setRouteFilter,
    visibilityFilter,
    setVisibilityFilter,
    loadSummary,
  };
}

type ActivitySummaryState = ReturnType<typeof useActivitySummaryState>;

function useActivityFilterOptions(state: ActivitySummaryState) {
  const moduleOptions = useMemo(
    () => [
      { value: "all", label: "Tutti i moduli" },
      ...state.summary.by_module.map((bucket) => ({
        value: bucket.module_key,
        label: `${bucket.module_key} (${bucket.count})`,
      })),
    ],
    [state.summary.by_module],
  );

  const routeBuckets = useMemo(() => {
    const counts = new Map<string, ActivityRouteBucket>();
    for (const item of state.summary.items) {
      const key = routeLabelOrPath(item);
      const existing = counts.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(key, { label: key, count: 1 });
      }
    }
    return Array.from(counts.values()).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  }, [state.summary.items]);

  const routeOptions = useMemo(
    () => [
      { value: "all", label: "Tutti i percorsi" },
      ...routeBuckets.map((bucket) => ({
        value: bucket.label,
        label: `${bucket.label} (${bucket.count})`,
      })),
    ],
    [routeBuckets],
  );

  const filteredItems = useMemo(() => {
    const filters: ActivityFilters = {
      moduleFilter: state.moduleFilter,
      routeFilter: state.routeFilter,
      visibilityFilter: state.visibilityFilter,
      normalizedQuery: state.searchTerm.trim().toLowerCase(),
    };
    return state.summary.items.filter((item) => matchesActivityFilters(item, filters));
  }, [state.moduleFilter, state.routeFilter, state.searchTerm, state.summary.items, state.visibilityFilter]);

  return {
    moduleOptions,
    routeBuckets,
    routeOptions,
    filteredItems,
  };
}

export default function GaiaUsersActivityPage() {
  const state = useActivitySummaryState();
  const options = useActivityFilterOptions(state);

  return (
    <ProtectedPage
      title="Attività utenti GAIA"
      description="Presenza applicativa recente degli utenti GAIA, con pagina/modulo visitato e finestra ultimi 15 minuti."
      breadcrumb="GAIA / Attività utenti"
      requiredModule="accessi"
      requiredSection="accessi.users"
      requiredRoles={["admin", "super_admin"]}
    >
      <section className="space-y-6">
        <ActivityIntroCard summary={state.summary} />

        <ActivitySummaryCards summary={state.summary} routeBuckets={options.routeBuckets} />

        <article className="rounded-[28px] border border-gray-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h3 className="text-lg font-semibold text-gray-900">Utenti recenti</h3>
              <p className="mt-1 text-sm text-gray-600">Chi sta usando GAIA e quale superficie ha aperto più di recente.</p>
            </div>
            <div className="flex items-center gap-3">
              {state.isLoading ? <p className="text-sm text-gray-500">Aggiornamento…</p> : null}
              <button
                type="button"
                onClick={() => {
                  state.setIsLoading(true);
                  void state.loadSummary();
                }}
                className="inline-flex items-center rounded-full border border-[#1D4E35]/20 px-4 py-2 text-sm font-medium text-[#1D4E35] transition hover:bg-[#EAF3E8]"
              >
                Aggiorna ora
              </button>
            </div>
          </div>

          {state.error ? (
            <div className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{state.error}</div>
          ) : null}

          <ActivityBucketChips
            summary={state.summary}
            routeBuckets={options.routeBuckets}
            routeFilter={state.routeFilter}
            onRouteFilterChange={state.setRouteFilter}
          />

          <ActivityFiltersPanel
            searchTerm={state.searchTerm}
            moduleFilter={state.moduleFilter}
            routeFilter={state.routeFilter}
            visibilityFilter={state.visibilityFilter}
            moduleOptions={options.moduleOptions}
            routeOptions={options.routeOptions}
            onSearchTermChange={state.setSearchTerm}
            onModuleFilterChange={state.setModuleFilter}
            onRouteFilterChange={state.setRouteFilter}
            onVisibilityFilterChange={state.setVisibilityFilter}
          />

          <ActivityUsersTable items={options.filteredItems} totalCount={state.summary.items.length} />
        </article>
      </section>
    </ProtectedPage>
  );
}
