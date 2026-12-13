import type {
  PresenzeSyncJob,
  PresenzeSyncJobProgress,
  PresenzeSyncJobSummary,
} from "@/types/api";

export function formatMonthLabel(value: string): string {
  return new Intl.DateTimeFormat("it-IT", { month: "long", year: "numeric" }).format(new Date(`${value}T00:00:00`));
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "n/d";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("it-IT", {
    dateStyle: "short",
    timeStyle: "medium",
  }).format(date);
}

export function formatElapsed(seconds: number | null | undefined): string {
  if (seconds == null || Number.isNaN(seconds)) return "n/d";
  if (seconds < 60) return `${seconds.toFixed(1)}s`;
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = Math.round(seconds % 60);
  return `${minutes}m ${remainingSeconds}s`;
}

export function safeProgressText(value: unknown, fallback = "n/d"): string {
  if (value == null) return fallback;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (typeof record.name === "string" && typeof record.employee_code === "string") {
      return `${record.employee_code} · ${record.name}`;
    }
    if (typeof record.phase === "string") {
      return record.phase;
    }
    if (typeof record.type === "string") {
      return record.type;
    }
    try {
      return JSON.stringify(record);
    } catch {
      return fallback;
    }
  }
  return fallback;
}

export function normalizeSyncJob(job: PresenzeSyncJob): PresenzeSyncJob {
  const progress = job.params_json?.progress;
  if (!progress) return job;
  return {
    ...job,
    params_json: {
      ...job.params_json,
      progress: {
        ...progress,
        state: safeProgressText(progress.state),
        employee_code: safeProgressText(progress.employee_code, ""),
        name: safeProgressText(progress.name, ""),
        last_event: safeProgressText(progress.last_event),
        error: safeProgressText(progress.error, ""),
      },
    },
  };
}

export async function readSummaryArtifact(blob: Blob): Promise<PresenzeSyncJobSummary> {
  const text = await blob.text();
  return JSON.parse(text) as PresenzeSyncJobSummary;
}

export const SYNC_ARTIFACTS = [
  { name: "json", idleLabel: "Scarica JSON", busyLabel: "JSON...", extension: "json" },
  { name: "log", idleLabel: "Scarica log", busyLabel: "Log...", extension: "log" },
  { name: "summary", idleLabel: "Scarica summary", busyLabel: "Summary...", extension: "json" },
  { name: "progress", idleLabel: "Scarica progress", busyLabel: "Progress...", extension: "json" },
  { name: "events", idleLabel: "Scarica eventi", busyLabel: "Eventi...", extension: "ndjson" },
] as const;

export type SyncArtifact = (typeof SYNC_ARTIFACTS)[number];

export function isSyncJobActive(job: PresenzeSyncJob): boolean {
  return job.status === "running" || job.status === "pending";
}

export type SyncJobProgressView = {
  currentIndex: number | null;
  totalCollaborators: number | null;
  currentEmployee: string;
  completedCollaborators: number;
  failedCollaborators: number;
  progressSummary: string | null;
};

export function deriveSyncJobProgress(progress: PresenzeSyncJobProgress | undefined): SyncJobProgressView {
  if (!progress) {
    return {
      currentIndex: null,
      totalCollaborators: null,
      currentEmployee: "",
      completedCollaborators: 0,
      failedCollaborators: 0,
      progressSummary: null,
    };
  }
  const currentIndex = progress.index ?? null;
  const totalCollaborators = progress.total ?? progress.total_collaborators ?? null;
  const currentEmployee =
    progress.employee_code && progress.name
      ? `${safeProgressText(progress.employee_code)} · ${safeProgressText(progress.name)}`
      : safeProgressText((progress as Record<string, unknown>).current_collaborator, "");
  const completedCollaborators = progress.completed_collaborators ?? 0;
  const failedCollaborators = progress.failed_collaborators ?? progress.error_count ?? 0;
  const progressSummary =
    currentIndex && totalCollaborators
      ? `Avanzamento ${currentIndex}/${totalCollaborators}`
      : progress.last_event
        ? `Evento ${safeProgressText(progress.last_event)}`
        : null;
  return {
    currentIndex,
    totalCollaborators,
    currentEmployee,
    completedCollaborators,
    failedCollaborators,
    progressSummary,
  };
}
