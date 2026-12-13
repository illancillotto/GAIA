"use client";

import {
  ModuleWorkspaceHero,
  ModuleWorkspaceKpiRow,
  ModuleWorkspaceKpiTile,
  ModuleWorkspaceNoticeCard,
} from "@/components/layout/module-workspace-hero";
import { EmptyState } from "@/components/ui/empty-state";
import { RefreshIcon } from "@/components/ui/icons";

import { SyncJobCard } from "./presenze-sync-job-card";
import { AutoSyncPanel, NewSyncPanel } from "./presenze-sync-panels";
import {
  createAutoSyncActions,
  createSyncArtifactActions,
  createSyncJobActions,
  usePresenzeSyncDerived,
  usePresenzeSyncState,
} from "./use-presenze-sync-workspace";

export function PresenzeSyncWorkspace({ embedded = false }: { embedded?: boolean } = {}) {
  const state = usePresenzeSyncState();
  const derived = usePresenzeSyncDerived(state);
  const autoSyncActions = createAutoSyncActions(state);
  const jobActions = createSyncJobActions(state);
  const artifactActions = createSyncArtifactActions(state);

  return (
    <div className={embedded ? "space-y-6" : "space-y-8"}>
        <ModuleWorkspaceHero
          badge={<>Worker live</>}
          title="Avvia una sync collaboratori su processo separato e monitora import automatico e diagnostica."
          description="Il backend accoda un job persistente, avvia un worker Python separato, accede al portale con le credenziali salvate e importa il JSON nel database GAIA."
          actions={
            <>
              <ModuleWorkspaceNoticeCard
                title={derived.activeJob ? `Job attivo: ${derived.activeJob.status}` : "Nessun job attivo"}
                description={derived.activeJob ? `${derived.activeJob.id} · periodo ${derived.activeJob.period_start} / ${derived.activeJob.period_end}` : "Puoi avviare una nuova sync live dal pannello sotto."}
                tone={derived.activeJob ? "warning" : "neutral"}
              />
              <ModuleWorkspaceNoticeCard
                title="Credenziale selezionata"
                description={
                  state.credentialId
                    ? (() => {
                        const selectedCredential = state.credentials.find((credential) => String(credential.id) === state.credentialId);
                        return selectedCredential ? `${selectedCredential.label} · ${selectedCredential.username}` : "Credenziale pronta";
                      })()
                    : "Seleziona una credenziale attiva per avviare il worker."
                }
                tone="info"
              />
            </>
          }
        >
          <ModuleWorkspaceKpiRow>
            <ModuleWorkspaceKpiTile label="Job totali" value={state.jobs.length} hint="Storico sync" />
            <ModuleWorkspaceKpiTile label="Completati" value={derived.completedJobs} hint="Run con import riuscito" variant="emerald" />
            <ModuleWorkspaceKpiTile label="Falliti" value={derived.failedJobs} hint="Richiedono verifica o retry" variant="amber" />
            <ModuleWorkspaceKpiTile label="Credenziali attive" value={derived.activeCredentials.length} hint="Vault giornaliere" />
          </ModuleWorkspaceKpiRow>
        </ModuleWorkspaceHero>

        {state.error ? <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{state.error}</div> : null}
        {state.success ? <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{state.success}</div> : null}

        <AutoSyncPanel {...state} {...derived} {...autoSyncActions} />

        <NewSyncPanel {...state} {...jobActions} />

        <article className="panel-card">
          <div className="mb-4">
            <p className="section-title">Storico job sync</p>
            <p className="section-copy">Monitor periodi, artefatti JSON, esito import e tentativi worker. Aggiornamento automatico ogni 10 secondi.</p>
          </div>
          {state.jobs.length === 0 ? (
            <EmptyState icon={RefreshIcon} title="Nessun job disponibile" description="Avvia la prima sync live per popolare il monitor." />
          ) : (
            <div className="space-y-3">
              {state.jobs.map((job) => (
                <SyncJobCard key={job.id} job={job} {...state} {...jobActions} {...artifactActions} />
              ))}
            </div>
          )}
        </article>
    </div>
  );
}
