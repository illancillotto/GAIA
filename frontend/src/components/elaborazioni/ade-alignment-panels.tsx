import Link from "next/link";
import type { Dispatch, ReactNode, SetStateAction } from "react";

import {
  ElaborazioneHero,
  ElaborazioneMiniStat,
  ElaborazioneNoticeCard,
  ElaborazionePanelHeader,
} from "@/components/elaborazioni/module-chrome";
import { ModuleWorkspaceKpiRow } from "@/components/layout/module-workspace-hero";
import { EmptyState } from "@/components/ui/empty-state";
import { RefreshIcon, SearchIcon } from "@/components/ui/icons";
import { formatDateTime } from "@/lib/presentation";
import type { CatDashboardSummary, CatDistretto } from "@/types/catasto";
import type {
  AdeAlignmentApplyPreviewResponse,
  AdeAlignmentApplyResponse,
  AdeAlignmentReportResponse,
  AdeWfsRunStatusResponse,
} from "@/types/gis";

const REPORT_COUNTER_CARDS = [
  { key: "staged_particelle", label: "Staging run", className: "rounded-2xl bg-sky-50 p-4", eyebrowTone: "text-sky-700", valueTone: "text-sky-900" },
  { key: "allineate", label: "Allineate", className: "rounded-2xl bg-emerald-50 p-4", eyebrowTone: "text-emerald-700", valueTone: "text-emerald-900" },
  { key: "nuove_in_ade", label: "Nuove AdE", className: "rounded-2xl bg-amber-50 p-4", eyebrowTone: "text-amber-700", valueTone: "text-amber-900" },
  { key: "geometrie_variate", label: "Geom. variate", className: "rounded-2xl bg-rose-50 p-4", eyebrowTone: "text-rose-700", valueTone: "text-rose-900" },
  { key: "match_ambiguo", label: "Match ambigui", className: "rounded-2xl bg-slate-100 p-4 md:col-span-2 xl:col-span-1", eyebrowTone: "text-slate-600", valueTone: "text-slate-900" },
] as const;

function renderRunTone(status: string): string {
  switch (status) {
    case "completed":
      return "text-emerald-700 bg-emerald-50";
    case "failed":
      return "text-rose-700 bg-rose-50";
    case "processing":
      return "text-sky-700 bg-sky-50";
    case "queued":
      return "text-amber-700 bg-amber-50";
    default:
      return "text-slate-700 bg-slate-100";
  }
}

function renderPhaseLabel(phase: string): string {
  switch (phase) {
    case "queued":
      return "In coda";
    case "fetching":
      return "Download tile";
    case "persisting":
      return "Persistenza";
    case "completed":
      return "Completato";
    case "failed":
      return "Fallito";
    default:
      return phase;
  }
}

type AdeAlignmentHeroProps = {
  embedded: boolean;
  busy: boolean;
  loadWorkspace: () => Promise<void>;
  runStatus: AdeWfsRunStatusResponse | null;
  report: AdeAlignmentReportResponse | null;
};

export function AdeAlignmentHero({ embedded, busy, loadWorkspace, runStatus, report }: AdeAlignmentHeroProps) {
  const runKpi = runStatus
    ? {
        id: runStatus.run_id.slice(0, 8),
        description: `${renderPhaseLabel(runStatus.progress_phase)} · ${runStatus.status}`,
        tiles: `${runStatus.tiles_completed}/${runStatus.tiles}`,
        features: runStatus.features,
      }
    : { id: "—", description: "nessun run", tiles: "0/0", features: 0 };

  return (
    <ElaborazioneHero
      badge="Elaborazioni / AdE"
      title="Allineamento AdE"
      description="Console operativa del run Agenzia Entrate: avvio comprensorio, monitoraggio asincrono, preview differenze e apply controllato."
      compact={embedded}
      actions={(
        <div className="flex flex-wrap gap-2">
          <Link className="btn-secondary" href="/catasto/gis">
            Apri GIS
          </Link>
          <button className="btn-primary" disabled={busy} onClick={() => void loadWorkspace()} type="button">
            Aggiorna
          </button>
        </div>
      )}
    >
      <ModuleWorkspaceKpiRow>
        <ElaborazioneMiniStat
          eyebrow="Run corrente"
          value={runKpi.id}
          description={runKpi.description}
        />
        <ElaborazioneMiniStat eyebrow="Tile run" value={runKpi.tiles} description="riquadri geografici del job AdE" />
        <ElaborazioneMiniStat eyebrow="Particelle run" value={runKpi.features} description="particelle AdE univoche rilevate finora" />
        <ElaborazioneMiniStat eyebrow="Staging report" value={report?.counters.staged_particelle ?? 0} description="particelle AdE del run completato usato nel report" />
      </ModuleWorkspaceKpiRow>
    </ElaborazioneHero>
  );
}

function AdeSystemStat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="rounded-2xl bg-white p-4 shadow-sm">
      <p className="text-xs uppercase tracking-[0.18em] text-gray-400">{label}</p>
      <p className="mt-2 text-sm font-semibold text-gray-900">{value}</p>
    </div>
  );
}

type AdeRunPanelProps = {
  busy: boolean;
  isRunActive: boolean;
  dashboard: CatDashboardSummary | null;
  activeDistretti: CatDistretto[];
  runStatus: AdeWfsRunStatusResponse | null;
  handleStartComprensorioRun: () => Promise<void>;
  handleMarkRunFailed: () => Promise<void>;
};

export function AdeRunPanel({
  busy,
  isRunActive,
  dashboard,
  activeDistretti,
  runStatus,
  handleStartComprensorioRun,
  handleMarkRunFailed,
}: AdeRunPanelProps) {
  return (
    <section className="rounded-3xl border border-[#edf1eb] bg-white shadow-[0_18px_50px_rgba(15,23,42,0.08)]">
      <ElaborazionePanelHeader
        badge="Comprensorio"
        title="Avvio e monitoraggio run"
        description="Il comprensorio AdE viene avviato come job asincrono persistito. I contatori qui sotto descrivono tile e avanzamento del run, non il totale globale delle particelle GAIA."
        actions={(
          <button className="btn-primary" disabled={busy} onClick={() => void handleStartComprensorioRun()} type="button">
            {busy && isRunActive ? "Run in corso..." : "Allinea comprensorio"}
          </button>
        )}
      />
      <div className="grid gap-4 px-6 py-6 xl:grid-cols-[1.2fr_0.8fr]">
        <div className="rounded-2xl border border-[#e6ece6] bg-[#fafcf9] p-4">
          <p className="text-sm font-semibold text-gray-900">Stato sistema AdE</p>
          <p className="mt-2 text-sm text-gray-600">{dashboard?.ade_alignment.message ?? "Nessun dato disponibile."}</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <AdeSystemStat label="Ultimo update" value={dashboard?.ade_alignment.latest_fetched_at ? formatDateTime(dashboard.ade_alignment.latest_fetched_at) : "—"} />
            <AdeSystemStat label="Distretti attivi" value={activeDistretti.length} />
          </div>
        </div>

        <div className="rounded-2xl border border-[#e6ece6] bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-semibold text-gray-900">Run AdE</p>
            {runStatus ? <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${renderRunTone(runStatus.status)}`}>{runStatus.status}</span> : null}
          </div>
          {runStatus ? (
            <div className="mt-3 space-y-2 text-sm text-gray-600">
              <div>
                <div className="mb-2 flex items-center justify-between gap-3 text-xs font-semibold uppercase tracking-[0.16em] text-gray-500">
                  <span>{renderPhaseLabel(runStatus.progress_phase)}</span>
                  <span>{runStatus.progress_percent.toLocaleString("it-IT", { maximumFractionDigits: 1 })}%</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-[#1D4E35] transition-[width] duration-500"
                    style={{ width: `${Math.max(0, Math.min(runStatus.progress_percent, 100))}%` }}
                  />
                </div>
              </div>
              <p>Run: <span className="font-medium text-gray-900">{runStatus.run_id}</span></p>
              <p>Tile del run: <span className="font-medium text-gray-900">{runStatus.tiles_completed} / {runStatus.tiles}</span></p>
              <p>Particelle AdE rilevate nel run: <span className="font-medium text-gray-900">{runStatus.features}</span></p>
              <p>Particelle con geometria nel run: <span className="font-medium text-gray-900">{runStatus.with_geometry}</span></p>
              <p>Upsert eseguiti: <span className="font-medium text-gray-900">{runStatus.upserted}</span></p>
              {runStatus.progress_message ? <p className="rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-700">{runStatus.progress_message}</p> : null}
              <p>Avviato: <span className="font-medium text-gray-900">{formatDateTime(runStatus.started_at)}</span></p>
              <p>Completato: <span className="font-medium text-gray-900">{formatDateTime(runStatus.completed_at ?? null)}</span></p>
              {runStatus.error ? <p className="text-rose-700">{runStatus.error}</p> : null}
              {isRunActive ? (
                <button className="btn-secondary mt-2" disabled={busy} onClick={() => void handleMarkRunFailed()} type="button">
                  Segna come fallito
                </button>
              ) : null}
            </div>
          ) : (
            <div className="mt-4">
              <EmptyState icon={RefreshIcon} title="Nessun run AdE" description="Avvia il primo run comprensorio da questa console." />
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

type AdeApplyPreviewCardProps = {
  busy: boolean;
  report: AdeAlignmentReportResponse;
  preview: AdeAlignmentApplyPreviewResponse;
  confirmText: string;
  setConfirmText: Dispatch<SetStateAction<string>>;
  handleApply: () => Promise<void>;
};

function AdeApplyPreviewCard({ busy, report, preview, confirmText, setConfirmText, handleApply }: AdeApplyPreviewCardProps) {
  const confirmationPhrase = `APPLICA ${report.run_id.slice(0, 8)}`;
  const canApply = Boolean(
    confirmText.trim() === confirmationPhrase &&
      report.counters.match_ambiguo === 0 &&
      !busy,
  );

  return (
    <div className="rounded-2xl border border-amber-100 bg-amber-50/40 p-4">
      <div className="grid gap-4 xl:grid-cols-[1fr_auto] xl:items-start">
        <div className="space-y-3">
          <p className="text-sm font-semibold text-gray-900">Dry-run apply</p>
          <p className="text-sm text-gray-600">
            Insert previsti: <span className="font-medium text-gray-900">{preview.counters.insert_new}</span> · update geometria:{" "}
            <span className="font-medium text-gray-900">{preview.counters.update_geometry}</span> · ambigui esclusi:{" "}
            <span className="font-medium text-gray-900">{preview.counters.skipped_ambiguous}</span>
          </p>
          <p className="text-sm text-gray-600">
            Impatto: <span className="font-medium text-gray-900">{preview.impact.utenze_collegate}</span> utenze,{" "}
            <span className="font-medium text-gray-900">{preview.impact.consorzio_units_collegate}</span> unità consorzio,{" "}
            <span className="font-medium text-gray-900">{preview.impact.ruolo_particelle_collegate}</span> righe ruolo.
          </p>
          {preview.warnings.length > 0 ? <p className="text-sm text-amber-700">{preview.warnings.join(" ")}</p> : null}
        </div>
        <div className="w-full max-w-sm rounded-2xl border border-amber-100 bg-white p-4">
          {report.counters.match_ambiguo > 0 ? (
            <p className="text-sm font-medium text-rose-700">Apply bloccato: sono presenti match ambigui.</p>
          ) : (
            <>
              <label className="block text-xs font-semibold uppercase tracking-[0.16em] text-gray-500">
                Conferma scrittura
                <input
                  className="form-control mt-2"
                  placeholder={confirmationPhrase}
                  value={confirmText}
                  onChange={(event) => setConfirmText(event.target.value)}
                />
              </label>
              <button className="btn-primary mt-3 w-full" disabled={!canApply} onClick={() => void handleApply()} type="button">
                Applica nuove e geometrie
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

type AdeReportPanelProps = Omit<AdeApplyPreviewCardProps, "report" | "preview"> & {
  report: AdeAlignmentReportResponse | null;
  preview: AdeAlignmentApplyPreviewResponse | null;
  applyResult: AdeAlignmentApplyResponse | null;
  handlePreviewApply: () => Promise<void>;
};

export function AdeReportPanel({
  busy,
  report,
  preview,
  applyResult,
  confirmText,
  setConfirmText,
  handlePreviewApply,
  handleApply,
}: AdeReportPanelProps) {
  return (
    <section className="rounded-3xl border border-[#edf1eb] bg-white shadow-[0_18px_50px_rgba(15,23,42,0.08)]">
      <ElaborazionePanelHeader
        badge="Report"
        title="Differenze AdE / GAIA"
        description="Lettura operativa dell'ultimo run AdE completato: il report confronta solo le particelle AdE presenti nello staging di quel run, non l'intero patrimonio GAIA in modo indiscriminato."
        actions={report ? (
          <button className="btn-secondary" disabled={busy} onClick={() => void handlePreviewApply()} type="button">
            Preview applicazione
          </button>
        ) : null}
      />
      {!report ? (
        <div className="px-6 py-8">
          <EmptyState icon={SearchIcon} title="Nessun report disponibile" description="Completa un run AdE per vedere differenze e preview di applicazione." />
        </div>
      ) : (
        <div className="space-y-5 px-6 py-6">
          <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
            <span className="font-medium text-slate-900">Run report:</span> {report.run_id} ·
            <span className="ml-1 font-medium text-slate-900">staging AdE:</span> {report.counters.staged_particelle} particelle ·
            <span className="ml-1 font-medium text-slate-900">soglia geometria:</span> {report.geometry_threshold_m} m
          </div>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {REPORT_COUNTER_CARDS.map((card) => (
              <div className={card.className} key={card.key}>
                <p className={`text-xs uppercase tracking-[0.18em] ${card.eyebrowTone}`}>{card.label}</p>
                <p className={`mt-2 text-2xl font-semibold ${card.valueTone}`}>{report.counters[card.key]}</p>
              </div>
            ))}
          </div>

          {preview ? (
            <AdeApplyPreviewCard
              busy={busy}
              report={report}
              preview={preview}
              confirmText={confirmText}
              setConfirmText={setConfirmText}
              handleApply={handleApply}
            />
          ) : null}

          {applyResult ? (
            <ElaborazioneNoticeCard
              title="Apply completato"
              description={`Inserite ${applyResult.counters.inserted_new} nuove particelle, aggiornate ${applyResult.counters.updated_geometry} geometrie.`}
              tone="success"
            />
          ) : null}
        </div>
      )}
    </section>
  );
}
