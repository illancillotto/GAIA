"use client";

import { useEffect, useState } from "react";
import type { Dispatch, SetStateAction } from "react";

import { createCapacitasInCassSyncJob, getUtenzeSubjectPaymentNotices, listCapacitasInCassSyncJobs } from "@/lib/api";
import { isCapacitasInCassActiveJobStatus } from "@/lib/capacitas-incass-job-visibility";
import type { AnagraficaPaymentNotice, CapacitasInCassSyncJobListItem } from "@/types/api";

const INCASS_JOB_POLL_MS = 3000;

function normalizeErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function shouldIgnorePaymentNoticesError(message: string): boolean {
  return message.includes("403") || message.includes("Module access");
}

function buildIncassTerminalMessage(job: CapacitasInCassSyncJobListItem): string {
  if (job.status === "succeeded") {
    return `Sync inCASS #${job.id} completata. Avvisi aggiornati automaticamente.`;
  }
  if (job.status === "completed_with_errors") {
    return `Sync inCASS #${job.id} completata con errori. Avvisi aggiornati automaticamente.`;
  }
  if (job.status === "cancelled") {
    return `Sync inCASS #${job.id} annullata.`;
  }
  return job.error_detail || `Sync inCASS #${job.id} fallita.`;
}

type IncassJobMonitorParams = {
  monitoredJobId: number | null;
  subjectId: string;
  token: string;
  setNotices: Dispatch<SetStateAction<AnagraficaPaymentNotice[]>>;
  setError: Dispatch<SetStateAction<string | null>>;
  setSyncMessage: Dispatch<SetStateAction<string | null>>;
  setMonitoredJobId: Dispatch<SetStateAction<number | null>>;
};

function useIncassJobMonitor({
  monitoredJobId,
  subjectId,
  token,
  setNotices,
  setError,
  setSyncMessage,
  setMonitoredJobId,
}: IncassJobMonitorParams) {
  useEffect(() => {
    if (monitoredJobId === null) {
      return;
    }

    let cancelled = false;
    let timerId: ReturnType<typeof setTimeout> | null = null;

    const scheduleNextPoll = () => {
      timerId = setTimeout(() => {
        void pollJob();
      }, INCASS_JOB_POLL_MS);
    };

    const pollJob = async () => {
      try {
        const jobs = await listCapacitasInCassSyncJobs(token);
        if (cancelled) {
          return;
        }

        const job = jobs.find((item) => item.id === monitoredJobId);
        if (!job) {
          setMonitoredJobId(null);
          setError(`Job inCASS #${monitoredJobId} non trovato durante il monitoraggio.`);
          return;
        }

        if (isCapacitasInCassActiveJobStatus(job.status)) {
          setSyncMessage(`Job inCASS #${job.id} in corso. Gli avvisi saranno aggiornati automaticamente al completamento.`);
          scheduleNextPoll();
          return;
        }

        setMonitoredJobId(null);
        if (job.status === "succeeded" || job.status === "completed_with_errors") {
          const refreshed = await getUtenzeSubjectPaymentNotices(token, subjectId);
          if (cancelled) {
            return;
          }
          setNotices(refreshed);
          setError(null);
        } else {
          setError(job.error_detail || `Job inCASS #${job.id} terminato con stato ${job.status}.`);
        }
        setSyncMessage(buildIncassTerminalMessage(job));
      } catch (err: unknown) {
        if (cancelled) {
          return;
        }
        setMonitoredJobId(null);
        setError(normalizeErrorMessage(err));
      }
    };

    void pollJob();

    return () => {
      cancelled = true;
      if (timerId !== null) {
        clearTimeout(timerId);
      }
    };
  }, [monitoredJobId, subjectId, token, setMonitoredJobId, setError, setSyncMessage, setNotices]);
}

export type UtenzePaymentNoticesState = ReturnType<typeof useUtenzePaymentNoticesState>;

export function useUtenzePaymentNoticesState(subjectId: string, token: string) {
  const [notices, setNotices] = useState<AnagraficaPaymentNotice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [monitoredJobId, setMonitoredJobId] = useState<number | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    getUtenzeSubjectPaymentNotices(token, subjectId)
      .then(setNotices)
      .catch((err: unknown) => {
        const msg = normalizeErrorMessage(err);
        if (!shouldIgnorePaymentNoticesError(msg)) {
          setError(msg);
        }
      })
      .finally(() => setLoading(false));
  }, [subjectId, token]);

  useIncassJobMonitor({
    monitoredJobId,
    subjectId,
    token,
    setNotices,
    setError,
    setSyncMessage,
    setMonitoredJobId,
  });

  return {
    notices,
    setNotices,
    loading,
    error,
    setError,
    syncing,
    setSyncing,
    syncMessage,
    setSyncMessage,
    monitoredJobId,
    setMonitoredJobId,
  };
}

export function createUtenzePaymentNoticesActions(state: UtenzePaymentNoticesState, subjectId: string, token: string) {
  async function handleRefreshFromInCass() {
    state.setSyncing(true);
    state.setError(null);
    state.setSyncMessage(null);
    try {
      const job = await createCapacitasInCassSyncJob(token, {
        subject_ids: [subjectId],
        include_details: true,
        include_partitario: true,
        include_mailing_list: false,
        download_mailing_receipts: false,
        continue_on_error: true,
        throttle_ms: 250,
      });
      state.setSyncMessage(`Job inCASS #${job.id} accodato. Monitoraggio automatico in corso.`);
      const refreshed = await getUtenzeSubjectPaymentNotices(token, subjectId);
      state.setNotices(refreshed);
      state.setMonitoredJobId(job.id);
    } catch (err: unknown) {
      state.setError(normalizeErrorMessage(err));
    } finally {
      state.setSyncing(false);
    }
  }

  return {
    handleRefreshFromInCass,
  };
}
