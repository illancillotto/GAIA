import { ElaborazioneHero, ElaborazioneNoticeCard, ElaborazionePanelHeader } from "@/components/elaborazioni/module-chrome";
import { ModuleWorkspaceKpiRow, ModuleWorkspaceKpiTile } from "@/components/layout/module-workspace-hero";
import { RefreshIcon, TruckIcon } from "@/components/ui/icons";
import type { VehicleAutodocSyncJob } from "@/features/operazioni/api/client";
import { formatDateTime } from "@/lib/presentation";

type AutodocSyncMode = "full" | "cached";

function formatMetricNumber(value: number | null | undefined, maximumFractionDigits = 0): string {
  if (value == null) return "—";
  return new Intl.NumberFormat("it-IT", { maximumFractionDigits }).format(value);
}

function formatAutodocStatus(status: string | null | undefined): string {
  switch (status) {
    case "queued":
      return "In coda";
    case "running":
      return "In esecuzione";
    case "completed":
      return "Completato";
    case "failed":
      return "Fallito";
    default:
      return status ?? "Nessun job";
  }
}

export function AutodocWorkspaceHero({
  embedded,
  error,
  job,
}: {
  embedded: boolean;
  error: string | null;
  job: VehicleAutodocSyncJob | null;
}) {
  return (
    <ElaborazioneHero
      compact={embedded}
      badge={
        <>
          <RefreshIcon className="h-3.5 w-3.5" />
          AUTODOC mezzi
        </>
      }
      title="Sync massiva dei dettagli AUTODOC."
      description="Questa pagina aggiorna i mezzi che hanno già un link AUTODOC salvato e mostra l'ultimo esito del worker dedicato."
      actions={
        error ? (
          <ElaborazioneNoticeCard title="Errore monitor" description={error} tone="danger" compact={embedded} />
        ) : (
          <ElaborazioneNoticeCard
            title="Modalità supportata"
            description="La sync massiva lavora sui mezzi con URL AUTODOC già noto. La discovery automatica da targa non è inclusa in questo flusso."
            compact={embedded}
          />
        )
      }
    >
      <ModuleWorkspaceKpiRow compact={embedded}>
        <ModuleWorkspaceKpiTile compact={embedded} label="Ultimo stato" value={formatAutodocStatus(job?.status)} hint={job?.started_at ? `Avvio ${formatDateTime(job.started_at)}` : "Nessun job registrato"} />
        <ModuleWorkspaceKpiTile compact={embedded} label="Sincronizzati" variant="emerald" value={formatMetricNumber(job?.records_synced)} hint={`Skippati ${formatMetricNumber(job?.records_skipped)}`} />
        <ModuleWorkspaceKpiTile compact={embedded} label="Errori" variant={(job?.records_errors ?? 0) > 0 ? "amber" : "default"} value={formatMetricNumber(job?.records_errors)} hint={job?.finished_at ? `Fine ${formatDateTime(job.finished_at)}` : "Job non concluso"} />
        <ModuleWorkspaceKpiTile compact={embedded} label="Modalità" value={job?.params_json?.force_refresh ? "Refresh URL salvati" : "Solo non sincronizzati"} hint="Solo mezzi con link AUTODOC salvato" />
      </ModuleWorkspaceKpiRow>
    </ElaborazioneHero>
  );
}

function AutodocQueueButton({
  mode,
  busy,
  className,
  idleLabel,
  busyLabel,
  onQueue,
}: {
  mode: AutodocSyncMode;
  busy: AutodocSyncMode | null;
  className: string;
  idleLabel: string;
  busyLabel: string;
  onQueue: (mode: AutodocSyncMode) => Promise<void>;
}) {
  return (
    <button className={className} disabled={busy != null} onClick={() => void onQueue(mode)} type="button">
      {busy === mode ? busyLabel : idleLabel}
    </button>
  );
}

export function AutodocActionsPanel({
  job,
  busy,
  onQueue,
  onOpenVehicles,
}: {
  job: VehicleAutodocSyncJob | null;
  busy: AutodocSyncMode | null;
  onQueue: (mode: AutodocSyncMode) => Promise<void>;
  onOpenVehicles: () => void;
}) {
  return (
    <article className="overflow-hidden rounded-[28px] border border-[#d9dfd6] bg-white shadow-panel">
      <ElaborazionePanelHeader
        badge={
          <>
            <RefreshIcon className="h-3.5 w-3.5" />
            Azioni AUTODOC
          </>
        }
        title="Avvio e monitoraggio run"
        description="Il refresh forzato rilegge tutte le schede note. La modalità veloce aggiorna solo i mezzi non ancora sincronizzati."
      />
      <div className="grid gap-6 p-6 lg:grid-cols-[1.15fr,0.85fr]">
        <div className="space-y-4">
          {job?.error_detail ? (
            <div className="rounded-2xl border border-amber-100 bg-amber-50 px-4 py-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-700">Ultimo errore</p>
              <p className="mt-2 break-words text-sm text-amber-900">{job.error_detail}</p>
            </div>
          ) : (
            <div className="rounded-2xl border border-gray-100 bg-[#f7faf8] px-4 py-3 text-sm text-gray-600">
              Se una sync è già in coda o in esecuzione, il backend restituisce il job aperto invece di crearne uno nuovo.
            </div>
          )}
          <div className="rounded-2xl border border-gray-100 bg-gray-50 px-4 py-4 text-sm text-gray-600">
            <p className="font-medium text-gray-900">Dettaglio worker</p>
            <div className="mt-2 space-y-1 text-xs text-gray-500">
              <p>Job id: {job?.job_id ?? "nessun job"}</p>
              <p>Entity worker: {job?.entity ?? "autodoc_vehicle_details"}</p>
            </div>
          </div>
        </div>
        <div className="rounded-[24px] border border-[#d9dfd6] bg-[#f7faf8] p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#1D4E35]">Comandi</p>
          <div className="mt-5 flex flex-wrap gap-3">
            <AutodocQueueButton mode="full" busy={busy} className="btn-primary" idleLabel="Refresh URL salvati" busyLabel="Avvio refresh..." onQueue={onQueue} />
            <AutodocQueueButton mode="cached" busy={busy} className="btn-secondary" idleLabel="Solo non sincronizzati" busyLabel="Avvio sync..." onQueue={onQueue} />
            <button className="btn-secondary" onClick={onOpenVehicles} type="button">
              <TruckIcon className="h-4 w-4" />
              Apri parco mezzi
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
