"use client";

import type { ReactNode } from "react";

import { ProtectedPage } from "@/components/app/protected-page";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { MetricCard } from "@/components/ui/metric-card";
import { SyncButton } from "@/components/ui/sync-button";
import { SearchIcon } from "@/components/ui/icons";
import { formatDateTime, formatDuration } from "@/lib/presentation";

import { createSyncPageActions, useSyncPageState, type SyncPageState } from "./use-sync-page-state";

function getSyncStatusBadge(status: string) {
  if (status === "succeeded") {
    return <Badge variant="success">Completato</Badge>;
  }

  if (status === "pending") {
    return <Badge variant="warning">In coda</Badge>;
  }

  if (status === "running") {
    return <Badge className="animate-pulse" variant="info">In corso</Badge>;
  }

  if (status === "cancelled") {
    return <Badge variant="neutral">Annullato</Badge>;
  }

  return <Badge variant="danger">Errore</Badge>;
}

function SyncTablePanel({
  title,
  copy,
  isEmpty,
  emptyTitle,
  emptyDescription,
  children,
}: {
  title: string;
  copy: string;
  isEmpty: boolean;
  emptyTitle: string;
  emptyDescription: string;
  children: ReactNode;
}) {
  return (
    <article className="panel-card overflow-hidden p-0">
      <div className="border-b border-gray-100 px-5 py-4">
        <p className="section-title">{title}</p>
        <p className="section-copy">{copy}</p>
      </div>
      {isEmpty ? (
        <div className="p-5">
          <EmptyState icon={SearchIcon} title={emptyTitle} description={emptyDescription} />
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="data-table">{children}</table>
        </div>
      )}
    </article>
  );
}

function ConnectorDetail({ label, value, detail }: { label: string; value: ReactNode; detail: ReactNode }) {
  return (
    <div className="rounded-lg border border-gray-100 bg-gray-50 p-4">
      <p className="label-caption">{label}</p>
      <p className="mt-2 text-sm font-medium text-gray-900">{value}</p>
      <p className="mt-1 text-xs text-gray-400">{detail}</p>
    </div>
  );
}

function SyncConnectorSections({
  capabilities,
  syncRuns,
  syncJobs,
  statusMessage,
  loadSyncContext,
}: Pick<SyncPageState, "capabilities" | "syncRuns" | "syncJobs" | "statusMessage" | "loadSyncContext">) {
  const latestJob = syncJobs[0];
  const jitterLabel = capabilities?.retry_jitter_enabled ? "Attivo" : "Disattivo";

  return (
    <>
      {capabilities ? (
        <div className="surface-grid">
          <MetricCard label="Host NAS" value={capabilities.host} sub={`${capabilities.username}@${capabilities.host}:${capabilities.port}`} />
          <MetricCard label="Retry" value={capabilities.retry_max_attempts} sub={`${capabilities.retry_strategy} · max ${capabilities.retry_max_delay_seconds}s`} />
          <MetricCard label="Jitter" value={jitterLabel} sub={`${Math.round(capabilities.retry_jitter_ratio * 100)}%`} />
          <MetricCard label="Run registrate" value={syncRuns.length} sub="Storico audit delle sincronizzazioni" />
        </div>
      ) : null}

      <article className="panel-card">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <p className="section-title">Stato connector</p>
            <p className="section-copy">Configurazione live sync e parametri runtime del backend.</p>
          </div>
          <button className="btn-secondary" type="button" onClick={() => void loadSyncContext()}>
            Aggiorna
          </button>
        </div>
        {capabilities ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <ConnectorDetail
              label="SSH"
              value={capabilities.ssh_configured ? "Configurato" : "Non configurato"}
              detail={<>Autenticazione: {capabilities.auth_mode}</>}
            />
            <ConnectorDetail
              label="Live sync"
              value={capabilities.supports_live_sync ? "Disponibile" : "Non disponibile"}
              detail={<>Profili {capabilities.live_sync_profiles.join(" / ")} · Timeout {capabilities.timeout_seconds}s</>}
            />
            <ConnectorDetail label="Backoff" value={capabilities.retry_strategy} detail={<>Base {capabilities.retry_base_delay_seconds}s</>} />
            <ConnectorDetail label="Jitter" value={jitterLabel} detail={<>{Math.round(capabilities.retry_jitter_ratio * 100)}%</>} />
          </div>
        ) : (
          <EmptyState
            icon={SearchIcon}
            title="Capabilities non disponibili"
            description="Impossibile leggere lo stato del connector dal backend."
          />
        )}
      </article>

      {statusMessage ? (
        <article className="panel-card">
          <div className="mb-4">
            <p className="section-title">Ultimo aggiornamento</p>
            <p className="section-copy">{statusMessage}</p>
          </div>
          {latestJob ? (
            <div className="surface-grid">
              <MetricCard label="Job" value={`#${latestJob.id}`} sub={`${latestJob.profile} · ${latestJob.status}`} />
              <MetricCard label="Snapshot" value={latestJob.snapshot_id ?? "—"} sub="Disponibile a completamento job" />
              <MetricCard label="Utenti" value={latestJob.persisted_users} sub="Persistiti nell'ultimo job" />
              <MetricCard label="Share" value={latestJob.persisted_shares} sub="Persistite nell'ultimo job" />
            </div>
          ) : null}
        </article>
      ) : null}
    </>
  );
}

function SyncJobsPanel({
  syncJobs,
  handleCancel,
  handleRetry,
}: Pick<SyncPageState, "syncJobs"> & Pick<ReturnType<typeof createSyncPageActions>, "handleCancel" | "handleRetry">) {
  return (
    <SyncTablePanel
      title="Coda e storico job"
      copy="Job asincroni eseguiti dal worker NAS con stato, durata e snapshot associato."
      isEmpty={syncJobs.length === 0}
      emptyTitle="Nessun job registrato"
      emptyDescription="Avvia una sincronizzazione per popolare la coda e lo storico dei job."
    >
      <thead>
        <tr>
          <th>Job</th>
          <th>Data avvio</th>
          <th>Stato</th>
          <th>Durata</th>
          <th>Modalità</th>
          <th>Trigger</th>
          <th>Source</th>
          <th>Snapshot</th>
          <th>Dettaglio</th>
          <th>Azioni</th>
        </tr>
      </thead>
      <tbody>
        {syncJobs.map((job) => {
          const durationMs =
            job.started_at && job.finished_at
              ? new Date(job.finished_at).getTime() - new Date(job.started_at).getTime()
              : null;
          return (
          <tr key={job.id}>
            <td>#{job.id}</td>
            <td>{formatDateTime(job.started_at ?? job.created_at)}</td>
            <td>{getSyncStatusBadge(job.status)}</td>
            <td>{formatDuration(durationMs)}</td>
            <td>{job.profile}</td>
            <td>{job.trigger_type}</td>
            <td>{job.source_label ?? "—"}</td>
            <td>{job.snapshot_id ?? "—"}</td>
            <td className="text-xs text-gray-400">
              Tentativi {job.attempt_count}/{job.max_attempts}
              <br />
              {job.error_detail ?? "Nessun errore"}
            </td>
            <td className="text-xs">
              <div className="flex flex-wrap gap-2">
                {(job.status === "pending" || job.status === "running") ? (
                  <button className="btn-secondary !px-2 !py-1" type="button" onClick={() => void handleCancel(job.id)}>
                    Annulla
                  </button>
                ) : null}
                {(job.status === "failed" || job.status === "cancelled" || job.status === "succeeded") ? (
                  <button className="btn-secondary !px-2 !py-1" type="button" onClick={() => void handleRetry(job.id)}>
                    Riprova
                  </button>
                ) : null}
              </div>
            </td>
          </tr>
        )})}
      </tbody>
    </SyncTablePanel>
  );
}

export default function SyncPage() {
  const sync = useSyncPageState();
  const actions = createSyncPageActions(sync);

  return (
    <ProtectedPage
      title="Sincronizzazione"
      description="Controllo operativo del connector Synology, esecuzione manuale e storico delle run."
      breadcrumb="Panoramica"
      topbarActions={
        <div className="flex items-center gap-2">
          <button
            className="btn-secondary"
            disabled={sync.activeProfile != null}
            onClick={() => void actions.handleSync("full")}
            type="button"
          >
            {sync.activeProfile === "full" ? "Full scan..." : "Full scan"}
          </button>
          <SyncButton
            loading={sync.activeProfile === "quick"}
            disabled={sync.activeProfile === "full"}
            label="Sync rapida"
            onClick={() => void actions.handleSync("quick")}
          />
        </div>
      }
    >
      {sync.error ? <p className="text-sm text-red-600">{sync.error}</p> : null}

      <SyncConnectorSections
        capabilities={sync.capabilities}
        syncRuns={sync.syncRuns}
        syncJobs={sync.syncJobs}
        statusMessage={sync.statusMessage}
        loadSyncContext={sync.loadSyncContext}
      />

      <SyncJobsPanel syncJobs={sync.syncJobs} handleCancel={actions.handleCancel} handleRetry={actions.handleRetry} />

      <SyncTablePanel
        title="Storico audit snapshot"
        copy="Run consolidate persistite a completamento del job worker."
        isEmpty={sync.syncRuns.length === 0}
        emptyTitle="Nessuna run audit registrata"
        emptyDescription="Le run vengono registrate quando un job termina."
      >
        <thead>
          <tr>
            <th>Data avvio</th>
            <th>Stato</th>
            <th>Durata</th>
            <th>Modalità</th>
            <th>Trigger</th>
            <th>Source</th>
            <th>Snapshot</th>
          </tr>
        </thead>
        <tbody>
          {sync.syncRuns.map((syncRun) => (
            <tr key={syncRun.id}>
              <td>{formatDateTime(syncRun.started_at)}</td>
              <td>{getSyncStatusBadge(syncRun.status)}</td>
              <td>{formatDuration(syncRun.duration_ms)}</td>
              <td>{syncRun.mode}</td>
              <td>{syncRun.trigger_type}</td>
              <td>{syncRun.source_label ?? "—"}</td>
              <td>{syncRun.snapshot_id ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </SyncTablePanel>
    </ProtectedPage>
  );
}
