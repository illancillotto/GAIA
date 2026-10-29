import { formatDateTime } from "@/lib/presentation";
import type { AnprJobTriggerResult, AnprSyncConfig } from "@/types/api";

export type ConfigFormState = {
  max_calls_per_day: number;
  job_enabled: boolean;
  job_cron: string;
  lookback_years: number;
  retry_not_found_days: number;
};

type NumericConfigField = "max_calls_per_day" | "lookback_years" | "retry_not_found_days";

type JobCounterField = "subjects_processed" | "deceased_found" | "errors" | "calls_used";

const JOB_COUNTERS: { label: string; field: JobCounterField }[] = [
  { label: "Soggetti verificati", field: "subjects_processed" },
  { label: "Deceduti trovati", field: "deceased_found" },
  { label: "Errori", field: "errors" },
  { label: "Chiamate usate", field: "calls_used" },
];

function clampFormNumber(rawValue: string, max: number): number {
  return Math.min(max, Math.max(1, Number(rawValue) || 1));
}

function hasRecordedRun(status: AnprJobTriggerResult | null): boolean {
  if (!status) {
    return false;
  }
  if (status.message === "job idle" && status.subjects_processed === 0 && status.deceased_found === 0 && status.errors === 0 && status.calls_used === 0) {
    return false;
  }
  return true;
}

function NumberField({
  label,
  field,
  max,
  formState,
  disabled,
  onUpdate,
}: {
  label: string;
  field: NumericConfigField;
  max: number;
  formState: ConfigFormState | null;
  disabled: boolean;
  onUpdate: (patch: Partial<ConfigFormState>) => void;
}) {
  return (
    <label className="block text-sm font-medium text-gray-700">
      {label}
      <input
        className="form-control mt-1"
        type="number"
        min={1}
        max={max}
        value={formState?.[field] ?? ""}
        onChange={(event) => onUpdate({ [field]: clampFormNumber(event.target.value, max) })}
        disabled={disabled}
      />
    </label>
  );
}

function AnprConfigFields({
  formState,
  jobEnabled,
  disabled,
  onUpdate,
}: {
  formState: ConfigFormState | null;
  jobEnabled: boolean;
  disabled: boolean;
  onUpdate: (patch: Partial<ConfigFormState>) => void;
}) {
  return (
    <div className="mt-5 grid gap-4 md:grid-cols-2">
      <NumberField
        label="Max chiamate/giorno"
        field="max_calls_per_day"
        max={10000}
        formState={formState}
        disabled={disabled}
        onUpdate={onUpdate}
      />

      <label className="flex items-center gap-3 rounded-xl border border-[#d8e2d8] bg-[#f8fbf7] px-4 py-3 text-sm font-medium text-gray-700 md:self-end">
        <input
          type="checkbox"
          checked={jobEnabled}
          onChange={(event) =>
            onUpdate({ job_enabled: event.target.checked })
          }
          disabled={disabled}
        />
        Job abilitato
      </label>

      <label className="block text-sm font-medium text-gray-700 md:col-span-2">
        Cron job
        <input
          className="form-control mt-1"
          type="text"
          placeholder="0 2 * * *"
          value={formState?.job_cron ?? ""}
          onChange={(event) =>
            onUpdate({ job_cron: event.target.value })
          }
          disabled={disabled}
        />
      </label>

      <NumberField
        label="Lookback anni"
        field="lookback_years"
        max={10}
        formState={formState}
        disabled={disabled}
        onUpdate={onUpdate}
      />

      <NumberField
        label="Retry not found (giorni)"
        field="retry_not_found_days"
        max={365}
        formState={formState}
        disabled={disabled}
        onUpdate={onUpdate}
      />
    </div>
  );
}

export function AnprConfigFormCard({
  config,
  formState,
  jobEnabled,
  isDirty,
  isLoading,
  isSaving,
  onUpdate,
  onSave,
}: {
  config: AnprSyncConfig | null;
  formState: ConfigFormState | null;
  jobEnabled: boolean;
  isDirty: boolean;
  isLoading: boolean;
  isSaving: boolean;
  onUpdate: (patch: Partial<ConfigFormState>) => void;
  onSave: () => Promise<void>;
}) {
  const fieldsDisabled = isLoading || isSaving;

  return (
    <article className="panel-card">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="section-title">Configurazione job</p>
          <p className="section-copy mt-1">Parametri operativi del job giornaliero di verifica decessi su PDND/ANPR.</p>
        </div>
        <a
          className="text-sm font-medium text-[#1D4E35] underline underline-offset-4"
          href="https://crontab.guru/"
          target="_blank"
          rel="noreferrer"
        >
          Apri crontab.guru
        </a>
      </div>

      <AnprConfigFields
        formState={formState}
        jobEnabled={jobEnabled}
        disabled={fieldsDisabled}
        onUpdate={onUpdate}
      />

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button
          className="btn-primary"
          type="button"
          onClick={() => void onSave()}
          disabled={fieldsDisabled || !formState || !isDirty}
        >
          {isSaving ? "Salvataggio..." : "Salva configurazione"}
        </button>
        <p className="text-sm text-gray-500">
          {config?.updated_at ? `Ultimo aggiornamento: ${formatDateTime(config.updated_at)}` : "Configurazione di default attiva."}
        </p>
      </div>
    </article>
  );
}

export function AnprJobStatusCard({
  jobStatus,
  jobEnabled,
  isLoading,
  isTriggering,
  onRefresh,
  onTrigger,
}: {
  jobStatus: AnprJobTriggerResult | null;
  jobEnabled: boolean;
  isLoading: boolean;
  isTriggering: boolean;
  onRefresh: () => Promise<void>;
  onTrigger: () => Promise<void>;
}) {
  return (
    <article className="panel-card">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="section-title">Stato job</p>
          <p className="section-copy mt-1">Monitoraggio dell’ultima esecuzione disponibile, con polling automatico ogni 30 secondi.</p>
        </div>
        <button
          className="btn-secondary"
          type="button"
          onClick={() => void onRefresh()}
          disabled={isLoading || isTriggering}
        >
          Aggiorna
        </button>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-[#d8e2d8] bg-[#f8fbf7] px-4 py-3 sm:col-span-2">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-gray-500">Ultima esecuzione</p>
          <p className="mt-1 text-sm text-gray-800">
            {hasRecordedRun(jobStatus) ? formatDateTime(jobStatus!.started_at) : "Nessuna esecuzione registrata"}
          </p>
          <p className="mt-1 text-xs text-gray-500">{jobStatus?.message ?? "Stato non disponibile"}</p>
        </div>
        {JOB_COUNTERS.map(({ label, field }) => (
          <div key={field} className="rounded-xl border border-gray-100 bg-white px-4 py-3">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-gray-500">{label}</p>
            <p className="mt-1 text-2xl font-semibold text-gray-900">{jobStatus?.[field] ?? 0}</p>
          </div>
        ))}
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button
          className="btn-primary"
          type="button"
          onClick={() => void onTrigger()}
          disabled={isLoading || isTriggering || !jobEnabled}
        >
          {isTriggering ? "Avvio in corso..." : "Esegui ora"}
        </button>
        {!jobEnabled ? (
          <p className="text-sm text-amber-700">Abilita il job per poter avviare l’esecuzione manuale.</p>
        ) : null}
      </div>
    </article>
  );
}
