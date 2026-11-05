import { useEffect, useState } from "react";

import { cancelSyncJob, createSyncJob, getSyncCapabilities, getSyncJobs, getSyncRuns, retrySyncJob } from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import type { SyncCapabilities, SyncJob, SyncRun } from "@/types/api";

export function useSyncPageState() {
  const [capabilities, setCapabilities] = useState<SyncCapabilities | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [syncJobs, setSyncJobs] = useState<SyncJob[]>([]);
  const [syncRuns, setSyncRuns] = useState<SyncRun[]>([]);
  const [activeProfile, setActiveProfile] = useState<"quick" | "full" | null>(null);

  useEffect(() => {
    void loadSyncContext();
  }, []);

  useEffect(() => {
    if (!syncJobs.some((job) => job.status === "pending" || job.status === "running")) {
      return;
    }
    const handle = window.setInterval(() => {
      void loadSyncContext();
    }, 5000);
    return () => window.clearInterval(handle);
  }, [syncJobs]);

  async function loadSyncContext(): Promise<void> {
    const token = getStoredAccessToken();
    if (!token) return;

    try {
      const [capabilitiesResult, syncRunsResult, syncJobsResult] = await Promise.all([
        getSyncCapabilities(token),
        getSyncRuns(token),
        getSyncJobs(token),
      ]);
      setCapabilities(capabilitiesResult);
      setSyncRuns(syncRunsResult);
      setSyncJobs(syncJobsResult);
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Errore caricamento sync");
    }
  }

  return {
    capabilities,
    error,
    setError,
    statusMessage,
    setStatusMessage,
    syncJobs,
    syncRuns,
    activeProfile,
    setActiveProfile,
    loadSyncContext,
  };
}

export type SyncPageState = ReturnType<typeof useSyncPageState>;

export function createSyncPageActions(state: SyncPageState) {
  async function handleSync(profile: "quick" | "full"): Promise<void> {
    const token = getStoredAccessToken();
    if (!token) return;

    state.setActiveProfile(profile);
    try {
      const job = await createSyncJob(token, profile);
      await state.loadSyncContext();
      state.setStatusMessage(
        profile === "full"
          ? `Job #${job.id} accodato per full scan del NAS.`
          : `Job #${job.id} accodato per sincronizzazione rapida.`,
      );
      state.setError(null);
    } catch (requestError) {
      state.setError(requestError instanceof Error ? requestError.message : "Errore sync NAS");
      state.setStatusMessage(null);
    } finally {
      state.setActiveProfile(null);
    }
  }

  async function handleRetry(jobId: number): Promise<void> {
    const token = getStoredAccessToken();
    if (!token) return;
    try {
      await retrySyncJob(token, jobId);
      await state.loadSyncContext();
      state.setStatusMessage(`Job #${jobId} rimesso in coda.`);
      state.setError(null);
    } catch (requestError) {
      state.setError(requestError instanceof Error ? requestError.message : "Errore riavvio job NAS");
    }
  }

  async function handleCancel(jobId: number): Promise<void> {
    const token = getStoredAccessToken();
    if (!token) return;
    try {
      await cancelSyncJob(token, jobId);
      await state.loadSyncContext();
      state.setStatusMessage(`Job #${jobId} annullato.`);
      state.setError(null);
    } catch (requestError) {
      state.setError(requestError instanceof Error ? requestError.message : "Errore annullamento job NAS");
    }
  }

  return {
    handleSync,
    handleRetry,
    handleCancel,
  };
}
