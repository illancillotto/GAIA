"use client";

import { useEffect, useMemo, useState, type Dispatch, type SetStateAction } from "react";

import {
  cancelPresenzeSyncJob,
  createPresenzeSyncJob,
  deletePresenzeSyncJob,
  downloadPresenzeSyncArtifact,
  getPresenzeAutoSyncConfig,
  listPresenzeCredentials,
  listPresenzeSyncJobs,
  retryPresenzeSyncJob,
  retrySelectedPresenzeSyncJob,
  updatePresenzeAutoSyncConfig,
} from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr, optionalNumber } from "@/lib/presentation";
import type {
  PresenzeAutoSyncConfig,
  PresenzeCredential,
  PresenzeSyncJob,
  PresenzeSyncJobSummary,
} from "@/types/api";

import {
  isSyncJobActive,
  normalizeSyncJob,
  readSummaryArtifact,
  type SyncArtifact,
} from "./presenze-sync-helpers";

type SyncRefreshSetters = {
  setJobs: Dispatch<SetStateAction<PresenzeSyncJob[]>>;
  setCredentials: Dispatch<SetStateAction<PresenzeCredential[]>>;
  setAutoSyncConfig: Dispatch<SetStateAction<PresenzeAutoSyncConfig | null>>;
  setCredentialId: Dispatch<SetStateAction<string>>;
  setError: Dispatch<SetStateAction<string | null>>;
};

async function loadPresenzeSyncState(setters: SyncRefreshSetters) {
  const token = getStoredAccessToken();
  if (!token) return;
  try {
    const [items, credentialsResult, autoSyncResult] = await Promise.all([
      listPresenzeSyncJobs(token),
      listPresenzeCredentials(token),
      getPresenzeAutoSyncConfig(token),
    ]);
    setters.setJobs(items.map(normalizeSyncJob));
    setters.setCredentials(credentialsResult);
    setters.setAutoSyncConfig(autoSyncResult);
    setters.setCredentialId((current) => {
      const selectedCredential = credentialsResult.find((credential) => String(credential.id) === current && credential.active);
      if (selectedCredential) {
        return current;
      }
      const autoSyncCredential = credentialsResult.find(
        (credential) => credential.id === autoSyncResult.credential_id && credential.active,
      );
      if (autoSyncCredential) {
        return String(autoSyncCredential.id);
      }
      const firstActiveCredential = credentialsResult.find((credential) => credential.active);
      return firstActiveCredential ? String(firstActiveCredential.id) : "";
    });
    setters.setError(null);
  } catch (loadError) {
    setters.setError(errorMessageOr(loadError, "Errore caricamento job sync giornaliere"));
  }
}

export function usePresenzeSyncState() {
  const today = new Date();
  const [year, setYear] = useState(String(today.getFullYear()));
  const [month, setMonth] = useState(String(today.getMonth() + 1).padStart(2, "0"));
  const [collaboratorLimit, setCollaboratorLimit] = useState("");
  const [credentialId, setCredentialId] = useState("");
  const [credentials, setCredentials] = useState<PresenzeCredential[]>([]);
  const [jobs, setJobs] = useState<PresenzeSyncJob[]>([]);
  const [autoSyncConfig, setAutoSyncConfig] = useState<PresenzeAutoSyncConfig | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSavingAutoSync, setIsSavingAutoSync] = useState(false);
  const [retryingJobId, setRetryingJobId] = useState<string | null>(null);
  const [retryingSelectedKey, setRetryingSelectedKey] = useState<string | null>(null);
  const [downloadingArtifact, setDownloadingArtifact] = useState<string | null>(null);
  const [cancellingJobId, setCancellingJobId] = useState<string | null>(null);
  const [deletingJobId, setDeletingJobId] = useState<string | null>(null);
  const [jobSummaries, setJobSummaries] = useState<Record<string, PresenzeSyncJobSummary | null>>({});
  const [loadingSummaryJobId, setLoadingSummaryJobId] = useState<string | null>(null);

  function refreshSyncState() {
    return loadPresenzeSyncState({
      setJobs,
      setCredentials,
      setAutoSyncConfig,
      setCredentialId,
      setError,
    });
  }

  useEffect(() => {
    void refreshSyncState();

    const intervalId = window.setInterval(() => {
      void refreshSyncState();
    }, 10000);

    return () => {
      window.clearInterval(intervalId);
    };
  }, []);

  return {
    refreshSyncState,
    year,
    setYear,
    month,
    setMonth,
    collaboratorLimit,
    setCollaboratorLimit,
    credentialId,
    setCredentialId,
    credentials,
    jobs,
    autoSyncConfig,
    setAutoSyncConfig,
    error,
    setError,
    success,
    setSuccess,
    isSubmitting,
    setIsSubmitting,
    isSavingAutoSync,
    setIsSavingAutoSync,
    retryingJobId,
    setRetryingJobId,
    retryingSelectedKey,
    setRetryingSelectedKey,
    downloadingArtifact,
    setDownloadingArtifact,
    cancellingJobId,
    setCancellingJobId,
    deletingJobId,
    setDeletingJobId,
    jobSummaries,
    setJobSummaries,
    loadingSummaryJobId,
    setLoadingSummaryJobId,
  };
}

export type PresenzeSyncState = ReturnType<typeof usePresenzeSyncState>;

export function usePresenzeSyncDerived(state: PresenzeSyncState) {
  const activeJob = state.jobs.find(isSyncJobActive) ?? null;
  const completedJobs = useMemo(() => state.jobs.filter((job) => job.status === "completed").length, [state.jobs]);
  const failedJobs = useMemo(() => state.jobs.filter((job) => job.status === "failed").length, [state.jobs]);
  const activeCredentials = useMemo(() => state.credentials.filter((credential) => credential.active), [state.credentials]);
  const autoSyncCredential = useMemo(
    () => state.credentials.find((credential) => credential.id === state.autoSyncConfig?.credential_id) ?? null,
    [state.autoSyncConfig?.credential_id, state.credentials],
  );

  return {
    activeJob,
    completedJobs,
    failedJobs,
    activeCredentials,
    autoSyncCredential,
  };
}

export type PresenzeSyncDerived = ReturnType<typeof usePresenzeSyncDerived>;

export function createAutoSyncActions(state: PresenzeSyncState) {
  async function handleToggleAutoSync(nextEnabled: boolean) {
    const token = getStoredAccessToken();
    if (!token) return;
    state.setIsSavingAutoSync(true);
    state.setError(null);
    state.setSuccess(null);

    const resolvedCredentialId = state.autoSyncConfig?.credential_id ?? optionalNumber(state.credentialId);
    if (nextEnabled && !resolvedCredentialId) {
      state.setError("Seleziona una credenziale attiva prima di attivare la sync automatica.");
      state.setIsSavingAutoSync(false);
      return;
    }

    try {
      const updated = await updatePresenzeAutoSyncConfig(token, {
        job_enabled: nextEnabled,
        credential_id: resolvedCredentialId,
        collaborator_limit: state.autoSyncConfig?.collaborator_limit ?? null,
      });
      state.setAutoSyncConfig(updated);
      state.setSuccess(nextEnabled ? "Sync automatica attivata." : "Sync automatica disattivata.");
    } catch (updateError) {
      state.setError(errorMessageOr(updateError, "Errore aggiornamento sync automatica"));
    } finally {
      state.setIsSavingAutoSync(false);
    }
  }

  function handleAutoSyncCredentialChange(nextCredentialId: string) {
    state.setAutoSyncConfig((current) =>
      current
        ? {
            ...current,
            credential_id: optionalNumber(nextCredentialId),
          }
        : null,
    );
  }

  return {
    handleToggleAutoSync,
    handleAutoSyncCredentialChange,
  };
}

export type PresenzeSyncAutoSyncActions = ReturnType<typeof createAutoSyncActions>;

type SyncJobMutation = {
  busyKey: string;
  setBusy: (value: string | null) => void;
  request: (token: string) => Promise<unknown>;
  successLabel: string;
  fallbackError: string;
};

async function runSyncJobMutation(state: PresenzeSyncState, mutation: SyncJobMutation) {
  const token = getStoredAccessToken();
  if (!token) return;
  mutation.setBusy(mutation.busyKey);
  state.setError(null);
  state.setSuccess(null);
  try {
    await mutation.request(token);
    await state.refreshSyncState();
    state.setSuccess(mutation.successLabel);
  } catch (mutationError) {
    state.setError(errorMessageOr(mutationError, mutation.fallbackError));
  } finally {
    mutation.setBusy(null);
  }
}

export function createSyncJobActions(state: PresenzeSyncState) {
  async function handleCreateJob() {
    const token = getStoredAccessToken();
    if (!token) return;
    state.setIsSubmitting(true);
    state.setError(null);
    state.setSuccess(null);
    if (!state.credentialId) {
      state.setError("Seleziona una credenziale attiva prima di avviare la sync.");
      state.setIsSubmitting(false);
      return;
    }
    try {
      const created = await createPresenzeSyncJob(token, {
        year: Number(state.year),
        month: Number(state.month),
        credential_id: Number(state.credentialId),
        collaborator_limit: optionalNumber(state.collaboratorLimit),
      });
      await state.refreshSyncState();
      state.setSuccess(`Job live sync creato per ${String(created.period_start).slice(0, 7)}.`);
    } catch (createError) {
      state.setError(errorMessageOr(createError, "Errore avvio sync giornaliere"));
    } finally {
      state.setIsSubmitting(false);
    }
  }

  async function handleRetry(jobId: string) {
    await runSyncJobMutation(state, {
      busyKey: jobId,
      setBusy: state.setRetryingJobId,
      request: (token) => retryPresenzeSyncJob(token, jobId),
      successLabel: `Retry avviato per job ${jobId}.`,
      fallbackError: "Errore retry sync giornaliere",
    });
  }

  async function handleCancel(jobId: string) {
    await runSyncJobMutation(state, {
      busyKey: jobId,
      setBusy: state.setCancellingJobId,
      request: (token) => cancelPresenzeSyncJob(token, jobId),
      successLabel: `Job ${jobId} annullato.`,
      fallbackError: "Errore annullamento sync giornaliere",
    });
  }

  async function handleDelete(jobId: string) {
    await runSyncJobMutation(state, {
      busyKey: jobId,
      setBusy: state.setDeletingJobId,
      request: (token) => deletePresenzeSyncJob(token, jobId),
      successLabel: `Job ${jobId} eliminato.`,
      fallbackError: "Errore eliminazione job sync giornaliere",
    });
  }

  async function handleRetrySelected(jobId: string, employeeCodes: string[], successLabel: string) {
    await runSyncJobMutation(state, {
      busyKey: `${jobId}:${employeeCodes.join(",")}`,
      setBusy: state.setRetryingSelectedKey,
      request: (token) => retrySelectedPresenzeSyncJob(token, jobId, { employee_codes: employeeCodes }),
      successLabel,
      fallbackError: "Errore retry mirato sync giornaliere",
    });
  }

  return {
    handleCreateJob,
    handleRetry,
    handleCancel,
    handleDelete,
    handleRetrySelected,
  };
}

export type PresenzeSyncJobActions = ReturnType<typeof createSyncJobActions>;

export function createSyncArtifactActions(state: PresenzeSyncState) {
  async function handleDownloadArtifact(jobId: string, artifact: SyncArtifact) {
    const token = getStoredAccessToken();
    if (!token) return;
    const key = `${jobId}:${artifact.name}`;
    state.setDownloadingArtifact(key);
    state.setError(null);
    try {
      const blob = await downloadPresenzeSyncArtifact(token, jobId, artifact.name);
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `presenze-sync-${jobId}-${artifact.name}.${artifact.extension}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (downloadError) {
      state.setError(errorMessageOr(downloadError, "Errore download artefatto sync giornaliere"));
    } finally {
      state.setDownloadingArtifact(null);
    }
  }

  async function handleLoadSummary(jobId: string) {
    const token = getStoredAccessToken();
    if (!token) return;
    state.setLoadingSummaryJobId(jobId);
    state.setError(null);
    try {
      const blob = await downloadPresenzeSyncArtifact(token, jobId, "summary");
      const summary = await readSummaryArtifact(blob);
      state.setJobSummaries((current) => ({ ...current, [jobId]: summary }));
    } catch (loadError) {
      state.setError(errorMessageOr(loadError, "Errore caricamento summary sync giornaliere"));
    } finally {
      state.setLoadingSummaryJobId(null);
    }
  }

  return {
    handleDownloadArtifact,
    handleLoadSummary,
  };
}

export type PresenzeSyncArtifactActions = ReturnType<typeof createSyncArtifactActions>;
