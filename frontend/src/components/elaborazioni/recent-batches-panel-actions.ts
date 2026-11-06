import type { useRouter } from "next/navigation";

import type { RecentBatchesState } from "@/components/elaborazioni/use-recent-batches-panel";
import { retryFailedElaborazioneBatch, startElaborazioneBatch } from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr } from "@/lib/presentation";
import type { ElaborazioneBatch } from "@/types/api";

type BatchAction = {
  request: (token: string, batchId: string) => Promise<ElaborazioneBatch>;
  setBusyId: (batchId: string | null) => void;
  errorFallback: string;
  clearErrorOnSuccess: boolean;
};

export function createRecentBatchesActions(
  state: RecentBatchesState,
  router: ReturnType<typeof useRouter>,
  onOpenBatch: ((batchId: string) => void) | undefined,
  contextOpenBatch: ((batchId: string) => void) | null,
) {
  async function runBatchAction(batch: ElaborazioneBatch, action: BatchAction): Promise<void> {
    const token = getStoredAccessToken();
    if (!token) {
      return;
    }

    action.setBusyId(batch.id);
    try {
      const updatedBatch = await action.request(token, batch.id);
      state.setBatches((current) => current.map((item) => (item.id === updatedBatch.id ? updatedBatch : item)));
      if (action.clearErrorOnSuccess) {
        state.setError(null);
      }
    } catch (actionError) {
      state.setError(errorMessageOr(actionError, action.errorFallback));
    } finally {
      action.setBusyId(null);
    }
  }

  function handleRetryBatch(batch: ElaborazioneBatch): Promise<void> {
    return runBatchAction(batch, {
      request: retryFailedElaborazioneBatch,
      setBusyId: state.setRetryBusyId,
      errorFallback: "Errore retry batch",
      clearErrorOnSuccess: false,
    });
  }

  function handleStartBatch(batch: ElaborazioneBatch): Promise<void> {
    return runBatchAction(batch, {
      request: startElaborazioneBatch,
      setBusyId: state.setStartBusyId,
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

  return {
    handleRetryBatch,
    handleStartBatch,
    handleOpenBatch,
  };
}
