"use client";

import { EmptyState } from "@/components/ui/empty-state";
import { SearchIcon } from "@/components/ui/icons";
import {
  ChainDetailAside,
  ChainQueueToolbar,
  formatDateTime,
  GovernanceBackfillOverview,
  GovernanceTuningSection,
  StatusBadge,
} from "./WikiConversationGovernanceSettingsSections";
import {
  createWikiGovernanceChainActions,
  createWikiGovernanceChainConsoleLoader,
  createWikiGovernanceFormActions,
  useWikiConversationGovernanceSettingsState,
  useWikiGovernanceBackfillPolling,
  useWikiGovernanceSettingsLoad,
} from "./useWikiConversationGovernanceSettingsData";

export function WikiConversationGovernanceSettingsPage() {
  const s = useWikiConversationGovernanceSettingsState();
  const loadChainConsole = createWikiGovernanceChainConsoleLoader(s);
  useWikiGovernanceSettingsLoad(s, loadChainConsole);
  useWikiGovernanceBackfillPolling(s, loadChainConsole);
  const formActions = createWikiGovernanceFormActions(s, loadChainConsole);
  const chainActions = createWikiGovernanceChainActions(s, loadChainConsole);

  if (s.error && !s.config && !s.loading) {
    return <EmptyState icon={SearchIcon} title="Configurazione governance non disponibile" description={s.error} />;
  }

  return (
    <div className="space-y-6">
      <section>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gray-400">Governance</p>
        <h2 className="mt-1 text-xl font-semibold text-gray-900">Impostazioni conversazioni Wiki</h2>
        <p className="mt-1 text-sm text-gray-500">Tuning soglie review e console operativa del backfill metriche conversazioni.</p>
      </section>

      <GovernanceTuningSection {...s} {...formActions} />

      <GovernanceBackfillOverview config={s.config} backfillJob={s.backfillJob} chainSummary={s.chainSummary} />

      <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
        <ChainQueueToolbar {...s} {...chainActions} />

        {s.backfillChains.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              icon={SearchIcon}
              title="Nessuna chain disponibile"
              description={s.chainSummary?.total_chains === 0 ? "Storico backfill vuoto o già pulito." : "Nessun risultato per i filtri correnti."}
            />
          </div>
        ) : (
          <div className="mt-4 grid gap-4 xl:grid-cols-[1.3fr_0.9fr]">
            <div className="space-y-3">
              {s.backfillChains.map((chain) => (
                <article key={chain.root_job_id} className="rounded-xl border border-gray-200 px-4 py-3 text-sm text-gray-600">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={chain.chain_status} />
                      <p className="font-medium text-gray-900">Chain {chain.items.length} tentativi</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void chainActions.handleSelectChain(chain.root_job_id)}
                      className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700"
                    >
                      {s.selectedChainId === chain.root_job_id ? "Dettaglio aperto" : "Apri dettaglio"}
                    </button>
                  </div>
                  <p className="mt-2 text-xs text-gray-500">
                    Root {chain.root_job_id.slice(0, 8)} · retry {chain.retry_count_total} · owner {chain.latest_job.requested_by}
                  </p>
                  <p className="mt-1 text-xs text-gray-500">
                    Ultimo periodo {chain.latest_job.start_date} → {chain.latest_job.end_date} · creato {formatDateTime(chain.latest_job.created_at)}
                  </p>
                </article>
              ))}
            </div>

            <ChainDetailAside
              selectedChain={s.selectedChain}
              retryingJobId={s.retryingJobId}
              queueingBackfill={s.queueingBackfill}
              savingRules={s.savingRules}
              clearingHistory={s.clearingHistory}
              handleRetry={chainActions.handleRetry}
            />
          </div>
        )}
      </section>

      {s.error ? <article className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{s.error}</article> : null}
    </div>
  );
}
