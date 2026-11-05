import { FormEvent, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import { getStoredAccessToken } from "@/lib/auth";
import { searchOperational } from "@/lib/operational-search-api";
import { errorMessageOr } from "@/lib/presentation";
import type { OperationalSearchModule, OperationalSearchResult } from "@/types/api";

function groupResults(items: OperationalSearchResult[]): Record<OperationalSearchModule, OperationalSearchResult[]> {
  return items.reduce<Record<OperationalSearchModule, OperationalSearchResult[]>>(
    (groups, item) => {
      groups[item.module] = [...groups[item.module], item];
      return groups;
    },
    { utenze: [], ruolo: [], catasto: [] },
  );
}

export function useSearchContentState() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryFromUrl = searchParams.get("q")?.trim() ?? "";
  const [query, setQuery] = useState(queryFromUrl);
  const [items, setItems] = useState<OperationalSearchResult[]>([]);
  const [activeModule, setActiveModule] = useState<OperationalSearchModule | "all">("all");
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const canSearch = queryFromUrl.length >= 2;

  useEffect(() => {
    setQuery(queryFromUrl);
    setActiveModule("all");
  }, [queryFromUrl]);

  useEffect(() => {
    const token = getStoredAccessToken();
    if (!token || !canSearch) {
      setItems([]);
      setError(null);
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    setError(null);
    searchOperational(token, queryFromUrl, { limit: 30 })
      .then((response) => {
        /* v8 ignore next -- defensive guard for stale in-flight searches after cleanup. */
        if (cancelled) return;
        setItems(response.items);
      })
      .catch((searchError) => {
        /* v8 ignore next -- defensive guard for stale in-flight searches after cleanup. */
        if (cancelled) return;
        setItems([]);
        setError(errorMessageOr(searchError, "Ricerca non disponibile"));
      })
      .finally(() => {
        /* v8 ignore next -- defensive guard for stale in-flight searches after cleanup. */
        if (!cancelled) {
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [canSearch, queryFromUrl]);

  const groupedResults = useMemo(() => groupResults(items), [items]);

  return {
    router,
    queryFromUrl,
    query,
    setQuery,
    items,
    activeModule,
    setActiveModule,
    error,
    isLoading,
    canSearch,
    groupedResults,
  };
}

export type SearchContentState = ReturnType<typeof useSearchContentState>;

export function createSearchActions(state: SearchContentState) {
  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const normalized = state.query.trim();
    if (!normalized) {
      state.router.push("/search");
      return;
    }
    state.router.push(`/search?q=${encodeURIComponent(normalized)}`);
  }

  return {
    handleSubmit,
  };
}
