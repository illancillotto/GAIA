import { useEffect, useMemo, useState } from "react";

import { getWikiSupportAnalyticsClusters, getWikiSupportAnalyticsInsights, getWikiSupportAnalyticsSeries, getWikiSupportAnalyticsSummary } from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr } from "@/lib/presentation";
import type {
  WikiSupportCluster,
  WikiSupportInsight,
  WikiSupportAnalyticsSeriesPoint,
  WikiSupportAnalyticsSummary,
} from "@/types/api";

export const DAY_OPTIONS = [14, 30, 60, 90] as const;
export const ANALYTICS_DELIVERY_FILTERS = [
  { value: "all", label: "Tutto il delivery" },
  { value: "missing", label: "Delivery mancante" },
  { value: "discovery", label: "Discovery" },
  { value: "planned", label: "Planned" },
  { value: "in_progress", label: "In progress" },
  { value: "released", label: "Released" },
  { value: "wont_do", label: "Won't do" },
] as const;
export const ANALYTICS_TICKET_FILTERS = [
  { value: "all", label: "Tutti i ticket" },
  { value: "linked", label: "Con ticket" },
  { value: "unlinked", label: "Senza ticket" },
] as const;

export function useWikiSupportAnalyticsData() {
  const [days, setDays] = useState<(typeof DAY_OPTIONS)[number]>(30);
  const [deliveryFilter, setDeliveryFilter] = useState<(typeof ANALYTICS_DELIVERY_FILTERS)[number]["value"]>("all");
  const [ticketFilter, setTicketFilter] = useState<(typeof ANALYTICS_TICKET_FILTERS)[number]["value"]>("all");
  const [summary, setSummary] = useState<WikiSupportAnalyticsSummary | null>(null);
  const [series, setSeries] = useState<WikiSupportAnalyticsSeriesPoint[]>([]);
  const [clusters, setClusters] = useState<WikiSupportCluster[]>([]);
  const [insights, setInsights] = useState<WikiSupportInsight[]>([]);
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
        const analyticsParams = {
          days,
          deliveryStatus: deliveryFilter === "all" ? null : deliveryFilter,
          ticketLinked: ticketFilter === "all" ? null : ticketFilter === "linked",
        };
        const [summaryResponse, seriesResponse, clustersResponse, insightsResponse] = await Promise.all([
          getWikiSupportAnalyticsSummary(token, analyticsParams),
          getWikiSupportAnalyticsSeries(token, analyticsParams),
          getWikiSupportAnalyticsClusters(token, { ...analyticsParams, limit: 8 }),
          getWikiSupportAnalyticsInsights(token, analyticsParams),
        ]);
        setSummary(summaryResponse);
        setSeries(seriesResponse.items);
        setClusters(clustersResponse.items);
        setInsights(insightsResponse.items);
        setError(null);
      } catch (loadError) {
        setSummary(null);
        setSeries([]);
        setClusters([]);
        setInsights([]);
        setError(errorMessageOr(loadError, "Errore caricamento analytics supporto"));
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, [days, deliveryFilter, ticketFilter]);

  const latest = useMemo(() => series[series.length - 1] ?? null, [series]);

  return {
    days,
    setDays,
    deliveryFilter,
    setDeliveryFilter,
    ticketFilter,
    setTicketFilter,
    summary,
    series,
    clusters,
    insights,
    loading,
    error,
    latest,
  };
}
