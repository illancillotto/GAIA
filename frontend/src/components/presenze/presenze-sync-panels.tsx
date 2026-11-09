import type { ReactNode } from "react";

import { formatDateTime } from "./presenze-sync-helpers";
import type {
  PresenzeSyncAutoSyncActions,
  PresenzeSyncDerived,
  PresenzeSyncJobActions,
  PresenzeSyncState,
} from "./use-presenze-sync-workspace";

function CredentialOptions({ credentials }: Pick<PresenzeSyncState, "credentials">) {
  return (
    <>
      {credentials.map((credential) => (
        <option key={credential.id} value={credential.id} disabled={!credential.active}>
          {credential.label} · {credential.username} {credential.active ? "" : "(disattiva)"}
        </option>
      ))}
    </>
  );
}

function AutoSyncInfoTile({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-gray-100 bg-gray-50 px-4 py-3 text-sm text-gray-700">
      <p className="font-semibold text-gray-900">{title}</p>
      <p className="mt-1">{children}</p>
      <p className="mt-1 text-xs text-gray-500">{hint}</p>
    </div>
  );
}

type AutoSyncPanelProps = Pick<PresenzeSyncState, "autoSyncConfig" | "credentials" | "isSavingAutoSync"> &
  Pick<PresenzeSyncDerived, "autoSyncCredential"> &
  PresenzeSyncAutoSyncActions;

export function AutoSyncPanel({
  autoSyncConfig,
  credentials,
  isSavingAutoSync,
  autoSyncCredential,
  handleToggleAutoSync,
  handleAutoSyncCredentialChange,
}: AutoSyncPanelProps) {
  return (
    <article className="panel-card space-y-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p className="section-title">Sync automatico</p>
          <p className="section-copy">
            Mantiene il dato giornaliere aggiornato senza dover lanciare ogni volta una sync manuale. Il sistema usa gli stessi job della sync live e li esegue tre volte al giorno.
          </p>
        </div>
        <div
          className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${
            autoSyncConfig?.job_enabled ? "bg-emerald-100 text-emerald-700" : "bg-gray-100 text-gray-700"
          }`}
        >
          {autoSyncConfig?.job_enabled ? "Automatico attivo" : "Automatico disattivo"}
        </div>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <label className="block text-sm font-medium text-gray-700">
          Credenziale automatica
          <select
            className="form-control mt-1"
            value={autoSyncConfig?.credential_id != null ? String(autoSyncConfig.credential_id) : ""}
            onChange={(event) => handleAutoSyncCredentialChange(event.target.value)}
            disabled={isSavingAutoSync}
          >
            <option value="">Seleziona credenziale</option>
            <CredentialOptions credentials={credentials} />
          </select>
        </label>
        <AutoSyncInfoTile title="Orari fissi" hint={`Timezone ${autoSyncConfig?.schedule_timezone ?? "Europe/Rome"}`}>
          {autoSyncConfig?.schedule_times.join(" · ") ?? "06:00 · 12:00 · 18:00"}
        </AutoSyncInfoTile>
        <AutoSyncInfoTile title="Credenziale in uso" hint="Se attivi il toggle, verrà usata questa credenziale.">
          {autoSyncCredential ? `${autoSyncCredential.label} · ${autoSyncCredential.username}` : "Non impostata"}
        </AutoSyncInfoTile>
        <AutoSyncInfoTile title="Ultima modifica" hint="Configurazione persistente lato backend.">
          {formatDateTime(autoSyncConfig?.updated_at)}
        </AutoSyncInfoTile>
      </div>
      <div className="flex flex-wrap gap-3">
        <button
          className={autoSyncConfig?.job_enabled ? "btn-secondary" : "btn-primary"}
          type="button"
          onClick={() => void handleToggleAutoSync(!(autoSyncConfig?.job_enabled ?? false))}
          disabled={isSavingAutoSync}
        >
          {isSavingAutoSync
            ? "Salvataggio..."
            : autoSyncConfig?.job_enabled
              ? "Disattiva sync automatica"
              : "Attiva sync automatica"}
        </button>
      </div>
    </article>
  );
}

type NewSyncPanelProps = Pick<
  PresenzeSyncState,
  | "year"
  | "setYear"
  | "month"
  | "setMonth"
  | "credentialId"
  | "setCredentialId"
  | "credentials"
  | "collaboratorLimit"
  | "setCollaboratorLimit"
  | "isSubmitting"
> &
  Pick<PresenzeSyncJobActions, "handleCreateJob">;

export function NewSyncPanel({
  year,
  setYear,
  month,
  setMonth,
  credentialId,
  setCredentialId,
  credentials,
  collaboratorLimit,
  setCollaboratorLimit,
  isSubmitting,
  handleCreateJob,
}: NewSyncPanelProps) {
  return (
    <article className="panel-card space-y-5">
      <div>
        <p className="section-title">Nuova sync live</p>
        <p className="section-copy">La run usa le credenziali cifrate salvate nel vault, esegue lo scraping automatico del cartellino collaboratori e importa il JSON standard in GAIA.</p>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <label className="block text-sm font-medium text-gray-700">
          Anno
          <input className="form-control mt-1" value={year} onChange={(event) => setYear(event.target.value)} />
        </label>
        <label className="block text-sm font-medium text-gray-700">
          Mese
          <input className="form-control mt-1" value={month} onChange={(event) => setMonth(event.target.value)} />
        </label>
        <label className="block text-sm font-medium text-gray-700">
          Credenziale portale
          <select className="form-control mt-1" value={credentialId} onChange={(event) => setCredentialId(event.target.value)}>
            <CredentialOptions credentials={credentials} />
          </select>
        </label>
        <label className="block text-sm font-medium text-gray-700">
          Limite collaboratori
          <input className="form-control mt-1" value={collaboratorLimit} onChange={(event) => setCollaboratorLimit(event.target.value)} placeholder="Vuoto = tutti" />
        </label>
      </div>
      <div className="flex flex-wrap gap-3">
        <button className="btn-primary" type="button" onClick={() => void handleCreateJob()} disabled={isSubmitting || !credentialId}>
          {isSubmitting ? "Avvio..." : "Avvia sync live"}
        </button>
      </div>
    </article>
  );
}
