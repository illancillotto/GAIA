"use client";

import { useEffect, useState } from "react";

import {
  ModuleWorkspaceHero,
  ModuleWorkspaceMiniStat,
  ModuleWorkspaceNoticeCard,
} from "@/components/layout/module-workspace-hero";
import { FolderIcon } from "@/components/ui/icons";
import { RuoloAvvisiSection } from "@/components/ruolo/ruolo-avvisi-section";
import { UtenzePaymentNoticeCard, formatMoney } from "@/components/utenze/utenze-payment-notice-card";
import { createCapacitasInCassSyncJob, getUtenzeSubjectPaymentNotices, listCapacitasInCassSyncJobs } from "@/lib/api";
import { isCapacitasInCassActiveJobStatus } from "@/lib/capacitas-incass-job-visibility";
import { buildPaymentNoticeSummary } from "@/lib/utenze-payment-notices-summary";
import type { AnagraficaPaymentNotice, CapacitasInCassSyncJobListItem } from "@/types/api";

type Props = {
  subjectId: string;
  token: string;
  compact?: boolean;
};

function SubjectRuoloSection({ compact, subjectId, token }: Props) {
  if (compact) return null;
  return <RuoloAvvisiSection subjectId={subjectId} token={token} />;
}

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

const INCASS_JOB_POLL_MS = 3000;

const SECTION_LAYOUTS = {
  compact: { header: "border-b border-[#edf1eb] px-5 py-4", body: "space-y-4 p-4" },
  full: { header: "border-b border-[#edf1eb] p-5", body: "space-y-4 p-5" },
};

function normalizeErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function shouldIgnorePaymentNoticesError(message: string): boolean {
  return message.includes("403") || message.includes("Module access");
}

function buildIncassTerminalMessage(job: CapacitasInCassSyncJobListItem): string {
  if (job.status === "succeeded") {
    return `Sync inCASS #${job.id} completata. Avvisi aggiornati automaticamente.`;
  }
  if (job.status === "completed_with_errors") {
    return `Sync inCASS #${job.id} completata con errori. Avvisi aggiornati automaticamente.`;
  }
  if (job.status === "cancelled") {
    return `Sync inCASS #${job.id} annullata.`;
  }
  return job.error_detail || `Sync inCASS #${job.id} fallita.`;
}

export function UtenzePaymentNoticesSection({ subjectId, token, compact = false }: Props) {
  const [notices, setNotices] = useState<AnagraficaPaymentNotice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [monitoredJobId, setMonitoredJobId] = useState<number | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    getUtenzeSubjectPaymentNotices(token, subjectId)
      .then(setNotices)
      .catch((err: unknown) => {
        const msg = normalizeErrorMessage(err);
        if (!shouldIgnorePaymentNoticesError(msg)) {
          setError(msg);
        }
      })
      .finally(() => setLoading(false));
  }, [subjectId, token]);

  useEffect(() => {
    if (monitoredJobId === null) {
      return;
    }

    let cancelled = false;
    let timerId: ReturnType<typeof setTimeout> | null = null;

    const scheduleNextPoll = () => {
      timerId = setTimeout(() => {
        void pollJob();
      }, INCASS_JOB_POLL_MS);
    };

    const pollJob = async () => {
      try {
        const jobs = await listCapacitasInCassSyncJobs(token);
        if (cancelled) {
          return;
        }

        const job = jobs.find((item) => item.id === monitoredJobId);
        if (!job) {
          setMonitoredJobId(null);
          setError(`Job inCASS #${monitoredJobId} non trovato durante il monitoraggio.`);
          return;
        }

        if (isCapacitasInCassActiveJobStatus(job.status)) {
          setSyncMessage(`Job inCASS #${job.id} in corso. Gli avvisi saranno aggiornati automaticamente al completamento.`);
          scheduleNextPoll();
          return;
        }

        setMonitoredJobId(null);
        if (job.status === "succeeded" || job.status === "completed_with_errors") {
          const refreshed = await getUtenzeSubjectPaymentNotices(token, subjectId);
          if (cancelled) {
            return;
          }
          setNotices(refreshed);
          setError(null);
        } else {
          setError(job.error_detail || `Job inCASS #${job.id} terminato con stato ${job.status}.`);
        }
        setSyncMessage(buildIncassTerminalMessage(job));
      } catch (err: unknown) {
        if (cancelled) {
          return;
        }
        setMonitoredJobId(null);
        setError(normalizeErrorMessage(err));
      }
    };

    void pollJob();

    return () => {
      cancelled = true;
      if (timerId !== null) {
        clearTimeout(timerId);
      }
    };
  }, [monitoredJobId, subjectId, token]);

  async function handleRefreshFromInCass() {
    setSyncing(true);
    setError(null);
    setSyncMessage(null);
    try {
      const job = await createCapacitasInCassSyncJob(token, {
        subject_ids: [subjectId],
        include_details: true,
        include_partitario: true,
        include_mailing_list: false,
        download_mailing_receipts: false,
        continue_on_error: true,
        throttle_ms: 250,
      });
      setSyncMessage(`Job inCASS #${job.id} accodato. Monitoraggio automatico in corso.`);
      const refreshed = await getUtenzeSubjectPaymentNotices(token, subjectId);
      setNotices(refreshed);
      setMonitoredJobId(job.id);
    } catch (err: unknown) {
      setError(normalizeErrorMessage(err));
    } finally {
      setSyncing(false);
    }
  }

  const summary = buildPaymentNoticeSummary(notices);
  const latestSync = notices[0]?.synced_at;
  const latestSyncLabel = latestSync ? `Ultima sync: ${new Date(latestSync).toLocaleString("it-IT")}` : "Sync disponibile";
  const noticeCountLabel = `${notices.length} avviso${notices.length !== 1 ? "i" : ""}`;
  const layout = compact ? SECTION_LAYOUTS.compact : SECTION_LAYOUTS.full;

  return (
    <div className="space-y-5">
      <SubjectRuoloSection compact={compact} subjectId={subjectId} token={token} />
      <section className="overflow-hidden rounded-[28px] border border-[#d9dfd6] bg-white shadow-panel">
        <div className={layout.header}>
        {compact ? (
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
        )}
      </div>
      <div className={layout.body}>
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
      </div>
      </section>
    </div>
  );
}
