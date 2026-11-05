"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { useNetworkTrackedSubjects } from "@/components/network/use-network-tracked-subjects";
import { getNetworkStatistics } from "@/lib/api";
import type { NetworkStatisticsSummary } from "@/types/api";

export const WINDOW_OPTIONS = [24, 72, 168];

export type NetworkStatisticsData = ReturnType<typeof useNetworkStatisticsData>;

export function useNetworkStatisticsData(token: string) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [windowHours, setWindowHours] = useState<number>(() => {
    const raw = Number(searchParams.get("window"));
    return WINDOW_OPTIONS.includes(raw) ? raw : 24;
  });
  const [stats, setStats] = useState<NetworkStatisticsSummary | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const { trackedSubjectMap, trackingBusyKey, trackingError, handleTrack } = useNetworkTrackedSubjects(token, windowHours);

  useEffect(() => {
    async function loadStats() {
      setIsLoading(true);
      try {
        const response = await getNetworkStatistics(token, { windowHours });
        setStats(response);
        setLoadError(null);
      } catch (error) {
        setLoadError(error instanceof Error ? error.message : "Errore nel caricamento statistiche rete");
      } finally {
        setIsLoading(false);
      }
    }

    void loadStats();
  }, [token, windowHours]);

  useEffect(() => {
    const params = new URLSearchParams(searchParams.toString());
    if (windowHours !== 24) {
      params.set("window", String(windowHours));
    } else {
      params.delete("window");
    }
    const nextQuery = params.toString();
    router.replace(nextQuery ? `${pathname}?${nextQuery}` : pathname, { scroll: false });
  }, [pathname, router, searchParams, windowHours]);

  const overviewNotice = useMemo(() => {
    if (!stats) {
      return "Nessun dato caricato.";
    }
    return `${stats.total_events} eventi Sophos, ${stats.unique_domains} domini e ${stats.unique_external_peers} peer esterni nella finestra selezionata.`;
  }, [stats]);

  return {
    windowHours,
    setWindowHours,
    stats,
    loadError,
    isLoading,
    trackedSubjectMap,
    trackingBusyKey,
    trackingError,
    handleTrack,
    overviewNotice,
  };
}
