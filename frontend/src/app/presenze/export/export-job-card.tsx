import type { ReactNode } from "react";

import type { PresenzeSyncJob } from "@/types/api";

export function formatMonthLabel(monthValue: string): string {
  return new Intl.DateTimeFormat("it-IT", { month: "long", year: "numeric" }).format(new Date(`${monthValue}-01T00:00:00`));
}

export function ExportSpinner({ label = "Esportazione in corso..." }: { label?: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className="inline-flex h-5 w-5 animate-spin rounded-full border-2 border-white/35 border-t-white" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

function formatJobDateTime(value: string): string {
  return new Intl.DateTimeFormat("it-IT", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function formatJobStatus(status: string): string {
  if (status === "pending") return "In coda";
  if (status === "running") return "In lavorazione";
  if (status === "completed") return "Pronto";
  if (status === "failed") return "Fallito";
  return status;
}

function statusToneClasses(status: string): string {
  if (status === "completed") return "border-emerald-200 bg-emerald-50 text-emerald-700";
  if (status === "failed") return "border-red-200 bg-red-50 text-red-700";
  if (status === "running") return "border-amber-200 bg-amber-50 text-amber-700";
  return "border-slate-200 bg-slate-50 text-slate-700";
}

type ExportJobCardProps = {
  job: PresenzeSyncJob;
  downloadingJobId: string | null;
  deletingJobId: string | null;
  onDownload: (job: PresenzeSyncJob) => Promise<void>;
  onDelete: (job: PresenzeSyncJob) => Promise<void>;
  summaryClassName?: string;
  showErrorDetail?: boolean;
  details?: ReactNode;
  trailing?: ReactNode;
};

export function ExportJobCard({
  job,
  downloadingJobId,
  deletingJobId,
  onDownload,
  onDelete,
  summaryClassName,
  showErrorDetail = true,
  details = null,
  trailing = null,
}: ExportJobCardProps) {
  return (
    <article className="rounded-2xl border border-gray-100 bg-gray-50 px-4 py-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className={summaryClassName}>
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-base font-semibold text-gray-900">{formatMonthLabel(job.period_start.slice(0, 7))}</p>
            <span className={`rounded-full border px-2.5 py-1 text-xs font-medium ${statusToneClasses(job.status)}`}>
              {formatJobStatus(job.status)}
            </span>
          </div>
          <p className="mt-1 text-sm text-gray-500">Creato il {formatJobDateTime(job.created_at)} · job {job.id}</p>
          {showErrorDetail && job.error_detail ? <p className="mt-2 text-sm text-red-700">{job.error_detail}</p> : null}
          {details}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {job.status === "completed" ? (
            <button className="btn-primary" type="button" disabled={downloadingJobId === job.id} onClick={() => void onDownload(job)}>
              {downloadingJobId === job.id ? <ExportSpinner label="Download..." /> : "Scarica file"}
            </button>
          ) : null}
          {job.status === "completed" || job.status === "failed" || job.status === "cancelled" ? (
            <button className="btn-secondary" type="button" disabled={deletingJobId === job.id} onClick={() => void onDelete(job)}>
              {deletingJobId === job.id ? "Rimozione..." : "Rimuovi"}
            </button>
          ) : null}
          {trailing}
        </div>
      </div>
    </article>
  );
}
