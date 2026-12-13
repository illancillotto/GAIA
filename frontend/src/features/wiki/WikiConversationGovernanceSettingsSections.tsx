import type { ChangeEvent, ReactNode } from "react";

import { EmptyState } from "@/components/ui/empty-state";
import { SearchIcon } from "@/components/ui/icons";
import type {
  WikiConversationGovernanceSettingsState,
  WikiGovernanceChainActions,
  WikiGovernanceFormActions,
} from "./useWikiConversationGovernanceSettingsData";

const CHAIN_STATUS_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: "all", label: "Tutti" },
  { value: "pending", label: "pending" },
  { value: "running", label: "running" },
  { value: "completed", label: "completed" },
  { value: "failed", label: "failed" },
];

const CHAIN_ACTIVE_RETRY_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: "all", label: "Tutti" },
  { value: "active", label: "Si" },
  { value: "inactive", label: "No" },
];

const CHAIN_SORT_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: "failed_first", label: "Failed first" },
  { value: "latest_created_desc", label: "Piu recenti" },
  { value: "retry_count_desc", label: "Piu tentativi" },
  { value: "oldest_active_first", label: "Attive piu vecchie" },
];

export function formatDateTime(value: string | null): string {
  if (!value) {
    return "n/d";
  }
  return new Intl.DateTimeFormat("it-IT", { dateStyle: "short", timeStyle: "short" }).format(new Date(value));
}

function getStatusBadgeClass(status: string): string {
  if (status === "failed") {
    return "bg-rose-100 text-rose-700";
  }
  if (status === "running") {
    return "bg-amber-100 text-amber-700";
  }
  if (status === "pending") {
    return "bg-sky-100 text-sky-700";
  }
  return "bg-emerald-100 text-emerald-700";
}

export function StatusBadge({ status }: { status: string }) {
  return <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${getStatusBadgeClass(status)}`}>{status}</span>;
}

function KpiCard({ label, value }: { label: string; value: string }) {
  return (
    <article className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gray-400">{label}</p>
      <p className="mt-2 text-2xl font-semibold text-gray-900">{value}</p>
    </article>
  );
}

function GovernanceField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="space-y-1 text-sm text-gray-700">
      <span>{label}</span>
      {children}
    </label>
  );
}

function GovernanceInput({
  label,
  type,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  type?: "date";
  value: string;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
  placeholder?: string;
}) {
  return (
    <GovernanceField label={label}>
      <input type={type} className="w-full rounded-xl border border-gray-200 px-3 py-2" value={value} onChange={onChange} placeholder={placeholder} />
    </GovernanceField>
  );
}

function GovernanceSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (event: ChangeEvent<HTMLSelectElement>) => void;
  options: ReadonlyArray<{ value: string; label: string }>;
}) {
  return (
    <GovernanceField label={label}>
      <select className="w-full rounded-xl border border-gray-200 px-3 py-2" value={value} onChange={onChange}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
    </GovernanceField>
  );
}

function GovernanceFormCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <article className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gray-400">{title}</p>
      <div className="mt-4 grid gap-4">{children}</div>
    </article>
  );
}

type TuningSectionProps = Pick<
  WikiConversationGovernanceSettingsState,
  | "fallbackThreshold"
  | "setFallbackThreshold"
  | "noMatchThreshold"
  | "setNoMatchThreshold"
  | "latencyThreshold"
  | "setLatencyThreshold"
  | "startDate"
  | "setStartDate"
  | "endDate"
  | "setEndDate"
  | "dataCompleteFrom"
  | "setDataCompleteFrom"
  | "savingRules"
  | "queueingBackfill"
> &
  Pick<WikiGovernanceFormActions, "handleSaveRules" | "handleBackfill">;

export function GovernanceTuningSection({
  fallbackThreshold,
  setFallbackThreshold,
  noMatchThreshold,
  setNoMatchThreshold,
  latencyThreshold,
  setLatencyThreshold,
  startDate,
  setStartDate,
  endDate,
  setEndDate,
  dataCompleteFrom,
  setDataCompleteFrom,
  savingRules,
  queueingBackfill,
  handleSaveRules,
  handleBackfill,
}: TuningSectionProps) {
  return (
    <section className="grid gap-4 xl:grid-cols-2">
      <GovernanceFormCard title="Tuning soglie">
        <GovernanceInput label="Fallback heavy threshold" value={fallbackThreshold} onChange={(event) => setFallbackThreshold(event.target.value)} />
        <GovernanceInput label="No match repeated threshold" value={noMatchThreshold} onChange={(event) => setNoMatchThreshold(event.target.value)} />
        <GovernanceInput label="High latency threshold (ms)" value={latencyThreshold} onChange={(event) => setLatencyThreshold(event.target.value)} />
        <button type="button" onClick={() => void handleSaveRules()} className="rounded-xl bg-[#1D4E35] px-4 py-2 text-sm font-medium text-white" disabled={savingRules || queueingBackfill}>
          {savingRules ? "Salvataggio..." : "Salva soglie"}
        </button>
      </GovernanceFormCard>

      <GovernanceFormCard title="Accoda backfill">
        <GovernanceInput label="Start date" type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
        <GovernanceInput label="End date" type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} />
        <GovernanceInput label="Data complete from" type="date" value={dataCompleteFrom} onChange={(event) => setDataCompleteFrom(event.target.value)} />
        <button type="button" onClick={() => void handleBackfill()} className="rounded-xl bg-gray-900 px-4 py-2 text-sm font-medium text-white" disabled={queueingBackfill || savingRules}>
          {queueingBackfill ? "Accodamento..." : "Accoda backfill"}
        </button>
      </GovernanceFormCard>
    </section>
  );
}

export function GovernanceBackfillOverview({
  config,
  backfillJob,
  chainSummary,
}: Pick<WikiConversationGovernanceSettingsState, "config" | "backfillJob" | "chainSummary">) {
  return (
    <>
      <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm text-sm text-gray-600">
        <p>Data complete from: <span className="font-medium text-gray-900">{config?.data_complete_from ?? "non marcata"}</span></p>
        <p className="mt-1">Ultimo backfill: <span className="font-medium text-gray-900">{formatDateTime(config?.last_backfill_at ?? null)}</span></p>
        <p className="mt-1">Ultimo update config: <span className="font-medium text-gray-900">{config?.updated_by ?? "n/d"}</span></p>
      </section>

      {backfillJob ? (
        <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm text-sm text-gray-600">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gray-400">Job attuale</p>
            <StatusBadge status={backfillJob.status} />
          </div>
          <p className="mt-3">Periodo: <span className="font-medium text-gray-900">{backfillJob.start_date} → {backfillJob.end_date}</span></p>
          <p className="mt-1">Progresso: <span className="font-medium text-gray-900">{backfillJob.progress_completed_days}/{backfillJob.progress_total_days} giorni ({backfillJob.progress_percent}%)</span></p>
          <p className="mt-1">Messaggio: <span className="font-medium text-gray-900">{backfillJob.progress_message ?? "n/d"}</span></p>
          {backfillJob.queue_position ? <p className="mt-1">Posizione coda: <span className="font-medium text-gray-900">{backfillJob.queue_position}</span></p> : null}
          {backfillJob.error_detail ? <p className="mt-1 text-rose-700">Errore: {backfillJob.error_detail}</p> : null}
        </section>
      ) : null}

      <section className="space-y-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gray-400">Chain summary</p>
          <h3 className="mt-1 text-lg font-semibold text-gray-900">Queue e storico backfill</h3>
        </div>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <KpiCard label="Chain totali" value={String(chainSummary?.total_chains ?? 0)} />
          <KpiCard label="Failed" value={String(chainSummary?.failed_chains ?? 0)} />
          <KpiCard label="Retry attivo" value={String(chainSummary?.chains_with_active_retry ?? 0)} />
          <KpiCard label="Completed" value={String(chainSummary?.completed_chains ?? 0)} />
          <KpiCard label="Retry medi" value={String(chainSummary?.avg_retries_per_chain ?? 0)} />
          <KpiCard
            label="Piu vecchia attiva"
            value={chainSummary?.oldest_active_chain_created_at ? formatDateTime(chainSummary.oldest_active_chain_created_at) : "n/d"}
          />
        </div>
      </section>
    </>
  );
}

type ChainQueueToolbarProps = Pick<
  WikiConversationGovernanceSettingsState,
  | "clearingHistory"
  | "queueingBackfill"
  | "savingRules"
  | "retryingJobId"
  | "chainStatusFilter"
  | "setChainStatusFilter"
  | "chainOwnerFilter"
  | "setChainOwnerFilter"
  | "chainActiveRetryFilter"
  | "setChainActiveRetryFilter"
  | "chainSortBy"
  | "setChainSortBy"
  | "backfillChains"
> &
  Pick<WikiGovernanceChainActions, "handleResetFilters" | "handleClearHistory">;

export function ChainQueueToolbar({
  clearingHistory,
  queueingBackfill,
  savingRules,
  retryingJobId,
  chainStatusFilter,
  setChainStatusFilter,
  chainOwnerFilter,
  setChainOwnerFilter,
  chainActiveRetryFilter,
  setChainActiveRetryFilter,
  chainSortBy,
  setChainSortBy,
  backfillChains,
  handleResetFilters,
  handleClearHistory,
}: ChainQueueToolbarProps) {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gray-400">Chain queue</p>
          <p className="mt-1 text-sm text-gray-500">Filtri e ordinamenti lato backend, senza ricostruzioni locali.</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleResetFilters}
            className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700"
          >
            Reset filtri
          </button>
          <button
            type="button"
            onClick={() => void handleClearHistory()}
            className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700"
            disabled={clearingHistory || queueingBackfill || savingRules || retryingJobId !== null}
          >
            {clearingHistory ? "Pulizia..." : "Pulisci storico"}
          </button>
        </div>
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-5">
        <GovernanceSelect label="Stato chain" value={chainStatusFilter} onChange={(event) => setChainStatusFilter(event.target.value)} options={CHAIN_STATUS_OPTIONS} />
        <GovernanceInput label="Owner" value={chainOwnerFilter} onChange={(event) => setChainOwnerFilter(event.target.value)} placeholder="admin" />
        <GovernanceSelect label="Retry attivo" value={chainActiveRetryFilter} onChange={(event) => setChainActiveRetryFilter(event.target.value)} options={CHAIN_ACTIVE_RETRY_OPTIONS} />
        <GovernanceSelect label="Ordina per" value={chainSortBy} onChange={(event) => setChainSortBy(event.target.value)} options={CHAIN_SORT_OPTIONS} />
        <div className="flex items-end text-xs text-gray-500">
          <p>{backfillChains.length > 0 ? `${backfillChains.length} chain visibili` : "Nessuna chain caricata"}</p>
        </div>
      </div>
    </>
  );
}

type ChainDetailAsideProps = Pick<
  WikiConversationGovernanceSettingsState,
  "selectedChain" | "retryingJobId" | "queueingBackfill" | "savingRules" | "clearingHistory"
> &
  Pick<WikiGovernanceChainActions, "handleRetry">;

export function ChainDetailAside({
  selectedChain,
  retryingJobId,
  queueingBackfill,
  savingRules,
  clearingHistory,
  handleRetry,
}: ChainDetailAsideProps) {
  return (
    <aside className="rounded-xl border border-dashed border-gray-300 p-4">
      {selectedChain ? (
        <div className="space-y-4 text-sm text-gray-600">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={selectedChain.chain_status} />
              <p className="font-medium text-gray-900">Dettaglio chain {selectedChain.root_job_id.slice(0, 8)}</p>
            </div>
            <p className="mt-2 text-xs text-gray-500">
              Retry totali {selectedChain.retry_count_total} · attiva {selectedChain.has_active_retry ? "si" : "no"}
            </p>
            <p className="mt-1 text-xs text-gray-500">Prima creazione {formatDateTime(selectedChain.oldest_created_at)}</p>
          </div>

          <div className="rounded-xl bg-gray-50 p-3">
            <p className="font-medium text-gray-900">Ultimo tentativo</p>
            <p className="mt-1">Periodo {selectedChain.latest_job.start_date} → {selectedChain.latest_job.end_date}</p>
            <p className="mt-1">Creato {formatDateTime(selectedChain.latest_job.created_at)}</p>
            <p className="mt-1">Start {formatDateTime(selectedChain.latest_job.started_at)}</p>
            <p className="mt-1">Fine {formatDateTime(selectedChain.latest_job.finished_at)}</p>
            <p className="mt-1">Messaggio {selectedChain.latest_job.progress_message ?? "n/d"}</p>
            {selectedChain.latest_job.error_detail ? <p className="mt-1 text-rose-700">{selectedChain.latest_job.error_detail}</p> : null}
            {selectedChain.latest_job.status === "failed" ? (
              <button
                type="button"
                onClick={() => void handleRetry(selectedChain.latest_job.id, selectedChain.root_job_id)}
                className="mt-3 rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700"
                disabled={retryingJobId !== null || queueingBackfill || savingRules || clearingHistory}
              >
                {retryingJobId === selectedChain.latest_job.id ? "Riaccodamento..." : "Riprova ultimo tentativo"}
              </button>
            ) : null}
          </div>

          <div className="space-y-3 border-l border-gray-200 pl-4">
            {selectedChain.items.map((item) => (
              <div key={item.id}>
                <p>
                  <span className="font-medium text-gray-900">Tentativo {item.retry_count + 1}</span>
                  {" · "}
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${getStatusBadgeClass(item.status)}`}>{item.status}</span>
                </p>
                <p className="mt-1 text-xs text-gray-500">
                  {item.start_date} → {item.end_date} · {formatDateTime(item.created_at)} · {item.requested_by}
                </p>
                <p className="mt-1 text-xs text-gray-500">
                  {item.parent_job_id ? `retry di ${item.parent_job_id.slice(0, 8)}` : "job iniziale"}
                  {item.queue_position ? ` · coda ${item.queue_position}` : ""}
                  {item.is_latest_attempt ? " · tentativo corrente" : ""}
                </p>
                {item.error_detail ? <p className="mt-1 text-xs text-rose-700">{item.error_detail}</p> : null}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <EmptyState icon={SearchIcon} title="Dettaglio chain" description="Apri una chain dalla lista per vedere i tentativi e il retry mirato." />
      )}
    </aside>
  );
}
