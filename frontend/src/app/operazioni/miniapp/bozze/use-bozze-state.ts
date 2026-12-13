import { useCallback, useEffect, useRef, useState } from "react";

import { createReport, startActivity, stopActivity } from "@/features/operazioni/api/client";
import {
  deleteDraft,
  DraftRecord,
  getAllDrafts,
  getPendingCount,
  markDraftPending,
  updateDraftSyncStatus,
} from "@/features/operazioni/utils/offline-drafts";
import { errorMessageOr } from "@/lib/presentation";

function isRetryableDraft(draft: DraftRecord) {
  return draft.syncStatus === "pending" || draft.syncStatus === "error";
}

export function useBozzeState() {
  const [drafts, setDrafts] = useState<DraftRecord[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isOnline, setIsOnline] = useState(true);
  const [syncingIds, setSyncingIds] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const wasOnlineRef = useRef(true);
  const autoSyncInFlightRef = useRef(false);

  const purgeSyncedDrafts = useCallback(async (items: DraftRecord[]) => {
    const syncedDrafts = items.filter((draft) => draft.syncStatus === "synced");
    for (const draft of syncedDrafts) {
      // eslint-disable-next-line no-await-in-loop
      await deleteDraft(draft.id);
    }
  }, []);

  useEffect(() => {
    const syncStatus = () => setIsOnline(window.navigator.onLine);
    syncStatus();
    window.addEventListener("online", syncStatus);
    window.addEventListener("offline", syncStatus);
    return () => {
      window.removeEventListener("online", syncStatus);
      window.removeEventListener("offline", syncStatus);
    };
  }, []);

  const loadData = useCallback(async () => {
    try {
      const allDrafts = await getAllDrafts();
      await purgeSyncedDrafts(allDrafts);
      const [visibleDrafts, count] = await Promise.all([getAllDrafts(), getPendingCount()]);
      setDrafts(visibleDrafts);
      setPendingCount(count);
    } catch {
      setDrafts([]);
      setPendingCount(0);
    } finally {
      setIsLoading(false);
    }
  }, [purgeSyncedDrafts]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  return {
    drafts,
    pendingCount,
    isLoading,
    isOnline,
    syncingIds,
    setSyncingIds,
    feedback,
    setFeedback,
    error,
    setError,
    wasOnlineRef,
    autoSyncInFlightRef,
    loadData,
  };
}

export type BozzeState = ReturnType<typeof useBozzeState>;

export function useSyncDraft(state: BozzeState) {
  const {
    setSyncingIds,
    setError,
    setFeedback,
    loadData,
  } = state;

  const syncDraft = useCallback(async (draft: DraftRecord, options?: { silentSuccess?: boolean }) => {
    setSyncingIds((current) => [...current, draft.id]);
    setError(null);
    setFeedback(null);

    try {
      await markDraftPending(draft.id);

      if (draft.type === "report") {
        await createReport(draft.data);
      } else if (draft.data.action === "stop" && typeof draft.data.activity_id === "string") {
        const payload = { ...draft.data };
        const activityId = String(payload.activity_id);
        delete payload.activity_id;
        delete payload.action;
        await stopActivity(activityId, payload);
      } else {
        await startActivity(draft.data);
      }

      await deleteDraft(draft.id);
      if (!options?.silentSuccess) {
        setFeedback(`Bozza ${draft.id} sincronizzata correttamente.`);
      }
      await loadData();
      return true;
    } catch (syncError) {
      const message = errorMessageOr(syncError, "Errore sincronizzazione bozza");
      await updateDraftSyncStatus(draft.id, "error", message);
      setError(message);
      await loadData();
      return false;
    } finally {
      setSyncingIds((current) => current.filter((id) => id !== draft.id));
    }
  }, [loadData, setSyncingIds, setError, setFeedback]);

  return syncDraft;
}

export function useSyncPendingDrafts(state: BozzeState, syncDraft: ReturnType<typeof useSyncDraft>) {
  const {
    drafts,
    isOnline,
    setFeedback,
    setError,
    wasOnlineRef,
    autoSyncInFlightRef,
  } = state;

  const syncPendingDrafts = useCallback(async (mode: "manual" | "auto" = "manual") => {
    const queue = drafts.filter(isRetryableDraft);
    if (queue.length === 0) {
      setFeedback("Non ci sono bozze in attesa da sincronizzare.");
      return;
    }

    if (mode === "auto") {
      autoSyncInFlightRef.current = true;
      setFeedback(`Connessione ripristinata: sincronizzazione automatica di ${queue.length} bozze in corso.`);
    } else {
      setFeedback(null);
    }

    let successCount = 0;
    for (const draft of queue) {
      // sequential to avoid overlapping mutations against the same browser-local queue
      // and to keep backend side effects deterministic.
      // eslint-disable-next-line no-await-in-loop
      const success = await syncDraft(draft, { silentSuccess: true });
      if (success) {
        successCount += 1;
      }
    }
    const failureCount = queue.length - successCount;
    if (failureCount > 0) {
      setError(`${failureCount} bozze non sincronizzate. Verifica i dettagli nella coda.`);
    } else {
      setError(null);
    }
    setFeedback(
      mode === "auto"
        ? `Riconnessione completata: ${successCount} bozze sincronizzate${failureCount > 0 ? `, ${failureCount} da ritentare` : ""}.`
        : `${successCount} bozze sincronizzate${failureCount > 0 ? `, ${failureCount} con errore` : ""}.`,
    );
    autoSyncInFlightRef.current = false;
  }, [drafts, syncDraft, setFeedback, setError, autoSyncInFlightRef]);

  useEffect(() => {
    const wasOnline = wasOnlineRef.current;
    wasOnlineRef.current = isOnline;
    if (!isOnline || wasOnline || autoSyncInFlightRef.current) {
      return;
    }
    if (!drafts.some(isRetryableDraft)) {
      return;
    }
    void syncPendingDrafts("auto");
  }, [drafts, isOnline, syncPendingDrafts, wasOnlineRef, autoSyncInFlightRef]);

  return syncPendingDrafts;
}
