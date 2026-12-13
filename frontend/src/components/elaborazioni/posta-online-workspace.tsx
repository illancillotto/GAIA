"use client";

import type { Dispatch, SetStateAction } from "react";

import { ProtectedPage } from "@/components/app/protected-page";
import {
  ElaborazioneHero,
  ElaborazioneMiniStat,
  ElaborazioneNoticeCard,
  ElaborazionePanelHeader,
} from "@/components/elaborazioni/module-chrome";
import {
  createPostaOnlineActions,
  usePostaOnlineWorkspaceState,
} from "@/components/elaborazioni/use-posta-online-workspace";
import type { CredentialForm, PostaOnlineWorkspaceState } from "@/components/elaborazioni/use-posta-online-workspace";
import { EmptyState } from "@/components/ui/empty-state";
import { CheckIcon, DocumentIcon, LockIcon, RefreshIcon } from "@/components/ui/icons";
import { formatDateTime } from "@/lib/presentation";
import type { PostaOnlineCredential, PostaOnlineRegisteredMailSyncJob, PostaOnlineRegisteredMailSyncJobResult } from "@/types/api";

type PostaOnlineWorkspaceProps = {
  embedded?: boolean;
};

function formatJobStatus(status: string): string {
  if (status === "pending") return "In coda";
  if (status === "queued_resume") return "Ripresa in coda";
  if (status === "paused") return "Ripresa sospesa";
  if (status === "processing") return "In esecuzione";
  if (status === "succeeded") return "Completato";
  if (status === "completed_with_errors") return "Completato con anomalie";
  if (status === "failed") return "Fallito";
  return status;
}

function jobStatusClassName(status: string): string {
  if (status === "succeeded") return "border-emerald-200 bg-emerald-50 text-emerald-700";
  if (status === "completed_with_errors" || status === "queued_resume" || status === "paused" || status === "processing" || status === "pending") {
    return "border-amber-200 bg-amber-50 text-amber-700";
  }
  if (status === "failed") return "border-red-200 bg-red-50 text-red-700";
  return "border-gray-200 bg-gray-50 text-gray-600";
}

function getJobResult(job: PostaOnlineRegisteredMailSyncJob): PostaOnlineRegisteredMailSyncJobResult | null {
  if (!job.result_json || Array.isArray(job.result_json) || typeof job.result_json !== "object") {
    return null;
  }
  return job.result_json as PostaOnlineRegisteredMailSyncJobResult;
}

type PostaOnlineActions = ReturnType<typeof createPostaOnlineActions>;

type CredentialListProps = {
  credentials: PostaOnlineCredential[];
  busy: string | null;
  handleTestCredential: PostaOnlineActions["handleTestCredential"];
  handleToggleCredential: PostaOnlineActions["handleToggleCredential"];
  handleDeleteCredential: PostaOnlineActions["handleDeleteCredential"];
};

function CredentialList({
  credentials,
  busy,
  handleTestCredential,
  handleToggleCredential,
  handleDeleteCredential,
}: CredentialListProps) {
  return credentials.length === 0 ? (
    <EmptyState icon={LockIcon} title="Nessuna credenziale Poste" description="Aggiungi username e password per accodare test login e import raccomandate dal worker." />
  ) : (
    <div className="space-y-3">
      {credentials.map((credential) => (
        <div key={credential.id} className="rounded-2xl border border-gray-200 bg-[#fbfcfb] p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-semibold text-gray-900">{credential.label}</p>
              <p className="text-sm text-gray-600">{credential.username}</p>
              <p className="mt-1 text-xs text-gray-500">
                Delay {credential.min_delay_ms}-{credential.max_delay_ms} ms · ultimo uso {credential.last_used_at ? formatDateTime(credential.last_used_at) : "mai"}
              </p>
              {credential.last_error ? <p className="mt-2 text-sm text-red-600">{credential.last_error}</p> : null}
            </div>
            <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${credential.active ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-gray-200 bg-gray-100 text-gray-600"}`}>
              {credential.active ? "Attiva" : "Disattiva"}
            </span>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button className="btn-secondary" disabled={busy === `test-${credential.id}`} onClick={() => void handleTestCredential(credential)} type="button">
              {busy === `test-${credential.id}` ? "Accodo..." : "Test login"}
            </button>
            <button className="btn-secondary" disabled={busy === `toggle-${credential.id}`} onClick={() => void handleToggleCredential(credential)} type="button">
              {credential.active ? "Disattiva" : "Attiva"}
            </button>
            <button className="rounded-2xl border border-red-200 px-3 py-2 text-sm font-semibold text-red-700 transition hover:bg-red-50" disabled={busy === `delete-${credential.id}`} onClick={() => void handleDeleteCredential(credential.id)} type="button">
              Elimina
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

type CredentialsPanelProps = CredentialListProps & {
  form: CredentialForm;
  setForm: Dispatch<SetStateAction<CredentialForm>>;
  canCreateCredential: PostaOnlineWorkspaceState["canCreateCredential"];
  handleCreateCredential: PostaOnlineActions["handleCreateCredential"];
};

function CredentialsPanel({
  form,
  setForm,
  canCreateCredential,
  busy,
  handleCreateCredential,
  credentials,
  handleTestCredential,
  handleToggleCredential,
  handleDeleteCredential,
}: CredentialsPanelProps) {
  return (
    <section className="overflow-hidden rounded-[24px] border border-[#d9dfd6] bg-white shadow-sm">
      <ElaborazionePanelHeader
        badge="Credenziali"
        title="Accesso Poste Online"
        description="Poste richiede solo username e password. Il test login viene eseguito dal worker e non scarica dati."
      />
      <div className="space-y-5 p-6">
        <form className="grid gap-3" onSubmit={handleCreateCredential}>
          <input
            className="input"
            onChange={(event) => setForm((current) => ({ ...current, label: event.target.value }))}
            placeholder="Etichetta"
            value={form.label}
          />
          <input
            className="input"
            onChange={(event) => setForm((current) => ({ ...current, username: event.target.value }))}
            placeholder="Username Poste"
            value={form.username}
          />
          <input
            className="input"
            onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))}
            placeholder="Password"
            type="password"
            value={form.password}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-medium text-gray-700">
              Delay minimo ms
              <input
                className="input mt-1"
                min={1000}
                onChange={(event) => setForm((current) => ({ ...current, minDelayMs: event.target.value }))}
                type="number"
                value={form.minDelayMs}
              />
            </label>
            <label className="text-sm font-medium text-gray-700">
              Delay massimo ms
              <input
                className="input mt-1"
                min={1000}
                onChange={(event) => setForm((current) => ({ ...current, maxDelayMs: event.target.value }))}
                type="number"
                value={form.maxDelayMs}
              />
            </label>
          </div>
          <button className="btn-primary" disabled={!canCreateCredential || busy === "create-credential"} type="submit">
            {busy === "create-credential" ? "Salvataggio..." : "Salva credenziale"}
          </button>
        </form>

        <CredentialList
          credentials={credentials}
          busy={busy}
          handleTestCredential={handleTestCredential}
          handleToggleCredential={handleToggleCredential}
          handleDeleteCredential={handleDeleteCredential}
        />
      </div>
    </section>
  );
}

type JobsTableProps = {
  jobs: PostaOnlineRegisteredMailSyncJob[];
  busy: string | null;
  handleRerunJob: PostaOnlineActions["handleRerunJob"];
};

function JobsTable({ jobs, busy, handleRerunJob }: JobsTableProps) {
  return jobs.length === 0 ? (
    <EmptyState icon={DocumentIcon} title="Nessun job Poste" description="Accoda un test login o un import raccomandate per iniziare il monitoraggio." />
  ) : (
    <div className="overflow-x-auto">
      <table className="min-w-full divide-y divide-gray-200 text-sm">
        <thead className="bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
          <tr>
            <th className="px-4 py-3">Job</th>
            <th className="px-4 py-3">Stato</th>
            <th className="px-4 py-3">Risultato</th>
            <th className="px-4 py-3">Aggiornato</th>
            <th className="px-4 py-3"></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {jobs.map((job) => {
            const result = getJobResult(job);
            return (
              <tr key={job.id}>
                <td className="px-4 py-3 font-medium text-gray-900">
                  #{job.id} · {job.mode === "credential_test" ? "Test login" : "Import raccomandate"}
                </td>
                <td className="px-4 py-3">
                  <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${jobStatusClassName(job.status)}`}>
                    {formatJobStatus(job.status)}
                  </span>
                </td>
                <td className="px-4 py-3 text-gray-600">
                  {job.error_detail ??
                    (result?.records_matched != null
                      ? `${result.records_matched} match · ${result.records_unmatched ?? 0} non associati · ${result.records_ambiguous ?? 0} ambigui`
                      : result?.ok === true
                        ? "Login verificato"
                        : "—")}
                </td>
                <td className="px-4 py-3 text-gray-500">{formatDateTime(job.updated_at)}</td>
                <td className="px-4 py-3 text-right">
                  {job.mode === "registered_mails" && ["failed", "completed_with_errors", "succeeded", "paused"].includes(job.status) ? (
                    <button className="btn-secondary" disabled={busy === `rerun-${job.id}`} onClick={() => void handleRerunJob(job.id)} type="button">
                      Rilancia
                    </button>
                  ) : job.status === "succeeded" && job.mode === "credential_test" ? (
                    <CheckIcon className="inline h-5 w-5 text-emerald-600" />
                  ) : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

type RegisteredMailPanelProps = JobsTableProps & {
  loadData: PostaOnlineWorkspaceState["loadData"];
  credentials: PostaOnlineCredential[];
  selectedCredentialId: string;
  setSelectedCredentialId: Dispatch<SetStateAction<string>>;
  selectedCredential: PostaOnlineCredential | null;
  handleCreateRegisteredMailJob: PostaOnlineActions["handleCreateRegisteredMailJob"];
  latestCredentialTest: PostaOnlineRegisteredMailSyncJob | null;
};

function RegisteredMailPanel({
  loadData,
  credentials,
  selectedCredentialId,
  setSelectedCredentialId,
  selectedCredential,
  busy,
  handleCreateRegisteredMailJob,
  jobs,
  handleRerunJob,
  latestCredentialTest,
}: RegisteredMailPanelProps) {
  return (
    <section className="overflow-hidden rounded-[24px] border border-[#d9dfd6] bg-white shadow-sm">
      <ElaborazionePanelHeader
        badge="Raccomandate"
        title="Import batch 2022-2023"
        description="Il worker recupera contatti, archivio e dettagli, poi passa il payload al modulo tributi per match su indirizzo e gestione anomalie."
        actions={<button className="btn-secondary" onClick={() => void loadData()} type="button"><RefreshIcon className="mr-2 h-4 w-4" />Aggiorna</button>}
      />
      <div className="space-y-5 p-6">
        <div className="rounded-[22px] border border-[#dce8df] bg-[#f6faf7] p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.75)]">
          <div className="grid gap-4 lg:grid-cols-[minmax(260px,1.45fr),minmax(220px,1fr)]">
            <label className="block rounded-2xl border border-[#d9e6dc] bg-white/85 p-4 shadow-sm">
              <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#1D4E35]">Credenziale</span>
              <span className="mt-1 block text-xs leading-5 text-gray-500">Account Poste da usare; lascia automatico per il primo account disponibile.</span>
              <select
                className="mt-3 h-11 w-full rounded-xl border border-gray-200 bg-white px-3 text-sm font-medium text-gray-900 shadow-inner outline-none transition focus:border-[#1D4E35] focus:ring-2 focus:ring-[#1D4E35]/15"
                onChange={(event) => setSelectedCredentialId(event.target.value)}
                value={selectedCredentialId}
              >
                <option value="">Pool automatico</option>
                {credentials.map((credential) => (
                  <option key={credential.id} value={credential.id}>
                    {credential.label} · {credential.username}
                  </option>
                ))}
              </select>
            </label>
            <div className="block rounded-2xl border border-[#d9e6dc] bg-white/85 p-4 shadow-sm">
              <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#1D4E35]">Copertura sync</span>
              <span className="mt-1 block text-xs leading-5 text-gray-500">Sincronizzazione completa: tutte le pagine archivio e tutti i dettagli invio disponibili.</span>
              <p className="mt-3 rounded-xl bg-[#eef7f1] px-3 py-3 text-sm font-semibold text-[#1D4E35]">Nessun limite manuale</p>
            </div>
          </div>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white/70 px-4 py-3">
            <div className="space-y-1 text-sm text-gray-600">
              <p>
                Annualità: <span className="rounded-full bg-[#e4f1e8] px-2.5 py-1 text-xs font-semibold text-[#1D4E35]">2022</span>{" "}
                <span className="rounded-full bg-[#e4f1e8] px-2.5 py-1 text-xs font-semibold text-[#1D4E35]">2023</span>
              </p>
              <p className="text-xs text-gray-500">
                {selectedCredential ? `Ritmo richieste: ${selectedCredential.min_delay_ms}-${selectedCredential.max_delay_ms} ms.` : "Il worker selezionerà automaticamente una credenziale attiva."}
              </p>
            </div>
            <button className="btn-primary min-w-[150px]" disabled={busy === "create-job" || credentials.length === 0} onClick={() => void handleCreateRegisteredMailJob()} type="button">
              {busy === "create-job" ? "Accodamento..." : "Avvia import"}
            </button>
          </div>
        </div>

        <JobsTable jobs={jobs} busy={busy} handleRerunJob={handleRerunJob} />
        {latestCredentialTest ? (
          <p className="text-xs text-gray-500">
            Ultimo test login: {formatJobStatus(latestCredentialTest.status)} · {formatDateTime(latestCredentialTest.updated_at)}
          </p>
        ) : null}
      </div>
    </section>
  );
}

export function ElaborazioniPostaOnlineWorkspace({ embedded = false }: PostaOnlineWorkspaceProps) {
  const state = usePostaOnlineWorkspaceState();
  const actions = createPostaOnlineActions(state);

  const content = (
    <div className={embedded ? "space-y-6" : "space-y-7"}>
      <ElaborazioneHero
        badge={
          <>
            <LockIcon className="h-3.5 w-3.5" />
            Poste Online
          </>
        }
        title="Raccomandate online e recupero tributi 2022-2023."
        description="Le credenziali Poste sono cifrate in GAIA e lo scraping parte solo dal worker elaborazioni con delay randomizzati e backoff, non dal backend applicativo."
        actions={
          state.error ? (
            <ElaborazioneNoticeCard title="Errore Poste Online" description={state.error} tone="danger" />
          ) : (
            <ElaborazioneNoticeCard
              title={state.hasActiveJobs ? "Worker in attività" : "Worker pronto"}
              description={state.hasActiveJobs ? "La lista job si aggiorna automaticamente." : "Avvia test login o import raccomandate quando serve."}
            />
          )
        }
      >
        <div className="grid gap-4 md:grid-cols-4">
          <ElaborazioneMiniStat eyebrow="Credenziali attive" value={`${state.activeCredentials.length}/${state.credentials.length}`} description="Account disponibili per il worker." />
          <ElaborazioneMiniStat eyebrow="Warning account" value={state.warningCredentials.length} description="Credenziali con ultimo errore registrato." />
          <ElaborazioneMiniStat eyebrow="Ultimo uso" value={state.latestUsage ? formatDateTime(state.latestUsage) : "Mai"} description="Login o import concluso con successo." />
          <ElaborazioneMiniStat eyebrow="Ultimo import" value={state.latestRegisteredMailJob ? formatJobStatus(state.latestRegisteredMailJob.status) : "Nessuno"} description="Stato dell'ultimo recupero raccomandate." />
        </div>
      </ElaborazioneHero>

      {state.notice ? <ElaborazioneNoticeCard title="Operazione accodata" description={state.notice} /> : null}

      <div className="grid gap-6 xl:grid-cols-[0.95fr,1.05fr]">
        <CredentialsPanel
          form={state.form}
          setForm={state.setForm}
          canCreateCredential={state.canCreateCredential}
          busy={state.busy}
          handleCreateCredential={actions.handleCreateCredential}
          credentials={state.credentials}
          handleTestCredential={actions.handleTestCredential}
          handleToggleCredential={actions.handleToggleCredential}
          handleDeleteCredential={actions.handleDeleteCredential}
        />

        <RegisteredMailPanel
          loadData={state.loadData}
          credentials={state.credentials}
          selectedCredentialId={state.selectedCredentialId}
          setSelectedCredentialId={state.setSelectedCredentialId}
          selectedCredential={state.selectedCredential}
          busy={state.busy}
          handleCreateRegisteredMailJob={actions.handleCreateRegisteredMailJob}
          jobs={state.jobs}
          handleRerunJob={actions.handleRerunJob}
          latestCredentialTest={state.latestCredentialTest}
        />
      </div>
    </div>
  );

  if (embedded) {
    return content;
  }

  return (
    <ProtectedPage
      title="Poste Online"
      description="Credenziali e worker per recupero raccomandate online."
      breadcrumb="Elaborazioni / Poste Online"
      requiredModule="catasto"
    >
      {content}
    </ProtectedPage>
  );
}
