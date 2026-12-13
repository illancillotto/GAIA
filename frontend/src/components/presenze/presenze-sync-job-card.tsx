import type { ReactNode } from "react";

import type {
  PresenzeSyncJob,
  PresenzeSyncJobProgress,
  PresenzeSyncJobSummary,
  PresenzeSyncJobSummaryErrorItem,
} from "@/types/api";

import {
  deriveSyncJobProgress,
  formatDateTime,
  formatElapsed,
  formatMonthLabel,
  isSyncJobActive,
  safeProgressText,
  SYNC_ARTIFACTS,
  type SyncJobProgressView,
} from "./presenze-sync-helpers";
import type {
  PresenzeSyncArtifactActions,
  PresenzeSyncJobActions,
  PresenzeSyncState,
} from "./use-presenze-sync-workspace";

function SyncBusyButton({
  busy,
  busyLabel,
  idleLabel,
  onClick,
}: {
  busy: boolean;
  busyLabel: string;
  idleLabel: string;
  onClick: () => void;
}) {
  return (
    <button className="btn-secondary" type="button" onClick={onClick} disabled={busy}>
      {busy ? busyLabel : idleLabel}
    </button>
  );
}

type FailedCollaboratorsActionProps = Pick<PresenzeSyncState, "loadingSummaryJobId" | "retryingSelectedKey"> &
  Pick<PresenzeSyncArtifactActions, "handleLoadSummary"> &
  Pick<PresenzeSyncJobActions, "handleRetrySelected">;

type FailedCollaboratorsPanelProps = FailedCollaboratorsActionProps & {
  job: PresenzeSyncJob;
  loadedSummary: PresenzeSyncJobSummary | null;
  summaryErrorItems: PresenzeSyncJobSummaryErrorItem[];
};

function FailedCollaboratorsPanel({
  job,
  loadedSummary,
  summaryErrorItems,
  loadingSummaryJobId,
  retryingSelectedKey,
  handleLoadSummary,
  handleRetrySelected,
}: FailedCollaboratorsPanelProps) {
  return (
    <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50/70 p-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] uppercase tracking-[0.18em] text-amber-700">Collaboratori falliti</p>
          <p className="mt-1 text-xs text-amber-900">
            {loadedSummary
              ? `${summaryErrorItems.length} casi caricati dal summary`
              : "Carica il summary del job per vedere e rilanciare i singoli casi."}
          </p>
        </div>
        {!loadedSummary ? (
          <SyncBusyButton
            busy={loadingSummaryJobId === job.id}
            busyLabel="Carico..."
            idleLabel="Carica falliti"
            onClick={() => void handleLoadSummary(job.id)}
          />
        ) : null}
        {loadedSummary && summaryErrorItems.length > 1 ? (
          <SyncBusyButton
            busy={retryingSelectedKey === `${job.id}:${summaryErrorItems.map((item) => item.employee_code).join(",")}`}
            busyLabel="Riprovo..."
            idleLabel="Riprova tutti i falliti"
            onClick={() =>
              void handleRetrySelected(
                job.id,
                summaryErrorItems.map((item) => item.employee_code),
                `Retry avviato per ${summaryErrorItems.length} collaboratori falliti del job ${job.id}.`,
              )
            }
          />
        ) : null}
      </div>
      {loadedSummary ? (
        summaryErrorItems.length === 0 ? (
          <p className="mt-3 text-xs text-amber-900">Il summary non contiene errori retryabili.</p>
        ) : (
          <div className="mt-3 space-y-2">
            {summaryErrorItems.map((item) => {
              const itemKey = `${job.id}:${item.employee_code}`;
              return (
                <div key={itemKey} className="rounded-lg border border-amber-100 bg-white px-3 py-3">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-gray-900">{item.employee_code} · {item.name}</p>
                      <p className="mt-1 text-xs text-gray-600 whitespace-pre-wrap break-words">{item.error || "Errore non disponibile"}</p>
                    </div>
                    <SyncBusyButton
                      busy={retryingSelectedKey === itemKey}
                      busyLabel="Riprovo..."
                      idleLabel="Riprova questo caso"
                      onClick={() =>
                        void handleRetrySelected(
                          job.id,
                          [item.employee_code],
                          `Retry avviato per ${item.employee_code} · ${item.name}.`,
                        )
                      }
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : null}
    </div>
  );
}

function ProgressTile({ label, value, hint }: { label: string; value: ReactNode; hint: ReactNode }) {
  return (
    <div className="rounded-lg border border-gray-100 bg-gray-50 p-3">
      <p className="text-[11px] uppercase tracking-[0.18em] text-gray-500">{label}</p>
      <p className="mt-1 text-sm font-medium text-gray-900">{value}</p>
      <p className="text-xs text-gray-500">{hint}</p>
    </div>
  );
}

type SyncJobProgressDetailsProps = FailedCollaboratorsActionProps &
  Pick<PresenzeSyncState, "jobSummaries"> &
  Omit<SyncJobProgressView, "progressSummary"> & {
    job: PresenzeSyncJob;
    progress: PresenzeSyncJobProgress;
  };

function SyncJobProgressDetails({
  job,
  progress,
  currentIndex,
  totalCollaborators,
  currentEmployee,
  completedCollaborators,
  failedCollaborators,
  jobSummaries,
  loadingSummaryJobId,
  retryingSelectedKey,
  handleLoadSummary,
  handleRetrySelected,
}: SyncJobProgressDetailsProps) {
  const loadedSummary = jobSummaries[job.id] ?? null;
  const summaryErrorItems: PresenzeSyncJobSummaryErrorItem[] = loadedSummary?.error_items ?? [];

  return (
    <details className="mt-4 rounded-xl border border-gray-200 bg-white/80 p-3">
      <summary className="cursor-pointer text-sm font-medium text-gray-800">
        Dettagli avanzamento
      </summary>
      <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <ProgressTile label="Stato worker" value={safeProgressText(progress.state)} hint={<>PID {job.worker_pid ?? "n/d"}</>} />
        <ProgressTile
          label="Avanzamento"
          value={currentIndex && totalCollaborators ? `${currentIndex}/${totalCollaborators}` : "n/d"}
          hint={<>completati {completedCollaborators} · falliti {failedCollaborators}</>}
        />
        <ProgressTile
          label="Collaboratore"
          value={currentEmployee || "n/d"}
          hint={<>righe giorno {progress.daily_rows ?? "n/d"} · summary {progress.summary_rows ?? "n/d"}</>}
        />
        <ProgressTile
          label="Tempo / ultimo evento"
          value={formatElapsed(progress.elapsed_seconds)}
          hint={<>{safeProgressText(progress.last_event)} · {formatDateTime(progress.last_event_at)}</>}
        />
      </div>
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        <div className="rounded-lg border border-gray-100 bg-gray-50 p-3">
          <p className="text-[11px] uppercase tracking-[0.18em] text-gray-500">Cronologia job</p>
          <p className="mt-1 text-xs text-gray-700">Creato: {formatDateTime(job.created_at)}</p>
          <p className="text-xs text-gray-700">Avviato: {formatDateTime(job.started_at)}</p>
          <p className="text-xs text-gray-700">Concluso: {formatDateTime(job.finished_at)}</p>
          <p className="text-xs text-gray-700">Resume da checkpoint: {progress.resumed ? "si" : "no"}</p>
        </div>
        <div className="rounded-lg border border-gray-100 bg-gray-50 p-3">
          <p className="text-[11px] uppercase tracking-[0.18em] text-gray-500">Ultimo errore</p>
          <p className="mt-1 text-xs text-gray-700 whitespace-pre-wrap">
            {safeProgressText(progress.error)}
          </p>
        </div>
      </div>
      {failedCollaborators > 0 ? (
        <FailedCollaboratorsPanel
          job={job}
          loadedSummary={loadedSummary}
          summaryErrorItems={summaryErrorItems}
          loadingSummaryJobId={loadingSummaryJobId}
          retryingSelectedKey={retryingSelectedKey}
          handleLoadSummary={handleLoadSummary}
          handleRetrySelected={handleRetrySelected}
        />
      ) : null}
    </details>
  );
}

type SyncJobActionBarProps = Pick<
  PresenzeSyncState,
  "downloadingArtifact" | "cancellingJobId" | "retryingJobId" | "deletingJobId"
> &
  Pick<PresenzeSyncArtifactActions, "handleDownloadArtifact"> &
  Pick<PresenzeSyncJobActions, "handleCancel" | "handleRetry" | "handleDelete"> & {
    job: PresenzeSyncJob;
  };

function SyncJobActionBar({
  job,
  downloadingArtifact,
  cancellingJobId,
  retryingJobId,
  deletingJobId,
  handleDownloadArtifact,
  handleCancel,
  handleRetry,
  handleDelete,
}: SyncJobActionBarProps) {
  const checkpoint = job.params_json?.checkpoint as { completed_employee_codes?: string[] } | undefined;
  const hasResumeCheckpoint = Array.isArray(checkpoint?.completed_employee_codes) && checkpoint.completed_employee_codes.length > 0;

  return (
    <div className="flex flex-wrap gap-2">
      {SYNC_ARTIFACTS.map((artifact) => (
        <SyncBusyButton
          key={artifact.name}
          busy={downloadingArtifact === `${job.id}:${artifact.name}`}
          busyLabel={artifact.busyLabel}
          idleLabel={artifact.idleLabel}
          onClick={() => void handleDownloadArtifact(job.id, artifact)}
        />
      ))}
      {isSyncJobActive(job) ? (
        <SyncBusyButton
          busy={cancellingJobId === job.id}
          busyLabel="Stop..."
          idleLabel="Annulla job"
          onClick={() => void handleCancel(job.id)}
        />
      ) : null}
      {job.status === "failed" && (job.attempt_count < job.max_attempts || hasResumeCheckpoint) ? (
        <SyncBusyButton
          busy={retryingJobId === job.id}
          busyLabel="Riprendo..."
          idleLabel={hasResumeCheckpoint ? "Riprendi" : "Riprova"}
          onClick={() => void handleRetry(job.id)}
        />
      ) : null}
      {["failed", "cancelled", "completed"].includes(job.status) ? (
        <SyncBusyButton
          busy={deletingJobId === job.id}
          busyLabel="Elimino..."
          idleLabel="Elimina"
          onClick={() => void handleDelete(job.id)}
        />
      ) : null}
    </div>
  );
}

type SyncJobCardProps = Pick<
  PresenzeSyncState,
  | "jobSummaries"
  | "loadingSummaryJobId"
  | "retryingSelectedKey"
  | "downloadingArtifact"
  | "cancellingJobId"
  | "retryingJobId"
  | "deletingJobId"
> &
  Pick<PresenzeSyncArtifactActions, "handleLoadSummary" | "handleDownloadArtifact"> &
  Pick<PresenzeSyncJobActions, "handleRetrySelected" | "handleCancel" | "handleRetry" | "handleDelete"> & {
    job: PresenzeSyncJob;
  };

export function SyncJobCard({
  job,
  jobSummaries,
  loadingSummaryJobId,
  retryingSelectedKey,
  downloadingArtifact,
  cancellingJobId,
  retryingJobId,
  deletingJobId,
  handleLoadSummary,
  handleDownloadArtifact,
  handleRetrySelected,
  handleCancel,
  handleRetry,
  handleDelete,
}: SyncJobCardProps) {
  const progress = job.params_json?.progress;
  const progressView = deriveSyncJobProgress(progress);

  return (
    <div className="rounded-2xl border border-gray-100 bg-gray-50 px-4 py-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="space-y-1">
          <p className="font-medium text-gray-900">{formatMonthLabel(job.period_start)}</p>
          <p className="text-xs text-gray-500">
            {job.status} · {job.credential_id ? `credenziale #${job.credential_id}` : "configurazione legacy"} · tentativo {job.attempt_count}/{job.max_attempts} · importati {job.records_imported} · scartati {job.records_skipped} · errori {job.records_errors}
          </p>
          {progressView.progressSummary ? <p className="text-xs font-medium text-emerald-700">{progressView.progressSummary}</p> : null}
          {progressView.currentEmployee ? <p className="text-xs text-gray-700">Collaboratore corrente: {progressView.currentEmployee}</p> : null}
          {progress ? (
            <p className="text-xs text-gray-500">
              Completati {progressView.completedCollaborators} · Falliti {progressView.failedCollaborators} · Ultimo update {formatDateTime(progress.last_event_at)}
            </p>
          ) : null}
          <p className="text-xs text-gray-500">
            JSON: {job.json_artifact_path ?? "n/d"} · Log: {job.worker_log_path ?? "n/d"}
          </p>
          {job.error_detail ? <p className="text-xs text-red-600">{job.error_detail}</p> : null}
        </div>
        <SyncJobActionBar
          job={job}
          downloadingArtifact={downloadingArtifact}
          cancellingJobId={cancellingJobId}
          retryingJobId={retryingJobId}
          deletingJobId={deletingJobId}
          handleDownloadArtifact={handleDownloadArtifact}
          handleCancel={handleCancel}
          handleRetry={handleRetry}
          handleDelete={handleDelete}
        />
      </div>
      {progress ? (
        <SyncJobProgressDetails
          job={job}
          progress={progress}
          currentIndex={progressView.currentIndex}
          totalCollaborators={progressView.totalCollaborators}
          currentEmployee={progressView.currentEmployee}
          completedCollaborators={progressView.completedCollaborators}
          failedCollaborators={progressView.failedCollaborators}
          jobSummaries={jobSummaries}
          loadingSummaryJobId={loadingSummaryJobId}
          retryingSelectedKey={retryingSelectedKey}
          handleLoadSummary={handleLoadSummary}
          handleRetrySelected={handleRetrySelected}
        />
      ) : null}
    </div>
  );
}
