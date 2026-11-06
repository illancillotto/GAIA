import { useEffect, useMemo, useState } from "react";

import {
  exportWikiTelemetrySeries,
  getWikiTelemetryRetention,
  getWikiTelemetrySchedule,
  getWikiTelemetrySeries,
  getWikiTelemetrySummary,
  pruneWikiTelemetry,
  refreshWikiTelemetry,
} from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr } from "@/lib/presentation";
import type {
  WikiTelemetryRetention,
  WikiTelemetrySchedule,
  WikiTelemetrySeriesPoint,
  WikiTelemetrySummary,
} from "@/types/api";

export const DAY_OPTIONS = [14, 30, 60, 90] as const;
export const GRANULARITY_OPTIONS = [
  { value: "day", label: "Giornaliera" },
  { value: "week", label: "Settimanale" },
  { value: "month", label: "Mensile" },
] as const;

export function useWikiTelemetryData() {
  const [days, setDays] = useState<(typeof DAY_OPTIONS)[number]>(30);
  const [granularity, setGranularity] = useState<(typeof GRANULARITY_OPTIONS)[number]["value"]>("day");
  const [summary, setSummary] = useState<WikiTelemetrySummary | null>(null);
  const [schedule, setSchedule] = useState<WikiTelemetrySchedule | null>(null);
  const [retention, setRetention] = useState<WikiTelemetryRetention | null>(null);
  const [globalSeries, setGlobalSeries] = useState<WikiTelemetrySeriesPoint[]>([]);
  const [moduleSeries, setModuleSeries] = useState<WikiTelemetrySeriesPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadTelemetry() {
      const token = getStoredAccessToken();
      if (!token) {
        setError("Sessione non disponibile.");
        setSummary(null);
        setGlobalSeries([]);
        setModuleSeries([]);
        setLoading(false);
        return;
      }

      setLoading(true);
      try {
        const [summaryResponse, globalResponse, scheduleResponse, retentionResponse] = await Promise.all([
          getWikiTelemetrySummary(token, { days }),
          getWikiTelemetrySeries(token, { days, dimensionType: "global", granularity }),
          getWikiTelemetrySchedule(token),
          getWikiTelemetryRetention(token),
        ]);
        const topModule = summaryResponse.top_modules[0]?.key ?? null;
        const moduleResponse = topModule && topModule !== "n/d"
          ? await getWikiTelemetrySeries(token, { days, dimensionType: "module", dimensionKey: topModule, granularity })
          : { items: [] };
        setSummary(summaryResponse);
        setSchedule(scheduleResponse);
        setRetention(retentionResponse);
        setGlobalSeries(globalResponse.items);
        setModuleSeries(moduleResponse.items);
        setError(null);
      } catch (loadError) {
        setSummary(null);
        setSchedule(null);
        setRetention(null);
        setGlobalSeries([]);
        setModuleSeries([]);
        setError(errorMessageOr(loadError, "Errore caricamento telemetria Wiki"));
      } finally {
        setLoading(false);
      }
    }

    void loadTelemetry();
  }, [days, granularity]);

  const latest = useMemo(() => globalSeries[globalSeries.length - 1] ?? null, [globalSeries]);

  return {
    days,
    setDays,
    granularity,
    setGranularity,
    summary,
    setSummary,
    schedule,
    retention,
    globalSeries,
    setGlobalSeries,
    moduleSeries,
    loading,
    refreshing,
    setRefreshing,
    error,
    setError,
    latest,
  };
}

export type WikiTelemetryData = ReturnType<typeof useWikiTelemetryData>;

export function createWikiTelemetryActions(telemetry: WikiTelemetryData) {
  // Refresh and prune share the same flow: run the action, then reload summary and global series.
  async function runAndReload(action: (token: string) => Promise<unknown>, fallbackMessage: string) {
    const token = getStoredAccessToken();
    if (!token) {
      telemetry.setError("Sessione non disponibile.");
      return;
    }
    telemetry.setRefreshing(true);
    try {
      await action(token);
      const [summaryResponse, globalResponse] = await Promise.all([
        getWikiTelemetrySummary(token, { days: telemetry.days }),
        getWikiTelemetrySeries(token, { days: telemetry.days, dimensionType: "global", granularity: telemetry.granularity }),
      ]);
      telemetry.setSummary(summaryResponse);
      telemetry.setGlobalSeries(globalResponse.items);
      telemetry.setError(null);
    } catch (actionError) {
      telemetry.setError(errorMessageOr(actionError, fallbackMessage));
    } finally {
      telemetry.setRefreshing(false);
    }
  }

  function handleManualRefresh() {
    return runAndReload((token) => refreshWikiTelemetry(token, { days: telemetry.days }), "Errore refresh telemetria Wiki");
  }

  async function handleExportSeries() {
    const token = getStoredAccessToken();
    if (!token) {
      telemetry.setError("Sessione non disponibile.");
      return;
    }
    try {
      const blob = await exportWikiTelemetrySeries(token, { days: telemetry.days, dimensionType: "global", granularity: telemetry.granularity });
      const href = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = href;
      link.download = `wiki-telemetry-global-${telemetry.granularity}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(href);
    } catch (downloadError) {
      telemetry.setError(errorMessageOr(downloadError, "Errore export telemetria Wiki"));
    }
  }

  function handlePruneTelemetry() {
    return runAndReload((token) => pruneWikiTelemetry(token), "Errore prune telemetria Wiki");
  }

  return {
    handleManualRefresh,
    handleExportSeries,
    handlePruneTelemetry,
  };
}
