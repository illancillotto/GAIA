"use client";

import Link from "next/link";
import type { ComponentType, SVGProps } from "react";

import {
  ModuleWorkspaceHero,
  ModuleWorkspaceKpiRow,
  ModuleWorkspaceKpiTile,
  ModuleWorkspaceNoticeCard,
} from "@/components/layout/module-workspace-hero";
import { SyncButton } from "@/components/ui/sync-button";
import { DocumentIcon, RefreshIcon, SearchIcon, TruckIcon } from "@/components/ui/icons";
import type { AutodocSyncState, DashboardRecordsState } from "@/components/operazioni/dashboard/use-operazioni-dashboard-data";

type OperazioniDashboardHeroProps = Pick<DashboardRecordsState, "loadError" | "totals"> &
  Pick<AutodocSyncState, "autodocSyncError" | "autodocSyncJob" | "autodocSyncLoading"> & {
    handleAutodocSync: () => Promise<void>;
  };

export function OperazioniDashboardHero({
  loadError,
  autodocSyncError,
  autodocSyncJob,
  autodocSyncLoading,
  handleAutodocSync,
  totals,
}: OperazioniDashboardHeroProps) {
  return (
    <ModuleWorkspaceHero
      badge={
        <>
          <TruckIcon className="h-3.5 w-3.5" />
          Workspace Operazioni
        </>
      }
      title="Console operativa per mezzi, attività sul campo, segnalazioni e pratiche interne."
      description="Qui restano concentrati elenchi recenti, accesso rapido alle mini-app e alle viste elenco complete del modulo."
      actions={
        <>
          {loadError ? (
            <ModuleWorkspaceNoticeCard title="Caricamento non riuscito" description={loadError} tone="danger" />
          ) : (
            <ModuleWorkspaceNoticeCard
              title="Dati di sintesi"
              description="I conteggi riflettono i totali restituiti dalle API; le tabelle sotto mostrano le ultime righe caricate."
            />
          )}
          <ModuleWorkspaceNoticeCard
            title="Sync AUTODOC"
            description={
              autodocSyncError
                ? autodocSyncError
                : autodocSyncJob
                  ? `Ultimo job ${autodocSyncJob.status}. Synced ${autodocSyncJob.records_synced ?? 0}, skip ${autodocSyncJob.records_skipped ?? 0}, errori ${autodocSyncJob.records_errors ?? 0}.`
                  : "Nessun job AUTODOC eseguito."
            }
            tone={autodocSyncError ? "danger" : "neutral"}
          />
          <div className="flex flex-wrap gap-2">
            <Link className="btn-secondary" href="/operazioni/attivita">
              <RefreshIcon className="h-4 w-4" />
              Apri attività
            </Link>
            <Link className="btn-primary" href="/operazioni/mezzi">
              <TruckIcon className="h-4 w-4" />
              Apri mezzi
            </Link>
            <SyncButton
              loading={autodocSyncLoading}
              onClick={() => void handleAutodocSync()}
              label="Sincronizza dettagli automezzi"
            />
          </div>
        </>
      }
    >
      <ModuleWorkspaceKpiRow>
        <ModuleWorkspaceKpiTile label="Mezzi" variant="emerald" value={totals.vehicles} hint="registrati nel modulo" />
        <ModuleWorkspaceKpiTile label="Attività" value={totals.activities} hint="workflow operatori" />
        <ModuleWorkspaceKpiTile label="Segnalazioni" value={totals.reports} hint="dal campo" />
        <ModuleWorkspaceKpiTile label="Pratiche" variant="amber" value={totals.cases} hint="case nel modulo" />
      </ModuleWorkspaceKpiRow>
    </ModuleWorkspaceHero>
  );
}

// Le tre schede di accesso rapido erano tre copie dello stesso markup salvo href, icona e testi.
function QuickAccessLink({
  href,
  icon: Icon,
  title,
  description,
}: {
  href: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  title: string;
  description: string;
}) {
  return (
    <Link
      href={href}
      className="group rounded-2xl border border-gray-100 bg-gray-50 px-4 py-3 text-left transition hover:border-[#c8d8ce] hover:bg-white"
    >
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[#1D4E35] shadow-sm ring-1 ring-[#dfe8e2] transition group-hover:bg-[#edf5f0]">
          <Icon className="h-[18px] w-[18px]" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-medium text-gray-900">{title}</p>
          <p className="mt-0.5 line-clamp-2 text-xs leading-5 text-gray-500">{description}</p>
        </div>
      </div>
    </Link>
  );
}

export function OperazioniQuickAccess() {
  return (
    <article className="overflow-hidden rounded-[28px] border border-[#d9dfd6] bg-white shadow-panel">
      <div className="border-b border-[#edf1eb] bg-[linear-gradient(135deg,_rgba(29,78,53,0.06),_rgba(255,255,255,0.92))] px-6 py-5">
        <div className="inline-flex items-center gap-2 rounded-full bg-[#e8f2ec] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#1D4E35]">
          <TruckIcon className="h-3.5 w-3.5" />
          Accesso rapido
        </div>
        <p className="mt-3 text-lg font-semibold text-gray-900">Strumenti per il personale sul campo</p>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-gray-600">
          Mini-app mobile-first, monitoraggio quota storage e sincronizzazione bozze offline.
        </p>
      </div>
      <div className="p-6">
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          <QuickAccessLink
            href="/operazioni/miniapp"
            icon={TruckIcon}
            title="Mini-app operatori"
            description="Interfaccia mobile-first per avvio e chiusura attività sul campo."
          />
          <QuickAccessLink
            href="/operazioni/storage"
            icon={SearchIcon}
            title="Storage allegati"
            description="Quota, utilizzo e alert sulle soglie di archiviazione."
          />
          <QuickAccessLink
            href="/operazioni/miniapp/bozze"
            icon={DocumentIcon}
            title="Bozze locali"
            description="Sincronizzazione con il backend quando torna la connettività."
          />
        </div>
      </div>
    </article>
  );
}
