import type { PresenzeDailyRecord, PresenzeSyncJob } from "@/types/api";

// One polling tick of the single-day INAZ refresh of Giornaliere.
// API calls, state setters and the cancellation flag are injected by the page,
// which keeps the timer, the effect dependencies and the cleanup.

export const TERMINAL_SYNC_JOB_STATUSES = new Set(["completed", "failed", "cancelled"]);

export type InazRefreshMessage = { tone: "success" | "error" | "info"; text: string };

export type InazRefreshPollDeps = {
  fetchJob: () => Promise<PresenzeSyncJob>;
  fetchRecord: () => Promise<PresenzeDailyRecord>;
  isCancelled: () => boolean;
  describeFailure: (job: PresenzeSyncJob) => string;
  onJob: (job: PresenzeSyncJob) => void;
  onSettled: () => void;
  onRecordRefreshed: (updated: PresenzeDailyRecord, successText: string) => void;
  onMessage: (message: InazRefreshMessage) => void;
};

export async function pollInazRefreshJob(deps: InazRefreshPollDeps): Promise<void> {
  try {
    const job = await deps.fetchJob();
    if (deps.isCancelled()) return;
    deps.onJob(job);
    if (!TERMINAL_SYNC_JOB_STATUSES.has(job.status)) return;
    deps.onSettled();
    if (job.status === "completed") {
      const updated = await deps.fetchRecord();
      if (deps.isCancelled()) return;
      const successText = `Dati INAZ recuperati per ${updated.work_date}.`;
      deps.onRecordRefreshed(updated, successText);
      deps.onMessage({ tone: "success", text: successText });
      return;
    }
    deps.onMessage({ tone: "error", text: deps.describeFailure(job) });
  } catch (pollError) {
    if (deps.isCancelled()) return;
    deps.onSettled();
    deps.onMessage({
      tone: "error",
      text: pollError instanceof Error ? pollError.message : "Errore monitoraggio recupero dati da INAZ",
    });
  }
}
