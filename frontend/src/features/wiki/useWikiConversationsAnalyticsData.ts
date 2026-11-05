import { useEffect, useMemo, useState } from "react";

import { getWikiConversationMetricsSeries, getWikiConversationMetricsSummary } from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import type {
  WikiConversationMetricsSeriesPoint,
  WikiConversationMetricsSummary,
} from "@/types/api";

export const DAY_OPTIONS = [14, 30, 60, 90] as const;

export function useWikiConversationsAnalyticsData() {
  const [days, setDays] = useState<(typeof DAY_OPTIONS)[number]>(30);
  const [summary, setSummary] = useState<WikiConversationMetricsSummary | null>(null);
  const [series, setSeries] = useState<WikiConversationMetricsSeriesPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      const token = getStoredAccessToken();
      if (!token) {
        setError("Sessione non disponibile.");
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const [summaryResponse, seriesResponse] = await Promise.all([
          getWikiConversationMetricsSummary(token, { days }),
          getWikiConversationMetricsSeries(token, { days, dimensionType: "global", granularity: "day" }),
        ]);
        setSummary(summaryResponse);
        setSeries(seriesResponse.items);
        setError(null);
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : "Errore caricamento analytics conversazioni");
        setSummary(null);
        setSeries([]);
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, [days]);

  const latest = useMemo(() => series[series.length - 1] ?? null, [series]);

  return {
    days,
    setDays,
    summary,
    series,
    loading,
    error,
    latest,
  };
}
