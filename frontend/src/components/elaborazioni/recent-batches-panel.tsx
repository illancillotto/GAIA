"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import { EmptyState } from "@/components/ui/empty-state";
import { FolderIcon, SearchIcon } from "@/components/ui/icons";
import { shouldRetainBatchDetail } from "@/components/elaborazioni/batch-statistics";
import { ElaborazionePanelHeader } from "@/components/elaborazioni/module-chrome";
import { RecentBatchRow } from "@/components/elaborazioni/recent-batch-row";
import { useRecentBatchesOpenHandler } from "@/components/elaborazioni/recent-batches-open-context";
import { getElaborazioneBatch, getElaborazioneBatches, retryFailedElaborazioneBatch, startElaborazioneBatch } from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr } from "@/lib/presentation";
import type { ElaborazioneBatch, ElaborazioneBatchDetail } from "@/types/api";

const RECENT_BATCHES_REFRESH_INTERVAL_MS = 30000;

type BatchAction = {
  request: (token: string, batchId: string) => Promise<ElaborazioneBatch>;
  setBusyId: (batchId: string | null) => void;
  errorFallback: string;
  clearErrorOnSuccess: boolean;
};

type RecentBatchesPanelProps = {
  limit?: number;
  onOpenBatch?: (batchId: string) => void;
};

export function RecentBatchesPanel({ limit = 6, onOpenBatch }: RecentBatchesPanelProps) {
  const router = useRouter();
  const contextOpenBatch = useRecentBatchesOpenHandler();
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
      ? window.setInterval(() => {
          if (document.visibilityState === "visible") {
            void loadBatches();
          }
        }, RECENT_BATCHES_REFRESH_INTERVAL_MS)
      : null;
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      cancelled = true;
      if (intervalId !== null) {
        window.clearInterval(intervalId);
      }
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [hasActiveBatches]);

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
  }, [batchDetails, recentBatches]);

  async function runBatchAction(batch: ElaborazioneBatch, action: BatchAction): Promise<void> {
    const token = getStoredAccessToken();
    if (!token) {
      return;
    }

    action.setBusyId(batch.id);
    try {
      const updatedBatch = await action.request(token, batch.id);
      setBatches((current) => current.map((item) => (item.id === updatedBatch.id ? updatedBatch : item)));
      if (action.clearErrorOnSuccess) {
        setError(null);
      }
    } catch (actionError) {
      setError(errorMessageOr(actionError, action.errorFallback));
    } finally {
      action.setBusyId(null);
    }
  }

  function handleRetryBatch(batch: ElaborazioneBatch): Promise<void> {
    return runBatchAction(batch, {
      request: retryFailedElaborazioneBatch,
      setBusyId: setRetryBusyId,
      errorFallback: "Errore retry batch",
      clearErrorOnSuccess: false,
    });
  }

  function handleStartBatch(batch: ElaborazioneBatch): Promise<void> {
    return runBatchAction(batch, {
      request: startElaborazioneBatch,
      setBusyId: setStartBusyId,
      errorFallback: "Errore ripresa batch",
      clearErrorOnSuccess: true,
    });
  }

  function handleOpenBatch(batchId: string): void {
    const openBatch = onOpenBatch ?? contextOpenBatch;
    if (openBatch) {
      openBatch(batchId);
      return;
    }

    router.push(`/elaborazioni/batches/${batchId}`);
  }

  return (
    <article className="overflow-hidden rounded-[28px] border border-[#d9dfd6] bg-white p-0 shadow-panel">
      <ElaborazionePanelHeader
        badge={
          <>
            <FolderIcon className="h-3.5 w-3.5" />
            Batch recenti
          </>
        }
        title="Ultimi lotti creati dall'utente corrente delle visure"
        description="Apri il dettaglio del batch per consultare stato, richieste riga per riga e CAPTCHA manuali."
      />
      {error ? (
        <div className="p-5">
          <EmptyState icon={SearchIcon} title="Errore caricamento batch" description={error} />
        </div>
      ) : recentBatches.length === 0 ? (
        <div className="p-5">
          <EmptyState icon={SearchIcon} title="Nessun batch presente" description="Crea una visura o importa un lotto per vedere qui lo storico recente." />
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Nome</th>
                <th>Stato</th>
                <th>Totale</th>
                <th>Esito</th>
                <th>Operazione</th>
                <th>Creato</th>
                <th>Azioni</th>
              </tr>
            </thead>
            <tbody>
              {recentBatches.map((batch) => (
                <RecentBatchRow
                  key={batch.id}
                  batch={batch}
                  detail={batchDetails[batch.id]}
                  startBusy={startBusyId === batch.id}
                  retryBusy={retryBusyId === batch.id}
                  onOpen={handleOpenBatch}
                  onStart={handleStartBatch}
                  onRetry={handleRetryBatch}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </article>
  );
}
