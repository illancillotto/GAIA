"use client";

import {
  ModuleWorkspaceHero,
  ModuleWorkspaceMiniStat,
  ModuleWorkspaceNoticeCard,
} from "@/components/layout/module-workspace-hero";
import { FolderIcon } from "@/components/ui/icons";
import { UtenzePaymentNoticeCard, formatMoney } from "@/components/utenze/utenze-payment-notice-card";
import type { PaymentNoticeSummary } from "@/lib/utenze-payment-notices-summary";
import type { AnagraficaPaymentNotice } from "@/types/api";

type RefreshButtonProps = {
  monitoredJobId: number | null;
  onRefresh: () => Promise<void>;
  syncing: boolean;
};

function IncassRefreshButton({ monitoredJobId, onRefresh, syncing }: RefreshButtonProps) {
  return (
    <button
      className="inline-flex items-center justify-center rounded-xl border border-[#1D4E35] bg-[#1D4E35] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#173f2b] disabled:cursor-not-allowed disabled:opacity-60"
      type="button"
      onClick={() => void onRefresh()}
      disabled={syncing || monitoredJobId !== null}
    >
      {syncing ? "Accodo sync..." : monitoredJobId !== null ? "Sync in corso..." : "Aggiorna da inCASS"}
    </button>
  );
}

type HeaderProps = {
  compact: boolean;
  handleRefreshFromInCass: () => Promise<void>;
  latestSyncLabel: string;
  monitoredJobId: number | null;
  noticeCountLabel: string;
  summary: PaymentNoticeSummary;
  syncing: boolean;
};

export function UtenzePaymentNoticesHeader({
  compact,
  handleRefreshFromInCass,
  latestSyncLabel,
  monitoredJobId,
  noticeCountLabel,
  summary,
  syncing,
}: HeaderProps) {
  return compact ? (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div>
        <div className="inline-flex items-center gap-2 rounded-full bg-[#eef3ec] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#1D4E35]">
          <FolderIcon className="h-3 w-3" />
          Avvisi
        </div>
        <h3 className="mt-3 text-lg font-semibold text-gray-900">Avvisi di pagamento</h3>
        <p className="mt-1 text-sm text-gray-500">Storico sintetico del soggetto con stato e residuo.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <IncassRefreshButton monitoredJobId={monitoredJobId} onRefresh={handleRefreshFromInCass} syncing={syncing} />
        <div className="rounded-2xl border border-sky-100 bg-sky-50/70 px-3 py-2 text-sm text-sky-900">
          <p className="font-semibold">{latestSyncLabel}</p>
          <p className="mt-1 text-xs">{noticeCountLabel}</p>
        </div>
        <div className="rounded-2xl border border-amber-100 bg-amber-50/70 px-3 py-2 text-sm text-amber-900">
          <p className="font-semibold">Residuo totale</p>
          <p className="mt-1 text-xs">{formatMoney(String(summary.totalResiduo))}</p>
        </div>
      </div>
    </div>
  ) : (
    <ModuleWorkspaceHero
      compact
      badge={
        <>
          <FolderIcon className="h-3.5 w-3.5" />
          Avvisi
        </>
      }
      title="Avvisi di pagamento sincronizzati sul soggetto."
      description="Storico avvisi, stato sintetico, dettagli informativi e PDF recuperati da Capacitas."
      actions={
        <>
          <IncassRefreshButton monitoredJobId={monitoredJobId} onRefresh={handleRefreshFromInCass} syncing={syncing} />
          <ModuleWorkspaceNoticeCard
            compact
            title={latestSyncLabel}
            description={`${noticeCountLabel} presenti per il soggetto.`}
            tone="info"
          />
          <ModuleWorkspaceNoticeCard compact title="Residuo totale" description={formatMoney(String(summary.totalResiduo))} tone="warning" />
          <ModuleWorkspaceNoticeCard compact title={summary.label} description={summary.description} tone={summary.status === "paid" ? "success" : "warning"} />
        </>
      }
    />
  );
}

type BodyProps = {
  compact: boolean;
  error: string | null;
  loading: boolean;
  notices: AnagraficaPaymentNotice[];
  summary: PaymentNoticeSummary;
  syncMessage: string | null;
};

export function UtenzePaymentNoticesBody({ compact, error, loading, notices, summary, syncMessage }: BodyProps) {
  return (
    <>
      {loading ? <p className="text-sm text-gray-500">Caricamento avvisi in corso.</p> : null}
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      {syncMessage ? (
        <div className="rounded-2xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {syncMessage}
        </div>
      ) : null}
      <div className="grid gap-3 md:grid-cols-3">
        <ModuleWorkspaceMiniStat eyebrow="Avvisi" value={notices.length} description="Record avviso importati dal portale pagamenti." compact />
        <ModuleWorkspaceMiniStat eyebrow="Con stato pagato" value={summary.paidCount} description="Avvisi pagati o con pagamenti registrati." tone="success" compact />
        <ModuleWorkspaceMiniStat eyebrow="Residuo €" value={formatMoney(String(summary.totalResiduo))} description="Somma dei residui presenti negli avvisi sincronizzati." compact />
      </div>
      {!loading && notices.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#d9dfd6] bg-[#fbfcfa] px-4 py-5 text-sm text-gray-600">
          Nessun avviso inCASS sincronizzato per questo soggetto. Usa &quot;Aggiorna da inCASS&quot; per accodare il recupero dal portale Capacitas.
        </div>
      ) : null}
      <div className="space-y-3">
        {notices.map((notice) => (
          <UtenzePaymentNoticeCard key={notice.id} compact={compact} notice={notice} />
        ))}
      </div>
    </>
  );
}
