import type { Dispatch, ReactNode, SetStateAction } from "react";

import { DistrettoGisPreview } from "@/components/catasto/distretti/distretto-gis-preview";
import type {
  DistrettiAggregates,
  DistrettiStatus,
  DistrettoRow,
} from "@/components/catasto/distretti/use-distretti-overview";
import { CatastoWorkspaceModal } from "@/components/catasto/workspace-modal";
import { MetricCard } from "@/components/ui/metric-card";

export function formatEuro(value: string | number): string {
  const amount = typeof value === "number" ? value : Number(value);
  return new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(Number.isFinite(amount) ? amount : 0);
}

export function formatHaFromMq(value: string | number): string {
  const mq = typeof value === "number" ? value : Number(value);
  const ha = (Number.isFinite(mq) ? mq : 0) / 10_000;
  return new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(ha);
}

export function formatCompactNumber(value: number): string {
  return new Intl.NumberFormat("it-IT", { notation: "compact", maximumFractionDigits: 1 }).format(value);
}

export function ratio(value: number, total: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(total) || total <= 0) return 0;
  return Math.round((value / total) * 100);
}

function priorityTone(anomalie: number): "default" | "warning" | "danger" {
  if (anomalie >= 25) return "danger";
  if (anomalie > 0) return "warning";
  return "default";
}

function DistrettoKpiCard({
  title,
  value,
  subtitle,
}: {
  title: string;
  value: string;
  subtitle: string;
}) {
  return (
    <article className="rounded-[1.5rem] border border-white/70 bg-white/90 p-5 shadow-[0_18px_40px_rgba(15,23,42,0.08)] backdrop-blur">
      <p className="text-[0.7rem] font-semibold uppercase tracking-[0.22em] text-[#5f7d68]">{title}</p>
      <p className="mt-3 text-3xl font-semibold tracking-tight text-slate-950">{value}</p>
      <p className="mt-2 text-sm text-slate-500">{subtitle}</p>
    </article>
  );
}

export function DistrettoPriorityPill({ anomalie }: { anomalie: number }) {
  const tone = priorityTone(anomalie);
  const className = {
    default: "bg-emerald-50 text-emerald-700 border-emerald-100",
    warning: "bg-amber-50 text-amber-700 border-amber-100",
    danger: "bg-rose-50 text-rose-700 border-rose-100",
  }[tone];
  const label = tone === "danger" ? "Alta" : tone === "warning" ? "Media" : "Stabile";
  return <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${className}`}>{label}</span>;
}

function StatusProgressRow({
  label,
  value,
  total,
  tone,
}: {
  label: string;
  value: number;
  total: number;
  tone: "emerald" | "amber" | "slate";
}) {
  const percent = ratio(value, total);
  const toneClass = {
    emerald: "bg-emerald-500",
    amber: "bg-amber-500",
    slate: "bg-slate-400",
  }[tone];

  return (
    <div>
      <div className="flex items-center justify-between gap-3 text-sm">
        <span className="font-medium text-slate-700">{label}</span>
        <span className="text-slate-500">
          {value} · {percent}%
        </span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
        <div className={`h-full rounded-full ${toneClass}`} style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

function StatusTile({
  label,
  value,
  valueClassName,
  caption,
}: {
  label: string;
  value: ReactNode;
  valueClassName: string;
  caption: string;
}) {
  return (
    <div className="rounded-2xl bg-white p-4 shadow-sm">
      <p className="text-xs uppercase tracking-[0.16em] text-slate-400">{label}</p>
      <p className={`mt-2 text-2xl font-semibold ${valueClassName}`}>{value}</p>
      <p className="mt-1 text-xs text-slate-500">{caption}</p>
    </div>
  );
}

export function PanelHeading({ eyebrow, title }: { eyebrow: string; title: string }) {
  return (
    <div className="border-b border-slate-100 px-6 py-5">
      <p className="text-[0.72rem] font-semibold uppercase tracking-[0.22em] text-[#5f7d68]">{eyebrow}</p>
      <h2 className="mt-1 text-xl font-semibold text-slate-950">{title}</h2>
    </div>
  );
}

export function DistrettiKpiGrid({
  isLoading,
  totals,
}: {
  isLoading: boolean;
  totals: DistrettiAggregates["totals"];
}) {
  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
      <DistrettoKpiCard title="Distretti attivi" value={isLoading ? "—" : `${totals.attivi}/${totals.distretti}`} subtitle="Perimetro operativo disponibile" />
      <DistrettoKpiCard title="Superficie irrigabile" value={isLoading ? "—" : `${totals.supHa.toFixed(1)} ha`} subtitle={`${formatCompactNumber(totals.totaleParticelle)} particelle censite`} />
      <DistrettoKpiCard title="Valore economico" value={isLoading ? "—" : formatEuro(totals.importo0648 + totals.importo0985)} subtitle={`0648 ${formatEuro(totals.importo0648)} · 0985 ${formatEuro(totals.importo0985)}`} />
      <DistrettoKpiCard title="Pressione anomalie" value={isLoading ? "—" : String(totals.anomalie)} subtitle={`${totals.anomalieError} errori · ${totals.quotaError}% quota error`} />
    </div>
  );
}

export function DistrettiSpotlightPanel({
  isLoading,
  spotlightRows,
  setSelectedDistretto,
}: {
  isLoading: boolean;
  spotlightRows: DistrettoRow[];
  setSelectedDistretto: Dispatch<SetStateAction<DistrettoRow | null>>;
}) {
  return (
    <article className="overflow-hidden rounded-[1.75rem] border border-[#e7efe8] bg-white shadow-[0_16px_45px_rgba(15,23,42,0.07)]">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 px-6 py-5">
        <div>
          <p className="text-[0.72rem] font-semibold uppercase tracking-[0.22em] text-[#5f7d68]">Focus operativo</p>
          <h2 className="mt-1 text-xl font-semibold text-slate-950">Distretti da guardare per primi</h2>
        </div>
        <p className="text-sm text-slate-500">Ranking combinato su errori, anomalie e volume</p>
      </div>
      <div className="space-y-3 px-6 py-5">
        {spotlightRows.map((row, index) => (
          <button
            key={row.id}
            type="button"
            onClick={() => setSelectedDistretto(row)}
            className="flex w-full items-center justify-between gap-4 rounded-[1.35rem] border border-slate-100 bg-slate-50 px-4 py-4 text-left transition hover:border-[#b9dfc8] hover:bg-[#f5faf7]"
          >
            <div className="flex items-start gap-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#1d4e35] text-sm font-semibold text-white">
                {index + 1}
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-base font-semibold text-slate-950">Distretto {row.num_distretto}</p>
                  <DistrettoPriorityPill anomalie={row.kpi?.totale_anomalie ?? 0} />
                </div>
                <p className="mt-1 text-sm text-slate-500">{row.nome_distretto ?? "Nome non disponibile"}</p>
                <p className="mt-2 text-sm text-slate-600">
                  {row.kpi?.totale_anomalie ?? 0} anomalie · {row.kpi?.anomalie_error ?? 0} errori · {row.kpi?.totale_utenze ?? 0} utenze
                </p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-sm font-semibold text-slate-900">{formatEuro(row.importoTotale)}</p>
              <p className="mt-1 text-xs text-slate-500">{formatHaFromMq(row.kpi?.superficie_irrigabile_mq ?? 0)} ha</p>
            </div>
          </button>
        ))}
        {!isLoading && spotlightRows.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-4 text-sm text-slate-500">Nessun distretto con indicatori disponibili per l&apos;anno selezionato.</p>
        ) : null}
      </div>
    </article>
  );
}

export function DistrettiStatusPanel({
  isLoading,
  totals,
  statusBreakdown,
  rows,
}: {
  isLoading: boolean;
  totals: DistrettiAggregates["totals"];
  statusBreakdown: DistrettiStatus["statusBreakdown"];
  rows: DistrettoRow[];
}) {
  return (
    <article className="overflow-hidden rounded-[1.75rem] border border-[#e7efe8] bg-white shadow-[0_16px_45px_rgba(15,23,42,0.07)]">
      <PanelHeading eyebrow="Bilanciamento" title="Stato del parco distretti" />
      <div className="grid gap-4 px-6 py-5 sm:grid-cols-2">
        <MetricCard label="Utenze totali" value={isLoading ? "—" : totals.totaleUtenze} sub="Somma indicatori caricati" />
        <MetricCard label="Errori aperti" value={isLoading ? "—" : totals.anomalieError} sub="Parte più urgente delle anomalie" variant={totals.anomalieError > 0 ? "danger" : "success"} />
        <div className="sm:col-span-2 rounded-[1.25rem] border border-slate-100 bg-slate-50 p-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <StatusTile label="Copertura indicatori" value={<>{statusBreakdown.withKpi}/{rows.length}</>} valueClassName="text-slate-900" caption="distretti con indicatori caricati" />
            <StatusTile label="Stabili" value={statusBreakdown.stabili} valueClassName="text-emerald-700" caption="nessuna anomalia aperta" />
            <StatusTile label="Da seguire" value={statusBreakdown.conAnomalie} valueClassName="text-amber-700" caption="almeno una anomalia aperta" />
          </div>

          <div className="mt-5 space-y-4">
            <StatusProgressRow label="Distretti con indicatori" value={statusBreakdown.withKpi} total={rows.length} tone="slate" />
            <StatusProgressRow label="Distretti stabili" value={statusBreakdown.stabili} total={rows.length} tone="emerald" />
            <StatusProgressRow label="Distretti con anomalie" value={statusBreakdown.conAnomalie} total={rows.length} tone="amber" />
            {statusBreakdown.senzaKpi > 0 ? (
              <StatusProgressRow label="Distretti senza indicatori" value={statusBreakdown.senzaKpi} total={rows.length} tone="slate" />
            ) : null}
          </div>
        </div>
      </div>
    </article>
  );
}

export function DistrettiModal({
  selectedDistretto,
  setSelectedDistretto,
}: {
  selectedDistretto: DistrettoRow | null;
  setSelectedDistretto: Dispatch<SetStateAction<DistrettoRow | null>>;
}) {
  return (
    <CatastoWorkspaceModal
      open={selectedDistretto != null}
      href={selectedDistretto ? `/catasto/distretti/${selectedDistretto.id}` : null}
      title={selectedDistretto ? `Distretto ${selectedDistretto.num_distretto}` : "Dettaglio distretto"}
      description={selectedDistretto?.nome_distretto ?? "Dettaglio distretto aperto dalla lista distretti."}
      onClose={() => setSelectedDistretto(null)}
    >
      {selectedDistretto ? (
        <DistrettoGisPreview distretto={selectedDistretto} kpi={selectedDistretto.kpi} />
      ) : null}
    </CatastoWorkspaceModal>
  );
}
