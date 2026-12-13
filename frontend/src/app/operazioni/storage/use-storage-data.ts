import { useCallback, useEffect, useState } from "react";

import { getStorageAlerts, getStorageLatestMetric, recalculateStorage } from "@/features/operazioni/api/client";
import { errorMessageOr } from "@/lib/presentation";

type StorageMetric = {
  measured_at: string;
  total_bytes_used: number;
  quota_bytes: number;
  percentage_used: number;
};

type StorageAlert = {
  id: string;
  level: string;
  threshold: number;
  triggered_at: string;
};

export function useStorageData() {
  const [metric, setMetric] = useState<StorageMetric | null>(null);
  const [alerts, setAlerts] = useState<StorageAlert[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [metricData, alertsData] = await Promise.all([getStorageLatestMetric(), getStorageAlerts()]);
      setMetric(metricData as StorageMetric);
      setAlerts(Array.isArray(alertsData) ? (alertsData as StorageAlert[]) : []);
      setLoadError(null);
    } catch (error) {
      setLoadError(errorMessageOr(error, "Errore nel caricamento storage"));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleRecalculate() {
    try {
      setIsRefreshing(true);
      await recalculateStorage();
      await loadData();
    } catch (error) {
      setLoadError(errorMessageOr(error, "Errore nel ricalcolo storage"));
    } finally {
      setIsRefreshing(false);
    }
  }

  return {
    metric,
    alerts,
    isLoading,
    isRefreshing,
    loadError,
    handleRecalculate,
  };
}
