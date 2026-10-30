"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";

import { ProtectedPage } from "@/components/app/protected-page";
import { getPresenceSummary } from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr } from "@/lib/presentation";
import type { UserPresenceSummary, UserPresenceSummaryItem } from "@/types/api";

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

export default function GaiaUsersActivityPage() {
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

  const moduleOptions = useMemo(
    () => [
      { value: "all", label: "Tutti i moduli" },
      ...summary.by_module.map((bucket) => ({
        value: bucket.module_key,
        label: `${bucket.module_key} (${bucket.count})`,
      })),
    ],
    [summary.by_module],
  );

  const routeBuckets = useMemo(() => {
    const counts = new Map<string, ActivityRouteBucket>();
    for (const item of summary.items) {
      const key = routeLabelOrPath(item);
      const existing = counts.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(key, { label: key, count: 1 });
      }
    }
    return Array.from(counts.values()).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  }, [summary.items]);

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
      moduleFilter,
      routeFilter,
      visibilityFilter,
      normalizedQuery: searchTerm.trim().toLowerCase(),
    };
    return summary.items.filter((item) => matchesActivityFilters(item, filters));
  }, [moduleFilter, routeFilter, searchTerm, summary.items, visibilityFilter]);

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
        <article className="rounded-[28px] border border-gray-200 bg-white p-6 shadow-sm">
          <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#1D4E35]">MVP presenza</p>
              <h3 className="mt-2 text-2xl font-semibold text-gray-900">Attivi negli ultimi {summary.window_minutes} minuti</h3>
              <p className="mt-2 max-w-3xl text-sm text-gray-600">
                Questa vista usa heartbeat client-side autenticato. Misura attività recente e pagina aperta, non una sessione live websocket.
              </p>
            </div>
            <Link
              href="/gaia/users"
              className="inline-flex items-center rounded-full border border-[#1D4E35]/20 px-4 py-2 text-sm font-medium text-[#1D4E35] transition hover:bg-[#EAF3E8]"
            >
              Torna a utenti GAIA
            </Link>
          </div>
        </article>

        <ActivitySummaryCards summary={summary} routeBuckets={routeBuckets} />

        <article className="rounded-[28px] border border-gray-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h3 className="text-lg font-semibold text-gray-900">Utenti recenti</h3>
              <p className="mt-1 text-sm text-gray-600">Chi sta usando GAIA e quale superficie ha aperto più di recente.</p>
            </div>
            <div className="flex items-center gap-3">
              {isLoading ? <p className="text-sm text-gray-500">Aggiornamento…</p> : null}
              <button
                type="button"
                onClick={() => {
                  setIsLoading(true);
                  void loadSummary();
                }}
                className="inline-flex items-center rounded-full border border-[#1D4E35]/20 px-4 py-2 text-sm font-medium text-[#1D4E35] transition hover:bg-[#EAF3E8]"
              >
                Aggiorna ora
              </button>
            </div>
          </div>

          {error ? (
            <div className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
          ) : null}

          {summary.by_module.length > 0 ? (
            <div className="mt-4 flex flex-wrap gap-2">
              {summary.by_module.map((bucket) => (
                <span key={bucket.module_key} className="rounded-full bg-[#EAF3E8] px-3 py-1 text-xs font-medium text-[#1D4E35]">
                  {bucket.module_key}: {bucket.count}
                </span>
              ))}
            </div>
          ) : null}

          {routeBuckets.length > 0 ? (
            <div className="mt-3 flex flex-wrap gap-2">
              {routeBuckets.slice(0, 6).map((bucket) => (
                <button
                  key={bucket.label}
                  type="button"
                  onClick={() => setRouteFilter(bucket.label)}
                  className="rounded-full border border-[#dfe7dc] bg-white px-3 py-1 text-xs font-medium text-[#1D4E35] transition hover:bg-[#EAF3E8]"
                >
                  {bucket.label} · {bucket.count}
                </button>
              ))}
              {routeFilter !== "all" ? (
                <button
                  type="button"
                  onClick={() => setRouteFilter("all")}
                  className="rounded-full border border-gray-200 bg-white px-3 py-1 text-xs font-medium text-gray-600 transition hover:bg-gray-50"
                >
                  Reset percorso
                </button>
              ) : null}
            </div>
          ) : null}

          <ActivityFiltersPanel
            searchTerm={searchTerm}
            moduleFilter={moduleFilter}
            routeFilter={routeFilter}
            visibilityFilter={visibilityFilter}
            moduleOptions={moduleOptions}
            routeOptions={routeOptions}
            onSearchTermChange={setSearchTerm}
            onModuleFilterChange={setModuleFilter}
            onRouteFilterChange={setRouteFilter}
            onVisibilityFilterChange={setVisibilityFilter}
          />

          <ActivityUsersTable items={filteredItems} totalCount={summary.items.length} />
        </article>
      </section>
    </ProtectedPage>
  );
}
