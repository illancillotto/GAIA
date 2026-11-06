import Link from "next/link";

import {
  ModuleWorkspaceHero,
  ModuleWorkspaceKpiRow,
  ModuleWorkspaceKpiTile,
  ModuleWorkspaceNoticeCard,
} from "@/components/layout/module-workspace-hero";
import { getPresenzeCompanyLabel } from "@/lib/presenze-display";
import type {
  PresenzeDashboardCollaborator,
  PresenzeDashboardReviewCase,
  PresenzeDashboardSummaryResponse,
  PresenzeSyncJob,
} from "@/types/api";

import { formatHours, formatMonthLabelFromIso, formatMontanoSuffix, hasJobProgress, safeDisplay } from "./dashboard-format";

type MonthHours = {
  ordinaryMinutes: number;
  absenceMinutes: number;
  extraMinutes: number;
  straordinarioMinutes: number;
  maggiorPresenzaMinutes: number;
  trasfertaMinutes: number;
};

type MonthCounts = {
  trasfertaDays: number;
  trasfertaMontanoDays: number;
  specialDayCount: number;
  recoveryDaysMatured: number;
  recoveryDaysUsed: number;
  recoveryDaysBalance: number;
  justifiedDaysCount: number;
  activeCollaboratorsCount: number;
};

function PanelHeading({ title, copy }: { title: string; copy: string }) {
  return (
    <div className="mb-4">
      <p className="section-title">{title}</p>
      <p className="section-copy">{copy}</p>
    </div>
  );
}

function HoursTile({ label, value, valueClassName }: { label: string; value: string; valueClassName: string }) {
  return (
    <div className="rounded-2xl border border-gray-100 bg-gray-50 p-4">
      <p className="text-xs uppercase tracking-[0.16em] text-gray-400">{label}</p>
      <p className={`mt-2 text-2xl font-semibold ${valueClassName}`}>{value}</p>
    </div>
  );
}

function CountTile({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-2xl border border-gray-100 bg-white p-3 text-sm text-gray-700">
      {label}
      <p className="mt-1 text-lg font-semibold text-gray-900">{value}</p>
    </div>
  );
}

type PresenzeDashboardHeroProps = Pick<MonthHours, "ordinaryMinutes" | "extraMinutes" | "trasfertaMinutes">
  & Omit<MonthCounts, "specialDayCount" | "justifiedDaysCount"> & {
    latestJob: PresenzeSyncJob | null;
    latestJobTitle: string;
    latestJobDescription: string;
    mappedCount: number;
    summary: PresenzeDashboardSummaryResponse | null;
    dashboardMonthLabel: string;
  };

export function PresenzeDashboardHero({
  latestJob,
  latestJobTitle,
  latestJobDescription,
  mappedCount,
  summary,
  activeCollaboratorsCount,
  dashboardMonthLabel,
  ordinaryMinutes,
  extraMinutes,
  trasfertaMinutes,
  trasfertaDays,
  trasfertaMontanoDays,
  recoveryDaysMatured,
  recoveryDaysBalance,
  recoveryDaysUsed,
}: PresenzeDashboardHeroProps) {
  return (
    <ModuleWorkspaceHero
      badge={<>Modulo Giornaliere</>}
      title="Supervisiona collaboratori, cartellini ed export giornaliere da un unico workspace."
      description="Il modulo sincronizza i dati del portale presenze, salva giornaliere e riepiloghi eventi nel database GAIA e genera il file `.xlsm` dai dati persistiti."
      actions={
        <>
          <ModuleWorkspaceNoticeCard
            title={latestJobTitle}
            description={latestJobDescription}
            tone={latestJob?.status === "completed" ? "success" : latestJob?.status === "failed" ? "danger" : "warning"}
          />
          <ModuleWorkspaceNoticeCard
            title={mappedCount > 0 ? "Collaboratori mappati" : "Mapping da completare"}
            description={
              mappedCount > 0
                ? `${mappedCount} collaboratori risultano gia collegati a utenti GAIA.`
                : "Nessun collaboratore risulta ancora collegato a `application_users`."
            }
            tone={mappedCount > 0 ? "info" : "warning"}
          />
        </>
      }
    >
      <ModuleWorkspaceKpiRow>
        <ModuleWorkspaceKpiTile label="Collaboratori" value={summary?.collaborators_total ?? 0} hint="Importati a database" />
        <ModuleWorkspaceKpiTile label="Mappati GAIA" value={mappedCount} hint="Con application_user_id" variant="emerald" />
        <ModuleWorkspaceKpiTile label="Collaboratori attivi mese" value={activeCollaboratorsCount} hint={dashboardMonthLabel} />
        <ModuleWorkspaceKpiTile label="Giornaliere mese" value={summary?.daily_records_total ?? 0} hint="Righe cartellino persistite" />
        <ModuleWorkspaceKpiTile label="Ore ordinarie" value={formatHours(ordinaryMinutes)} hint="Totale mese" variant="emerald" />
        <ModuleWorkspaceKpiTile label="Extra effettivi" value={formatHours(extraMinutes)} hint="Straordinario + maggior presenza" variant="amber" />
        <ModuleWorkspaceKpiTile label="Trasferte" value={formatHours(trasfertaMinutes)} hint={`${trasfertaDays} giornate${formatMontanoSuffix(trasfertaMontanoDays)}`} />
        <ModuleWorkspaceKpiTile label="Recuperi maturati" value={recoveryDaysMatured} hint="Da festivita soppresse" />
        <ModuleWorkspaceKpiTile label="Saldo recuperi" value={recoveryDaysBalance} hint={`Usati ${recoveryDaysUsed}`} />
      </ModuleWorkspaceKpiRow>
    </ModuleWorkspaceHero>
  );
}

type PresenzeMonthOverviewProps = Omit<MonthHours, "trasfertaMinutes">
  & Pick<MonthCounts, "specialDayCount" | "justifiedDaysCount"> & {
    causeStats: Record<string, number>;
    scheduleStats: ReadonlyArray<readonly [string, number]>;
  };

export function PresenzeMonthOverview({
  ordinaryMinutes,
  absenceMinutes,
  straordinarioMinutes,
  maggiorPresenzaMinutes,
  specialDayCount,
  justifiedDaysCount,
  extraMinutes,
  causeStats,
  scheduleStats,
}: PresenzeMonthOverviewProps) {
  return (
    <div className="grid gap-6 xl:grid-cols-3">
      <article className="panel-card">
        <PanelHeading title="Presenze mese" copy="Quadro macro del cartellino mensile importato in GAIA." />
        <div className="grid gap-3 sm:grid-cols-2">
          <HoursTile label="Ore ordinarie" value={formatHours(ordinaryMinutes)} valueClassName="text-gray-900" />
          <HoursTile label="Ore assenza" value={formatHours(absenceMinutes)} valueClassName="text-gray-900" />
          <HoursTile label="Straordinario" value={formatHours(straordinarioMinutes)} valueClassName="text-emerald-700" />
          <HoursTile label="Maggior presenza" value={formatHours(maggiorPresenzaMinutes)} valueClassName="text-emerald-700" />
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <CountTile label="Giorni speciali" value={specialDayCount} />
          <CountTile label="Assenze giustificate" value={justifiedDaysCount} />
          <CountTile label="Extra effettivi" value={formatHours(extraMinutes)} />
        </div>
      </article>

      <article className="panel-card">
        <PanelHeading title="Causali assenza" copy="Distribuzione delle principali causali normalizzate lette dalle giornaliere." />
        <div className="space-y-3">
          {[
            ["ferie", causeStats.ferie ?? 0, "Ferie"],
            ["permesso", causeStats.permesso ?? 0, "Permessi"],
            ["malattia", causeStats.malattia ?? 0, "Malattia"],
          ].map(([key, value, label]) => (
            <div key={key} className="rounded-2xl border border-gray-100 bg-gray-50 px-4 py-3">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-medium text-gray-700">{label}</p>
                <p className="text-lg font-semibold text-gray-900">{value}</p>
              </div>
            </div>
          ))}
          {Object.keys(causeStats).length === 0 ? <p className="text-sm text-gray-500">Nessuna causale assenza rilevata nel mese.</p> : null}
        </div>
      </article>

      <article className="panel-card">
        <PanelHeading title="Orari prevalenti" copy="Codici turno o orario piu frequenti sulle giornaliere del mese." />
        <div className="space-y-3">
          {scheduleStats.map(([code, count]) => (
            <div key={code} className="rounded-2xl border border-gray-100 bg-gray-50 px-4 py-3">
              <div className="flex items-center justify-between gap-3">
                <p className="font-medium text-gray-900">{code}</p>
                <span className="rounded-full bg-white px-2.5 py-1 text-xs font-medium text-gray-600">{count} gg</span>
              </div>
            </div>
          ))}
          {scheduleStats.length === 0 ? <p className="text-sm text-gray-500">Nessun codice orario disponibile.</p> : null}
        </div>
      </article>
    </div>
  );
}

export function PresenzeReviewCasesPanel({ reviewCases }: { reviewCases: PresenzeDashboardReviewCase[] }) {
  return (
    <article className="panel-card xl:col-span-3">
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="section-title">Casi da verificare</p>
          <p className="section-copy">Selezione dei casi piu importanti del mese, ordinati per priorita operativa prima del workspace completo anomalie.</p>
        </div>
        <Link className="btn-secondary" href="/presenze/anomalie">
          Apri pagina anomalie
        </Link>
      </div>
      {reviewCases.length > 0 ? (
        <div className="grid gap-3 xl:grid-cols-2">
          {reviewCases.map((reviewCase) => (
            <div key={reviewCase.record_id} className={`rounded-2xl border px-4 py-4 ${reviewCase.kind === "anomaly" ? "border-red-200 bg-red-50/60" : "border-amber-200 bg-amber-50/60"}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-gray-950">{reviewCase.collaborator_name}</p>
                  <p className="mt-1 text-xs text-gray-500">{reviewCase.work_date} · {reviewCase.schedule_label ?? "Orario non disponibile"}</p>
                </div>
                <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${reviewCase.kind === "anomaly" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-800"}`}>
                  {reviewCase.kind === "anomaly" ? "Bloccante" : "Da verificare"}
                </span>
              </div>
              <p className="mt-3 text-sm font-medium text-gray-800">{reviewCase.reason}</p>
              <div className="mt-3 flex flex-wrap gap-2 text-[11px]">
                {reviewCase.missing_minutes > 0 ? (
                  <span className="rounded-full bg-white px-2.5 py-1 font-medium text-red-700">
                    Mancano {formatHours(reviewCase.missing_minutes)}
                  </span>
                ) : null}
                {reviewCase.extra_minutes > 0 ? (
                  <span className="rounded-full bg-white px-2.5 py-1 font-medium text-emerald-700">
                    Extra {formatHours(reviewCase.extra_minutes)}
                  </span>
                ) : null}
                {reviewCase.request_description ? (
                  <span className="rounded-full bg-white px-2.5 py-1 font-medium text-sky-700">
                    Richiesta presente
                  </span>
                ) : null}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link className="btn-secondary" href="/presenze/anomalie">
                  Vai alle anomalie
                </Link>
                <Link className="btn-secondary" href="/presenze/giornaliere">
                  Apri giornaliere
                </Link>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-gray-100 bg-gray-50 px-4 py-6 text-sm text-gray-500">
          Nessun caso prioritario nel mese corrente. Per verifiche estese puoi comunque consultare la pagina anomalie.
        </div>
      )}
    </article>
  );
}

type PresenzeCollaboratorsPanelProps = {
  collaboratorSearch: string;
  setCollaboratorSearch: (value: string) => void;
  isCollaboratorsLoading: boolean;
  recentCollaborators: PresenzeDashboardCollaborator[];
  setSelectedCollaborator: (collaborator: PresenzeDashboardCollaborator | null) => void;
};

export function PresenzeCollaboratorsPanel({
  collaboratorSearch,
  setCollaboratorSearch,
  isCollaboratorsLoading,
  recentCollaborators,
  setSelectedCollaborator,
}: PresenzeCollaboratorsPanelProps) {
  const normalizedCollaboratorSearch = collaboratorSearch.trim().toLowerCase();

  return (
    <article className="panel-card xl:col-span-2">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <p className="section-title">Collaboratori del mese</p>
          <p className="section-copy">Stato mapping e accesso rapido al dettaglio calendario/eventi.</p>
        </div>
        <Link className="btn-secondary" href="/presenze/collaboratori">
          Apri lista
        </Link>
      </div>
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <label className="block sm:max-w-sm sm:flex-1">
          <span className="sr-only">Cerca collaboratore</span>
          <input
            className="form-control w-full"
            type="search"
            value={collaboratorSearch}
            onChange={(event) => setCollaboratorSearch(event.target.value)}
            placeholder="Cerca per nome, matricola o azienda"
          />
        </label>
        {normalizedCollaboratorSearch ? (
          <p className="text-xs text-gray-500">
            Risultati rapidi: {recentCollaborators.length}
          </p>
        ) : null}
      </div>
      <div className="space-y-3">
        {isCollaboratorsLoading && recentCollaborators.length === 0 ? <p className="text-sm text-gray-500">Caricamento collaboratori…</p> : null}
        {recentCollaborators.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSelectedCollaborator(item)}
            className="flex w-full items-center justify-between gap-3 rounded-2xl border border-gray-100 bg-gray-50 px-4 py-3 text-left transition hover:bg-white"
          >
            <div>
              <p className="font-medium text-gray-900">{safeDisplay(item.name)}</p>
              <p className="text-xs text-gray-500">
                {[
                  `Matricola ${safeDisplay(item.employee_code)}`,
                  getPresenzeCompanyLabel(item.company_label, item.company_code, "") ? `Azienda ${getPresenzeCompanyLabel(item.company_label, item.company_code, "")}` : null,
                  safeDisplay(item.birth_date, "Data nascita n/d"),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
            <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${item.application_user_id ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>
              {item.application_user_id ? "Mappato" : "Da mappare"}
            </span>
          </button>
        ))}
        {recentCollaborators.length === 0 ? (
          <p className="text-sm text-gray-500">
            {normalizedCollaboratorSearch ? "Nessun collaboratore trovato per questa ricerca." : "Nessun collaboratore disponibile."}
          </p>
        ) : null}
      </div>
    </article>
  );
}

export function PresenzeSyncFlowsPanel({ jobs }: { jobs: PresenzeSyncJob[] }) {
  return (
    <article className="panel-card">
      <PanelHeading title="Flussi operativi" copy="Accesso rapido ai percorsi principali del modulo." />
      <div className="space-y-3">
        <Link className="btn-secondary block text-center" href="/elaborazioni/presenze-sync">Sync Giornaliere</Link>
        <Link className="btn-secondary block text-center" href="/presenze/giornaliere">Giornaliere</Link>
        <Link className="btn-secondary block text-center" href="/presenze/export">Export XLSM</Link>
      </div>
      <div className="mt-6 space-y-2">
        <p className="text-sm font-medium text-gray-700">Storico sync</p>
        {jobs.map((job) => (
          <div key={job.id} className="rounded-xl border border-gray-100 bg-gray-50 px-3 py-2 text-sm">
            <p className="font-medium text-gray-900">{formatMonthLabelFromIso(job.period_start)}</p>
            <p className="text-xs text-gray-500">
              {job.status} · importati {job.records_imported} · errori {job.records_errors}
            </p>
            {hasJobProgress(job.params_json?.progress) ? (
              <p className="text-xs text-gray-500">
                avanzamento {job.params_json.progress.index}/{job.params_json.progress.total}
              </p>
            ) : null}
          </div>
        ))}
        {jobs.length === 0 ? <p className="text-sm text-gray-500">Nessun job disponibile.</p> : null}
      </div>
    </article>
  );
}

type PresenzeCollaboratorModalProps = {
  selectedCollaborator: PresenzeDashboardCollaborator;
  setSelectedCollaborator: (collaborator: PresenzeDashboardCollaborator | null) => void;
};

export function PresenzeCollaboratorModal({ selectedCollaborator, setSelectedCollaborator }: PresenzeCollaboratorModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4 py-6"
      onClick={() => setSelectedCollaborator(null)}
    >
      <div
        className="flex h-[90vh] w-full max-w-7xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 border-b border-gray-100 px-6 py-4">
          <div className="min-w-0">
            <p className="section-title">Dettaglio collaboratore</p>
            <p className="mt-1 truncate text-sm text-gray-500">
              {[
                safeDisplay(selectedCollaborator.name),
                `Matricola ${safeDisplay(selectedCollaborator.employee_code)}`,
                getPresenzeCompanyLabel(selectedCollaborator.company_label, selectedCollaborator.company_code, ""),
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Link className="btn-secondary" href={`/presenze/collaboratori/${selectedCollaborator.id}`} target="_blank">
              Apri pagina completa
            </Link>
            <button className="btn-secondary" type="button" onClick={() => setSelectedCollaborator(null)}>
              Chiudi
            </button>
          </div>
        </div>
        <div className="min-h-0 flex-1 bg-[#f7faf7] p-4">
          <iframe
            className="h-full w-full rounded-2xl border border-gray-200 bg-white"
            src={`/presenze/collaboratori/${selectedCollaborator.id}?embedded=1`}
            title={`Dettaglio collaboratore ${safeDisplay(selectedCollaborator.name)}`}
          />
        </div>
      </div>
    </div>
  );
}
