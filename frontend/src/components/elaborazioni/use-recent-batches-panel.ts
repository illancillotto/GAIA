import { useEffect, useMemo, useState } from "react";

import { shouldRetainBatchDetail } from "@/components/elaborazioni/batch-statistics";
import { getElaborazioneBatch, getElaborazioneBatches } from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr } from "@/lib/presentation";
import type { ElaborazioneBatch, ElaborazioneBatchDetail } from "@/types/api";

const RECENT_BATCHES_REFRESH_INTERVAL_MS = 30000;

export function useRecentBatchesState(limit: number) {
  const [batches, setBatches] = useState<ElaborazioneBatch[]>([]);
  const [batchDetails, setBatchDetails] = useState<Record<string, ElaborazioneBatchDetail>>({});
  const [error, setError] = useState<string | null>(null);
  const [retryBusyId, setRetryBusyId] = useState<string | null>(null);
  const [startBusyId, setStartBusyId] = useState<string | null>(null);

  const recentBatches = useMemo(() => {
    const isRunning = (status: ElaborazioneBatch["status"]): boolean => status === "pending" || status === "processing";

    return [...batches]
      .sort((left, right) => {
        const runningDelta = Number(isRunning(right.status)) - Number(isRunning(left.status));
        if (runningDelta !== 0) {
          return runningDelta;
        }

        return Date.parse(right.created_at) - Date.parse(left.created_at);
      })
      .slice(0, limit);
  }, [batches, limit]);

  const hasActiveBatches = useMemo(
    () => batches.some((batch) => ["pending", "processing"].includes(batch.status)),
    [batches],
  );

  return {
    recentBatches,
    hasActiveBatches,
    batchDetails,
    setBatches,
    setBatchDetails,
    error,
    setError,
    retryBusyId,
    setRetryBusyId,
    startBusyId,
    setStartBusyId,
  };
}

export type RecentBatchesState = ReturnType<typeof useRecentBatchesState>;

export function useRecentBatchesRefresh({
  hasActiveBatches,
  recentBatches,
  batchDetails,
  setBatches,
  setBatchDetails,
  setError,
}: RecentBatchesState): void {
  useEffect(() => {
    let cancelled = false;

    async function loadBatches(): Promise<void> {
      const token = getStoredAccessToken();
      if (!token) {
        setBatches([]);
        setBatchDetails({});
        return;
      }

      try {
        const result = await getElaborazioneBatches(token);
        if (cancelled) {
          return;
        }
        setBatches(result);
        setBatchDetails((current) => {
          const next: Record<string, ElaborazioneBatchDetail> = {};
          result.forEach((batch) => {
            if (shouldRetainBatchDetail(current[batch.id], batch.status)) {
              next[batch.id] = current[batch.id];
            }
          });
          return next;
        });
        setError(null);
      } catch (loadError) {
        if (!cancelled) {
          setError(errorMessageOr(loadError, "Errore caricamento batch recenti"));
        }
      }
    }

    function handleVisibilityChange(): void {
      if (document.visibilityState === "visible") {
        void loadBatches();
      }
    }

    void loadBatches();
    const intervalId = hasActiveBatches
      ? window.setInterval(handleVisibilityChange, RECENT_BATCHES_REFRESH_INTERVAL_MS)
      : null;
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      cancelled = true;
      if (intervalId !== null) {
        window.clearInterval(intervalId);
      }
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [hasActiveBatches, setBatches, setBatchDetails, setError]);

  useEffect(() => {
    const token = getStoredAccessToken();
    if (!token || recentBatches.length === 0) {
      return;
    }

    recentBatches.forEach((batch) => {
      if (batchDetails[batch.id]) {
        return;
      }
      void getElaborazioneBatch(token, batch.id)
        .then((detail) => {
          setBatchDetails((current) => ({ ...current, [batch.id]: detail }));
        })
        .catch(() => {
          return;
        });
    });
  }, [batchDetails, recentBatches, setBatchDetails]);
}
